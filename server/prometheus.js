import { readings, problem } from "./fleet.js";

export function expose(devices) {
  const lines = [];
  for (const d of devices.values()) {
    if (d.source === "target") continue;
    const label = '{device_id="' + d.id + '"} ';
    lines.push(
      "dm_device_info" + label + "1",
      "dm_last_heartbeat_seconds" + label + d.lastSeen / 1000,
    );
    if (d.paused || d.offline) continue;
    const m = readings(d);
    for (const key of ["cpu", "gpu", "ram"])
      lines.push("dm_" + key + "_percent" + label + m[key]);
    lines.push("dm_vram_bytes" + label + Math.round(m.vramUsed * 2 ** 30));
  }
  return lines.join("\n") + "\n";
}
export function prometheus(url) {
  async function query(path, params) {
    try {
      const response = await fetch(
        url + "/api/v1/" + path + "?" + new URLSearchParams(params),
        { signal: AbortSignal.timeout(3200) },
      );
      const body = await response.json();
      if (!response.ok || body.status !== "success") throw Error();
      return body.data.result;
    } catch {
      throw problem(
        503,
        "Prometheus unavailable. Live heartbeats are independent.",
      );
    }
  }
  return {
    async discover() {
      const rows = await query("query", { query: "dm_device_info" });
      return new Set(rows.map((r) => r.metric.device_id));
    },
    async history(id, minutes, end) {
      const start = end - minutes * 60;
      // Range vectors return raw sample timestamps. Do not carry old values over gaps.
      const rows = await query("query", {
        query:
          '{__name__=~"dm_(cpu|gpu|ram)_percent",device_id="' +
          id +
          '"}[' +
          minutes +
          "m]",
        time: end,
      });
      const data = { cpu: [], gpu: [], ram: [] };
      for (const r of rows) {
        const key = r.metric.__name__.split("_")[1];
        if (Object.hasOwn(data, key))
          data[key] = r.values
            .map(([t, v]) => [t, Number(v)])
            .filter((p) => Number.isFinite(p[1]));
      }
      return { start, end, data };
    },
  };
}
