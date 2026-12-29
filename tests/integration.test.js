import { it, expect, beforeAll, afterAll } from "vitest";
import { setTimeout as sleep } from "node:timers/promises";
import { execFileSync } from "node:child_process";
import { startStack } from "./stack.js";
let stack;
it("runs the single-container Render build with private Prometheus, discovery, graphs and cloud address restrictions", async () => {
  const cloud = await startStack(true);
  try {
    expect(await cloud.get("discovery")).toHaveLength(3);
    const { targets, errors } = await cloud.get("targets");
    expect(targets).toEqual([]);
    expect(errors).toEqual([]);
    const history = await cloud.get("devices/studio-01/history?minutes=1");
    expect(history.data.cpu.length).toBeGreaterThan(0);
    const req = await cloud.send("/api/targets/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: "http://10.1.0.9:9090" }),
    });
    expect(req.status).toBe(400);
  } finally {
    await cloud.stop();
  }
}, 120000);
beforeAll(async () => {
  stack = await startStack();
}, 120_000);
afterAll(async () => {
  await stack?.stop();
}, 60_000);
async function post(path, body) {
  const res = await stack.send("/api/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok).toBe(true);
  return res.json();
}
it("collects real device samples and imports the same discovered device once", async () => {
  const candidates = await stack.get("discovery");
  expect(candidates).toHaveLength(3);
  const id = candidates[0].id;
  await Promise.all([post("import", { id }), post("import", { id })]);
  expect(
    (await stack.get("devices")).devices.filter((d) => d.id === id),
  ).toHaveLength(1);
  expect(await stack.get("discovery")).toHaveLength(2);
  expect(
    (await stack.get("devices/" + id + "/events")).map((e) => e.kind),
  ).toEqual(["imported"]);
  const { data } = await stack.get("devices/" + id + "/history");
  for (const metric of Object.values(data))
    expect(metric.length).toBeGreaterThan(0);
});
it("creates an outage gap, persists settings across an app restart, and resumes on a fresh sample", async () => {
  const item = await post("devices", {
    name: "Isolated test",
    type: "Server",
    cores: 16,
    ram: 64,
    vram: 12,
  });
  const path = "devices/" + item.id;
  await sleep(2700);
  await post(path + "/heartbeat", { paused: true });
  await sleep(7000);
  expect((await stack.get(path)).status).toBe("offline");
  await post(path + "/rename", { name: "Sleeping server" });
  await stack.restart();
  expect(await stack.get(path)).toMatchObject({
    name: "Sleeping server",
    paused: true,
    status: "offline",
    ram: 64,
  });
  expect((await post(path + "/heartbeat", { paused: false })).status).toBe(
    "online",
  );
  await sleep(3000);
  const { data } = await stack.get(path + "/history");
  expect(data.cpu.some(([t], i, all) => i > 0 && t - all[i - 1][0] > 5)).toBe(
    true,
  );
  expect((await stack.get(path + "/events")).map((e) => e.kind)).toEqual([
    "recovered",
    "offline",
    "created",
  ]);
}, 60000);
it("keeps a removed seeded simulator archived on restart", async () => {
  const response = await stack.send("/api/devices/edge-04", {
    method: "DELETE",
  });
  expect(response.status).toBe(204);
  await stack.restart();
  expect(
    (await stack.get("devices")).devices.some((d) => d.id === "edge-04"),
  ).toBe(false);
}, 30000);
it("tests, saves and reopens a pasted Prometheus link without losing live devices", async () => {
  const url = "http://metrics-test:9090";
  const connected = await post("targets/connect", {
    url: url + "/api/v1/targets/",
  });
  expect(connected.url).toBe(url);
  expect(connected.count).toBeGreaterThan(0);
  await post("targets/connect", { url });
  const list = await stack.get("targets");
  expect(list.sources).toEqual([url]);
  const match = list.targets.find(
    (t) => t.server === url && t.instance === "exporter:9100",
  );
  const device = await post("targets/import", {
    id: match.id,
    name: "Connected Linux",
  });
  expect(device.metrics.ramUsed).toBeGreaterThan(0);
  const renamed = await post("devices/" + device.id + "/rename", {
    name: "Telemetry / West",
  });
  expect(renamed).toMatchObject({
    id: device.id,
    name: "Telemetry / West",
    server: url,
    instance: device.instance,
    job: device.job,
  });
  await stack.restart();
  expect((await stack.get("targets")).sources).toEqual([url]);
  await expect
    .poll(async () => (await stack.get("devices/" + device.id)).status, {
      timeout: 12000,
    })
    .toBe("online");
  const restored = await stack.get("devices/" + device.id);
  expect(restored).toMatchObject({
    name: "Telemetry / West",
    server: url,
    instance: device.instance,
    job: device.job,
  });
  expect(restored.metrics.ramUsed).toBeGreaterThan(0);
  expect(
    (await stack.get("devices/" + device.id + "/history")).data.ram.length,
  ).toBeGreaterThan(0);
  const busy = await stack.send("/api/targets/disconnect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  expect(busy.status).toBe(409);
  expect(
    (await stack.send("/api/devices/" + device.id, { method: "DELETE" }))
      .status,
  ).toBe(204);
  await post("targets/disconnect", { url });
  expect((await stack.get("targets")).sources).toEqual([]);
}, 45000);
it("rejects unsafe links before storing anything or echoing credentials", async () => {
  for (const url of [
    "http://127.0.0.1:3001",
    "http://169.254.169.254",
    "https://user:private@metrics.test",
    "http://db:5432",
  ]) {
    const res = await stack.send("/api/targets/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("private");
  }
  expect((await stack.get("targets")).sources).toEqual([]);
});
let targetPath;
it("imports a live Linux exporter with real data, range queries and missing GPU", async () => {
  const { targets } = await stack.get("targets");
  expect(targets).toHaveLength(1);
  expect(targets[0]).toMatchObject({
    job: "docker-linux",
    instance: "exporter:9100",
    status: "online",
  });
  const id = targets[0].id;
  targetPath = "devices/" + id;
  const d = await post("targets/import", { id, type: "Mini PC" });
  expect(d.source).toBe("target");
  expect(d.metrics.cpu).toBeGreaterThanOrEqual(0);
  expect(d.metrics.coresUsed).toBeLessThanOrEqual(d.cores);
  expect(d.metrics.ramUsed).toBeGreaterThan(0);
  expect(d.metrics.gpu).toBeUndefined();
  expect((await stack.get("targets")).targets).toHaveLength(0);
  const { data } = await stack.get(targetPath + "/history?minutes=1");
  expect(data.cpu.length).toBeGreaterThan(0);
  expect(data.ram.length).toBeGreaterThan(0);
  expect(data.gpu).toHaveLength(0);
  const pause = await stack.send("/api/" + targetPath + "/heartbeat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ paused: true }),
  });
  expect(pause.status).toBe(409);
  expect(await (await stack.send("/metrics")).text()).not.toContain(id);
  await stack.restart();
  await expect
    .poll(async () => (await stack.get(targetPath)).status, { timeout: 12000 })
    .toBe("online");
  expect((await stack.get(targetPath)).type).toBe("Mini PC");
  expect(
    (await stack.send("/api/" + targetPath, { method: "DELETE" })).status,
  ).toBe(204);
  expect((await stack.get("targets")).targets[0].id).toBe(id);
  await post("targets/import", { id });
}, 45000);
it("warns on missed scrapes, confirms an outage on three and recovers on the first success", async () => {
  const exporter = stack.exporter.getId();
  const observed = [];
  const read = async () => {
    const device = await stack.get(targetPath);
    if (device.lastScrape !== observed.at(-1)?.lastScrape)
      observed.push(device);
    return device;
  };
  const wait = (status) =>
    expect
      .poll(async () => (await read()).status, {
        timeout: 17000,
        interval: 150,
      })
      .toBe(status);
  await wait("online");
  execFileSync("docker", ["pause", exporter]);
  try {
    await wait("late");
    const warning = observed.at(-1);
    expect(warning.failedScrapes).toBeLessThan(3);
    expect(warning.metrics.ramUsed).toBeGreaterThan(0);
    expect(warning.lastSeen).toBeLessThan(warning.lastScrape);
    expect((await stack.get(targetPath + "/events"))[0].kind).toBe("imported");
    await wait("offline");
    const outage = observed.at(-1);
    expect(outage.failedScrapes).toBe(3);
    expect(outage.lastSeen).toBe(warning.lastSeen);
    expect(outage.metrics).toBeNull();
    expect(outage.lastScrape - outage.lastSeen).toBeGreaterThanOrEqual(5900);
    await stack.restart();
    await wait("offline");
  } finally {
    execFileSync("docker", ["unpause", exporter]);
  }
  await wait("online");
  expect(observed.at(-1).failedScrapes).toBe(0);
  expect(observed.at(-1).metrics.ramUsed).toBeGreaterThan(0);
  const events = await stack.get(targetPath + "/events");
  expect(events.slice(0, 3).map((e) => e.kind)).toEqual([
    "recovered",
    "offline",
    "imported",
  ]);
}, 60000);
it("returns 503 for Prometheus failure while heartbeats keep running", async () => {
  const before = await stack.get("devices/studio-01");
  await stack.prom.stop();
  const response = await stack.send("/api/devices/studio-01/history");
  expect(response.status).toBe(503);
  await sleep(2700);
  const after = await stack.get("devices/studio-01");
  expect(after.lastSeen).toBeGreaterThan(before.lastSeen);
  expect(after.status).toBe("online");
  await expect
    .poll(async () => (await stack.get(targetPath)).status, { timeout: 15000 })
    .toBe("unknown");
}, 30000);
