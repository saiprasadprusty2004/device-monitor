# Device Monitor HTTP API

The default local origin is [http://127.0.0.1:3000](http://127.0.0.1:3000). The Express server serves the React app on the same origin. Use JSON for POST requests. Times in device and event JSON are Unix milliseconds. Graph timestamps use Prometheus Unix seconds.

Log in first. Send the returned session cookie on subsequent requests, including the live event stream. The `/api/health`, `/api/login` and `/api/logout` routes are available without a session. The remaining API routes require authentication. Avoid logging request bodies or cookies.

| Method and path | What it returns |
| --- | --- |
| `GET /api/health` | A database probe returning `{"ok":true}` when reachable. Prometheus availability is independent. |
| `POST /api/login` | Submit the configured `username` and `password` as JSON strings. Returns the username and sets an HttpOnly session cookie. |
| `GET /api/session` | The current username, or 401 when signed out. |
| `POST /api/logout` | Send `{}` to revoke the session, clear the cookie and end any live streams using this session. |
| `GET /api/devices` | Current server time and visible device snapshots as `{now,devices}`. |
| `GET /api/devices/:id` | One visible device, including capacity, state and readings. |
| `POST /api/devices` | Creates a simulator and returns its device record with HTTP 201. |
| `POST /api/devices/:id/rename` | Send `{"name":"Edit suite"}` to change the dashboard label and receive the updated device. The name is trimmed and must contain 1–40 characters without control characters. Invalid names return 400, absent devices return 404 and case-insensitive name conflicts return 409. The ID, history and Prometheus labels stay unchanged. |
| `DELETE /api/devices/:id` | Removes a device and returns 204. A removed import is eligible for discovery again. A missing or previously removed device returns 404. |
| `GET /api/targets` | Returns available `targets`, saved server URLs in `sources`, the existing environment configuration flag `external` and unreachable server names in `errors`. The optional local demo adds `demoLink`. |
| `POST /api/targets/connect` | Accepts `{"url":"https://metrics.example.org"}` and an optional `token`. Checks active targets and an instant query for `up` before saving. Returns the normalized URL, available target count and first available ID, if any. A successful reconnect replaces the saved credential. |
| `POST /api/targets/disconnect` | Accepts the stored `url` and returns `{"ok":true}`. Returns 409 until all imported devices for that source are removed. |
| `POST /api/targets/import` | Accepts a returned target `id` and optional display `name` and hardware `type`. Rechecks discovery and returns the same record on repeated imports. |
| `GET /api/discovery` | Compatible simulator IDs returned by Prometheus that have yet to be added to the dashboard. |
| `POST /api/import` | Accepts `{"id":"relay-07"}`. Repeating a successful import returns the same record with HTTP 200. |
| `POST /api/devices/:id/heartbeat` | Accepts `{"paused":true}` to stop signals or `{"paused":false}` to resume. Returns the device, including the last signal time. |
| `GET /api/devices/:id/events` | Up to 50 events, newest first. Each has `kind` and `at`. Kinds are created, imported, removed, offline and recovered. |
| `GET /api/devices/:id/history?minutes=15` | A time window with CPU, GPU and RAM percentages. Accepts 1, 5, 15 or 60 minutes. |
| `GET /api/live` | A server-sent event stream. Each message contains the full snapshot, including on reconnect. |
| `GET /metrics` | Prometheus text exposition for demo devices, including discoverable simulators. Prometheus uses the separate private listener on `app:3001`. |

## Example simulator

Send this body to `POST /api/devices`.

```json
{
  "name": "Edit suite",
  "type": "Workstation",
  "cores": 16,
  "vram": 12,
  "ram": 32
}
```

Use a unique name of 1–40 characters. Valid types are Workstation, Laptop, Server and Mini PC. Use whole numbers between 1 and 256 for logical cores and video memory in GiB. RAM accepts 1–2048 GiB. Save the returned `id` to address the device.

## Live target mapping

Discovery calls [Prometheus active targets](https://prometheus.io/docs/prometheus/latest/querying/api/#targets) and uses the configured server, job and instance as the identity. Use unique job and instance combinations. A changed server URL or changed labels create a different identity. A live device has `source: "target"`, a server name, job, instance, scrape interval `step` in seconds, and `lastSeen` in milliseconds for the latest observed successful scrape. Zero indicates no observed success. Live targets reject heartbeat controls with 409.

The backend polls at the fastest imported target's interval, capped at three seconds and rounded up to whole seconds. For targets, `lastScrape` identifies the last observed attempt in epoch milliseconds. `lastSeen` only advances on success. `failedScrapes` counts consecutive failures up to three. Repeated observations of one timestamp count once. When a poll may have skipped scrapes, the backend checks the target's raw `up` samples. If the source does not expose those samples, it counts only distinct failures observed through the targets API.

| Observation | Status | Readings and events |
| --- | --- | --- |
| Successful scrape | `online` | Reset the count. Log recovery only for a confirmed outage. |
| One or two failed scrapes | `late` | Retain any last known readings. No outage event. |
| Three or more consecutive failures | `offline` | Clear readings. Log one outage. |
| Unreachable Prometheus, missing target or unverified health | `unknown` | Clear readings without counting a failure or recovery. |

The dashboard stores counter changes in PostgreSQL. A successful scrape can still return an empty metrics object if the exporter supplies none of the supported series. Missing capacities are null and missing readings are omitted. The graph excludes failed samples even while the numeric display retains last known values.

| Measurement | Exporter series and conversion |
| --- | --- |
| CPU | One minus the mean rate of idle seconds from `node_cpu_seconds_total` or `windows_cpu_time_total`. The rate window is at least 10 seconds or four scrape intervals. Count idle series for logical CPUs. |
| RAM | Subtract available from total for `node_memory_MemTotal_bytes` and `node_memory_MemAvailable_bytes`, or `windows_memory_physical_total_bytes` and `windows_memory_available_bytes`. Divide bytes by 2³⁰ for GiB. |
| GPU | Average `DCGM_FI_DEV_GPU_UTIL` for matching job and instance labels. Multiply the percent by 10 for equivalent busy milliseconds per second. Use summed `DCGM_FI_DEV_FB_USED` and `DCGM_FI_DEV_FB_FREE` in MiB to derive VRAM. Separate GPU targets are not joined automatically. |

The bundled [Node Exporter](https://github.com/prometheus/node_exporter) enables CPU and memory collectors. Other exporters may supply [Windows memory](https://github.com/prometheus-community/windows_exporter/blob/master/docs/collector.memory.md) or [NVIDIA GPU metrics](https://docs.nvidia.com/datacenter/dcgm/latest/gpu-telemetry/dcgm-exporter.html). History for real devices uses `query_range` with an `up == 1` filter and returns a `step` in seconds. Simulator history uses raw Prometheus sample timestamps.

## Reading simulator telemetry

- `cpu`, `gpu` and `ram` are percentages. An average load of 30% on eight logical cores equals 2.4 occupied cores, sent as `coresUsed`.
- `gpuMs` is simulated busy time per one-second sample. A reading of 60% means 600 ms/s. `vramUsed` is a separate simulated measure of memory consumption.
- `ramUsed` and `vramUsed` use GiB. The device record includes the corresponding total capacities.
- During a late signal, values refer to the previous heartbeat. Offline devices return `metrics: null`. A missing sample leaves a gap in the chart.
- A history response contains `start`, `end` and `data`. Each array under `data.cpu`, `data.gpu` or `data.ram` contains pairs of sample time and percent.

## Errors

The JSON error body has an `error` string. Invalid values or malformed JSON return 400, invalid sessions return 401, cross-site browser writes return 403, unknown devices return 404, duplicate names return 409, non-JSON POSTs return 415 and excessive login attempts return 429. Simulator discovery and history return 503 when Prometheus cannot answer. Live discovery reports individual failures in `errors`. Simulated heartbeats continue during that interruption.

Use the [Postman collection](postman/monitor.postman_collection.json) with the [local environment](postman/local.postman_environment.json) to try the full sequence.
