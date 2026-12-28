import {
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type ReactNode,
} from "react";

// The outgoing copy is decorative. Only the new state is selectable or announced.
export function StateText({ text }: { text: string }) {
  const previous = useRef(text);
  const outgoing = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (previous.current === text) return;
    const exit = outgoing.current!;
    exit.dataset.from = previous.current;
    previous.current = text;
    // Hold the old width until its letters roll out. A hidden list or
    // reduced-motion mode has no outgoing layer to measure.
    const wrapper = exit.parentElement!;
    const from = exit.offsetWidth;
    const to = wrapper.offsetWidth;
    if (from && to && from !== to) {
      wrapper.animate([{ width: from + "px" }, { width: to + "px" }], {
        duration: 220,
        delay: from > to ? 145 : 0,
        easing: "cubic-bezier(.2,.78,.28,1)",
        fill: "backwards",
      });
    }
  }, [text]);
  return (
    <span key={text} className="stateSwap">
      <span ref={outgoing} className="stateExit" aria-hidden="true" />
      <span className="stateEnter">{text}</span>
    </span>
  );
}

// Keep the hit area stationary while the surface rotates under the pointer.
function tilt(e: PointerEvent<HTMLDivElement>, strength = 1) {
  if (
    e.pointerType !== "mouse" ||
    !matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)")
      .matches
  )
    return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width;
  const y = (e.clientY - rect.top) / rect.height;
  el.style.setProperty("--pitch", (0.5 - y) * 7 * strength + "deg");
  el.style.setProperty("--yaw", (x - 0.5) * 9 * strength + "deg");
  el.style.setProperty("--light-x", x * 100 + "%");
  el.style.setProperty("--light-y", y * 100 + "%");
  el.classList.add("tracking");
}

function reset(e: PointerEvent<HTMLDivElement>) {
  e.currentTarget.classList.remove("tracking");
}

export function TiltViewer({
  status,
  children,
}: {
  status: string;
  children: ReactNode;
}) {
  return (
    <div
      className="tiltViewer"
      onPointerMove={(e) => {
        // Keep the controls steady and leave dragging to the WebGL camera.
        if (e.buttons || (e.target as Element).closest("button, .popover"))
          return reset(e);
        tilt(e, 0.55);
      }}
      onPointerDown={reset}
      onPointerLeave={reset}
      onPointerCancel={reset}
      onKeyDown={(e) => e.currentTarget.classList.remove("tracking")}
    >
      <section
        className={"stage studioView " + status}
        aria-label="Selected device"
      >
        {children}
      </section>
    </div>
  );
}

export function TiltCard({
  metric,
  children,
}: {
  metric: string;
  children: ReactNode;
}) {
  return (
    <div
      className="tiltCard"
      onPointerMove={tilt}
      onPointerLeave={reset}
      onPointerCancel={reset}
    >
      <article className={"reading " + metric}>{children}</article>
    </div>
  );
}

export function PopNumber({ value }: { value: string | number }) {
  return (
    <b className="popNumber" key={value}>
      {value}
    </b>
  );
}
