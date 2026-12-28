import express from "express";
import { fileURLToPath } from "node:url";
import { problem, view } from "./fleet.js";
import { expose } from "./prometheus.js";
import { installAuth, passwordVerifier } from "./auth.js";

export function createApp(
  fleet,
  prom,
  targets,
  auth = {
    user: process.env.ADMIN_USERNAME,
    verify: passwordVerifier(process.env.ADMIN_PASSWORD_HASH),
  },
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    if (
      !["GET", "HEAD"].includes(req.method) &&
      ["cross-site", "same-site"].includes(req.get("Sec-Fetch-Site"))
    )
      return res.status(403).json({ error: "Use the dashboard origin." });
    next();
  });
  app.use(express.json({ limit: "8kb" }));
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST" && !req.is("application/json"))
      return next(problem(415, "Expected JSON."));
    next();
  });
  app.get("/api/health", async (_, res) => {
    await fleet.store.check();
    res.json({ ok: true });
  });
  installAuth(app, auth, fleet.clock);
  app.get("/metrics", (_, res) =>
    res
      .set("Cache-Control", "no-store")
      .type("text/plain; version=0.0.4")
      .send(expose(fleet.devices)),
  );
  app.get("/api/devices", (_, res) => res.json(fleet.snapshot()));
  app.get("/api/devices/:id", (req, res) =>
    res.json(view(fleet.device(req.params.id), fleet.clock())),
  );
  app.post("/api/devices", async (req, res) =>
    res.status(201).json(await fleet.create(req.body)),
  );
  app.post("/api/devices/:id/rename", async (req, res) =>
    res.json(await fleet.rename(req.params.id, req.body?.name)),
  );
  app.delete("/api/devices/:id", async (req, res) => {
    await fleet.remove(req.params.id);
    res.sendStatus(204);
  });
  app.get("/api/discovery", async (_, res) => {
    const ids = await prom.discover();
    res.json(
      [...fleet.devices.values()]
        .filter((d) => d.source === "prometheus" && !d.visible && ids.has(d.id))
        .map((d) => view(d, fleet.clock())),
    );
  });
  app.post("/api/import", async (req, res) =>
    res.json(await fleet.import(req.body?.id, prom.discover)),
  );
  app.get("/api/targets", async (_, res) => res.json(await targets.list()));
  app.post("/api/targets/connect", async (req, res) =>
    res.json(await targets.connect(req.body)),
  );
  app.post("/api/targets/disconnect", async (req, res) =>
    res.json(await targets.disconnect(req.body)),
  );
  app.post("/api/targets/import", async (req, res) =>
    res.json(await targets.add(req.body)),
  );
  app.post("/api/devices/:id/heartbeat", async (req, res) =>
    res.json(await fleet.heartbeat(req.params.id, req.body?.paused)),
  );
  app.get("/api/devices/:id/events", async (req, res) =>
    res.json(await fleet.store.events(fleet.device(req.params.id).id)),
  );
  app.get("/api/devices/:id/history", async (req, res) => {
    const device = fleet.device(req.params.id);
    const minutes = Number(req.query.minutes ?? 15);
    if (![1, 5, 15, 60].includes(minutes))
      throw problem(400, "Choose 1, 5, 15 or 60 minutes.");
    const end = fleet.clock() / 1000;
    res.json(
      device.source === "target"
        ? await targets.history(device, minutes, end)
        : await prom.history(device.id, minutes, end),
    );
  });
  const clients = new Set();
  function stream() {
    if (!clients.size) return;
    const data = "data: " + JSON.stringify(fleet.snapshot()) + "\n\n";
    for (const res of clients) {
      if (!res.locals.authorized()) {
        clients.delete(res);
        res.end("event: expired\ndata: {}\n\n");
        continue;
      }
      if (!res.writableNeedDrain) res.write(data);
    }
  }
  fleet.on("update", stream);
  app.get("/api/live", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    clients.add(res);
    res.write(
      "retry: 1500\ndata: " + JSON.stringify(fleet.snapshot()) + "\n\n",
    );
    res.on("close", () => clients.delete(res));
  });
  app.use("/api", (_, res) =>
    res.status(404).json({ error: "Unknown endpoint." }),
  );
  app.use(express.static(fileURLToPath(new URL("../dist", import.meta.url))));
  app.use((error, req, res, _next) => {
    if (!error.status) console.error(error);
    res.status(error.status || 500).json({
      error:
        error.type === "entity.parse.failed"
          ? "Malformed JSON."
          : error.status
            ? error.message
            : "Service unavailable.",
    });
  });
  return app;
}
