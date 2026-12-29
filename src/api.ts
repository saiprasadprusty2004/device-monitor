import { useEffect, useState } from "react";
export type Readings = {
  cpu: number;
  gpu: number;
  ram: number;
  coresUsed: number;
  gpuMs: number;
  ramUsed: number;
  vramUsed: number;
};
export type Device = {
  id: string;
  name: string;
  type: "Workstation" | "Laptop" | "Server" | "Mini PC";
  source: "simulator" | "prometheus" | "target";
  server?: string;
  job?: string;
  instance?: string;
  step?: number;
  failedScrapes?: number;
  cores: number | null;
  vram: number | null;
  ram: number | null;
  lastSeen: number;
  paused: boolean;
  status: "online" | "late" | "offline" | "unknown";
  metrics: Partial<Readings> | null;
};
export type Snapshot = { now: number; devices: Device[] };
export type Sample = [number, number];
export type History = {
  step?: number;
  start: number;
  end: number;
  data: Record<"cpu" | "gpu" | "ram", Sample[]>;
};
export type LogEntry = {
  kind: "created" | "imported" | "offline" | "recovered" | "removed";
  at: number;
};
export function lock() {
  window.dispatchEvent(new Event("dm-lock"));
}
export async function removeDevice(id: string) {
  const response = await fetch("/api/devices/" + encodeURIComponent(id), {
    method: "DELETE",
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 401) lock();
  if (!response.ok)
    throw Error(
      (await response.json()).error || "Could not remove the device.",
    );
}
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch("/api/" + path, {
    signal: signal ?? AbortSignal.timeout(8000),
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data = await res.json();
  if (res.status === 401 && path !== "login") lock();
  if (!res.ok) throw Error(data.error || "Request failed.");
  return data;
}
export function useLive() {
  const [snapshot, set] = useState<Snapshot>({ devices: [], now: 0 });
  const [live, setLive] = useState<"connecting" | "live" | "disconnected">(
    "connecting",
  );
  useEffect(() => {
    let source: EventSource | undefined;
    let watchdog: number;
    function stop() {
      window.clearTimeout(watchdog);
      source?.close();
      source = undefined;
    }
    function lost() {
      stop();
      setLive("disconnected");
      if (navigator.onLine) watchdog = window.setTimeout(connect, 1500);
    }
    function connect() {
      stop();
      if (!navigator.onLine) {
        lost();
        return;
      }
      const channel = (source = new EventSource("/api/live"));
      channel.addEventListener("expired", () => {
        if (channel === source) {
          stop();
          lock();
        }
      });
      watchdog = window.setTimeout(lost, 5000);
      channel.onmessage = (e) => {
        if (channel !== source) return;
        window.clearTimeout(watchdog);
        watchdog = window.setTimeout(lost, 5000);
        set(JSON.parse(e.data));
        setLive("live");
      };
      channel.onerror = () => {
        if (channel === source) {
          lost();
          if (navigator.onLine) void api("session").catch(() => {});
        }
      };
    }
    window.addEventListener("offline", lost);
    window.addEventListener("online", connect);
    connect();
    return () => {
      stop();
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", connect);
    };
  }, []);
  return { ...snapshot, live };
}
export function useResource<T>(path: string, refresh = 0, version = "") {
  const [value, set] = useState<{ path: string; data?: T; error?: string }>({
    path: "",
  });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer: number;
    async function run() {
      try {
        const data = await api<T>(
          path,
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
        );
        if (!controller.signal.aborted) set({ path, data });
      } catch (e) {
        if (!controller.signal.aborted)
          set({ path, error: (e as Error).message });
      }
      if (refresh && !controller.signal.aborted)
        timer = window.setTimeout(run, refresh);
    }
    run();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, refresh, version]);
  return value.path === path ? value : { path };
}
