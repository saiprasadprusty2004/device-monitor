import { useRef, useEffect, useState } from "react";
import { Moon, Sun, Trash2 } from "lucide-react";
import { removeDevice, type Device } from "./api";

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
