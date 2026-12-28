import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
const button = (page, name) => page.getByRole("button", { name, exact: true });
const studio = ".stage .title";
const credentials = {
  username: process.env.TEST_USERNAME,
  password: process.env.TEST_PASSWORD,
};
test("login only, incorrect credentials, refresh, logout and session invalidation across tabs", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await expect(page.locator(".deviceRow")).toHaveCount(0);
  await expect(page.getByText(/register|sign up|forgot/i)).toHaveCount(0);
  await page.getByLabel("Username").fill(credentials.username);
  await page.getByLabel("Password", { exact: true }).fill("incorrect");
  await button(page, "Log in").click();
  await expect(page.getByRole("alert")).toContainText(
    "Incorrect username or password",
  );
  await expect(page.locator(".dashboardPage")).toHaveCount(0);
  await page.getByLabel("Password", { exact: true }).fill(credentials.password);
  await button(page, "Log in").click();
  await expect(page.locator(".dashboardPage:not([inert])")).toBeVisible();
  await expect(page.locator(studio)).toContainText("Online");
  await page.reload();
  await expect(page.locator(studio)).toContainText("Online");
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.locator(studio)).toContainText("Online");
  await button(page, "Log out").click();
  await expect(button(page, "Log in")).toBeVisible();
  await expect(button(other, "Log in")).toBeVisible();
  expect((await page.request.get("/api/devices")).status()).toBe(401);
  await other.close();
});
for (const reduced of [false, true]) {
  test(
    reduced
      ? "mobile login skips the zoom with reduced motion"
      : "login zooms once after the model is ready and keeps the selected theme",
    async ({ page }) => {
      await page.addInitScript(() => {
        window.loginMotion = [];
        document.addEventListener("animationstart", (e) => {
          if (!["approachMonitor", "openMonitor"].includes(e.animationName))
            return;
          const shell = document.querySelector(".loginShell");
          const card = document.querySelector(".instrument");
          window.loginMotion.push({
            name: e.animationName,
            page: getComputedStyle(document.documentElement).backgroundColor,
            background: getComputedStyle(shell).backgroundColor,
            overlay: getComputedStyle(
              document.querySelector(".loginArea"),
              "::before",
            ).content,
            instrument: getComputedStyle(card).backgroundImage,
            ready: !!document.querySelector("canvas[data-model]"),
            mask: getComputedStyle(document.querySelector(".dashboardPage"))
              .clipPath,
          });
        });
      });
      for (const theme of reduced ? ["light"] : ["light", "dark"]) {
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: reduced ? "reduce" : "no-preference",
        });
        if (reduced || theme === "dark")
          await page.setViewportSize({ width: 375, height: 820 });
        await page.goto("/");
        await button(page, "Switch to " + theme + " mode").click();
        await page.getByLabel("Username").fill(credentials.username);
        await page
          .getByLabel("Password", { exact: true })
          .fill(credentials.password);
        await button(page, "Log in").click();
        await expect(page.locator(".dashboardPage:not([inert])")).toBeVisible();
        await expect(page.locator(studio)).toContainText("Online");
        await expect(page.locator(".loginShell")).toHaveCount(0);
        const motion = await page.evaluate(() => window.loginMotion);
        expect(motion.map((frame) => frame.name)).toEqual(
          reduced ? [] : ["approachMonitor", "openMonitor"],
        );
        for (const frame of motion) {
          expect(frame.ready).toBe(true);
          expect(frame.page).toBe(
            theme === "light" ? "rgb(243, 243, 240)" : "rgb(22, 24, 23)",
          );
          expect(frame.background).toBe(frame.page);
          expect(frame.instrument).toContain(
            theme === "light" ? "rgb(240, 241, 236)" : "rgb(50, 52, 49)",
          );
          expect(frame.overlay).toBe("none");
          expect(frame.mask).toBe("none");
        }
        await page.reload();
        await expect(page.locator(studio)).toContainText("Online");
        expect(await page.evaluate(() => window.loginMotion)).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        await button(page, "Log out").click();
        await expect(button(page, "Log in")).toBeVisible();
      }
    },
  );
}
const ready = async (page) => {
  const session = await page.request.post("/api/login", { data: credentials });
  expect(session.status()).toBe(200);
  await page.goto("/");
  await expect(page.locator(studio)).toContainText("Online");
};
test("persists the theme and renders distinct models after resizing with reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await ready(page);
  await button(page, "Switch to dark mode").click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const model = page.locator("canvas");
  const hashes = new Set();
  for (const [i, type] of [
    "Workstation",
    "Server",
    "Laptop",
    "Mini PC",
  ].entries()) {
    await page.locator(".deviceRow").nth(i).click();
    await expect(model).toHaveAttribute("data-model", type);
    hashes.add(
      createHash("sha256")
        .update(await model.screenshot())
        .digest("hex"),
    );
  }
  expect(hashes.size).toBe(4);
  await page.setViewportSize({ width: 390, height: 840 });
  await page.waitForTimeout(500);
  const before = await model.screenshot();
  await page.locator(".machine").press("ArrowRight");
  await page.waitForTimeout(200);
  const after = await model.screenshot();
  expect(before.length).toBeGreaterThan(after.length * 0.7);
  expect(before.equals(after)).toBe(false);
  await button(page, "Switch to light mode").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
test("connects a server from a pasted link, lists its targets, and disconnects on mobile", async ({
  page,
}) => {
  await ready(page);
  await button(page, "Import from Prometheus").click();
  await button(page, "Add Prometheus server").click();
  const field = page.getByLabel("Server URL");
  await field.fill("http://127.0.0.1:9090");
  await button(page, "Test & connect").click();
  await expect(page.getByRole("alert")).toContainText("restricted");
  await field.fill("http://metrics-test:9090/api/v1");
  await button(page, "Test & connect").click();
  await expect(page.locator(".serverNotice")).toContainText("Connected");
  await expect(page.locator(".targetList")).toContainText("metrics-test");
  await page.reload();
  await button(page, "Import from Prometheus").click();
  await expect(page.locator(".connectButton")).toContainText("1 saved");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".connectButton").click();
  await expect(page.getByLabel("Bearer token", { exact: false })).toHaveValue(
    "",
  );
  await button(page, "Disconnect http://metrics-test:9090").click();
  await expect(page.locator(".savedSources")).toHaveCount(0);
  await button(page, "Back").click();
  await expect(page.locator(".targetList")).not.toContainText("metrics-test");
});
test("directly imports live CPU and RAM, then cancels and confirms removal", async ({
  page,
}) => {
  await ready(page);
  await button(page, "Import from Prometheus").click();
  await expect(page.locator(".targetList")).toContainText("exporter:9100");
  await page
    .getByRole("combobox", { name: "Device type" })
    .selectOption("Mini PC");
  await button(page, "Import device").click();
  await expect(page.locator(studio)).toContainText("Docker Linux");
  await expect(page.locator(".metadata")).toContainText(
    "Prometheus · Live target",
  );
  await expect(page.locator(".cpu .units")).toContainText("cores");
  await expect(page.locator(".ram .units")).toContainText("GiB");
  await expect(page.locator(".gpu .units")).toHaveText("Unavailable");
  await expect(button(page, "Pause heartbeat")).toHaveCount(0);
  await button(page, "Graphs").click();
  await expect(page.locator(".cpu .graph svg")).toHaveAttribute(
    "aria-label",
    /[1-9]\d* samples/,
  );
  await button(page, "Remove device").click();
  await button(page, "Cancel").click();
  await expect(page.locator(studio)).toContainText("Docker Linux");
  await button(page, "Remove device").click();
  await button(page.getByRole("dialog"), "Remove device").click();
  await expect(
    page.locator(".deviceRow").filter({ hasText: "Docker Linux" }),
  ).toHaveCount(0);
  await page.reload();
  await expect(page.locator(studio)).toContainText("Studio 01");
  await expect(
    page.locator(".deviceRow").filter({ hasText: "Docker Linux" }),
  ).toHaveCount(0);
  await button(page, "Import from Prometheus").click();
  await expect(page.locator(".targetList")).toContainText("exporter:9100");
});
test("filter inventory, inspect capacities and switch devices", async ({
  page,
}) => {
  await ready(page);
  await page.getByRole("button", { name: /^Offline \d/ }).click();
  await expect(page.locator(".deviceRow").first()).toContainText("Offline");
  await page.locator(".deviceRow").first().click();
  await expect(page.locator(studio)).toContainText("Offline");
  await expect(page.locator(".units").first()).toHaveText("Unavailable");
  await page.getByRole("button", { name: /^All \d/ }).click();
  await page.getByLabel("Search devices").fill("Studio 01");
  await expect(page.locator(".deviceRow")).toHaveCount(1);
  await page.locator(".deviceRow").click();
  await button(page, "Device details").click();
  await expect(page.locator(".popover")).toContainText("16 CPU cores");
  await page.keyboard.press("Escape");
  await expect(page.locator(".popover")).toHaveCount(0);
});
test("creates a simulator with configured hardware and reloads its stored record", async ({
  page,
}) => {
  await ready(page);
  const name = "UI " + Date.now();
  await button(page, "Add device").click();
  await page.getByLabel("Device name").fill(name);
  await page.getByLabel("Device type").selectOption("Server");
  await page.getByLabel("CPU cores").fill("24");
  await page.getByLabel("RAM (GiB)", { exact: true }).fill("128");
  await button(page, "Create device").click();
  await expect(page.locator(studio)).toContainText(name);
  await expect(page.locator(".ram .units")).toContainText("128 GiB");
  await expect(page.locator(".cpu .units")).toContainText("24 cores");
  await page.reload();
  await expect(
    page.locator(".deviceRow").filter({ hasText: name }),
  ).toHaveCount(1);
});
test("imports a demo Prometheus series and opens history without changing selection", async ({
  page,
}) => {
  await ready(page);
  await button(page, "Add device").click();
  await button(page, "Prometheus").click();
  await button(page, "Demo devices").click();
  const row = page.locator(".candidate").first();
  await expect(row).toBeVisible();
  const name = await row
    .locator("span")
    .evaluate((el) => el.firstChild.textContent);
  await button(page, "Import device").click();
  await expect(page.locator(studio)).toContainText(name);
  await expect(page.locator(".metadata")).toContainText("Prometheus");
  await button(page, "Graphs").click();
  await page.getByLabel("Graph time window").selectOption("1");
  await expect(page.locator(".chartSlot .graph svg")).toHaveCount(3);
  await expect(page.locator(".graph svg").first()).toHaveAttribute(
    "aria-label",
    /[1-9]\d* samples/,
  );
  await button(page, "Values").click();
  await button(page, "Graphs").click();
  await expect(page.getByLabel("Graph time window")).toHaveValue("1");
  await expect(page.locator(studio)).toContainText(name);
});
test("live fan, light, readings and history follow the same outage and recovery", async ({
  page,
}, testInfo) => {
  await ready(page);
  const model = page.locator("canvas");
  await expect(model).toHaveAttribute("data-fan", "running");
  const hash = async () =>
    createHash("sha256")
      .update(await model.screenshot())
      .digest("hex");
  const first = await hash();
  await page.waitForTimeout(400);
  expect(await hash()).not.toBe(first);
  try {
    await button(page, "Pause heartbeat").click();
    await expect(page.locator(studio)).toContainText("Signal late");
    await expect(page.locator(studio)).toContainText("Offline");
    await page.reload();
    await expect(page.locator(studio)).toContainText("Studio 01Offline");
    await expect(button(page, "Resume heartbeat")).toBeVisible();
    await expect(model).toHaveAttribute("data-state", "offline");
    await expect(model).toHaveAttribute("data-fan", "stopped");
    await expect(page.locator(".reading .units").first()).toHaveText(
      "Unavailable",
    );
    await expect(page.locator(".event").first()).toContainText(
      "Heartbeat lost",
    );
    await expect(
      page.locator(".deviceRow").filter({ hasText: "Render 02" }),
    ).toContainText("Online");
    await testInfo.attach("offline", {
      body: await page.screenshot(),
      contentType: "image/png",
    });
    await button(page, "Resume heartbeat").click();
    await expect(page.locator(studio)).toContainText("Online");
    await expect(model).toHaveAttribute("data-fan", "running");
    await expect(page.locator(".event").first()).toContainText(
      "Heartbeat restored",
    );
    await expect(page.locator(".cpu .units")).toContainText("cores");
  } finally {
    await page.request.post("/api/devices/studio-01/heartbeat", {
      data: { paused: false },
    });
  }
});
test("reduced motion, keyboard rotation and readable graphics at mobile width", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 375, height: 810 });
  await ready(page);
  await expect(page.locator("canvas")).toHaveAttribute("data-fan", "reduced");
  await page.locator(".machine").press("ArrowLeft");
  await page.locator(".machine").press("Home");
  await expect(page.locator(".meter")).toHaveCount(3);
  await page.locator(".mobileChoose").click();
  await page.locator(".deviceRow").filter({ hasText: "Atlas 03" }).click();
  await expect(page.locator(studio)).toContainText("Atlas 03");
  await expect(page.locator(".mobileChoose")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await testInfo.attach("mobile-reduced", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
});
test("keeps controls usable when WebGL is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : get.call(this, type, ...args);
    };
  });
  await ready(page);
  await expect(page.locator(".fallback")).toBeVisible();
  await button(page, "Graphs").click();
  await expect(page.locator(".graph")).toHaveCount(3);
});
test("recovers the live snapshot after a browser connection loss", async ({
  page,
  context,
}) => {
  await ready(page);
  await context.setOffline(true);
  try {
    await expect(page.locator(".notice")).toContainText("connection lost");
    await expect(page.locator(studio)).toContainText("Unknown");
  } finally {
    await context.setOffline(false);
  }
  await expect(page.locator(studio)).toContainText("Online");
});

test("duplicate names leave the form editable and do not create a second row", async ({
  page,
}) => {
  await ready(page);
  await button(page, "Add device").click();
  await page.getByLabel("Device name").fill("Studio 01");
  await button(page, "Create device").click();
  await expect(page.getByRole("alert")).toContainText("already exists");
  await expect(page.getByLabel("Device name")).toBeEditable();
  await button(page, "Cancel").click();
  await expect(
    page.locator(".deviceRow").filter({ hasText: "Studio 01" }),
  ).toHaveCount(1);
});

test("a graph service interruption leaves the live status intact and retries", async ({
  page,
}) => {
  await ready(page);
  await page.route("**/history?*", (route) =>
    route.fulfill({ status: 503, json: { error: "Prometheus unavailable." } }),
  );
  await button(page, "Graphs").click();
  await expect(page.getByRole("alert")).toHaveText("Prometheus unavailable.");
  await expect(page.locator(studio)).toContainText("Online");
  await page.unroute("**/history?*");
  await expect(page.locator(".graph svg")).toHaveCount(3);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
