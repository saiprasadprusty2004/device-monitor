import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { emitKeypressEvents } from "node:readline";
import { passwordHash } from "./auth.js";
import { randomBytes } from "node:crypto";

function prompt() {
  const input = process.stdin;
  if (!input.isTTY) throw new Error("Run setup in an interactive terminal.");
  emitKeypressEvents(input);
  input.setRawMode(true);
  process.once("exit", () => input.setRawMode(false));
  process.stdout.write("Username: ");
  input.resume();
  return new Promise((resolve) => {
    let value = "";
    let username;
    function keypress(text, key) {
      if (key.ctrl && key.name === "c") {
        process.exit(1);
      }
      if (key.name === "return" || key.name === "enter") {
        if (username === undefined) {
          username = value.trim();
          value = "";
          process.stdout.write("\nNew password (hidden): ");
          return;
        }
        input.off("keypress", keypress);
        input.pause();
        console.log();
        resolve({ username, password: value });
      } else if (key.name === "backspace") {
        if (username === undefined && value) process.stdout.write("\b \b");
        value = Array.from(value).slice(0, -1).join("");
      } else if (text && !key.ctrl && !key.meta && !/[\x00-\x1F]/.test(text)) {
        if (username === undefined) process.stdout.write(text);
        value += text;
      }
    }
    input.on("keypress", keypress);
  });
}

const { username, password } = await prompt();
if (!/^[a-zA-Z0-9._-]{1,64}$/.test(username))
  throw new Error(
    "Use letters, digits, underscores, dots or hyphens for the username.",
  );
if (password.length < 12 || password.length > 256)
  throw new Error("Choose 12 to 256 characters.");
const original = existsSync(".env") ? readFileSync(".env", "utf8") : "";
let next = original;
function set(key, value) {
  const entry = key + "=" + value;
  const pattern = new RegExp("^" + key + "=.*$", "m");
  next = pattern.test(next)
    ? next.replace(pattern, entry)
    : next + (next && !next.endsWith("\n") ? "\n" : "") + entry + "\n";
}
set("ADMIN_USERNAME", username);
set("ADMIN_PASSWORD_HASH", await passwordHash(password));
if (!/^DB_PASSWORD=.+$/m.test(original))
  set("DB_PASSWORD", randomBytes(32).toString("hex"));
writeFileSync(".env", next, { mode: 0o600 });
console.log(
  "Saved the password hash in .env. Run docker compose up -d --build --wait to apply.",
);
process.exit(0);
