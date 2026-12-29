import { useEffect, useRef, useState, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  Plus,
  Search,
  Monitor,
  Laptop,
  Server,
  HardDrive,
  Pause,
  Play,
  X,
  RefreshCw,
  Activity,
  Rotate3D,
  Download,
  ChevronDown,
  Info,
  PencilLine,
  Trash2,
  LogOut,
} from "lucide-react";
import { api, useLive, lock, type Device } from "./api";
import { Telemetry } from "./Telemetry";
import { StateText, TiltViewer } from "./Motion";
import { dissolve } from "./dissolve";
import { AddDevice } from "./AddDevice";
import { RemoveDialog, RenameDialog, ThemeSwitch } from "./DeviceControls";
import Events from "./Events";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import "./appearance.css";
import "./motion.css";
import { Access } from "./Login";
const Machine = lazy(() => import("./Machine"));
const icons = {
  Workstation: Monitor,
  Laptop: Laptop,
  Server: Server,
  "Mini PC": HardDrive,
};
const modelNumber = {
  Workstation: "WS–01",
  Server: "SR–02",
  Laptop: "LT–03",
  "Mini PC": "MC–04",
};
const labels = {
  online: "Online",
  late: "Signal late",
  offline: "Offline",
  unknown: "Unknown",
};
type Filter = "All" | "Online" | "Offline";
function Status({ status }: { status: keyof typeof labels }) {
  return (
    <span className={"status " + status}>
      <i key={status} />
      <StateText text={labels[status]} />
    </span>
  );
}
function clock(t: number) {
  return new Date(t).toLocaleTimeString("en-GB", { hour12: false });
}
function ago(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return sec < 2
    ? "Just now"
    : sec < 60
      ? sec + "s ago"
      : sec < 3600
        ? Math.floor(sec / 60) + "m ago"
        : sec < 86400
          ? Math.floor(sec / 3600) + "h ago"
          : Math.floor(sec / 86400) + "d ago";
}
function App({ onReady }: { onReady?: () => void }) {
  const { live, devices, now } = useLive();
  const [selected, select] = useState(() => {
    try {
      return sessionStorage.getItem("dm-selected") ?? "";
    } catch {
      return "";
    }
  });
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const [adding, add] = useState<false | "create" | "live">(false);
  const [removing, remove] = useState<Device | null>(null);
  const [renaming, rename] = useState<Device | null>(null);
  const [renamed, markRenamed] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, notify] = useState("");
  const [info, showInfo] = useState(false);
  const [mobile, expand] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const stopDust = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopDust.current?.(), []);
  function clearSearch() {
    stopDust.current?.();
    if (input.current && dust.current)
      stopDust.current = dissolve(input.current, dust.current);
    setSearch("");
    input.current?.focus({ preventScroll: true });
  }
  const list = useRef<HTMLDivElement>(null);
  const d = devices.find((device) => device.id === selected) ?? devices[0];
  const connected = live === "live";
  useEffect(() => {
    if (connected && !d) onReady?.();
  }, [connected, !!d, onReady]);
  const online = devices.filter((item) => item.status === "online").length;
  const counts = {
    All: devices.length,
    Online: online,
    Offline: devices.filter((item) => item.status === "offline").length,
  };
  const shown = devices.filter(
    (item) =>
      (filter === "All" ||
        (connected && filter.toLowerCase() === item.status)) &&
      (item.name + " " + item.type)
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (renaming) return;
      if (
        e.key === "/" &&
        !adding &&
        !removing &&
        document.activeElement !== input.current
      ) {
        e.preventDefault();
        expand(true);
        requestAnimationFrame(() => input.current?.focus());
      }
      if (e.key === "Escape") {
        showInfo(false);
        expand(false);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [adding, removing, renaming]);
  useEffect(() => {
    if (!renamed) return;
    const timer = window.setTimeout(() => markRenamed(""), 850);
    return () => clearTimeout(timer);
  }, [renamed]);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => notify(""), 4000);
    return () => clearTimeout(timer);
  }, [feedback]);
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>("[aria-current=true]");
    if (
      el &&
      list.current &&
      list.current.scrollHeight > list.current.clientHeight
    )
      list.current.scrollTop = el.offsetTop - 40;
  }, [d?.id]);
  function choose(id: string) {
    try {
      sessionStorage.setItem("dm-selected", id);
    } catch {}
    select(id);
    showInfo(false);
    expand(false);
  }
  async function heartbeat() {
    setBusy(true);
    try {
      await api("devices/" + d.id + "/heartbeat", { paused: !d.paused });
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const status = connected ? d?.status : "unknown";
  return (
    <>
      <header>
        <div className="frame line">
          <div className="brand">
            <img src="/mark.svg" alt="" />
            <h1>Device Monitor</h1>
          </div>
          <div className="tools">
            <span className={"connection " + live}>
              <i key={live} />
              <StateText
                text={
                  connected
                    ? "Live"
                    : live === "connecting"
                      ? "Connecting"
                      : "Reconnecting"
                }
              />
            </span>
            <span className="clock mono">{now ? clock(now) : "--:--:--"}</span>
            <ThemeSwitch />
            <button
              className="square appearance"
              title="Log out"
              aria-label="Log out"
              onClick={async () => {
                try {
                  await api("logout", {});
                  lock();
                } catch {
                  notify("Could not log out. Check the connection and retry.");
                }
              }}
            >
              <LogOut />
            </button>
            <button className="primary" onClick={() => add("create")}>
              <Plus size={18} />
              Add device
            </button>
          </div>
        </div>
      </header>
      {!connected && (
        <div role="status" className="notice">
          {live === "connecting"
            ? "Connecting to the dashboard…"
            : "Live connection lost. Device status is unconfirmed. Reconnecting…"}
        </div>
      )}
      <main className="frame">
        <aside className={mobile ? "expanded" : ""}>
          <div className="asideTitle line">
            <h2>
              Devices <span className="count">{devices.length}</span>
            </h2>
            <div className="totals">
              {connected && (
                <>
                  <i />
                  <StateText text={online + " online"} />
                </>
              )}
            </div>
          </div>
          <button
            className="mobileChoose"
            aria-expanded={mobile}
            onClick={() => expand(!mobile)}
          >
            <Monitor />
            {d?.name ?? "Devices"}
            <span>{devices.length} devices</span>
            <ChevronDown />
          </button>
          <div className="inventory">
            <div className="search">
              <Search />
              <div className="searchText">
                <input
                  ref={input}
                  aria-label="Search devices"
                  placeholder="Search devices"
                  value={search}
                  onChange={(e) => {
                    stopDust.current?.();
                    setSearch(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Escape" &&
                      search &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.stopPropagation();
                      clearSearch();
                    }
                  }}
                />
                <canvas ref={dust} aria-hidden="true" hidden />
              </div>
              {search ? (
                <button
                  aria-label="Clear search"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={clearSearch}
                >
                  <X />
                </button>
              ) : (
                <kbd>/</kbd>
              )}
            </div>
            <div className="filters">
              {(["All", "Online", "Offline"] as const).map((key) => (
                <button
                  key={key}
                  aria-pressed={filter === key}
                  disabled={!connected && key !== "All"}
                  onClick={() => setFilter(key)}
                >
                  {key}{" "}
                  <span>{key === "All" || connected ? counts[key] : "–"}</span>
                </button>
              ))}
            </div>
            <div className="deviceList" ref={list}>
              {shown.map((item) => {
                const Icon = icons[item.type];
                return (
                  <button
                    key={item.id}
                    className="deviceRow"
                    aria-current={d?.id === item.id}
                    onClick={() => choose(item.id)}
                  >
                    <span className="deviceIcon">
                      <Icon />
                    </span>
                    <span
                      className={
                        renamed === item.id
                          ? "deviceName renamed"
                          : "deviceName"
                      }
                    >
                      {item.name}
                      <small>{item.type}</small>
                    </span>
                    <Status status={connected ? item.status : "unknown"} />
                  </button>
                );
              })}
              {!shown.length && devices.length > 0 && (
                <div className="empty">
                  No matching devices
                  <button
                    onClick={() => {
                      clearSearch();
                      setFilter("All");
                    }}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="source">
            <button className="secondary" onClick={() => add("live")}>
              <Download />
              Import from Prometheus
            </button>
          </div>
        </aside>
        {d && (
          <div className="detail">
            <TiltViewer status={status}>
              <div className="grid" aria-hidden="true" />
              <span className="modelTag">{modelNumber[d.type]}</span>
              <div className="deviceHeading">
                <div className="title">
                  <h2 className={renamed === d.id ? "renamed" : undefined}>
                    {d.name}
                  </h2>
                  <Status status={status} />
                </div>
                <div className="metadata">
                  {d.type}
                  <em />{" "}
                  {d.source === "simulator"
                    ? "Simulator"
                    : d.source === "target"
                      ? "Prometheus · Live target"
                      : "Prometheus · Demo"}{" "}
                  <button
                    aria-label="Device details"
                    aria-expanded={info}
                    onClick={() => showInfo(!info)}
                  >
                    <Info />
                  </button>
                  <em />
                  <button
                    className="renameButton"
                    aria-label="Rename device"
                    title="Rename device"
                    aria-haspopup="dialog"
                    disabled={!connected || busy}
                    onClick={() => {
                      showInfo(false);
                      rename(d);
                    }}
                  >
                    <PencilLine /> <span>Rename</span>
                  </button>
                </div>
              </div>
              <button
                className="square removeButton"
                aria-label="Remove device"
                title="Remove device"
                disabled={busy || !connected}
                onClick={() => remove(d)}
              >
                <Trash2 />
              </button>
              {d.source !== "target" && (
                <button
                  className={
                    "secondary pulseControl " + (d.paused ? "resume" : "")
                  }
                  onClick={heartbeat}
                  disabled={busy || !connected}
                >
                  {d.paused ? <Play /> : <Pause />}
                  {d.paused ? "Resume" : "Pause"} heartbeat
                </button>
              )}
              <div className="loading shimmer" key={d.id} aria-hidden="true" />
              <Suspense fallback={null}>
                <Machine
                  device={d}
                  connected={connected}
                  onReady={onReady}
                  obscured={!!renaming}
                />
              </Suspense>
              {info && (
                <div className="popover">
                  <div className="line">
                    <strong>Device details</strong>
                    <button
                      aria-label="Close details"
                      onClick={() => showInfo(false)}
                    >
                      <X />
                    </button>
                  </div>
                  {d.source === "target" ? (
                    <>
                      <p>
                        {d.server} · {d.job}
                      </p>
                      <code>{d.instance}</code>
                      <p>
                        Prometheus scrapes this target every {d.step}s. The
                        first failure shows Signal late. Three consecutive
                        failures mark it Offline. One success restores Online.
                        Unknown means scrape health could not be verified.
                      </p>
                      <small>
                        Missing exporter metrics appear as unavailable.
                      </small>
                    </>
                  ) : (
                    <>
                      <p>
                        {d.cores} CPU cores · {d.vram} GiB VRAM · {d.ram} GiB
                        RAM
                      </p>
                      <small>Device ID</small>
                      <code>{d.id}</code>
                      <p>
                        Last heartbeat · {new Date(d.lastSeen).toLocaleString()}
                      </p>
                      <small>Three missed heartbeats trigger an outage.</small>
                    </>
                  )}
                </div>
              )}
              <div className="stageFoot">
                <div className="lastSeen">
                  <svg viewBox="0 0 70 26" aria-hidden="true">
                    <path
                      d={
                        status === "online" && !d.paused
                          ? "M0 14H14L19 10L23 14H28L32 2L38 24L42 9L46 14H70"
                          : "M0 14H70"
                      }
                    />
                  </svg>
                  <div>
                    <b>
                      <StateText
                        text={
                          !connected
                            ? "Signal unconfirmed"
                            : d.source === "target"
                              ? status === "late"
                                ? `Scrapes missed · ${d.failedScrapes}/3`
                                : "Last good scrape"
                              : d.paused && status !== "offline"
                                ? "Heartbeat paused"
                                : "Last heartbeat"
                        }
                      />
                    </b>
                    <span>
                      {d.source === "target" && status === "late"
                        ? d.metrics && Object.keys(d.metrics).length
                          ? "Last known values"
                          : "No current readings"
                        : !connected || !d.lastSeen
                          ? "—"
                          : ago(now - d.lastSeen)}
                      {d.source !== "target" && status === "late"
                        ? " · Last known values"
                        : ""}
                    </span>
                  </div>
                </div>
                <div className="rotateHint">
                  <Rotate3D />
                  Drag to rotate
                </div>
              </div>
            </TiltViewer>
            <Telemetry device={d} connected={connected} />
            <Events device={d} key={d.id} />
          </div>
        )}
        {!d && connected && (
          <div className="loadingPanel emptyFleet">
            <Monitor size={42} />
            <h2>No devices yet</h2>
            <span>Add a simulator or import a device from Prometheus.</span>
            <button className="primary" onClick={() => add("create")}>
              <Plus size={16} />
              Add your first device
            </button>
          </div>
        )}
        {!d && !connected && (
          <div className="loadingPanel shimmer">
            <Activity />
            <span>
              {live === "connecting"
                ? "Connecting…"
                : "Waiting for device data"}
            </span>
            <button className="secondary" onClick={() => location.reload()}>
              <RefreshCw />
              Retry
            </button>
          </div>
        )}
      </main>
      {renaming && (
        <RenameDialog
          device={renaming}
          model={modelNumber[renaming.type]}
          closed={(saved) => {
            if (saved) {
              markRenamed(renaming.id);
              if (
                search &&
                !(saved.name + " " + saved.type)
                  .toLowerCase()
                  .includes(search.trim().toLowerCase())
              )
                setSearch("");
              notify("Device renamed to " + saved.name);
            }
            rename(null);
          }}
        />
      )}
      {removing && (
        <RemoveDialog
          device={removing}
          closed={() => remove(null)}
          removed={() => {
            const next = shown.find((item) => item.id !== removing.id);
            if (!next) {
              setFilter("All");
              setSearch("");
            }
            choose(next?.id ?? "");
            notify(removing.name + " removed");
            remove(null);
          }}
        />
      )}
      {adding && (
        <AddDevice
          initial={adding}
          close={() => add(false)}
          added={(item) => {
            add(false);
            setSearch("");
            setFilter("All");
            choose(item.id);
            notify(item.name + " added");
          }}
        />
      )}
      {feedback && (
        <div role="status" className="toast">
          {feedback}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <Access>{(ready) => <App onReady={ready} />}</Access>,
);
