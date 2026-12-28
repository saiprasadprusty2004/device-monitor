import { useState } from "react";
import {
  Cpu,
  MemoryStick,
  Gpu,
  ChartNoAxesCombined,
  LayoutGrid,
} from "lucide-react";
import { useResource, type Device, type History, type Sample } from "./api";
const types = ["cpu", "gpu", "ram"] as const;
const icons = { cpu: Cpu, gpu: Gpu, ram: MemoryStick };
const fmt = (v: number) => v.toFixed(1);
const time = (t: number) =>
  new Date(t * 1000).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

function Graph({
  step = 2,
  samples,
  start,
  end,
  label,
}: {
  step?: number;
  samples: Sample[];
  start: number;
  end: number;
  label: string;
}) {
  const [hover, setHover] = useState<number>();
  const x = (t: number) => (1000 * (t - start)) / (end - start);
  const y = (v: number) => 120 - 1.15 * v;
  let line = "";
  for (let i = 0; i < samples.length; i++) {
    const [t, v] = samples[i];
    line +=
      (i === 0 || t - samples[i - 1][0] > step * 1.75 ? "M" : "L") +
      x(t).toFixed(1) +
      " " +
      y(v).toFixed(1);
  }
  const point =
    hover === undefined
      ? null
      : samples.reduce<Sample | null>(
          (a, b) =>
            !a || Math.abs(x(b[0]) - hover) < Math.abs(x(a[0]) - hover) ? b : a,
          null,
        );
  return (
    <div
      className="graph"
      onPointerLeave={() => setHover(undefined)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        setHover(((e.clientX - box.left) * 1000) / box.width);
      }}
    >
      <svg
        role="img"
        aria-label={
          label + " usage, 0 to 100 percent, " + samples.length + " samples"
        }
        viewBox="0 0 1000 124"
        preserveAspectRatio="none"
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <path
            key={v}
            d={"M0 " + y(v) + "h1000"}
            stroke="#dedfdb"
            strokeDasharray="3 5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <path
          d={line}
          fill="none"
          stroke="var(--series)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {samples.length > 0 && (
          <path
            d={
              "M" + x(samples.at(-1)![0]) + " " + y(samples.at(-1)![1]) + "h.01"
            }
            stroke="var(--series)"
            strokeLinecap="round"
            strokeWidth="5"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {!samples.length && (
        <span className="emptyGraph">No samples in this window</span>
      )}
      {point && hover !== undefined && Math.abs(x(point[0]) - hover) < 40 && (
        <>
          <i style={{ left: x(point[0]) / 10 + "%" }} />
          <output
            style={{ left: Math.max(25, Math.min(75, x(point[0]) / 10)) + "%" }}
          >
            {time(point[0])} · {point[1]}%
          </output>
        </>
      )}
      <div className="line mono">
        <span>{time(start)}</span>
        <span>{time(end)}</span>
      </div>
    </div>
  );
}

export function Telemetry({
  device: d,
  connected,
}: {
  device: Device;
  connected: boolean;
}) {
  const [graph, toggle] = useState(false);
  const [windowSize, setWindowSize] = useState(15);
  const history = useResource<History>(
    graph ? "devices/" + d.id + "/history?minutes=" + windowSize : "",
    2000,
  );
  const m = connected ? d.metrics : null;
  const absolute = m
    ? {
        cpu:
          m.coresUsed == null ? null : (
            <>
              {m.coresUsed.toFixed(2)} / {d.cores} cores
            </>
          ),
        gpu: m.gpuMs == null ? null : <>{m.gpuMs} ms/s busy</>,
        ram:
          m.ramUsed == null ? null : (
            <>
              {fmt(m.ramUsed)} / {d.ram} GiB
            </>
          ),
      }
    : null;
  return (
    <section className="telemetry" aria-labelledby="telemetry">
      <div className="line toolbar">
        <h2 id="telemetry">Resource usage</h2>
        <div className="tools">
          {graph && (
            <select
              className="range"
              aria-label="Graph time window"
              value={windowSize}
              onChange={(e) => setWindowSize(Number(e.target.value))}
            >
              {[1, 5, 15, 60].map((n) => (
                <option key={n} value={n}>
                  {n === 60 ? "1 hr" : n + " min"}
                </option>
              ))}
            </select>
          )}
          <div className="switch">
            <button aria-pressed={!graph} onClick={() => toggle(false)}>
              <LayoutGrid />
              Values
            </button>
            <button aria-pressed={graph} onClick={() => toggle(true)}>
              <ChartNoAxesCombined />
              Graphs
            </button>
          </div>
        </div>
      </div>
      {graph && history.error && <p role="alert">{history.error}</p>}
      {graph && history.data && (
        <div className="chartKey">
          Usage 0–100% <span> · </span>{" "}
          {history.data.data.cpu.length > 0
            ? "Gaps indicate missing samples"
            : "Waiting for samples"}
        </div>
      )}
      <div className="cards">
        {types.map((key) => {
          const Icon = icons[key];
          const value = m?.[key];
          const segments = Math.round((value ?? 0) * 0.36);
          return (
            <article className={"reading " + key} key={key}>
              <div className="line">
                <h3>
                  <Icon />
                  {key.toUpperCase()}
                </h3>
                <span className="engraved">
                  {key === "cpu"
                    ? d.cores && d.cores + "C"
                    : key === "gpu"
                      ? d.vram && d.vram + " GiB VRAM"
                      : d.ram && d.ram + " GiB"}
                </span>
              </div>
              <div className="number">
                {value ?? "—"}
                <span>%</span>
              </div>
              <div className="units">
                {absolute?.[key] ?? "Unavailable"}
                {key === "gpu" && m?.vramUsed != null && (
                  <span> · {fmt(m.vramUsed)} GiB VRAM</span>
                )}
              </div>
              {graph ? (
                <div className="chartSlot">
                  {history.data ? (
                    <Graph
                      label={key}
                      {...history.data}
                      samples={history.data.data[key]}
                    />
                  ) : (
                    <div className="emptyGraph">
                      {history.error ? "No history" : "Loading samples…"}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="meter"
                  role="img"
                  aria-label={
                    key +
                    " " +
                    (value === undefined ? "unavailable" : value + "%")
                  }
                >
                  {Array.from({ length: 36 }, (_, i) => (
                    <i
                      key={i}
                      style={{
                        transitionDelay: Math.abs(i - segments) * 5 + "ms",
                      }}
                      className={i < segments ? "active" : ""}
                    />
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
