import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const derive = promisify(scrypt);
const ttl = 12 * 60 * 60 * 1000;
const windowMs = 60000;
const options = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 ** 2 };

export async function passwordHash(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 32, options);
  return salt + ":" + key.toString("hex");
}

export function passwordVerifier(hash) {
  if (!/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash ?? ""))
    throw new Error("Configure ADMIN_PASSWORD_HASH before starting the app.");
  const [salt, hex] = hash.split(":");
  const expected = Buffer.from(hex, "hex");
  return async (password) =>
    timingSafeEqual(expected, await derive(password, salt, 32, options));
}

export function installAuth(app, { user, verify }, now = Date.now) {
  if (!user || !verify)
    throw new Error(
      "Configure ADMIN_USERNAME and ADMIN_PASSWORD_HASH before starting the app.",
    );
  let active = 0;
  const sessions = new Map();
  const attempts = new Map();
  const name = "dm_session";
  const options = {
    httpOnly: true,
    secure: process.env.SECURE_COOKIES === "true",
    sameSite: "strict",
    path: "/",
  };
  const token = (req) =>
    req.headers.cookie?.match(
      /(?:^|;\s*)dm_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  function valid(id) {
    const expires = sessions.get(id);
    if (!expires) return false;
    if (now() < expires) return true;
    sessions.delete(id);
    return false;
  }
  app.post("/api/login", async (req, res) => {
    const time = now();
    for (const [ip, entry] of attempts)
      if (entry.until <= time) attempts.delete(ip);
    const attempt = attempts.get(req.ip) ?? {
      count: 0,
      until: time + windowMs,
    };
    if (attempt.count >= 6)
      return res
        .set("Retry-After", String(Math.ceil((attempt.until - time) / 1000)))
        .status(429)
        .json({ error: "Too many attempts. Wait a minute and try again." });
    if (active >= (process.env.EMBEDDED_PROMETHEUS === "true" ? 1 : 2))
      return res.status(429).json({ error: "Please try again in a moment." });
    attempt.count++;
    attempts.set(req.ip, attempt);
    const { username, password } = req.body ?? {};
    active++;
    let success = false;
    try {
      success =
        typeof password === "string" &&
        password.length > 0 &&
        password.length <= 256 &&
        (await verify(password)) &&
        username === user;
    } finally {
      active--;
    }
    if (!success) {
      return res.status(401).json({ error: "Incorrect username or password." });
    }
    attempts.delete(req.ip);
    for (const id of sessions.keys()) valid(id);
    sessions.delete(token(req));
    if (sessions.size >= 100) sessions.delete(sessions.keys().next().value);
    const id = randomBytes(32).toString("hex");
    sessions.set(id, now() + ttl);
    res.cookie(name, id, { ...options, maxAge: ttl }).json({ username: user });
  });
  app.post("/api/logout", (req, res) => {
    sessions.delete(token(req));
    res.clearCookie(name, options).json({ ok: true });
  });
  app.use(["/api", "/metrics"], (req, res, next) => {
    const id = token(req);
    if (!valid(id)) return res.status(401).json({ error: "Please log in." });
    res.locals.authorized = () => valid(id);
    next();
  });
  app.get("/api/session", (_, res) => res.json({ username: user }));
}
