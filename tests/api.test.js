import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../server/app.js";
import { Fleet, seeds, problem, readings } from "../server/fleet.js";
import { prometheus } from "../server/prometheus.js";
import { targetMonitor } from "../server/targets.js";
import {
  normalizeSource,
  checkDestination,
  seal,
  unseal,
} from "../server/connections.js";
import { randomBytes } from "node:crypto";

let fleet, http, now, events, prom, app;
const account = { username: "test.operator", password: "unit-test-only" };
const auth = {
  user: account.username,
  verify: async (value) => value === account.password,
};
const config = {
  name: "Test workstation",
  type: "Workstation",
  ram: 32,
  cores: 8,
  vram: 8,
};
const prefix = "/api/devices/studio-01";
beforeEach(async () => {
  now = 1_800_000_000_000;
  events = [];
  const store = {
    check: async () => true,
    save: async (d, kind, at) => {
      if (kind) events.push({ id: d.id, kind, at });
    },
    events: async (id) => events.filter((e) => e.id === id),
  };
  fleet = new Fleet(store, seeds(now), () => now);
  prom = {
    discover: vi.fn(async () => new Set(["relay-07", "studio-01"])),
    history: vi.fn(async () => ({ data: { cpu: [], ram: [], gpu: [] } })),
  };
  app = createApp(fleet, prom, undefined, auth);
  http = request.agent(app);
  await http.post("/api/login").send(account).expect(200);
});
async function advance(ms) {
  now += ms;
  await fleet.sendHeartbeats();
  await fleet.tick();
}
function pulse(paused) {
  return http
    .post(prefix + "/heartbeat")
    .send({ paused })
    .expect(200);
}
describe("Prometheus scrape streaks", () => {
  let monitor, target, device, samples, available;
  beforeEach(async () => {
    available = true;
    samples = [];
    target = {
      labels: { job: "linux", instance: "demo:9100" },
      health: "up",
      lastScrape: new Date(now).toISOString(),
      scrapeInterval: "15s",
    };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const query = new URL(url).searchParams.get("query");
      if (!available) throw Error("Prometheus unavailable");
      if (query?.startsWith("up{") && samples === null)
        throw Error("History unavailable");
      const data = !query
        ? { activeTargets: [target] }
        : query.startsWith("up{")
          ? { result: [{ values: samples }] }
          : {
              result: [
                { metric: { reading: "cpu" }, value: [now / 1000, "28"] },
              ],
            };
      return Response.json({ status: "success", data });
    });
    monitor = targetMonitor(fleet, "http://prometheus:9090");
    [device] = (await monitor.list()).targets;
  });
  afterEach(() => vi.restoreAllMocks());
  async function poll(health, delta = 15000) {
    now += delta;
    target.health = health;
    target.lastScrape = new Date(now).toISOString();
    monitor.start();
    await monitor.stop();
    return (await http.get("/api/devices/" + device.id).expect(200)).body;
  }
  it("counts each failed scrape once, keeps the last readings until three and logs one recovery", async () => {
    const original = await monitor.add(device);
    for (const [delta, count] of [
      [15000, 1],
      [0, 1],
      [0, 1],
      [15000, 2],
    ]) {
      expect(await poll("down", delta)).toMatchObject({
        status: "late",
        failedScrapes: count,
        lastSeen: original.lastSeen,
        metrics: { cpu: 28 },
      });
    }
    expect(events.map((e) => e.kind)).toEqual(["imported"]);
    for (const delta of [15000, 0, 15000])
      expect(await poll("down", delta)).toMatchObject({
        status: "offline",
        failedScrapes: 3,
        metrics: null,
        lastSeen: original.lastSeen,
      });
    for (let i = 0; i < 2; i++)
      expect(await poll("up")).toMatchObject({
        status: "online",
        failedScrapes: 0,
        metrics: { cpu: 28 },
      });
    expect(events.map((e) => e.kind)).toEqual([
      "imported",
      "offline",
      "recovered",
    ]);
  });
  it("resets a short warning on success without recording an outage", async () => {
    await monitor.add(device);
    await poll("down");
    await poll("down");
    expect(await poll("up")).toMatchObject({
      status: "online",
      failedScrapes: 0,
    });
    expect(await poll("down")).toMatchObject({
      status: "late",
      failedScrapes: 1,
    });
    expect(events.map((e) => e.kind)).toEqual(["imported"]);
  });
  it("uses raw scrape history to catch missed failures and intervening successes", async () => {
    await monitor.add(device);
    const start = now / 1000;
    await poll("down");
    samples = [
      [start + 15, "0"],
      [start + 30, "1"],
      [start + 45, "0"],
    ];
    expect(await poll("down", 30000)).toMatchObject({
      status: "late",
      failedScrapes: 1,
    });
    samples.push([start + 60, "0"], [start + 75, "0"]);
    expect(await poll("down", 30000)).toMatchObject({
      status: "offline",
      failedScrapes: 3,
    });
  });
  it("counts a failing import once even after repeated requests or a restart", async () => {
    target.health = "down";
    samples = null;
    expect(await monitor.add(device)).toMatchObject({
      status: "late",
      failedScrapes: 1,
      metrics: null,
      lastSeen: 0,
    });
    expect(await monitor.add(device)).toMatchObject({ failedScrapes: 1 });
    await poll("down");
    const stored = fleet.device(device.id);
    Object.assign(stored, { status: "unknown", metrics: null });
    monitor = targetMonitor(fleet, "http://prometheus:9090");
    expect(await poll("down", 0)).toMatchObject({
      status: "late",
      failedScrapes: 2,
    });
    expect(await poll("down")).toMatchObject({
      status: "offline",
      failedScrapes: 3,
    });
  });
  it("keeps unverified health separate from a failed scrape or recovery", async () => {
    await monitor.add(device);
    await poll("down");
    available = false;
    for (let i = 0; i < 3; i++)
      expect(await poll("down", 0)).toMatchObject({
        status: "unknown",
        metrics: null,
        failedScrapes: 1,
      });
    available = true;
    expect(await poll("down", 0)).toMatchObject({
      status: "late",
      failedScrapes: 1,
    });
    await poll("down");
    await poll("down");
    expect((await poll("unknown")).status).toBe("unknown");
    expect((await poll("down")).status).toBe("offline");
    expect(events.map((e) => e.kind)).toEqual(["imported", "offline"]);
  });
});

describe("access control", () => {
  it("blocks anonymous inventory, telemetry, live streams and writes", async () => {
    const guest = request(app);
    for (const path of [
      "/api/devices",
      "/api/live",
      "/api/targets",
      "/metrics",
      prefix + "/history",
    ])
      await guest.get(path).expect(401);
    await guest.delete(prefix).expect(401);
    await guest
      .post(prefix + "/rename")
      .send({ name: "Anonymous" })
      .expect(401);
    await guest.post("/api/devices").send(config).expect(401);
    for (const path of ["connect", "disconnect"])
      await guest
        .post("/api/targets/" + path)
        .send({})
        .expect(401);
    await guest.get("/api/health").expect(200);
    await http
      .post("/api/devices")
      .set("Sec-Fetch-Site", "cross-site")
      .send(config)
      .expect(403);
  });
  it("uses an HttpOnly strict cookie, rejects reuse on logout and expires after 12 hours", async () => {
    const guest = request(app);
    const login = await guest.post("/api/login").send(account).expect(200);
    const cookie = login.headers["set-cookie"][0];
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    const session = cookie.split(";")[0];
    await guest
      .get("/api/session")
      .set("Cookie", session)
      .expect(200, { username: account.username });
    await guest.post("/api/logout").set("Cookie", session).send({}).expect(200);
    await guest.get("/api/devices").set("Cookie", session).expect(401);
    now += 12 * 60 * 60 * 1000;
    await http.get("/api/devices").expect(401);
  });
  it("rejects invalid credentials consistently and throttles repeated failures", async () => {
    const guest = request(app);
    for (let i = 0; i < 6; i++)
      await guest
        .post("/api/login")
        .send({ ...account, [i % 2 ? "username" : "password"]: "wrong" })
        .expect(401, { error: "Incorrect username or password." });
    await guest.post("/api/login").send(account).expect(429);
    now += 60001;
    await guest.post("/api/login").send(account).expect(200);
  });
});
describe("inventory and hardware", () => {
  it("renames an offline device in place without changing its history or settings", async () => {
    await pulse(true);
    await advance(7000);
    const original = (await http.get(prefix)).body;
    const after = await http
      .post(prefix + "/rename")
      .send({ name: "  Desk / A  ", source: "target", paused: false, cores: 1 })
      .expect(200);
    expect(after.body).toEqual({ ...original, name: "Desk / A" });
    expect(events.map((e) => e.kind)).toEqual(["offline"]);
    expect((await http.get(prefix)).body).toEqual(after.body);
    await http
      .post(prefix + "/rename")
      .send({ name: "desk / a" })
      .expect(200);
    await http
      .post("/api/devices")
      .send({ ...config, name: "Studio 01" })
      .expect(201);
  });
  it("validates names, rejects missing, hidden and conflicting devices and never writes a failed rename", async () => {
    for (const name of ["", "   ", "a".repeat(41), "bad\nname", null, {}, 3])
      await http
        .post(prefix + "/rename")
        .send({ name })
        .expect(400);
    await http
      .post(prefix + "/rename")
      .send({ name: " RENDER 02 " })
      .expect(409);
    await http
      .post(prefix + "/rename")
      .set("Sec-Fetch-Site", "cross-site")
      .send({ name: "Elsewhere" })
      .expect(403);
    for (const id of ["missing", "relay-07"])
      await http
        .post("/api/devices/" + id + "/rename")
        .send({ name: "Elsewhere" })
        .expect(404);
    expect(fleet.device("studio-01").name).toBe("Studio 01");
  });
  it("serializes competing renames and leaves the original in memory if saving fails", async () => {
    const results = await Promise.all(
      ["studio-01", "atlas-03"].map((id) =>
        http.post("/api/devices/" + id + "/rename").send({ name: "Desk 7" }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const old = fleet.device("render-02");
    vi.spyOn(fleet.store, "save").mockRejectedValueOnce(
      problem(503, "Save failed."),
    );
    await http
      .post("/api/devices/render-02/rename")
      .send({ name: "New name" })
      .expect(503);
    expect(fleet.device("render-02")).toEqual(old);
  });
  it("removes the simulator, stops its series and releases its name", async () => {
    await http.delete(prefix).expect(204);
    await advance(8000);
    await http.get(prefix).expect(404);
    await http.delete(prefix).expect(404);
    expect((await http.get("/metrics")).text).not.toContain("studio-01");
    expect(events.filter((e) => e.kind === "removed")).toHaveLength(1);
    await http
      .post("/api/devices")
      .send({ ...config, name: "Studio 01" })
      .expect(201);
  });
  it("allows rediscovery of a removed Prometheus demo device", async () => {
    await http.post("/api/import").send({ id: "relay-07" }).expect(200);
    await http.delete("/api/devices/relay-07").expect(204);
    expect((await http.get("/api/discovery")).body[0].id).toBe("relay-07");
    await http.post("/api/import").send({ id: "relay-07" }).expect(200);
  });
  it("keeps credentials, tokens and non-HTTP protocols out of saved links", () => {
    for (const url of [
      "file:///tmp/example",
      "https://u:p@metrics.test",
      "https://metrics.test?token=hidden",
      "https://metrics.test/#abc",
      "https://",
      null,
    ])
      expect(() => normalizeSource({ url })).toThrow();
    expect(() =>
      normalizeSource({ url: "http://local:9090", token: "test" }),
    ).toThrow(/HTTPS/);
    expect(
      normalizeSource({ url: " https://metrics.test/prefix/api/v1/targets/ " }),
    ).toEqual({ url: "https://metrics.test/prefix", token: "" });
  });
  it("restricts resolved destinations and limits LAN access to local monitoring ports", () => {
    const url = new URL("https://metrics.test");
    for (const ip of [
      "127.0.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "168.63.129.16",
      "224.0.0.1",
      "::1",
      "100.100.100.200",
    ])
      expect(() => checkDestination(url, ip, true)).toThrow();
    const local = new URL("http://metrics-test:9090");
    expect(() => checkDestination(local, "172.17.0.2", false)).toThrow();
    expect(() => checkDestination(local, "172.17.0.2", true)).not.toThrow();
    expect(() =>
      checkDestination(new URL("http://internal:5432"), "10.0.0.2", true),
    ).toThrow();
    expect(() => checkDestination(local, "8.8.8.8", true)).toThrow();
    expect(() => checkDestination(url, "8.8.8.8", false)).not.toThrow();
  });
  it("encrypts tokens with a fresh nonce and binds them to one server", () => {
    const key = randomBytes(32);
    const value = seal("https://one.test", "sample only", key);
    expect(value).not.toContain("sample only");
    expect(value).not.toBe(seal("https://one.test", "sample only", key));
    expect(unseal("https://one.test", value, key)).toBe("sample only");
    expect(() => unseal("https://other.test", value, key)).toThrow();
  });
  it("uses only configured Prometheus servers and keeps the external token private", async () => {
    const external = "https://metrics.example.test";
    const requestApi = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url, options) => {
        expect(String(url).startsWith(external)).toBe(
          options.headers.Authorization === "Bearer example-token",
        );
        const activeTargets = String(url).startsWith(external)
          ? [
              {
                labels: { job: "test", instance: 'lab"1' },
                health: "up",
                scrapeInterval: "15s",
                lastScrape: new Date().toISOString(),
              },
            ]
          : [];
        return Response.json({
          status: "success",
          data: { activeTargets, result: [] },
        });
      });
    try {
      const monitor = targetMonitor(
        fleet,
        "http://prometheus:9090",
        external,
        "example-token",
      );
      const app = request.agent(createApp(fleet, prom, monitor, auth));
      await app.post("/api/login").send(account).expect(200);
      const res = await app.get("/api/targets").expect(200);
      expect(res.text).not.toContain("example-token");
      const t = res.body.targets[0];
      expect(t).toMatchObject({
        server: "external",
        status: "online",
        step: 15,
      });
      await app
        .post("/api/targets/import")
        .send({ id: "fake", url: "http://invalid.invalid" })
        .expect(404);
      const imported = await app
        .post("/api/targets/import")
        .send({ id: t.id })
        .expect(200);
      expect(imported.body.metrics).toEqual({});
      expect(
        requestApi.mock.calls.every(
          ([url]) => !url.includes("invalid.invalid"),
        ),
      ).toBe(true);
      expect(decodeURIComponent(requestApi.mock.calls.at(-1)[0])).toContain(
        JSON.stringify('lab"1'),
      );
    } finally {
      requestApi.mockRestore();
    }
  });
  it("reports health and lists only selected devices", async () => {
    await http.get("/api/health").expect(200, { ok: true });
    const { body } = await http.get("/api/devices").expect(200);
    expect(body.devices).toHaveLength(6);
    expect(body.devices.filter((d) => d.status === "offline")).toHaveLength(1);
    expect(body.devices.find((d) => d.paused).metrics).toBeNull();
  });
  it("creates a device with the chosen capacities and correct absolute units", async () => {
    const { body } = await http.post("/api/devices").send(config).expect(201);
    expect(body).toMatchObject({
      ...config,
      source: "simulator",
      status: "online",
    });
    const m = body.metrics;
    expect(m.coresUsed).toBeCloseTo((8 * m.cpu) / 100);
    expect(m.ramUsed).toBeCloseTo((32 * m.ram) / 100);
    expect(m.gpuMs).toBe(m.gpu * 10);
    expect(m.vramUsed).toBeLessThanOrEqual(8);
    await http.get("/api/devices/" + body.id).expect(200, body);
  });
  it("keeps metrics in range across a full day of samples", () => {
    const d = fleet.device("studio-01");
    for (let i = 0; i < 86400; i += 2) {
      const m = readings({ ...d, lastSeen: now + i * 1000 });
      if (
        m.cpu < 0 ||
        m.cpu > 100 ||
        m.gpu < 0 ||
        m.gpu > 100 ||
        m.ram < 0 ||
        m.ram > 100 ||
        m.vramUsed < 0 ||
        m.vramUsed > d.vram
      )
        throw Error("Invalid sample at " + i);
    }
  });
  it.each([
    { name: " " },
    { name: "a".repeat(41) },
    { name: "two\nlines" },
    { cores: 0 },
    { cores: 1.5 },
    { vram: 257 },
    { ram: "32" },
    { type: "invalid" },
  ])("rejects invalid configuration %j", async (invalid) => {
    await http
      .post("/api/devices")
      .send({ ...config, ...invalid })
      .expect(400);
  });
  it("rejects duplicate names including concurrent requests", async () => {
    const responses = await Promise.all(
      [config.name, " TEST WORKSTATION "].map((name) =>
        http.post("/api/devices").send({ ...config, name }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it("rejects malformed input and non-JSON writes", async () => {
    await http.post("/api/devices").type("json").send("{").expect(400);
    await http.post("/api/devices").type("text").send("x").expect(415);
    await http
      .post(prefix + "/heartbeat")
      .send({ paused: "yes" })
      .expect(400);
  });
  it("returns 404 for untracked or unknown devices", async () => {
    for (const path of [
      "/api/devices/unknown",
      "/api/devices/orbit-08",
      "/api/devices/unknown/events",
      "/api/missing",
    ])
      await http.get(path).expect(404);
  });
});
describe("independent heartbeat detection", () => {
  it("detects a stopped sender without relying on a manual pause flag", async () => {
    now += 6000;
    await fleet.tick();
    expect((await http.get(prefix)).body).toMatchObject({
      status: "offline",
      paused: false,
    });
    await fleet.sendHeartbeats();
    expect((await http.get(prefix)).body.status).toBe("online");
  });
  it("updates each active timestamp every two seconds with the simulator running", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(now);
      fleet.clock = Date.now;
      fleet.start();
      await vi.advanceTimersByTimeAsync(1999);
      expect(fleet.device("studio-01").lastSeen).toBe(now);
      await vi.advanceTimersByTimeAsync(1);
      expect(fleet.device("studio-01").lastSeen).toBe(now + 2000);
    } finally {
      fleet.stop();
      vi.useRealTimers();
    }
  });
  it("marks late at 2s, offline at exactly 6s, then records one recovery", async () => {
    const t = now;
    await pulse(true);
    await advance(1999);
    expect((await http.get(prefix)).body.status).toBe("online");
    await advance(1);
    expect((await http.get(prefix)).body.status).toBe("late");
    await advance(3999);
    expect((await http.get(prefix)).body.metrics).not.toBeNull();
    await advance(1);
    expect((await http.get(prefix)).body).toMatchObject({
      lastSeen: t,
      status: "offline",
      metrics: null,
    });
    await advance(10000);
    expect((await http.get("/api/devices/render-02")).body.status).toBe(
      "online",
    );
    expect((await pulse(false)).body).toMatchObject({
      lastSeen: now,
      status: "online",
    });
    await pulse(false);
    expect(
      (await http.get(prefix + "/events")).body.map((e) => [e.kind, e.at]),
    ).toEqual([
      ["offline", t + 6000],
      ["recovered", t + 16000],
    ]);
  });
  it("avoids a false outage for an early resume", async () => {
    await pulse(true);
    await advance(5000);
    await pulse(false);
    await advance(3000);
    expect(events).toEqual([]);
  });
  it("does not miss a timeout when a resume arrives before the next tick", async () => {
    await pulse(true);
    now += 6001;
    await pulse(false);
    expect(events.map((e) => e.kind)).toEqual(["offline", "recovered"]);
  });
  it("preserves inventory and last heartbeat while stopping resource samples", async () => {
    await pulse(true);
    const { text } = await http.get("/metrics").expect(200);
    expect(text).toContain('dm_last_heartbeat_seconds{device_id="studio-01"}');
    expect(text).toContain('dm_device_info{device_id="orbit-08"}');
    expect(text).not.toContain('dm_cpu_percent{device_id="studio-01"}');
    expect(text).toContain('dm_cpu_percent{device_id="render-02"}');
  });
});
describe("Prometheus", () => {
  it("discovers advertised devices, imports once and hides previously imported devices", async () => {
    expect((await http.get("/api/discovery")).body.map((d) => d.id)).toEqual([
      "relay-07",
    ]);
    for (let i = 0; i < 2; i++)
      await http.post("/api/import").send({ id: "relay-07" }).expect(200);
    await http.get("/api/discovery").expect(200, []);
    expect(events.map((e) => e.kind)).toEqual(["imported"]);
  });
  it("rejects an absent or no longer advertised device", async () => {
    for (const id of ["orbit-08", "unknown", "studio-01"])
      await http.post("/api/import").send({ id }).expect(404);
  });
  it("restricts time windows and uses the selected device ID", async () => {
    await http.get(prefix + "/history?minutes=-1").expect(400);
    await http.get(prefix + "/history?minutes=60").expect(200);
    expect(prom.history).toHaveBeenCalledWith("studio-01", 60, now / 1000);
  });
  it("keeps heartbeats available during a metrics service failure", async () => {
    prom.discover.mockRejectedValue(problem(503, "Unavailable"));
    await http.get("/api/discovery").expect(503);
    await advance(9000);
    expect((await http.get(prefix)).body.status).toBe("online");
  });
  it("maps unavailable Prometheus to a clear error", async () => {
    await expect(
      prometheus("http://127.0.0.1:1").discover(),
    ).rejects.toMatchObject({ status: 503 });
  });
});
