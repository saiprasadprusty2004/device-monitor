import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  Check,
  X,
  RefreshCw,
  Plus,
  Download,
  Radio,
  Link2,
  Unplug,
  ArrowLeft,
} from "lucide-react";
import { api, useResource, type Device } from "./api";

export function AddDevice({
  initial,
  close,
  added,
}: {
  initial: "create" | "live";
  close: () => void;
  added: (d: Device) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"create" | "import" | "live">(initial);
  const [message, error] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, update] = useState(0);
  const [pick, select] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [notice, setNotice] = useState("");
  const [address, setAddress] = useState("");
  const live = useResource<{
    targets: Pick<
      Device,
      "name" | "id" | "instance" | "server" | "job" | "status"
    >[];
    errors: string[];
    sources: string[];
    demoLink?: string;
    external: boolean;
  }>(mode === "live" ? "targets" : "", 10000, String(refresh));
  const target =
    live.data?.targets.find((t) => t.id === pick) ??
    (!pick ? live.data?.targets[0] : undefined);
  const list = useResource<Device[]>(
    mode === "import" ? "discovery" : "",
    0,
    String(refresh),
  );
  const id = list.data?.find((d) => d.id === pick)?.id ?? list.data?.[0]?.id;
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function showConnection(open: boolean) {
    setConnecting(open);
    setAddress("");
    setNotice("");
    error("");
  }
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    error("");
    try {
      const result = await api<{ count: number; first?: string }>(
        "targets/connect",
        {
          url: address,
          token: String(fields.get("token") || "").trim(),
        },
      );
      showConnection(false);
      setNotice(
        "Connected · " +
          result.count +
          (result.count === 1 ? " new target" : " new targets"),
      );
      select(result.first ?? "");
      update((r) => r + 1);
    } catch (e) {
      error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function disconnect(url: string) {
    setBusy(true);
    error("");
    try {
      await api("targets/disconnect", { url });
      update((r) => r + 1);
      select("");
      setNotice("Server disconnected");
    } catch (e) {
      error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    error("");
    try {
      const fields = new FormData(e.currentTarget);
      const result =
        mode === "live"
          ? await api<Device>("targets/import", {
              id: target?.id,
              name: fields.get("liveName"),
              type: fields.get("liveType"),
            })
          : mode === "import"
            ? await api<Device>("import", { id })
            : await api<Device>("devices", {
                name: fields.get("name"),
                type: fields.get("type"),
                cores: Number(fields.get("cores")),
                ram: Number(fields.get("ram")),
                vram: Number(fields.get("vram")),
              });
      added(result);
    } catch (e) {
      error((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="addTitle"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
    >
      {connecting ? (
        <form
          key="connection"
          className="connectionForm"
          onSubmit={connect}
          autoComplete="off"
        >
          <div className="line">
            <h2 id="addTitle">Add Prometheus server</h2>
            <button
              type="button"
              className="square"
              disabled={busy}
              aria-label="Close"
              onClick={close}
            >
              <X />
            </button>
          </div>
          <p className="hint">
            Paste the base URL of a Prometheus server the dashboard can reach.
          </p>
          <label>
            Server URL
            <input
              autoFocus
              required
              type="url"
              name="url"
              inputMode="url"
              spellCheck={false}
              maxLength={512}
              placeholder="https://metrics.example.com"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          {live.data?.demoLink && (
            <button
              className="demoLink"
              type="button"
              disabled={busy}
              onClick={() => setAddress(live.data!.demoLink!)}
            >
              <Link2 size={15} />
              Use local demo link
            </button>
          )}
          <label>
            Bearer token <span>(optional)</span>
            <input
              name="token"
              type="password"
              maxLength={4096}
              autoComplete="new-password"
              placeholder="Paste token only"
            />
          </label>
          <p className="hint">
            Tokens require HTTPS and are stored encrypted. Connecting checks the
            server and lists its devices.
          </p>
          {message && <p role="alert">{message}</p>}
          {notice && (
            <p role="status" className="serverNotice">
              {notice}
            </p>
          )}
          <div className="actions">
            <button
              className="secondary"
              type="button"
              disabled={busy}
              onClick={() => showConnection(false)}
            >
              <ArrowLeft /> Back
            </button>
            <button className="primary" disabled={busy}>
              <Link2 />
              {busy ? "Checking…" : "Test & connect"}
            </button>
          </div>
          {!!live.data?.sources.length && (
            <div className="savedSources">
              <h3>Saved servers</h3>
              {live.data.sources.map((url) => (
                <div key={url} className="line">
                  <button
                    type="button"
                    title="Update connection"
                    disabled={busy}
                    onClick={() => setAddress(url)}
                  >
                    {url}
                  </button>
                  <button
                    className="square"
                    type="button"
                    title="Disconnect"
                    aria-label={"Disconnect " + url}
                    disabled={busy}
                    onClick={() => disconnect(url)}
                  >
                    <Unplug size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>
      ) : (
        <form key="device" onSubmit={submit}>
          <div className="line">
            <h2 id="addTitle">
              {mode === "live" ? "Import from Prometheus" : "Add device"}
            </h2>
            <button
              type="button"
              className="square"
              disabled={busy}
              aria-label="Close"
              onClick={close}
            >
              <X />
            </button>
          </div>
          <div className="switch wide">
            {(["create", "live"] as const).map((m) => (
              <button
                type="button"
                key={m}
                disabled={busy}
                aria-pressed={mode === m || (m === "live" && mode === "import")}
                onClick={() => {
                  setMode(m);
                  select("");
                  error("");
                }}
              >
                {m === "create" ? (
                  <>
                    <Plus />
                    Simulator
                  </>
                ) : (
                  <>
                    <Download />
                    Prometheus
                  </>
                )}
              </button>
            ))}
          </div>
          <fieldset
            disabled={mode !== "create" || busy}
            hidden={mode !== "create"}
          >
            <label>
              Device name
              <input
                required
                name="name"
                autoFocus
                placeholder="e.g. Studio 07"
                maxLength={40}
              />
            </label>
            <label>
              Device type
              <select name="type">
                {["Workstation", "Server", "Laptop", "Mini PC"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <div className="fields">
              {[
                ["cores", "CPU cores", 16, 256],
                ["vram", "VRAM (GiB)", 12, 256],
                ["ram", "RAM (GiB)", 32, 2048],
              ].map(([key, label, value, max]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    name={String(key)}
                    min={1}
                    max={max}
                    defaultValue={value}
                    required
                  />
                </label>
              ))}
            </div>
            <p className="hint">
              <Radio /> Sends a simulated heartbeat every 2 seconds.
            </p>
          </fieldset>
          {mode !== "create" && (
            <div className="sourceTabs">
              {(["live", "import"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy}
                  aria-pressed={mode === m}
                  onClick={() => {
                    select("");
                    setMode(m);
                    error("");
                  }}
                >
                  {m === "live" ? "Live targets" : "Demo devices"}
                </button>
              ))}
            </div>
          )}
          {mode === "live" && (
            <div className="importList">
              <button
                className="secondary connectButton"
                disabled={busy}
                type="button"
                onClick={() => showConnection(true)}
              >
                <Link2 size={17} /> Add Prometheus server
                {!!live.data?.sources.length && (
                  <small>{live.data.sources.length} saved</small>
                )}
              </button>
              {notice && (
                <p role="status" className="serverNotice">
                  <Check size={14} />
                  {notice}
                </p>
              )}
              <div className="line">
                <span>Prometheus scrape targets</span>
                <button
                  type="button"
                  aria-label="Refresh targets"
                  className="square"
                  onClick={() => {
                    update((r) => r + 1);
                    select("");
                  }}
                >
                  <RefreshCw />
                </button>
              </div>
              {live.error ? (
                <p role="alert">{live.error}</p>
              ) : !live.data ? (
                <p>Finding targets…</p>
              ) : (
                <>
                  {live.data.errors.map((key) => (
                    <p role="alert" key={key}>
                      Could not reach the {key} Prometheus API.
                    </p>
                  ))}
                  {live.data.targets.length === 0 && (
                    <p>
                      No new targets. Add an exporter to your Prometheus scrape
                      configuration, then refresh.
                    </p>
                  )}
                  <div className="targetList">
                    {live.data.targets.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        disabled={busy}
                        className="candidate"
                        aria-pressed={target?.id === t.id}
                        onClick={() => select(t.id)}
                      >
                        <span>
                          {t.instance}
                          <small>
                            {t.job} · {t.server} ·{" "}
                            {t.status === "late"
                              ? "Last scrape failed"
                              : t.status}
                          </small>
                        </span>
                        {target?.id === t.id && <Check />}
                      </button>
                    ))}
                  </div>
                  {target && (
                    <div className="liveFields" key={target.id}>
                      <label>
                        Device name
                        <input
                          name="liveName"
                          required
                          defaultValue={target.name}
                          maxLength={40}
                        />
                      </label>
                      <label>
                        Device type
                        <select name="liveType" defaultValue="Server">
                          {["Server", "Workstation", "Laptop", "Mini PC"].map(
                            (type) => (
                              <option key={type}>{type}</option>
                            ),
                          )}
                        </select>
                      </label>
                    </div>
                  )}
                  <p>
                    {target?.instance === "exporter:9100" &&
                    target.server === "bundled"
                      ? "Docker Linux reports CPU and RAM from the Docker environment."
                      : "Scrape health controls status. Metrics depend on the exporter."}
                  </p>
                </>
              )}
            </div>
          )}
          {mode === "import" && (
            <div className="importList">
              <div className="line">
                <span>Simulators in Prometheus</span>
                <button
                  type="button"
                  className="square"
                  aria-label="Refresh discovery"
                  onClick={() => update((r) => r + 1)}
                >
                  <RefreshCw />
                </button>
              </div>
              {list.data?.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  className="candidate"
                  aria-pressed={id === d.id}
                  onClick={() => select(d.id)}
                >
                  <span>
                    {d.name}
                    <small>
                      {d.type} · {d.cores} cores · {d.ram} GiB RAM
                    </small>
                  </span>
                  {id === d.id && <Check />}
                </button>
              ))}
              {list.error ? (
                <p role="alert">{list.error}</p>
              ) : !list.data ? (
                <p>Discovering devices…</p>
              ) : list.data.length === 0 ? (
                <p>
                  No new devices found. Check that Prometheus has collected its
                  first samples, then refresh.
                </p>
              ) : null}
            </div>
          )}
          {message && <p role="alert">{message}</p>}
          <div className="actions">
            <button
              className="secondary"
              type="button"
              onClick={close}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={
                busy ||
                (mode === "import" && !id) ||
                (mode === "live" && !target)
              }
            >
              {busy
                ? "Adding…"
                : mode === "create"
                  ? "Create device"
                  : "Import device"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
