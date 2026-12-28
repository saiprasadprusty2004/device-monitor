import { spawnSync } from "node:child_process";
import { startStack } from "./stack.js";

const stack = await startStack();
try {
  const run = (module, ...args) => {
    const result = spawnSync(
      process.execPath,
      ["node_modules/" + module, ...args],
      {
        stdio: "inherit",
        env: {
          ...process.env,
          DASHBOARD_URL: stack.url,
          TEST_USERNAME: stack.credentials.username,
          TEST_PASSWORD: stack.credentials.password,
        },
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) process.exitCode = 1;
  };
  run("@playwright/test/cli.js", "test");
  run(
    "newman/bin/newman.js",
    "run",
    "postman/monitor.postman_collection.json",
    "-e",
    "postman/local.postman_environment.json",
    "--env-var",
    "baseUrl=" + stack.url,
    "--env-var",
    "username=" + stack.credentials.username,
    "--env-var",
    "password=" + stack.credentials.password,
  );
} finally {
  await stack.stop();
}
