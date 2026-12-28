import { createApp } from "./app.js";
import { Fleet } from "./fleet.js";
import { connect } from "./store.js";
import { prometheus } from "./prometheus.js";
import { targetMonitor } from "./targets.js";
import { createServer } from "node:http";
import { expose } from "./prometheus.js";
import { spawn } from "node:child_process";

const standalone = process.env.EMBEDDED_PROMETHEUS === "true";
const host = process.env.HOST ?? "127.0.0.1";
const store = await connect(process.env.DATABASE_URL);
const fleet = new Fleet(store, await store.load());
await fleet.tick();
fleet.start();
const url = process.env.PROMETHEUS_URL ?? "http://127.0.0.1:9090";
const targets = targetMonitor(
  fleet,
  url,
  process.env.EXTERNAL_PROMETHEUS_URL,
  process.env.EXTERNAL_PROMETHEUS_TOKEN,
  await store.sources(),
);
targets.start();
const app = createApp(fleet, prometheus(url), targets);
const port = Number(process.env.PORT ?? 3000);
// Separate, unpublished listener on the Compose network for Prometheus only.
const metrics = createServer((req, res) => {
  if (req.url !== "/metrics" || req.method !== "GET") {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" });
  res.end(expose(fleet.devices));
}).listen(
  Number(process.env.METRICS_PORT ?? 3001),
  standalone ? "127.0.0.1" : host,
);
// Pass only runtime limits to the child. Database and login secrets stay in Node.
const collector = standalone
  ? spawn(
      "/usr/local/bin/prometheus",
      [
        "--config.file=/app/server/standalone.yml",
        "--web.listen-address=127.0.0.1:9090",
        "--storage.tsdb.path=/tmp/prometheus",
        "--storage.tsdb.retention.time=2h",
        "--storage.tsdb.retention.size=80MB",
        "--query.max-concurrency=3",
        "--log.level=warn",
      ],
      { stdio: "inherit", env: { GOMAXPROCS: "1", GOMEMLIMIT: "72MiB" } },
    )
  : null;
const server = app.listen(port, host, () =>
  console.log("Device Monitor listening on port " + port),
);
let stopping = false;
function failed() {
  if (stopping) return;
  console.error("Embedded Prometheus stopped unexpectedly.");
  process.exitCode = 1;
  void stop();
}
collector?.once("error", failed);
collector?.once("exit", failed);
async function stop() {
  if (stopping) return;
  stopping = true;
  collector?.kill("SIGTERM");
  metrics.close();
  fleet.stop();
  await targets.stop();
  server.close();
  server.closeAllConnections();
  await fleet.queue;
  await store.close();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
