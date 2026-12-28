import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import ipaddr from "ipaddr.js";
import { problem } from "./fleet.js";

export function normalizeSource(input) {
  const raw = input?.url;
  const token = input?.token ?? "";
  if (
    typeof raw !== "string" ||
    raw.length > 512 ||
    !/^https?:\/\//i.test(raw.trim()) ||
    /[?#\\\x00-\x1f]/.test(raw)
  )
    throw problem(
      400,
      "Enter a Prometheus URL without query parameters or fragments.",
    );
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    throw problem(400, "Enter a valid Prometheus URL.");
  }
  if (url.username || url.password)
    throw problem(
      400,
      "Remove credentials from the URL. Use the bearer token field.",
    );
  if (
    typeof token !== "string" ||
    token.length > 4096 ||
    /[^\x21-\x7e]/.test(token)
  )
    throw problem(400, "Enter the token alone, without spaces.");
  if (token && url.protocol !== "https:")
    throw problem(400, "Use HTTPS when sending a bearer token.");
  url.pathname = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/api\/v1(?:\/targets)?$/, "");
  return { url: url.href.replace(/\/+$/, ""), token };
}

// Private access is opt-in for the local Docker deployment only.
export function checkDestination(
  url,
  address,
  local = process.env.ALLOW_LAN_PROMETHEUS === "true" && !process.env.RENDER,
) {
  const ip = ipaddr.parse(address);
  const range = ip.range();
  if (
    ip.kind() !== "ipv4" ||
    address === "168.63.129.16" ||
    !(
      range === "unicast" ||
      (range === "private" &&
        local &&
        ["9090", "9091", "443"].includes(url.port || "443"))
    )
  )
    throw problem(
      400,
      "This address is restricted. Use a reachable Prometheus server.",
    );
  if (
    url.protocol !== "https:" &&
    (range !== "private" || !["9090", "9091"].includes(url.port))
  )
    throw problem(
      400,
      "Use HTTPS for public servers. Local HTTP requires port 9090 or 9091.",
    );
}

// Pin every request to its checked address, preserving TLS hostname verification.
// No automatic redirects, proxying, credentials in URLs or unlimited response bodies.
export async function sourceRequest(raw, token) {
  const url = new URL(raw);
  const signal = AbortSignal.timeout(3500);
  const client = url.protocol === "https:" ? https : http;
  const failure = problem(
    502,
    "Could not reach Prometheus. Check the server URL and access from the dashboard.",
  );
  try {
    const rows = await Promise.race([
      lookup(url.hostname, { family: 4, all: true }),
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(failure), { once: true }),
      ),
    ]);
    for (const row of rows) checkDestination(url, row.address);
    return await new Promise((resolve, reject) => {
      const req = client.get(
        url,
        {
          agent: false,
          family: 4,
          signal,
          lookup: (_host, _opts, cb) => cb(null, rows[0].address, 4),
          headers: token ? { Authorization: "Bearer " + token } : {},
        },
        (res) => {
          res.on("error", reject);
          if (res.statusCode !== 200) {
            reject(
              [401, 403].includes(res.statusCode)
                ? problem(
                    502,
                    "Prometheus denied access. Check the token and permissions.",
                  )
                : failure,
            );
            res.destroy();
            return;
          }
          let size = 0;
          const chunks = [];
          res.on("data", (chunk) => {
            size += chunk.length;
            if (size > 4 * 1024 * 1024) {
              reject(problem(502, "Prometheus response exceeded 4 MB."));
              res.destroy();
            } else chunks.push(chunk);
          });
          res.on("end", () => {
            try {
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              if (body?.status !== "success" || !body.data) throw failure;
              resolve(body.data);
            } catch {
              reject(failure);
            }
          });
        },
      );
      req.on("error", reject);
    });
  } catch (e) {
    if (e.status === 400 || e.status === 502) throw e;
    throw failure;
  }
}

function connectionKey() {
  if (process.env.CONNECTION_SECRET)
    return createHash("sha256").update(process.env.CONNECTION_SECRET).digest();
  if (process.env.RENDER)
    throw Error("Configure CONNECTION_SECRET for this service.");
  const dir = process.env.SOURCE_STORAGE_DIR || ".local/keys";
  const file = join(dir, "source.key");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    writeFileSync(file, randomBytes(32), { flag: "wx", mode: 0o600 });
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
  }
  return readFileSync(file);
}

export function seal(url, token, key = connectionKey()) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(url));
  const data = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function unseal(url, value, key = connectionKey()) {
  const data = Buffer.from(value, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(url));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    cipher.update(data.subarray(28)),
    cipher.final(),
  ]).toString("utf8");
}
