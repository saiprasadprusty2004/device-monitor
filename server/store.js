import pg from "pg";
import { seeds, TIMEOUT } from "./fleet.js";

export async function connect(connectionString) {
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 3000 });
  pool.on("error", (e) =>
    console.error("Database connection lost:", e.message),
  );
  async function tx(action) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await action(client);
      await client.query("COMMIT");
      return result;
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  }
  const insert =
    "INSERT INTO devices (id,source,source_id,settings) VALUES ($1,$2,$1,$3)";
  const log = "INSERT INTO events (device_id,kind,at_ms) VALUES ($1,$2,$3)";
  const now = Date.now();
  await tx(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS prometheus_sources (
        url text PRIMARY KEY, secret text
      );
      CREATE TABLE IF NOT EXISTS devices (
        serial_no bigserial, id text PRIMARY KEY, source text NOT NULL, source_id text NOT NULL,
        settings jsonb NOT NULL, UNIQUE (source,source_id)
      );
      CREATE TABLE IF NOT EXISTS events (
        event_id bigserial PRIMARY KEY, device_id text NOT NULL REFERENCES devices(id),
        kind text NOT NULL, at_ms bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS device_events ON events(device_id,at_ms DESC);`);
    for (const d of seeds(now)) {
      const r = await client.query(insert + " ON CONFLICT DO NOTHING", [
        d.id,
        d.source,
        d,
      ]);
      if (r.rowCount && d.visible)
        await client.query(log, [
          d.id,
          d.offline ? "offline" : "created",
          d.offline ? d.lastSeen + TIMEOUT : now,
        ]);
    }
  });
  return {
    async sources() {
      return (
        await pool.query(
          "SELECT url,secret FROM prometheus_sources ORDER BY url",
        )
      ).rows;
    },
    saveSource(url, secret) {
      return pool.query(
        "INSERT INTO prometheus_sources(url,secret) VALUES($1,$2) ON CONFLICT(url) DO UPDATE SET secret=EXCLUDED.secret",
        [url, secret],
      );
    },
    removeSource(url) {
      return pool.query("DELETE FROM prometheus_sources WHERE url=$1", [url]);
    },
    async load() {
      const { rows } = await pool.query(
        "SELECT settings FROM devices WHERE NOT (settings ? 'archived') ORDER BY serial_no",
      );
      return rows.map(({ settings: d }) =>
        d.source === "target"
          ? { ...d, status: "unknown", metrics: null }
          : d.paused
            ? d
            : { ...d, lastSeen: Date.now() },
      );
    },
    save(d, event, at) {
      return tx(async (client) => {
        await client.query(
          insert + " ON CONFLICT (id) DO UPDATE SET settings=EXCLUDED.settings",
          [d.id, d.source, d],
        );
        if (event) await client.query(log, [d.id, event, at]);
      });
    },
    async events(id) {
      const result = await pool.query(
        "SELECT kind,at_ms FROM events WHERE device_id=$1 ORDER BY at_ms DESC,event_id DESC LIMIT 50",
        [id],
      );
      return result.rows.map((row) => ({
        kind: row.kind,
        at: Number(row.at_ms),
      }));
    },
    check: () => pool.query("SELECT 1"),
    close: () => pool.end(),
  };
}
