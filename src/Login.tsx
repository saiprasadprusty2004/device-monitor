import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Check } from "lucide-react";
import { api } from "./api";
import { ThemeSwitch } from "./DeviceControls";
import "./login.css";

const waveform =
  "M-10 180H78L95 166L114 180H139L151 215L176 69L201 285L222 145L241 180H276L290 169L306 180H371";
function Instrument() {
  return (
    <div className="instrument" aria-hidden="true">
      <div>
        <span>DM–01</span>
        <i />
        <i />
        <i />
      </div>
      <svg viewBox="0 0 360 360" fill="none">
        <defs>
          <pattern
            id="matrix"
            x="0"
            y="0"
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="5" cy="5" r="1.5" fill="#565855" />
          </pattern>
        </defs>
        <rect width="360" height="360" fill="url(#matrix)" />
        {[28, 59, 90, 121].map((r, i) => (
          <circle
            key={r}
            cx="180"
            cy="180"
            r={r}
            stroke="#c9ccc4"
            strokeDasharray="2 5"
            opacity={0.26 + 0.07 * i}
          />
        ))}
        <path
          d={waveform}
          stroke="#ff5d12"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          className="trace"
          d={waveform}
          pathLength={100}
          stroke="#ffd6ad"
          strokeWidth="6"
          strokeLinejoin="round"
          strokeDasharray="6 94"
        />
      </svg>
      <div>
        <span>DEVICE MONITOR</span>
        <b>/////</b>
      </div>
    </div>
  );
}

export function Access({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"loading" | "login" | "opening" | "open">(
    "loading",
  );
  const opening = state === "opening";
  const [busy, wait] = useState(false);
  const [show, reveal] = useState(false);
  const [error, report] = useState("");
  useEffect(() => {
    if (!opening) return;
    // A background tab or a change in motion preferences can cancel animationend.
    const fallback = window.setTimeout(() => setState("open"), 1150);
    return () => clearTimeout(fallback);
  }, [opening]);
  useEffect(() => {
    const lock = () => {
      setState("login");
      reveal(false);
    };
    const check = async () => {
      try {
        await api("session");
        setState("open");
      } catch {
        lock();
      }
    };
    void check();
    window.addEventListener("dm-lock", lock);
    return () => window.removeEventListener("dm-lock", lock);
  }, []);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || opening) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    void import("./Machine").catch(() => {});
    wait(true);
    report("");
    try {
      await api("login", {
        username: data.get("username"),
        password: data.get("password"),
      });
      reveal(false);
      const card = form.closest<HTMLElement>(".loginCard");
      const screen = card?.querySelector(".instrument svg");
      if (
        !card ||
        !screen ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        setState("open");
        return;
      }
      // Use the actual trace centre, including the cropped mobile instrument.
      const rect = screen.getBoundingClientRect();
      const bounds = card.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      card.style.transformOrigin =
        x - bounds.left + "px " + (y - bounds.top) + "px";
      card.style.setProperty("--pan-x", window.innerWidth / 2 - x + "px");
      card.style.setProperty("--pan-y", window.innerHeight / 2 - y + "px");
      setState("opening");
    } catch (e) {
      report((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {state !== "open" && (
        <div
          className={opening ? "loginShell zooming" : "loginShell"}
          inert={opening}
        >
          <header>
            <div className="frame line">
              <div className="brand">
                <img src="/mark.svg" alt="" />
                <h1>Device Monitor</h1>
              </div>
              <ThemeSwitch />
            </div>
          </header>
          <main className="loginArea">
            {state === "loading" ? (
              <span>Connecting…</span>
            ) : (
              <section className="loginCard">
                <Instrument />
                <form onSubmit={login}>
                  <div className="lockMark">
                    {opening ? <Check size={19} /> : <LockKeyhole size={19} />}
                  </div>
                  <h2>Log in</h2>
                  <label>
                    Username
                    <input
                      name="username"
                      autoComplete="username"
                      required
                      maxLength={64}
                      autoFocus
                    />
                  </label>
                  <label htmlFor="password">Password</label>
                  <div className="passwordField">
                    <input
                      id="password"
                      name="password"
                      type={show ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      maxLength={256}
                    />
                    <button
                      type="button"
                      onClick={() => reveal(!show)}
                      aria-label={show ? "Hide password" : "Show password"}
                    >
                      {show ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  {error && <p role="alert">{error}</p>}
                  <button
                    disabled={busy || opening}
                    className="primary"
                    type="submit"
                  >
                    {opening ? "Connected" : busy ? "Logging in…" : "Log in"}
                    {opening ? <Check size={18} /> : <ArrowRight size={18} />}
                  </button>
                </form>
              </section>
            )}
          </main>
        </div>
      )}
      {(opening || state === "open") && (
        <div
          className={opening ? "dashboardPage openingView" : "dashboardPage"}
          inert={opening}
          onAnimationEnd={(e) => {
            if (
              opening &&
              e.target === e.currentTarget &&
              e.animationName === "openMonitor"
            )
              setState("open");
          }}
        >
          {children}
        </div>
      )}
    </>
  );
}
