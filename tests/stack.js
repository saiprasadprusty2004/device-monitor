import { GenericContainer, Network, Wait } from "testcontainers";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { passwordHash } from "../server/auth.js";

// Dedicated network, dynamic ports and fresh storage. Does not touch the demo stack.
export async function startStack(standalone = false) {
  const credentials = {
    username: "test-" + randomBytes(6).toString("hex"),
    password: randomBytes(18).toString("hex"),
  };
  const network = await new Network().start();
  let db, app, prom, exporter;
  const stop = async () => {
    await Promise.allSettled([
      app?.stop(),
      prom?.stop(),
      db?.stop(),
      exporter?.stop(),
    ]);
    await network.stop();
  };
  try {
    db = await new GenericContainer("postgres:17-alpine")
      .withNetwork(network)
      .withNetworkAliases("db")
      .withEnvironment({
        POSTGRES_PASSWORD: "test",
        POSTGRES_USER: "monitor",
        POSTGRES_DB: "monitor",
      })
      .withWaitStrategy(
        Wait.forLogMessage("database system is ready to accept connections", 2),
      )
      .start();
    app = await new GenericContainer("device-monitor:verification")
      .withNetwork(network)
      .withNetworkAliases("app")
      .withExposedPorts(3000)
      .withEnvironment({
        DATABASE_URL: "postgresql://monitor:test@db:5432/monitor",
        ...(standalone
          ? {
              EMBEDDED_PROMETHEUS: "true",
              RENDER: "true",
              CONNECTION_SECRET: randomBytes(32).toString("hex"),
            }
          : {
              PROMETHEUS_URL: "http://prometheus:9090",
              ALLOW_LAN_PROMETHEUS: "true",
            }),
        ADMIN_USERNAME: credentials.username,
        ADMIN_PASSWORD_HASH: await passwordHash(credentials.password),
      })
      .withWaitStrategy(Wait.forHttp("/api/health", 3000))
      .start();
    if (!standalone) {
      exporter = await new GenericContainer("prom/node-exporter:v1.9.1")
        .withNetwork(network)
        .withNetworkAliases("exporter")
        .withCommand([
          "--collector.disable-defaults",
          "--collector.cpu",
          "--collector.meminfo",
        ])
        .withExposedPorts(9100)
        .withWaitStrategy(Wait.forHttp("/metrics", 9100))
        .start();
      prom = await new GenericContainer("prom/prometheus:v3.5.0")
        .withNetwork(network)
        .withNetworkAliases("prometheus", "metrics-test")
        .withExposedPorts(9090)
        .withCopyContentToContainer([
          {
            content: readFileSync("prometheus.yml", "utf8"),
            target: "/etc/prometheus/prometheus.yml",
          },
        ])
        .withWaitStrategy(Wait.forHttp("/-/ready", 9090))
        .start();
    }
    // Docker Desktop can remap the published port after a restart.
    const address = () =>
      "http://" + app.getHost() + ":" + app.getMappedPort(3000);
    let cookie;
    async function login() {
      const response = await fetch(address() + "/api/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(credentials),
      });
      if (!response.ok) throw Error("Test sign-in failed");
      cookie = response.headers.get("set-cookie").split(";")[0];
    }
    await login();
    const send = (path, options = {}) =>
      fetch(address() + path, {
        ...options,
        headers: { ...options.headers, cookie },
      });
    async function restart() {
      await app.restart();
      const expired = await send("/api/devices");
      if (expired.status !== 401) throw Error("Old session survived a restart");
      await login();
    }
    async function get(path) {
      const res = await send("/api/" + path, {
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) throw Error(path + " returned " + res.status);
      return res.json();
    }
    for (let i = 0; i < 30; i++) {
      if ((await get("discovery").catch(() => [])).length === 3)
        return {
          app,
          db,
          prom,
          exporter,
          credentials,
          send,
          restart,
          get url() {
            return address();
          },
          get,
          stop,
        };
      await sleep(500);
    }
    throw Error("No advertised simulators detected in Prometheus");
  } catch (error) {
    await stop();
    throw error;
  }
}
