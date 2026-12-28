import { useRef, useEffect, useLayoutEffect, useState } from "react";
import { Check, Moon, PencilLine, Sun, Trash2 } from "lucide-react";
import { api, removeDevice, type Device } from "./api";
import "./rename.css";

export function ThemeSwitch() {
  const [dark, setDark] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#f2f2ef" : "#161817");
    try {
      localStorage.setItem("dm-appearance", theme);
    } catch {}
    setDark(!dark);
  }
  return (
    <button
      className="square appearance"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}

export function RenameDialog({
  device,
  model,
  closed,
}: {
  device: Device;
  model: string;
  closed: (saved?: Device) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(device.name);
  const [error, report] = useState("");
  const [{ phase, saved }, transition] = useState<
    | { phase: "editing" | "saving" | "cancelling"; saved?: undefined }
    | { phase: "saved"; saved: Device }
  >({ phase: "editing" });
  const busy = phase !== "editing";
  useLayoutEffect(() => {
    const el = dialog.current!;
    const origin = document.activeElement?.getBoundingClientRect();
    if (origin?.width) {
      el.style.setProperty(
        "--from-x",
        origin.left + origin.width / 2 - innerWidth / 2 + "px",
      );
      el.style.setProperty(
        "--from-y",
        origin.top + origin.height / 2 - innerHeight / 2 + "px",
      );
    }
    el.showModal();
    input.current?.select();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (phase !== "cancelling" && phase !== "saved") return;
    // Keep the native modal and its focus trap until the exit finishes.
    // Reduced motion skips the animation and restores focus immediately.
    const animation = phase === "saved" ? "labelFold" : "labelCancel";
    const exit = dialog
      .current!.getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === animation);
    if (!exit) return closed(saved);
    let active = true;
    const finish = () => {
      if (active) closed(saved);
    };
    exit.finished.then(finish, finish);
    return () => {
      active = false;
    };
  }, [phase, saved, closed]);
  function dismiss() {
    if (!busy) transition({ phase: "cancelling" });
  }
  async function save() {
    const next = name.trim();
    if (!next || busy) return;
    if (next === device.name) return dismiss();
    transition({ phase: "saving" });
    try {
      const result = await api<Device>(
        "devices/" + encodeURIComponent(device.id) + "/rename",
        { name: next },
      );
      setName(result.name);
      transition({ phase: "saved", saved: result });
    } catch (e) {
      report((e as Error).message);
      transition({ phase: "editing" });
      input.current?.select();
    }
  }
  return (
    <dialog
      className={"renameDialog " + phase}
      ref={dialog}
      aria-labelledby="rename-title"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="line">
          <h2 id="rename-title">
            <PencilLine size={19} />
            Rename device
          </h2>
          <span className="modelStamp mono">{model}</span>
        </div>
        <label className="namePlate">
          <span className="line">
            Device name{" "}
            <span aria-hidden="true" className="mono">
              {name.length} / 40
            </span>
          </span>
          <input
            ref={input}
            required
            maxLength={40}
            spellCheck={false}
            autoComplete="off"
            value={name}
            readOnly={busy}
            aria-invalid={!!error}
            aria-describedby={error ? "rename-error" : undefined}
            onChange={(e) => {
              setName(e.target.value);
              report("");
            }}
          />
        </label>
        {error && (
          <p id="rename-error" role="alert">
            {error}
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={dismiss}
          >
            Cancel
          </button>
          <button className="primary" disabled={!name.trim() || busy}>
            {saved && <Check size={18} />}
            {saved ? "Saved" : phase === "saving" ? "Saving…" : "Save name"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function RemoveDialog({
  device,
  closed,
  removed,
}: {
  device: Device;
  closed: () => void;
  removed: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, report] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function confirm() {
    setBusy(true);
    try {
      await removeDevice(device.id);
      removed();
    } catch (e) {
      report((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="remove-title"
      aria-describedby="remove-summary"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) closed();
      }}
    >
      <div className="remove-body">
        <h2 id="remove-title">Remove {device.name}?</h2>
        <p id="remove-summary">
          {device.source !== "simulator"
            ? "This removes the device from this dashboard. You can import it again from Prometheus."
            : "This stops the simulator and removes it from the dashboard. Its activity history stays archived."}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button
            className="secondary"
            autoFocus
            disabled={busy}
            onClick={closed}
          >
            Cancel
          </button>
          <button className="primary danger" disabled={busy} onClick={confirm}>
            <Trash2 size={16} />
            {busy ? "Removing…" : "Remove device"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
