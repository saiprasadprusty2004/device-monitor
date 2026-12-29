import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { problem, validate, view } from "./fleet.js";

import { normalizeSource, sourceRequest, seal, unseal } from "./connections.js";

const FAILURE_LIMIT = 3;

function server(key, url, token, managed = false) {
  const base = url.replace(/\/+$/, "");
  const request = async (path, params) => {
    const endpoint =
      base + "/api/v1/" + path + "?" + new URLSearchParams(params);
    if (managed) {
      if (token === null)
        throw problem(502, "Reconnect the server with a valid token.");
      return sourceRequest(endpoint, token);
    }
    const response = await fetch(endpoint, {
      headers: token ? { Authorization: "Bearer " + token } : {},
      signal: AbortSignal.timeout(3200),
      redirect: "error",
    });
    if (!response.ok) throw Error("Prometheus request failed");
    const body = await response.json();
    if (body.status !== "success") throw Error("Prometheus query failed");
    return body.data;
  };
  function id(job, instance) {
    return (
      "target-" +
      createHash("sha256")
        .update(JSON.stringify([key, base, job, instance]))
        .digest("hex")
        .slice(0, 24)
    );
  }
  async function discover() {
    const { activeTargets } = await request("targets", { state: "active" });
    const entries = new Map();
    for (const t of activeTargets) {
      const { job, instance } = t.labels;
      if (
        typeof job !== "string" ||
        !job ||
        job.length > 512 ||
        typeof instance !== "string" ||
        !instance ||
        instance.length > 512 ||
        (key === "bundled" &&
          job === "devices" &&
          /^(app|127\.0\.0\.1):300[01]$/.test(instance))
      )
        continue;
      const targetId = id(job, instance);
      const parsed = Number.parseFloat(t.scrapeInterval);
      const unit = t.scrapeInterval?.replace(/^[\d.]+/, "");
      const step = Math.max(
        1,
        Math.ceil(
          parsed * ({ ms: 0.001, s: 1, m: 60, h: 3600 }[unit] ?? 1) || 15,
        ),
      );
      const lastScrape = Math.max(0, Date.parse(t.lastScrape) || 0);
      const status = !lastScrape
        ? "unknown"
        : t.health === "up"
          ? "online"
          : t.health === "down"
            ? "late"
            : "unknown";
      const name =
        key === "bundled" && instance === "exporter:9100"
          ? "Docker Linux"
          : instance.slice(0, 40);
      entries.set(targetId, {
        id: targetId,
        server: key,
        job,
        instance,
        name,
        status,
        lastScrape,
        lastSeen: status === "online" ? lastScrape : 0,
        step,
      });
    }
    return [...entries.values()];
  }
  return { key, id, discover, request, base, managed };
}

function targetLabels(t) {
  return (
    "job=" + JSON.stringify(t.job) + ",instance=" + JSON.stringify(t.instance)
  );
}

// A poll can span multiple scrapes. An instant query with a range selector
// returns actual samples, unlike query_range which can repeat the same value.
async function failedScrapes(s, t, previous) {
  const count =
    previous.failedScrapes ?? (previous.offline ? FAILURE_LIMIT : 0);
  if (t.lastScrape === previous.lastScrape) return count;
  const next = Math.min(FAILURE_LIMIT, count + 1);
  const elapsed = t.lastScrape - (previous.lastScrape ?? 0);
  if (elapsed < 1.5 * t.step * 1000) return next;

  try {
    const { result } = await s.request("query", {
      query: "up{" + targetLabels(t) + "}[" + 4 * t.step + "s]",
      time: t.lastScrape / 1000,
    });
    if (result.length !== 1) return next;
    const samples = [...new Map(result[0].values)];
    const latest = samples.at(-1);
    if (
      !latest ||
      Math.round(latest[0] * 1000) !== t.lastScrape ||
      latest[1] !== "0"
    )
      return next;
    let failures = 0;
    for (let i = samples.length - 1; i >= 0; i--) {
      const [, value] = samples[i];
      if (value === "1") return failures;
      if (value !== "0") return next;
      if (++failures === FAILURE_LIMIT) return FAILURE_LIMIT;
    }
    return Math.max(next, failures);
  } catch {
    // A restricted proxy may expose target health without raw up history.
    // Count only the distinct failure we actually observed.
    return next;
  }
}

// Aggregate to one series per reading, including on multi-core and multi-GPU hosts.
function expression(t, history) {
  const labels = targetLabels(t);
  const idle = "{" + labels + ',mode="idle"}';
  const period = "[" + Math.max(10, 4 * t.step) + "s]";
  const count =
    "count(node_cpu_seconds_total" +
    idle +
    ") or count(windows_cpu_time_total" +
    idle +
    ")";
  const cpu =
    "(1 - (avg(rate(node_cpu_seconds_total" +
    idle +
    period +
    ")) or avg(rate(windows_cpu_time_total" +
    idle +
    period +
    "))))*100";
  const sum = (name) => "sum(" + name + "{" + labels + "})";
  const ram =
    "(" +
    sum("node_memory_MemTotal_bytes") +
    " or " +
    sum("windows_memory_physical_total_bytes") +
    ")";
  const available =
    "(" +
    sum("node_memory_MemAvailable_bytes") +
    " or " +
    sum("windows_memory_available_bytes") +
    ")";
  const queries = {
    cpu,
    gpu: "avg(DCGM_FI_DEV_GPU_UTIL{" + labels + "})",
    ram: "(1 - " + available + " / " + ram + ") * 100",
  };
  if (!history)
    Object.assign(queries, {
      cores: count,
      total: ram,
      available,
      used: sum("DCGM_FI_DEV_FB_USED"),
      free: sum("DCGM_FI_DEV_FB_FREE"),
    });
  return (
    "(" +
    Object.entries(queries)
      .map(
        ([key, expr]) =>
          "label_replace((" + expr + '), "reading", "' + key + '", "", "")',
      )
      .join(" or ") +
    ") and on() (max(up{" +
    labels +
    "}) == 1)"
  );
}
const pct = (v) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
const round = (v) => Number(v.toFixed(2));
async function measure(s, t) {
  const { result } = await s.request("query", { query: expression(t, false) });
  const values = {};
  for (const row of result) {
    const v = Number(row.value[1]);
    if (Number.isFinite(v)) values[row.metric.reading] = v;
  }
  const { cpu, gpu, ram, cores, available, total, used, free } = values;
  const metrics = {};
  if (cpu != null) {
    metrics.cpu = pct(cpu);
    if (cores) metrics.coresUsed = round((metrics.cpu * cores) / 100);
  }
  if (gpu != null) {
    metrics.gpu = pct(gpu);
    metrics.gpuMs = Math.round(metrics.gpu * 10);
  }
  if (used != null) metrics.vramUsed = round(used / 1024);
  if (ram != null && total && available != null) {
    metrics.ram = pct(ram);
    metrics.ramUsed = round((total - available) / 2 ** 30);
  }
  return {
    metrics,
    cores: cores ?? null,
    ram: total ? round(total / 2 ** 30) : null,
    vram: used != null && free != null ? round((used + free) / 1024) : null,
  };
}
export function targetMonitor(fleet, url, external, token, saved = []) {
  const servers = [server("bundled", url)];
  if (external) servers.push(server("external", external, token));
  for (const row of saved) {
    const { url } = normalizeSource(row);
    let credential = "";
    try {
      if (row.secret) credential = unseal(url, row.secret);
    } catch {
      credential = null;
    }
    servers.push(server(url, url, credential, true));
  }
  const sources = () => servers.filter((s) => s.managed).map((s) => s.base);
  async function connect(input) {
    const { url, token } = normalizeSource(input);
    const candidate = server(url, url, token, true);
    if (servers.some((s) => !s.managed && s.base === url))
      throw problem(409, "This server is already configured.");
    let targets;
    try {
      const [list, sample] = await Promise.all([
        candidate.discover(),
        candidate.request("query", { query: "up" }),
      ]);
      if (!Array.isArray(sample.result)) throw Error();
      targets = list;
    } catch (e) {
      if (e.status === 400 || e.status === 502) throw e;
      throw problem(
        502,
        "Check that this URL provides the Prometheus targets and query APIs.",
      );
    }
    return fleet.write(async () => {
      const index = servers.findIndex((s) => s.managed && s.base === url);
      if (index < 0 && sources().length >= 8)
        throw problem(
          409,
          "Disconnect a server before adding another. The limit is eight.",
        );
      await fleet.store.saveSource(url, token ? seal(url, token) : null);
      if (index < 0) servers.push(candidate);
      else servers[index] = candidate;
      const available = targets.filter((t) => !fleet.devices.has(t.id));
      return { url, count: available.length, first: available[0]?.id };
    });
  }
  function disconnect(input) {
    return fleet.write(async () => {
      const index = servers.findIndex(
        (s) => s.managed && s.base === input?.url,
      );
      if (index < 0) throw problem(404, "Server not found.");
      if ([...fleet.devices.values()].some((d) => d.server === input.url))
        throw problem(
          409,
          "Remove the devices imported from this server first.",
        );
      await fleet.store.removeSource(input.url);
      servers.splice(index, 1);
      return { ok: true };
    });
  }
  async function discover() {
    const errors = [];
    const lists = await Promise.all(
      servers.map((s) =>
        s.discover().catch(() => {
          errors.push(s.key);
          return [];
        }),
      ),
    );
    return {
      targets: lists.flat(),
      external: Boolean(external),
      errors,
      sources: sources(),
    };
  }
  const find = (t) =>
    servers.find((s) => s.key === t.server && s.id(t.job, t.instance) === t.id);
  async function read(t, previous = {}) {
    if (!t || t.status === "unknown")
      return { status: "unknown", metrics: null };
    if (t.status === "late") {
      const failures = await failedScrapes(find(t), t, previous);
      const offline = failures >= FAILURE_LIMIT;
      return {
        status: offline ? "offline" : "late",
        offline,
        lastScrape: t.lastScrape,
        failedScrapes: failures,
        metrics: offline ? null : (previous.metrics ?? null),
      };
    }
    const health = {
      status: "online",
      offline: false,
      lastSeen: t.lastSeen,
      lastScrape: t.lastScrape,
      failedScrapes: 0,
    };
    try {
      return { ...health, ...(await measure(find(t), t)) };
    } catch {
      return { ...health, metrics: null };
    }
  }
  async function add(data) {
    const { targets, errors } = await discover();
    const t = targets.find((item) => item.id === data?.id);
    if (!t)
      throw problem(
        errors.length ? 503 : 404,
        "Target unavailable. Refresh the target list.",
      );
    const { name, type } = validate({
      name: data.name ?? t.name,
      type: data.type ?? "Server",
      cores: 1,
      ram: 1,
      vram: 1,
    });
    const reading = await read(t);
    return fleet.write(() => {
      if (!find(t))
        throw problem(409, "That server was disconnected. Refresh the list.");
      const current = fleet.devices.get(t.id);
      if (current) return view(current, fleet.clock());
      fleet.checkName(name);
      return fleet.save(
        {
          ...t,
          name,
          type,
          source: "target",
          visible: true,
          paused: false,
          offline: false,
          failedScrapes: 0,
          cores: null,
          ram: null,
          vram: null,
          ...reading,
        },
        "imported",
        fleet.clock(),
      );
    });
  }
  let pending;
  async function poll() {
    const devices = [...fleet.devices.values()].filter(
      (d) => d.source === "target",
    );
    if (!devices.length) return;
    const { targets } = await discover();
    await Promise.all(
      devices.map(async (d) => {
        const t = targets.find((s) => s.id === d.id);
        if (t && t.status !== "unknown" && t.lastScrape < d.lastScrape) return;
        const reading = await read(t, d);
        await fleet.write(async () => {
          if (fleet.devices.get(d.id) !== d) return; // Removed or reimported while querying.
          const next = {
            ...d,
            ...reading,
            step: t?.step ?? d.step,
          };
          const event =
            next.offline === d.offline
              ? null
              : next.offline
                ? "offline"
                : "recovered";
          // Persist threshold progress across restarts without writing on every poll.
          if (event || next.failedScrapes !== d.failedScrapes)
            await fleet.save(next, event, fleet.clock());
          else fleet.devices.set(d.id, next);
        });
      }),
    );
  }
  return {
    async list() {
      const result = await discover();
      if (
        process.env.LOCAL_PROMETHEUS_DEMO === "true" &&
        (await lookup("metrics-lab").catch(() => null))
      )
        result.demoLink = "http://metrics-lab:9090";
      return {
        ...result,
        targets: result.targets.filter((t) => !fleet.devices.has(t.id)),
      };
    },
    add,
    connect,
    disconnect,
    start() {
      const run = () => {
        // Sample fast targets at their own cadence so a short warning is visible.
        let seconds = 3;
        for (const d of fleet.devices.values())
          if (d.source === "target") seconds = Math.min(seconds, d.step || 3);
        this.timer = setTimeout(run, seconds * 1000);
        if (!pending)
          pending = poll()
            .catch(() => console.error("Target update failed"))
            .finally(() => {
              pending = null;
            });
      };
      run();
    },
    async stop() {
      clearTimeout(this.timer);
      await pending;
    },
    async history(d, minutes, end) {
      const start = end - minutes * 60,
        step = d.step;
      try {
        const { result } = await find(d).request("query_range", {
          query: expression(d, true),
          start,
          end,
          step,
        });
        const data = { cpu: [], gpu: [], ram: [] };
        for (const row of result) {
          const key = row.metric.reading;
          if (Object.hasOwn(data, key))
            data[key] = row.values
              .filter(([, v]) => Number.isFinite(Number(v)))
              .map(([time, v]) => [time, pct(Number(v))]);
        }
        return { start, end, step, data };
      } catch {
        throw problem(503, "Prometheus history unavailable.");
      }
    },
  };
}
