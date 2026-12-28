import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";

export const PERIOD = 2000,
  TIMEOUT = 6000;
export const profiles = [
  ["studio-01", "Studio 01", "Workstation", 16, 12, 32],
  ["render-02", "Render 02", "Server", 32, 24, 64],
  ["atlas-03", "Atlas 03", "Laptop", 8, 6, 16],
  ["edge-04", "Edge 04", "Mini PC", 4, 4, 8],
  ["studio-05", "Studio 05", "Workstation", 12, 8, 32],
  ["vault-06", "Vault 06", "Server", 16, 16, 64],
  ["relay-07", "Relay 07", "Mini PC", 8, 4, 16],
  ["orbit-08", "Orbit 08", "Workstation", 24, 16, 64],
  ["render-09", "Render 09", "Server", 32, 24, 128],
];
export function seeds(now) {
  return profiles.map(([id, name, type, cores, vram, ram], i) => ({
    id,
    name,
    type,
    cores,
    vram,
    ram,
    source: i < 6 ? "simulator" : "prometheus",
    visible: i < 6,
    paused: i === 3,
    lastSeen: i === 3 ? now - 780000 : now,
    offline: i === 3,
  }));
}
export function problem(status, message) {
  return Object.assign(new Error(message), { status });
}
function validateName(name) {
  if (
    typeof name !== "string" ||
    !name.trim() ||
    name.trim().length > 40 ||
    /[\x00-\x1F]/.test(name)
  )
    throw problem(400, "Enter a device name up to 40 characters.");
  return name.trim();
}
export function validate(data) {
  const { type, cores, vram, ram } = data ?? {};
  const name = validateName(data?.name);
  if (!["Workstation", "Server", "Mini PC", "Laptop"].includes(type))
    throw problem(400, "Choose a device type.");
  for (const [value, limit, field] of [
    [cores, 256, "CPU cores"],
    [vram, 256, "VRAM"],
    [ram, 2048, "RAM"],
  ]) {
    if (!Number.isInteger(value) || value < 1 || value > limit)
      throw problem(
        400,
        field + " must be an integer between 1 and " + limit + ".",
      );
  }
  return { name, type, cores, vram, ram };
}
export function readings(d) {
  const phase = [...d.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 0);
  const t = d.lastSeen / 1000 + phase;
  const wave = (base, amount, speed) =>
    Math.round(
      base +
        amount *
          (0.54 * Math.sin(t / speed) +
            0.26 * Math.cos(t / (speed * 0.29)) +
            0.2 * Math.sin(t / 1.1)),
    );
  const cpu = wave(42, 30, 11),
    gpu = wave(58, 33, 16),
    ram = wave(47, 14, 24),
    vram = wave(46, 22, 18);
  const used = (n, percent) => Number(((n * percent) / 100).toFixed(2));
  return {
    cpu,
    gpu,
    ram,
    coresUsed: used(d.cores, cpu),
    gpuMs: gpu * 10,
    ramUsed: used(d.ram, ram),
    vramUsed: used(d.vram, vram),
  };
}
export function view(d, now) {
  if (d.source === "target") {
    const { visible, offline, ...device } = d;
    return device;
  }
  const status = d.offline
    ? "offline"
    : now - d.lastSeen >= PERIOD
      ? "late"
      : "online";
  const { offline, visible, ...device } = d;
  return { ...device, status, metrics: offline ? null : readings(d) };
}

// One writer serializes simulator ticks and API updates, including the history commit.
export class Fleet extends EventEmitter {
  constructor(store, devices, clock = Date.now) {
    super();
    this.store = store;
    this.clock = clock;
    this.devices = new Map(devices.map((d) => [d.id, d]));
    this.queue = Promise.resolve();
  }
  write(job) {
    const result = this.queue.then(job);
    this.queue = result.catch(() => {});
    return result;
  }
  start() {
    const report = (error) =>
      console.error("Heartbeat update failed:", error.message);
    this.sender = setInterval(
      () => this.sendHeartbeats().catch(report),
      PERIOD,
    );
    this.timer = setInterval(() => this.tick().catch(report), 500);
  }
  stop() {
    clearInterval(this.timer);
    clearInterval(this.sender);
  }
  device(id) {
    const d = this.devices.get(id);
    if (!d?.visible) throw problem(404, "Device not found.");
    return d;
  }
  snapshot() {
    const now = this.clock();
    return {
      now,
      devices: [...this.devices.values()]
        .filter((d) => d.visible)
        .map((d) => view(d, now)),
    };
  }
  async save(d, event, at) {
    await this.store.save(d, event, at);
    this.devices.set(d.id, d);
    this.emit("update");
    return view(d, this.clock());
  }
  checkName(name, exceptId) {
    for (const d of this.devices.values()) {
      if (d.id !== exceptId && d.name.toLowerCase() === name.toLowerCase())
        throw problem(409, "A device with this name already exists.");
    }
  }
  rename(id, value) {
    return this.write(() => {
      const device = this.device(id);
      const name = validateName(value);
      if (name === device.name) return view(device, this.clock());
      this.checkName(name, id);
      return this.save({ ...device, name }, null, this.clock());
    });
  }
  create(data) {
    return this.write(() => {
      const config = validate(data);
      this.checkName(config.name);
      const now = this.clock();
      return this.save(
        {
          ...config,
          id: randomUUID(),
          lastSeen: now,
          source: "simulator",
          visible: true,
          paused: false,
          offline: false,
        },
        "created",
        now,
      );
    });
  }
  remove(id) {
    return this.write(async () => {
      const d = this.device(id);
      const imported = d.source === "prometheus";
      // Keep imported exporters discoverable. Archived simulators no longer emit samples.
      const updated = imported
        ? { ...d, visible: false }
        : { ...d, visible: false, archived: true };
      await this.store.save(updated, "removed", this.clock());
      if (imported) this.devices.set(id, updated);
      else this.devices.delete(id);
      this.emit("update");
    });
  }
  async import(id, discover) {
    const candidate = this.devices.get(id);
    if (!candidate || candidate.source !== "prometheus")
      throw problem(404, "Unknown Prometheus device.");
    if (candidate.visible) return view(candidate, this.clock());
    // Network requests must not hold up the heartbeat detector.
    const available = await discover();
    return this.write(() => {
      const d = this.devices.get(id);
      if (d.visible) return view(d, this.clock());
      if (!available.has(id))
        throw problem(404, "Device no longer advertised by Prometheus.");
      return this.save({ ...d, visible: true }, "imported", this.clock());
    });
  }
  async expire(d, now) {
    if (d.offline || now - d.lastSeen < TIMEOUT) return d;
    const next = { ...d, offline: true };
    await this.save(next, "offline", d.lastSeen + TIMEOUT);
    return next;
  }
  heartbeat(id, paused) {
    return this.write(async () => {
      if (typeof paused !== "boolean")
        throw problem(400, "paused must be a boolean.");
      const now = this.clock();
      const device = this.device(id);
      if (device.source === "target")
        throw problem(
          409,
          "Prometheus controls scrape health for live targets.",
        );
      const d = await this.expire(device, now);
      if (paused === d.paused) return view(d, now);
      return paused
        ? this.save({ ...d, paused: true }, null, now)
        : this.save(
            { ...d, paused: false, lastSeen: now, offline: false },
            d.offline ? "recovered" : null,
            now,
          );
    });
  }
  sendHeartbeats() {
    return this.write(async () => {
      const now = this.clock();
      for (const d of this.devices.values()) {
        if (d.paused || d.source === "target") continue;
        if (d.offline)
          await this.save(
            { ...d, offline: false, lastSeen: now },
            "recovered",
            now,
          );
        else d.lastSeen = now;
      }
    });
  }
  tick() {
    // Offline detection depends only on signal age, even if the sender fails unexpectedly.
    return this.write(async () => {
      const now = this.clock();
      for (const d of this.devices.values())
        if (d.source !== "target") await this.expire(d, now);
      this.emit("update");
    });
  }
}
