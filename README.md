# Device Monitor

[Open the hosted demo](https://device-monitor-xnu8.onrender.com) · [Test report](docs/Device-Monitor-Test-Report.pdf) · [Device flow](docs/Device-Monitor-Flow.png)

Monitor simulated devices and real Prometheus targets. Switch between absolute readings and graphs, watch the 3D hardware respond to activity, and test an outage without disconnecting a physical machine.

![Device Monitor showing the device list, a workstation model and live resource meters](docs/dashboard.png)

## Run on Render

The [Render Blueprint](render.yaml) creates a free Docker web service and a free PostgreSQL 17 database in Singapore. The database accepts private connections only. Render generates the encryption key for saved Prometheus tokens. Run `npm run setup` locally to create the admin account, then supply only `ADMIN_USERNAME` and `ADMIN_PASSWORD_HASH` as private values during Blueprint setup. Never commit the generated file.

The hosted build runs Prometheus on loopback inside the web container. It scrapes simulated devices every two seconds. Its two-hour history is temporary and may reset on a restart or deploy. To import a real remote target, use **Import from Prometheus → Add Prometheus server** with an authenticated HTTPS URL that the backend can reach. The local Docker demo link works only on your computer.

[Render’s free tier](https://render.com/docs/free) pauses the app after 15 minutes without incoming traffic. Monitoring pauses with it. Free PostgreSQL expires after 30 days. Back up or migrate the database before expiry to retain devices and events. Local and hosted installations have separate databases.

## Run the demo

Use Docker Desktop with Linux containers or Docker Engine with Compose. For a **fresh copy** with no `.env`, run `npm run setup` once with Node 22 or newer. Enter the username and a password of 12–256 characters. The setup command needs no installed npm packages. It generates a random database credential and saves the login name and salted password hash. The ZIP excludes local credentials. For a VM deployment without Node installed, see [Deploy on Oracle Cloud](DEPLOY.md).

If this workspace already has a configured `.env`, keep it and run the following command.

```sh
docker compose up --build -d --wait
```

Open [Device Monitor](http://127.0.0.1:3000) and log in. [Prometheus](http://127.0.0.1:9090) collects history. The first scrape can take several seconds. The dashboard talks only to Node.js. No separate Grafana service or physical devices are needed.

- Use `docker compose ps` to check health and `docker compose logs -f app` to inspect the API.
- Use `docker compose stop` to stop the demo. Run `docker compose up -d --wait` to resume. The named volumes keep the database and metric history.
- To choose different host ports, put `APP_PORT=3010` or `PROM_PORT=9091` in a local `.env` file before starting. The internal service names stay the same.
- The app and Prometheus ports bind to loopback. PostgreSQL, Node Exporter and the dedicated scrape listener stay on the private Compose network. Prometheus itself has no login. Keep it private.

## Try the demo

After a successful login, the heartbeat panel zooms and fades into the dashboard in the selected theme. The app gives the 3D renderer up to 900 ms to draw its first frame before the transition. A session refresh, failed login or device with reduced motion enabled skips the zoom. Log out and sign back in to replay it.

1. Start with **Studio 01**. The dashboard initially lists six devices. **Edge 04** starts offline to demonstrate its recovery. Search by name or type, or press `/` to focus search. On narrow screens use the device selector.
2. Drag to rotate or focus the model and press the arrow keys. Pinch, use the zoom buttons or press + and − to zoom. Double-click, press Home or select **Reset view** to return to the starting angle and size. Reduced motion and a static fallback keep the readings usable without animation or WebGL.
3. **Graphs** opens with 15 minutes of history. Choose **1 min** to see changes sooner, or choose 5 minutes or 1 hour. **Values** swaps the plots for meters. The view stays selected across device changes until you reload the page. Both views show absolute readings when available.
4. Use **Pause heartbeat** on a running device. One missed signal shows **Signal late** with the last known values. After six seconds from the last signal, the device goes **Offline**, readings become unavailable and the fan winds down. The activity list records the outage.
5. Select **Resume heartbeat**. The next fresh signal restores the device immediately. Check the recovery event and the gap in the graph. The other devices keep reporting.
6. Open **Add device → Simulator**, set a unique name and hardware capacities, then select **Create device**. Use **Add device → Prometheus → Demo devices** for Relay 07, Orbit 08 or Render 09. These simulated devices use the same heartbeat mechanism.
7. Use the sun or moon button for light and dark modes. The browser remembers this preference. The selected device persists for the tab session. A page reload does not restart a paused device. Its pause state and outage events also survive a backend restart.
8. Select **Rename** beside the device details (the pencil icon on small screens). Enter a unique name up to 40 characters and press Enter or **Save name**. A checkmark confirms the save. Cancel, Escape or saving an unchanged name closes the editor without writing to the database. Renaming keeps the same device ID, heartbeat, history and Prometheus connection.
9. Choose the trash button and confirm **Remove device**. A local simulator stops reporting and stays archived, including after restart. Removing an import only removes it from the dashboard. Its original source keeps operating and can be imported again.

Move your mouse across a resource card to tilt it, or across the sidebar to highlight a device. The percentages and absolute readings pop when their displayed values change. Select **Clear search** or press Escape in the search field to dissolve the query and restore the list. Loading indicators stop when the model or graph becomes available. The operating system's reduced motion setting disables these effects.

| Device | What to look for |
| --- | --- |
| Studio 01 · WS–01 | Rotate upward to see the curve of the Sagenex ultrawide display, then turn the tower to see the fans and GPU light through the glass. |
| Render 02 · SR–02 | Pause the heartbeat. The green trace weakens to amber and then flatlines in red. Five drive lights restart in sequence on recovery. |
| Atlas 03 · LT–03 | Select the laptop to watch the lid open and the Sagenex screen light up. The lid lowers on an outage and reopens on recovery. Switch away and back to replay the opening. |
| Edge 04 · MC–04 | Select **Resume heartbeat** to start the turbine. CPU activity changes the dial position, rotor speed and animated display. |

The models illustrate device status and usage. Fan speeds, the drive lamps, the waveforms and the dial are visual effects. The resource cards show the readings from the simulator or the selected Prometheus target.

## Import real data

Open **Import from Prometheus** under the device list or **Add device → Prometheus → Live targets**. Select **exporter:9100**, give it a name, select the hardware model and choose **Import device**. The bundled exporter reads CPU and memory from Docker's Linux environment. On Docker Desktop this measures the Linux VM. Windows host readings require a Windows exporter. An unavailable measurement such as GPU is marked **Unavailable**.

![Real target discovery dialog](docs/import.png)

### Connect a Prometheus server by link

1. Open **Import from Prometheus → Add Prometheus server**. Paste the base address, such as `https://metrics.example.com`. A path prefix or a link ending in `/api/v1/targets` also works.
2. If the server requires authentication, paste only the read-only bearer token in the separate field. Keep usernames, passwords, keys and query parameters out of links.
3. Select **Test & connect**. The dashboard checks the active targets and instant query APIs, saves the connection and selects the first new target. Choose its name and model, then **Import device**. Changes take effect immediately without an environment file edit, restart or build.
4. To replace a token, select the URL under **Saved servers**, enter the new token and connect again. To disconnect, remove devices imported from that server first, then use the plug button next to the server. Disconnecting leaves Prometheus running.

To try this with a second Prometheus server on the same PC, start the optional local demo profile.

```sh
docker compose --profile demo up -d --build --wait
```

Select **Use local demo link** or paste `http://metrics-lab:9090` in the form. Leave the token blank. Select **Lab Linux** to monitor the same Linux Node Exporter through a separate Prometheus process. The address only resolves on the dashboard's Docker network. Stop the demo services with `docker compose --profile demo stop`.

![Prometheus connection form](docs/connect.png)

The dashboard backend must be able to reach the server over IPv4. Public links and bearer tokens require HTTPS. Local Compose also permits private network addresses on ports 443, 9090 and 9091, with plain HTTP limited to 9090 and 9091. For a second instance on a Docker Desktop host, try `http://host.docker.internal:9091` if the host accepts connections from Docker. The cloud version requires a reachable public HTTPS endpoint. Use an authenticated endpoint and keep the exporter private.

The dashboard saves up to eight links in PostgreSQL. It encrypts tokens with AES-256-GCM using a separate key kept in the `connection_keys` Docker volume. Preserve that volume with local backups. For a cloud instance set a stable random `CONNECTION_SECRET` as a service secret before connecting servers. The URL and target names are visible to the signed-in operator. The API never returns stored tokens.

### Add an exporter to the bundled server

- In `prometheus.yml`, add a job under `scrape_configs` for a reachable private exporter. For example, use the following block for a [Windows exporter](https://github.com/prometheus-community/windows_exporter) on the Docker Desktop host, with its CPU and memory collectors enabled. Limit firewall access to the monitoring network. Run `docker compose restart prometheus`, confirm the new target in [Targets](http://127.0.0.1:9090/targets), then refresh the import list.

```yaml
  - job_name: windows-pc
    static_configs:
      - targets: ["host.docker.internal:9182"]
```


The server needs read access to the [Prometheus HTTP API](https://prometheus.io/docs/prometheus/latest/querying/api/) for active targets, instant queries and range queries. Import selects an existing scrape target. It does not install an exporter or modify a remote Prometheus configuration.

For an imported device, Prometheus checks whether it can collect metrics from the exporter. The first two failed scrapes show **Signal late** with a counter and the last available readings. The third consecutive failure shows **Offline**, clears current readings and records one outage. A successful scrape restores **Online** and resets the counter. A short interruption that clears before the third failure creates no outage event. Missing samples leave gaps in the graphs.

**Unknown** means the server could not verify the target's health. An exporter or network failure can make a running VM appear offline. Real targets have no pause button. The backend checks Prometheus independently of open tabs, every three seconds or sooner for faster targets. If the entire monitor goes down, an independent monitor is needed to detect that outage.

## How it works

| Component | Responsibility |
| --- | --- |
| React, TypeScript and Vite | The inventory, search, filters, settings form, accessible readings and charts. Express serves the production build. |
| Three.js | A desktop and tower, stacked rack server, hinged laptop and compact mini PC. Fans, power keys, lights, displays and bar meters respond to activity. Animation pauses out of view. |
| Node.js and Express | A simulator sends a signal every 2 seconds. A separate check runs every 500 ms and compares server time with the last signal. A state change reaches React through Server-Sent Events. |
| PostgreSQL | Keeps device identity, hardware configuration, imports, saved Prometheus URLs, encrypted tokens, archived records, pause state and events. A state transition and its event commit together. |
| Prometheus | Scrapes `app:3001/metrics` and `exporter:9100` every 2 seconds. Stores graph samples separately from PostgreSQL. |

A browser disconnect makes the displayed state unconfirmed. A Prometheus interruption affects discovery and historical queries. Neither should record a device outage. The simulator and detector run in one Node process, so monitoring also stops if that process is down. Run one app replica for this demo.

## Login and security

![Login screen](docs/login.png)

There is one configured account, with no signup or public password-reset route. To rotate it, run `npm run setup` again, then `docker compose up -d --build --wait`. This preserves the existing database password. Keep the original `.env` backed up privately. It contains secrets and may sync if the project folder is synced. Never publish it, paste resolved Compose configuration into issue reports, or distribute browser traces with real credentials.

- Node verifies passwords with a random 16-byte salt, [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) with N = 131072, r = 8, p = 1 and a constant-time comparison. The limit is six failed attempts per source IP in a one-minute window. At most two verifications run simultaneously in Compose and one in the single-container deployment.
- The server issues a random 256-bit session ID in an HttpOnly, SameSite=Strict cookie. Sessions last up to 12 hours in server memory. Logout invalidates the session across tabs. Restarting the app invalidates all sessions. Cookies use HTTP only for local loopback or a private tunnel. Use TLS and `SECURE_COOKIES=true` before making the dashboard publicly accessible.
- Browser-facing inventory, device controls, events, history, live streams and metrics require a session. State changes reject cross-site browser requests. The production server sets a content security policy, disables embedding and MIME sniffing, and suppresses referrers. The health probe is public. This is a single-user demonstration, with no MFA or multi-user authorization.

## Development and verification

The container build uses Node 22. Install Node and npm, then run `npm ci`. Use `npm run build` for type checking and production assets. With Compose running, `npm run dev` serves Vite on loopback and proxies `/api` to port 3000. For an independent API, set `DATABASE_URL` and `PROMETHEUS_URL`, then use `node --env-file=.env server/index.js`. The API creates its schema and sample records on startup.

See the [API reference](API.md) for the measurement definitions and request examples. See [Testing and results](TESTING.md) for the full automated suite, Postman walkthrough, test evidence and limitations.
