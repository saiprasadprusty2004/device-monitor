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
        await expect(page.locator(".machine canvas")).toHaveCSS("opacity", "1");
        await expect(page.locator(".studioView .loading")).toBeHidden();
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
  const model = page.locator(".machine canvas");
  const hashes = new Set();
  for (const [i, type] of [
    "Workstation",
    "Server",
    "Laptop",
    "Mini PC",
  ].entries()) {
    await page.locator(".deviceRow").nth(i).click();
    await expect(model).toHaveAttribute("data-model", type);
    await expect(model).toHaveCSS("opacity", "1");
    await expect(model).toHaveCSS("animation-name", "none");
    await expect(page.locator(".studioView .loading")).toBeHidden();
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
// Sample the screen area in the rendered canvas so a broken shader or a
// blank display fails even if the status text and canvas attributes update.
async function screenPixels(canvas) {
  const image = await canvas.screenshot();
  return canvas.evaluate(async (_, png) => {
    const img = new Image();
    img.src = "data:image/png;base64," + png;
    await img.decode();
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.canvas.width = img.width;
    ctx.canvas.height = img.height;
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(
      img.width * 0.55,
      img.height * 0.41,
      img.width * 0.23,
      img.height * 0.45,
    );
    const count = { green: 0, amber: 0, red: 0 };
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i],
        g = data[i + 1],
        b = data[i + 2];
      if (g > 115 && g > r * 1.4 && g > b * 1.1) count.green++;
      if (r > 138 && g > 95 && r > g * 1.16 && g > b * 1.35) count.amber++;
      if (r > 105 && g < r * 0.52 && b < r * 0.55) count.red++;
    }
    return count;
  }, image.toString("base64"));
}

test("SR–02 display, fans and zoom follow the simulated server in both themes", async ({
  page,
}, testInfo) => {
  const capture = async (state) =>
    testInfo.attach("SR-02-" + state, {
      body: await page.locator(".studioView").screenshot(),
      contentType: "image/png",
    });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /shader|WebGL/i.test(m.text()))
      errors.push(m.text());
  });
  await page.emulateMedia({ colorScheme: "light" });
  await ready(page);
  await page.locator(".deviceRow").filter({ hasText: "Render 02" }).click();
  const model = page.locator("canvas[data-model=Server]");
  await expect(model).toHaveAttribute("data-fan", "running");
  await expect(page.locator(".modelTag")).toHaveText("SR–02");
  await button(page, "Zoom in").click();
  await expect(model).toHaveAttribute("data-zoom", "1.15");
  await button(page, "Reset view").click();
  await expect(model).toHaveAttribute("data-zoom", "1.00");
  await expect
    .poll(async () => (await screenPixels(model)).green)
    .toBeGreaterThan(12);
  await capture("online");
  await button(page, "Switch to dark mode").click();
  try {
    await button(page, "Pause heartbeat").click();
    await expect(model).toHaveAttribute("data-state", "late");
    await expect
      .poll(async () => (await screenPixels(model)).amber)
      .toBeGreaterThan(12);
    await capture("late");
    await expect(model).toHaveAttribute("data-state", "offline");
    await expect(model).toHaveAttribute("data-fan", "stopped");
    const flat = await screenPixels(model);
    expect(flat.red).toBeGreaterThan(12);
    expect(flat.green).toBe(0);
    await capture("offline");
    await button(page, "Resume heartbeat").click();
    await expect(model).toHaveAttribute("data-state", "online");
    await expect(model).toHaveAttribute("data-fan", "running");
    await expect
      .poll(async () => (await screenPixels(model)).green)
      .toBeGreaterThan(12);
    expect(errors).toEqual([]);
  } finally {
    await page.request.post("/api/devices/render-02/heartbeat", {
      data: { paused: false },
    });
  }
});

test("SR–02 keyboard controls, mobile fit and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await page.locator(".deviceRow").filter({ hasText: "Render 02" }).click();
  const model = page.locator("canvas[data-model=Server]");
  await expect(model).toHaveAttribute("data-fan", "reduced");
  await page.setViewportSize({ width: 375, height: 812 });
  const machine = page.locator(".machine");
  await machine.press("Minus");
  await expect(model).toHaveAttribute("data-zoom", "0.85");
  await machine.press("Home");
  await expect(model).toHaveAttribute("data-zoom", "1.00");
  const start = await model.screenshot();
  await machine.press("ArrowLeft");
  expect((await model.screenshot()).equals(start)).toBe(false);
  await machine.press("Home");
  await expect
    .poll(async () => (await model.screenshot()).equals(start))
    .toBe(true);
  const zoom = await page.locator(".modelZoom").boundingBox();
  const heartbeat = await button(page, "Pause heartbeat").boundingBox();
  expect(zoom.y + zoom.height).toBeLessThanOrEqual(heartbeat.y);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("live fan, light, readings and history follow the same outage and recovery", async ({
  page,
}, testInfo) => {
  await ready(page);
  const model = page.locator(".machine canvas");
  await expect(model).toHaveAttribute("data-fan", "running");
  await expect(model).toHaveCSS("opacity", "1");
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
    const status = page.locator(
      ".deviceRow[aria-current=true] .status, .title .status",
    );
    await expect(status).toHaveText(["Signal late", "Signal late"]);
    await expect(status.locator(".stateExit").first()).toHaveAttribute(
      "data-from",
      "Online",
    );
    await expect(page.locator(studio)).toContainText("Offline");
    await expect(status).toHaveText(["Offline", "Offline"]);
    await expect(status.locator(".stateExit").last()).toHaveAttribute(
      "data-from",
      "Signal late",
    );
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
    await expect(status).toHaveText(["Online", "Online"]);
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
  await expect(page.locator(".machine canvas")).toHaveAttribute(
    "data-fan",
    "reduced",
  );
  await page.locator(".machine").press("ArrowLeft");
  await page.locator(".machine").press("Home");
  await expect(button(page, "Graphs")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Values").click();
  await expect(page.locator(".meter")).toHaveCount(3);
  await page.locator(".mobileChoose").click();
  await page.locator(".deviceRow").filter({ hasText: "Atlas 03" }).click();
  await expect(page.locator(studio)).toContainText("Atlas 03");
  await expect(button(page, "Values")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".machine canvas")).toHaveAttribute(
    "data-lid",
    "open",
  );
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
  await expect(page.locator(".studioView .loading")).toBeHidden();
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

test("Graphs opens first, Values survives live updates and selection, reload restores Graphs", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator(".switch button").first()).toHaveText("Graphs");
  await expect(button(page, "Graphs")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".graph svg")).toHaveCount(3);
  await button(page, "Values").click();
  await expect(page.locator(".meter")).toHaveCount(3);
  await page.waitForTimeout(2300);
  await expect(button(page, "Values")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".deviceRow").filter({ hasText: "Render 02" }).click();
  await expect(page.locator(".meter")).toHaveCount(3);
  await page.reload();
  await expect(button(page, "Graphs")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".graph svg")).toHaveCount(3);
});

test("LT–03 folds and wakes on recovery, MC–04 starts its turbine and stops again", async ({
  page,
}, testInfo) => {
  await ready(page);
  const model = page.locator(".machine canvas");
  const collect = async (name) =>
    testInfo.attach(name, {
      body: await page.locator(".studioView").screenshot(),
      contentType: "image/png",
    });
  await page.locator(".deviceRow").filter({ hasText: "Atlas 03" }).click();
  await expect(model).toHaveAttribute("data-model", "Laptop");
  await expect(model).toHaveAttribute("data-lid", "opening");
  await expect(model).toHaveAttribute("data-lid", "open");
  await expect(page.locator(".modelTag")).toHaveText("LT–03");
  await collect("LT-03-open");
  try {
    await button(page, "Pause heartbeat").click();
    await expect(model).toHaveAttribute("data-state", "late");
    await expect(model).toHaveAttribute("data-state", "offline");
    await expect(model).toHaveAttribute("data-fan", "stopped");
    await expect(model).toHaveAttribute("data-lid", "sleep");
    const asleep = await model.screenshot();
    await collect("LT-03-asleep");
    await button(page, "Resume heartbeat").click();
    await expect(model).toHaveAttribute("data-state", "online");
    await expect(model).toHaveAttribute("data-lid", "open");
    await expect
      .poll(async () => (await model.screenshot()).equals(asleep))
      .toBe(false);
  } finally {
    await page.request.post("/api/devices/atlas-03/heartbeat", {
      data: { paused: false },
    });
  }
  await page.locator(".deviceRow").filter({ hasText: "Edge 04" }).click();
  await expect(model).toHaveAttribute("data-model", "Mini PC");
  await expect(page.locator(".modelTag")).toHaveText("MC–04");
  await expect(model).toHaveAttribute("data-state", "offline");
  try {
    await button(page, "Resume heartbeat").click();
    await expect(model).toHaveAttribute("data-fan", "running");
    await expect(model).toHaveAttribute("data-state", "online");
    await expect(model).toHaveCSS("opacity", "1");
    await collect("MC-04-online");
    await button(page, "Pause heartbeat").click();
    await expect(model).toHaveAttribute("data-state", "offline");
    await expect(model).toHaveAttribute("data-fan", "stopped");
    await collect("MC-04-offline");
  } finally {
    await page.request.post("/api/devices/edge-04/heartbeat", {
      data: { paused: true },
    });
  }
});

test("Cancel, Escape and an unchanged name animate out without a write", async ({
  page,
}) => {
  await ready(page);
  const writes = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/rename")) writes.push(r.url());
  });
  const edit = button(page, "Rename device");
  const dialog = page.locator(".renameDialog");
  const input = dialog.getByRole("textbox");
  for (const action of ["Cancel", "Escape", "Save name"]) {
    await edit.click();
    await expect(dialog).toHaveCSS("animation-name", "labelUnfold");
    if (action !== "Save name") await input.fill("Temporary label");
    // Observe the actual exit frames, so an instant unmount cannot pass.
    await dialog.evaluate((el) => {
      window.exitFrames = [];
      const sample = () => {
        if (!el.isConnected) return;
        if (el.classList.contains("cancelling"))
          window.exitFrames.push([
            el.getBoundingClientRect().width,
            Number(getComputedStyle(el).opacity),
          ]);
        requestAnimationFrame(sample);
      };
      sample();
    });
    if (action === "Escape") await input.press("Escape");
    else await button(page, action).click();
    await expect(dialog).toHaveCount(0);
    const frames = await page.evaluate(() => window.exitFrames);
    expect(frames.length).toBeGreaterThan(1);
    expect(frames.at(-1)[0]).toBeLessThan(frames[0][0]);
    expect(frames.at(-1)[1]).toBeLessThan(frames[0][1]);
    await expect(edit).toBeFocused();
  }
  expect(writes).toEqual([]);
  await expect(page.locator(".title h2")).toHaveText("Studio 01");
});

test("rename acknowledges a slow save immediately and animates confirmation only after success", async ({
  page,
}) => {
  await ready(page);
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/devices/studio-01/rename", async (route) => {
    await pending;
    await route.continue();
  });
  await button(page, "Rename device").click();
  const dialog = page.locator(".renameDialog");
  await dialog.getByRole("textbox").fill("Desk A");
  try {
    await button(page, "Save name").click();
    await expect(button(page, "Saving…")).toBeDisabled();
    await expect(button(page, "Cancel")).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await expect(page.locator(".title h2")).toHaveText("Studio 01");
    await expect(page.locator(".renameDialog.saved")).toHaveCount(0);
    release();
    await expect(dialog).toHaveCSS("animation-name", "labelFold");
    await expect(dialog.locator(".primary")).toHaveCSS(
      "animation-name",
      "confirmPop",
    );
    await expect(dialog).toHaveCount(0);
    await expect(page.locator(".title h2")).toHaveText("Desk A");
  } finally {
    release();
    await page.request.post("/api/devices/studio-01/rename", {
      data: { name: "Studio 01" },
    });
  }
});

test("rename unfolds, cancels, handles conflicts and confirms the new label across reload", async ({
  page,
}) => {
  await ready(page);
  const edit = button(page, "Rename device");
  const field = page.getByRole("textbox", { name: "Device name" });
  const save = button(page, "Save name");
  await edit.click();
  await expect(field).toHaveValue("Studio 01");
  await expect(field).toBeFocused();
  await expect(page.locator(".renameDialog")).toHaveCSS(
    "animation-name",
    "labelUnfold",
  );
  await field.fill("  ");
  await expect(save).toBeDisabled();
  await field.press("Escape");
  await expect(edit).toBeFocused();
  await expect(page.locator(".title h2")).toHaveText("Studio 01");
  await edit.click();
  await field.fill("render 02");
  await save.click();
  await expect(page.getByRole("alert")).toContainText("already exists");
  try {
    await field.fill("Edit");
    await field.press("/");
    await field.pressSequentially("Suite");
    await field.press("Enter");
    await expect(page.locator(".renameDialog.saved")).toHaveCSS(
      "animation-name",
      "labelFold",
    );
    await expect(page.locator("dialog")).toHaveCount(0);
    await expect(page.locator(".title h2")).toHaveText("Edit/Suite");
    await expect(page.locator(".deviceRow[aria-current=true]")).toContainText(
      "Edit/Suite",
    );
    await page.reload();
    await expect(page.locator(".title h2")).toHaveText("Edit/Suite");
  } finally {
    await page.request.post("/api/devices/studio-01/rename", {
      data: { name: "Studio 01" },
    });
  }
});

test("the viewer shimmers before revealing the selected model and cancels stale reveals", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    window.reveals = [];
    document.addEventListener("animationstart", (event) => {
      if (event.animationName === "revealDevice") {
        window.reveals.push(event.target.dataset.model);
      }
    });
  });
  await ready(page);
  const wave = page.locator(".studioView .loading");
  const model = page.locator(".machine canvas");
  const select = (name) =>
    page.locator(".deviceRow").filter({ hasText: name }).click();
  const checkReveal = async (type) => {
    await expect(wave).toBeVisible();
    expect(
      await wave.evaluate(
        (el) => getComputedStyle(el, "::before").animationName,
      ),
    ).toBe("deviceWave");
    await expect(model).toHaveCSS("opacity", "0");
    await expect(model).toHaveAttribute("data-model", type);
    // A partial frame distinguishes a fade from a delayed jump to opaque.
    await page.waitForFunction(() => {
      const canvas = document.querySelector(".machine canvas");
      const opacity = Number(getComputedStyle(canvas).opacity);
      return opacity > 0 && opacity < 1;
    });
    await expect(model).toHaveCSS("opacity", "1");
    await expect(wave).toBeHidden();
  };
  await checkReveal("Workstation");
  await select("Studio 05");
  await checkReveal("Workstation");
  await button(page, "Switch to dark mode").click();
  await select("Render 02");
  await checkReveal("Server");
  await page.locator(".deviceRow").evaluateAll((rows) => {
    rows[2].click();
    requestAnimationFrame(() => rows[3].click());
  });
  await checkReveal("Mini PC");
  await expect(model).toHaveAttribute("data-state", "offline");
  expect(await page.evaluate(() => window.reveals)).toEqual([
    "Workstation",
    "Workstation",
    "Server",
    "Mini PC",
  ]);
});

test("the viewer tilts on hover and levels for dragging, controls, exit and reduced motion", async ({
  page,
}) => {
  await ready(page);
  const stage = page.locator(".studioView");
  const model = page.locator(".machine canvas");
  await expect(model).toHaveCSS("opacity", "1");
  const corner = () =>
    page.locator(".tiltViewer").hover({ position: { x: 80, y: 140 } });
  await corner();
  await expect(stage).toHaveCSS("transform", /^matrix3d/);
  await page.mouse.down();
  await page.mouse.move(700, 290, { steps: 6 });
  await expect(stage).toHaveCSS("transform", "none");
  await page.mouse.up();
  await corner();
  await expect(stage).toHaveCSS("transform", /^matrix3d/);
  await button(page, "Zoom in").click();
  await expect(stage).toHaveCSS("transform", "none");
  await expect(model).toHaveAttribute("data-zoom", "1.15");
  await corner();
  await expect(stage).toHaveCSS("transform", /^matrix3d/);
  await page.mouse.move(0, 0);
  await expect(stage).toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await corner();
  await expect(stage).toHaveCSS("transform", "none");
});

test("device hover, search dissolve, shimmer, tilt and number pops work in both views", async ({
  page,
}) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/history?*", async (route) => {
    await gate;
    await route.continue();
  });
  await ready(page);
  await expect(page.locator(".emptyGraph.shimmer")).toHaveCount(3);
  expect(
    await page
      .locator(".emptyGraph.shimmer")
      .first()
      .evaluate((el) => getComputedStyle(el, "::before").animationName),
  ).toBe("ripple");
  release();
  await expect(page.locator(".graph")).toHaveCount(3);
  const search = page.getByLabel("Search devices");
  const items = page.locator(".deviceRow");
  const initial = await items.count();
  await search.fill("Atlas 03");
  await expect(items).toHaveCount(1);
  await button(page, "Clear search").click();
  await expect(page.locator(".search canvas")).toBeVisible();
  await expect(search).toBeFocused();
  await expect(items).toHaveCount(initial);
  await search.fill("Studio");
  await expect(page.locator(".search canvas")).toBeHidden();
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await items.first().hover();
  await expect(items.first().locator(".deviceIcon svg")).not.toHaveCSS(
    "transform",
    "none",
  );
  const card = page.locator(".cpu.reading");
  await card.hover({ position: { x: 30, y: 32 } });
  await expect(card).not.toHaveCSS("transform", "none");
  await expect(card.locator(".number .popNumber")).toHaveCSS(
    "animation-name",
    "readingPop",
  );
  await button(page, "Values").click();
  await expect(card).toHaveCSS("transform", "none");
  await expect(card.locator(".units .popNumber")).toHaveCSS(
    "animation-name",
    "readingPop",
  );
});

test("reduced motion skips tilt, dissolve, number pops and label animations on mobile", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.setViewportSize({ width: 360, height: 810 });
  await ready(page);
  await page.locator(".mobileChoose").click();
  const search = page.getByLabel("Search devices");
  await search.fill("Laptop");
  await search.press("Escape");
  await expect(page.locator(".search canvas")).toBeHidden();
  await expect(search).toBeVisible();
  await page.locator(".mobileChoose").click();
  await button(page, "Rename device").click();
  await expect(page.locator(".renameDialog")).toHaveCSS(
    "animation-name",
    "none",
  );
  await button(page, "Cancel").click();
  await page.locator(".cpu").hover();
  await expect(page.locator(".cpu")).toHaveCSS("transform", "none");
  await expect(page.locator(".cpu .number .popNumber")).toHaveCSS(
    "animation-name",
    "none",
  );
});
