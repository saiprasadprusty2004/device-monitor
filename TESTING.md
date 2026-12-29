# Testing Device Monitor

## Prometheus warning and outage checks on 29 December 2026

All **77 automated tests** and **33 Postman assertions** passed in `npm run test:all`. This included 42 Vitest and Supertest checks, 9 Docker integration tests and 26 Playwright tests in Chrome. Newman ran 19 requests. [Read the selected test output](docs/prometheus-test-run.txt).

I tested the change locally with PostgreSQL, Prometheus and a Linux Node Exporter in disposable Docker containers. Only the test exporter was paused. No test stopped the Oracle exporter or changed the hosted dashboard.

| Observation in Chrome | Dashboard result |
| --- | --- |
| First recorded failure | The heading and sidebar showed **Signal late**. The 3D server turned amber and the counter showed **1/3**. |
| Second failure | **2/3** appeared. The last readings stayed at 41.7% CPU and 1.35 GiB RAM in the API. |
| Third consecutive failure | The server turned red, the fan stopped and the readings became unavailable. There was one outage event. |
| First successful scrape | The status returned to **Online** and the counter reset. The activity log showed one recovery. CPU usage may need another sample to calculate its rate. |

In the two-second test, Prometheus recorded `up` values of `1, 0, 0, 0`. The dashboard's three failure timestamps matched those samples. The last good scrape stayed fixed throughout the warning and outage.

I repeated the test locally with the same three-second scrape interval as the Oracle VM. One failure followed by success produced no outage. Three consecutive failures produced one outage, followed by one recovery on the next successful scrape. The Docker integration tests also verified that restarting the API during an outage did not create duplicate events.

To reproduce this locally, import **exporter:9100** and choose **Server**. Select **Graphs → 1 min**. From the project directory run `docker compose pause exporter`, wait for **Offline**, then run `docker compose unpause exporter`. The activity log should contain a single outage followed by recovery. Repeat and unpause after the first warning to check that a short interruption creates no outage.

## Local 3D viewer checks on 29 December 2026

All **72 automated tests** and **33 Postman assertions** passed in `npm run test:all`. This included 37 Vitest and Supertest API tests, 9 Docker integration tests and 26 Playwright tests in Chrome. After moving the wave to a separate animation layer and adjusting the timing for slower devices, I reran `npm run test:acceptance`. All 26 browser tests and 33 assertions across 19 Newman requests passed again. [Read the selected test output](docs/viewer-test-run.txt).

The model now stays hidden during a moving dot pattern. The reveal waits for a rendered frame of the selected device. Changing the selection cancels a pending reveal. Mouse movement tilts the panel, and dragging or using the controls levels it.

| Check | How to reproduce | Expected result |
| --- | --- | --- |
| Loading | Sign in, select Studio 05 from Studio 01, then select Render 02. Repeat in dark mode. | The dots move before the canvas fades from transparent to opaque, including when switching between two workstations. |
| Quick selection | Select Atlas 03 and immediately select Edge 04. | Only the offline Mini PC finishes appearing. Normal telemetry updates leave it in place. |
| Interaction | Hover near opposite corners, then drag the model, zoom in, and move outside the panel. | Tilt follows the mouse. The panel levels for dragging, controls and pointer exit. Zoom reaches 1.15×. |
| Accessibility | Enable reduced motion and try the four device types. Disable WebGL in a separate run. | Reduced motion skips the animated reveal and tilt. Without WebGL, the static icon replaces the shimmer and graphs still work. |

In a separate 16-second Chrome recording, I sampled opacity on animation frames as I selected the server, laptop, Mini PC and workstation. The first frame with the canvas hidden occurred 21–33 ms after the click. All four selections showed intermediate opacity values. The models reached full opacity in 1.21–1.32 seconds including geometry creation and rendering. These are local observations with screen capture active. Timing varies with browser and hardware.

## Local rename and motion checks on 29 December 2026

All **70 automated tests** and **33 Postman assertions** passed in the local `npm run test:all` run. This includes 37 API tests with Vitest and Supertest, 9 Docker integration tests with Testcontainers and 24 Playwright browser tests in Chrome. Newman ran 19 requests. The tests used isolated containers, disposable PostgreSQL data and a Linux exporter. They made no changes to the hosted dashboard or Oracle VM.

After simplifying the panel's shadow and ruler, I ran `npm run test:acceptance` again. All 24 browser tests and 33 Postman assertions passed. [View the test output](docs/interaction-test-run.txt).

I also sampled editor width and opacity on each animation frame in headless Chrome with software rendering. Across six openings in light and dark mode, the longest observed interval during opening dropped from 60 ms to 33 ms. Previously Cancel removed the panel before a visible exit frame. The four final Cancel runs showed 33–34 distinct widths before the dialog closed. The first Save run had one 48 ms interval. These timings reflect this local check and can vary with browser, display and load.

| Area | What the tests checked |
| --- | --- |
| Rename API | Authentication, cross-site rejection, name length, blank and duplicate names, missing devices, competing writes and a failed save. |
| Persistence | A renamed simulator remained paused and offline after a restart. A renamed Prometheus device retained its ID, server, instance and job and delivered live RAM and history after restart. |
| Editor | Focus and selection, Escape, duplicate feedback, Enter to save, the opening and confirmation animations, updated sidebar and heading, and reload. |
| Cancel | Sampled the panel width and opacity across frames before removal. Cancel, Escape and saving an unchanged name all shrank and faded the panel, returned focus and made no rename request. |
| Save | Delayed the API response and checked that saving feedback appeared, Escape could not interrupt the request and the name stayed unchanged until success. The editor then showed confirmation and folded away. |
| Motion | Simultaneous state changes in the heading and inventory, sidebar hover, pointer tilt and reset, number animations in Graphs and Values, search clear and interruption, and a delayed graph response. |
| Accessibility | Reduced motion disabled effects on mobile. Clearing with Escape kept focus in the expanded search field. |

I reviewed both themes and checked the layout at 320, 360, 390, 620, 621, 768, 896, 1024, 1121 and 1366 pixels. The Rename control stayed clear of the heartbeat button, with no horizontal page overflow. The local walkthrough uses an isolated simulator and briefly delays one history request to show the loading effect.

## Local 3D dashboard verification on 29 December 2026

All 62 automated tests and 33 Postman assertions passed. The full `npm run test:all` run covered the four models and graph selection. After the final keyboard, Sagenex artwork and laptop hinge changes, `npm run test:acceptance` rebuilt the frontend and reran all browser and Postman checks. Both commands exited with code 0. [Read the test summaries and individual browser results](docs/studio-test-run.txt).

| Check | Passed | Failed | Duration |
| --- | ---: | ---: | ---: |
| API · Vitest and Supertest | 34 | 0 | 1.80 s |
| Integration · Docker and Testcontainers | 9 | 0 | 60.06 s |
| Browser · Playwright in Chrome | 19 | 0 | 1.6 min |
| Postman · Newman, 19 requests | 33 assertions | 0 | 11.5 s |

The API and integration times come from the full run. The browser and Postman times come from the final acceptance run. Container build times are excluded. The tests used isolated containers and temporary accounts.

- **Graphs** opened by default. Values remained selected after live updates and device changes. Reloading restored Graphs.
- **Server** tests sampled the rendered green, amber and red display pixels through an outage and recovery. They also checked the fans, zoom, keyboard reset, reduced motion and mobile controls.
- **Laptop** tests followed the opening hinge, sleep state and reopening after a fresh heartbeat. The reduced-motion check verified the open position without requiring movement.
- **Mini PC** tests started and stopped the simulated turbine through heartbeat recovery and loss.
- **Workstation** tests compared live frames, checked the fan stopped during an outage and verified recovery. A separate visual review covered the curved screen, white and orange keyboard, Sagenex branding on both displays and light and dark themes.

The local layout check found no horizontal overflow or overlap between the zoom controls and heartbeat controls at 320, 375, 621, 768, 896, 1024, 1121, 1366 and 1600 pixels. TypeScript, Vite and Prettier checks passed. No remote deployments or changes to the Oracle VM were part of these checks.

## Login transition update

The [login update](https://github.com/saiprasadprusty2004/device-monitor/commit/dcec7b6465b9534231ec34c4cc15d166a701a7ef) passed 34 API tests, 9 integration tests, 15 browser tests and all 33 assertions in 19 Postman requests. The run finished with no failures. See the [latest verification log](docs/login-test-run.txt).

The login transition lasts 655 ms including the initial 100 ms confirmation. The light and dark checks inspect both animation starts, verify the background against the selected theme and check that the model has rendered. Reduced motion bypasses the transition.

In a separate hosted check in headless Chrome, the longest observed requestAnimationFrame gap after the initial hold was 7 ms on the light desktop view and 14 ms on the dark mobile viewport. Both runs ended with an active 3D fan and no JavaScript errors. These timings are a sample from one computer using software WebGL. They do not guarantee a frame rate on other devices.

## Original deployment results on 28 December 2026

**The full `npm run test:all` run exited successfully.** All 58 automated tests passed. Newman also completed all 19 Postman requests and 33 assertions. There were no failed or skipped checks in the full run.

| Check | Passed | Failed | Skipped | Suite duration |
| --- | ---: | ---: | ---: | ---: |
| Vitest and Supertest | 34 | 0 | 0 | 1.82 s |
| Docker integration with Testcontainers | 9 | 0 | 0 | 61.32 s |
| Playwright in Chrome | 15 | 0 | 0 | 48.1 s |
| Postman assertions in Newman | 33 | 0 | 0 | 10.9 s |

The ninth integration test exercises the standalone Render image. It checks embedded Prometheus discovery, graph data, private address restrictions and suppression of the internal monitoring target. Render's published Blueprint schema accepted the deployment file.

### Hosted verification

After the deployment of commit `0ff6f2d`, a separate HTTPS check verified the login page and PostgreSQL health, HTTP 401 before login, successful login, Secure and HttpOnly session cookies with SameSite Strict, six seeded devices, three discoverable demo devices, graph history with 22 samples for each resource on Studio 01, consecutive live events, logout and HTTP 401 on session reuse. No real VM was attached. These checks are separate from the 58 automated tests.

TypeScript, Vite, Docker image builds, Compose configuration, service health checks, `promtool check config` and Prettier passed. The local Node Exporter was running with an online scrape. The production dependency check `npm audit --omit=dev` reported zero known vulnerabilities at the time of testing. Development dependencies were outside this audit. The durations above exclude Docker image builds. [Read the test output](docs/test-run.txt) for the suite summaries, browser checks, HTTP responses and Postman assertion results.

The host ran Windows 11, Node.js 23.1.0, Docker Engine 29.8.0 and Compose 5.5.1. The application container ran Node.js 22.24.0 with PostgreSQL 17.12 and Prometheus 3.5.0. The browser checks ran on Chrome 142.0.7444.163.

An additional browser review verified that dragging the paused model changed its view. There was no horizontal page overflow at widths of 320, 390, 621, 768, 896, 1024, 1366 or 1600 pixels. No JavaScript errors were reported during the review. See the [rotated offline device](docs/offline.png) and [import dialog](docs/import.png).

The local review covered [desktop login](docs/login.png), [mobile login](docs/login-mobile.png), the zoom on successful login, and a second Prometheus instance at `http://metrics-lab:9090`. The [connection form](docs/connect.png) returned one active target, **Lab Linux**, from the Docker Linux exporter. Both Prometheus configuration files passed `promtool check config`. The separate setup check ran the hidden password prompt in an isolated folder and verified the generated configuration. Docker manifests for all four images included Linux ARM64.

## Reproduce the verification run

Use Docker with Linux containers, Node.js 22 or a compatible newer version, npm and Google Chrome. The Playwright config selects installed Chrome by default. For Chromium, run `npx playwright install chromium` and set `BROWSER_CHANNEL=chromium` before testing.

```sh
npm ci
npm run test:all
```

The full command runs the production build, API tests, integration tests and the browser and Postman checks. The container suites use a separate network, dynamic ports and disposable data. They do not pause devices or add test records in your running demo. An initial run needs network access to fetch packages and Docker images.

| Command | Coverage and expected result |
| --- | --- |
| `npm run build` | TypeScript checks the frontend. Vite bundles it with a separate chunk for Three.js. |
| `npm test` | Vitest and Supertest run in process with test storage and a controllable clock. No Docker requirement. |
| `npm run test:integration` | Starts isolated Node.js, PostgreSQL, Prometheus and Node Exporter containers. Tests restart the API and stop both the exporter and Prometheus. |
| `npm run test:acceptance` | Builds a clean test stack and runs Playwright plus the Postman collection through Newman. |
| `npx playwright show-report` | Opens the last local HTML report with screenshots. Failure traces are retained under `test-results`. |

## What each suite verifies

### API and simulator

The API suite checks database health, inventory visibility, capacity conversions and hardware limits. It includes 43,200 simulated readings at two-second intervals, duplicate names, malformed JSON, incorrect content types, missing devices and invalid heartbeat commands.

Prometheus link tests cover URL normalization, blocked local and metadata addresses, HTTP token rejection, encrypted storage and the association between a token and its server. The Docker test connects to a real Prometheus API through a separate network alias, saves the link twice, imports a target, restarts Node and verifies that the device comes back online. It checks that disconnecting an in-use server returns 409 and that removing the imported device permits disconnection.

Timing checks cover 1,999 ms, 2,000 ms, 5,999 ms and 6,000 ms after the last signal. Pausing stops new readings. The last known values remain marked until timeout. A second missed interval after timeout cannot log a duplicate outage. Resuming early avoids a false outage. The tests also stop the sender without setting its pause flag to verify that signal age controls the decision.

Discovery checks cover missing and repeated imports, unexpected device IDs, unavailable Prometheus and invalid graph windows. Inventory and last heartbeat remain available in the metrics export during an outage.

Security cases check unauthenticated requests, forged cross-site writes, rejected logins, rate limiting, HttpOnly and SameSite cookie attributes, logout and 12-hour expiry. Tests also check deletion, simulator name reuse and rediscovery. A stubbed external server verifies credential scoping, escaping label values and rejecting browser-supplied URLs. The real bundled Prometheus and exporter run in the Docker suite.

### Integration

1. Read actual Prometheus samples, make two concurrent imports and verify one device and one import event in PostgreSQL.
2. Create a device, stop its signals and wait through the timeout. Restart the API container, confirm the device is still paused, then recover. Check event order and a real gap in the CPU series.
3. Remove a seeded simulator and restart the app. Confirm the simulator stays archived. Old session cookies must be rejected on every restart.
4. Import Node Exporter, verify real CPU and memory values and history, check missing GPU, reject simulated controls, restart the API, then remove and reimport the target.
5. Pause only the test exporter. Check **Signal late**, the last good reading, and no outage event. After the third failed scrape, verify **Offline** and cleared readings. Restart the API during the outage, unpause the exporter and check the event list for a single outage and recovery.
6. Stop Prometheus. Verify the graph API returns HTTP 503 while simulated heartbeats continue to advance and the real target is marked unknown.

### Browser

Chrome switches to light mode on desktop and dark mode on mobile. At both animation starts it checks that the first model frame has rendered, the background matches the selected theme, the instrument uses the right palette and there is no overlay or circular mask. The dashboard becomes interactive after the zoom. A refresh skips both effects. A separate mobile test verifies that reduced motion disables the login animation. The Prometheus check pastes a link, handles a rejected address, finds live targets and disconnects the server at mobile width.

Playwright exercises inventory filtering and search, the details panel, simulator creation, persistence across reload, Prometheus import, graph window selection, heartbeat loss and recovery. It compares two captured model frames during activity and checks the stopped fan state, offline label, unavailable readings and activity events. It also covers reduced motion, keyboard rotation, mobile selection, WebGL fallback, browser disconnection, duplicate submissions and recovery after a graph service interruption.

The browser run also exercises a rejected login, successful login, session persistence, sign-out across two tabs, theme persistence, four different Three.js model frames and resizing during reduced motion. It imports the live exporter, checks actual readings, cancels removal, confirms removal, reloads and verifies rediscovery. An outage check reloads the page while a simulator is offline and verifies it stays offline until resumed.

### Postman

Import [the collection](postman/monitor.postman_collection.json) and [the environment](postman/local.postman_environment.json). Set private local values for `username` and `password`. Keep the cookie jar enabled, select the environment and run the collection in order. The creation request stores its returned ID. The graph request waits three seconds for collection and the outage check waits seven seconds to cross the timeout. The last steps remove the test simulator, log out, and check for HTTP 401.

Use `npm run test:acceptance` for a repeatable clean run. It supplies disposable credentials automatically. For a standalone `npm run test:e2e` run, set `TEST_USERNAME`, `TEST_PASSWORD` and `DASHBOARD_URL` for an isolated seeded instance. Standalone Newman runs need a private environment containing credentials. Avoid storing real credentials in the tracked environment file. Standalone tests can change records on the target instance.

## Issues resolved during verification

- Docker Desktop needed the Windows Virtual Machine Platform feature. Enabling it and restarting the PC restored the WSL 2 engine.
- Docker assigned a different host port after a test container restart. The test client now reads the current mapping.
- The 3D renderer could skip the frame that marked the fan as stopped. It now commits the final state before idling. The browser test restores its simulator even after a failure.
- Chrome could keep an existing event stream alive when the browser went offline. The dashboard now listens for browser connectivity changes, marks state unknown and reconnects with a fresh snapshot.
- Resizing a stationary WebGL model could clear its frame. The renderer now redraws after a resize.
- The live import test initially matched two device type fields. The corrected test selects the visible drop-down by accessible role.
- The setup prompt initially conflicted with Windows terminal input mode. It now reads both fields in a single terminal session and restores the terminal on exit.

## Evidence and limits

See the [workstation](docs/dashboard.png), [server](docs/server.png), [laptop](docs/laptop.png), [mini PC](docs/mini-pc.png), [dark graph view](docs/graphs.png) and [mobile layout](docs/mobile.png). Chrome ran headlessly with software WebGL. The suite exercised a real Linux Node Exporter and local Prometheus servers. Bearer authentication was simulated. A remote Prometheus server, Oracle VM integration, Windows and NVIDIA exporters, physical GPU frame rates, other browsers and a security penetration test were outside this run.
