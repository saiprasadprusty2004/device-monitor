import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as T from "three";
import type { Device } from "./api";
import { buildMachine, dispose, angles } from "./model";
import {
  Monitor,
  Server,
  Laptop,
  HardDrive,
  Minus,
  Plus,
  Scan,
} from "lucide-react";

export default function Machine({
  device: d,
  connected,
  onReady,
  obscured,
}: {
  device: Device;
  connected: boolean;
  onReady?: () => void;
  obscured: boolean;
}) {
  const [failed, fail] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const data = useRef({ d, connected, onReady, obscured });
  data.current = { d, connected, onReady, obscured };
  const rotation = useRef({ ...angles[d.type] });
  const zoom = useRef(1);
  const revealAt = useRef(0);
  const preparing = !!onReady;

  // Hide the reused canvas before paint. Start the visible sweep when the
  // login transition ends, or when a different device is selected.
  useLayoutEffect(() => {
    host.current?.removeAttribute("data-ready");
    revealAt.current = 0;
  }, [d.id, preparing]);

  const Icon = { Workstation: Monitor, Laptop, "Mini PC": HardDrive, Server }[
    d.type
  ];
  useEffect(() => {
    if (failed) {
      data.current.onReady?.();
      return;
    }
    if (!host.current) return;
    const el = host.current;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
    } catch {
      fail(true);
      return;
    }
    const canvas = renderer.domElement;
    canvas.setAttribute("aria-hidden", "true");
    el.appendChild(canvas);
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(12, 1, 0.1, 200);
    const distance = 27,
      halfHeight = 2.69;
    let halfWidth = halfHeight;
    const rig = new T.Group();
    rig.rotation.order = "XYZ";
    rig.rotation.set(rotation.current.pitch, rotation.current.yaw, 0);
    scene.add(rig);
    let model = buildMachine(data.current.d);
    let key = data.current.d.id;
    rig.add(model.group);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true,
      frame = 0,
      prev = 0,
      elapsed = 0,
      speed = 0,
      beat = 0,
      last = 0,
      dim = 0,
      load = 0,
      magnification = 1;
    let previousState = "";
    let steadyFrames = 0;
    let notified = false;
    function resize() {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
      renderer.setSize(w, h, false);
      halfWidth = (halfHeight * w) / h;
      // Resizing clears WebGL's drawing buffer even if the device is stationary.
      previousState = "";
    }
    const size = new ResizeObserver(resize);
    size.observe(el);
    resize();
    const inView = new IntersectionObserver(
      (entries) => (visible = entries[0].isIntersecting),
    );
    inView.observe(el);
    function render(now: number) {
      frame = requestAnimationFrame(render);
      if (!visible || document.hidden || now - prev < 15) return;
      const { d, connected, onReady, obscured } = data.current;
      const state = connected ? d.status : "unknown";
      if (!onReady && !el.hasAttribute("data-ready")) {
        // Paint the dots before building the new geometry. Warm one frame,
        // then hold the simulation so the laptop opens during the reveal.
        if (!motion.matches && !revealAt.current) {
          revealAt.current = now + 460;
          prev = now;
          return;
        }
        if (previousState && key === d.id) {
          if (!motion.matches && now < revealAt.current) {
            prev = now;
            return;
          }
          el.dataset.ready = "";
          revealAt.current = 0;
        }
      }
      // While the editor covers the model, keep the last frame unless a
      // resize, device change or live status change needs a fresh one.
      if (
        obscured &&
        previousState &&
        key === d.id &&
        canvas.dataset.state === state
      ) {
        prev = now;
        return;
      }
      // During login the compositor scales the first complete scene. Avoid
      // competing WebGL draws until the zoom ends, except after a resize.
      if (onReady && previousState) {
        // Shader compilation can stall the first couple of frames. Wait for
        // two normal frames. Access has a deadline for slower devices.
        steadyFrames = now - prev <= 35 ? steadyFrames + 1 : 0;
        prev = now;
        if (!notified && steadyFrames >= 2) {
          notified = true;
          onReady();
        }
        return;
      }
      const dt = Math.min((now - prev) / 1000, 0.05);
      prev = now;
      elapsed += dt;
      if (key !== d.id) {
        rig.remove(model.group);
        dispose(model.group);
        model = buildMachine(d);
        key = d.id;
        rig.add(model.group);
        rotation.current = { ...angles[d.type] };
        zoom.current = magnification = 1;
        dim = 0;
        speed = 0;
        load = 0;
        last = 0;
        rig.rotation.set(rotation.current.pitch, rotation.current.yaw, 0);
      }
      const active = state === "online" || state === "late";
      const still = motion.matches;
      const level = (d.metrics?.cpu ?? 0) / 100;
      if (last !== d.lastSeen) {
        last = d.lastSeen;
        beat = 1;
      }
      const blend = still ? 1 : 1 - Math.exp(-dt * 6);
      const target = rotation.current;
      rig.rotation.y += (target.yaw - rig.rotation.y) * blend;
      rig.rotation.x += (target.pitch - rig.rotation.x) * blend;
      // Keep the full case in frame when the user turns a long side towards the camera.
      magnification +=
        (zoom.current - magnification) * (still ? 1 : 1 - Math.exp(-dt * 11));
      rig.scale.setScalar(
        model.fit(rig.rotation, halfHeight, halfWidth, distance) *
          magnification,
      );
      dim += ((active ? 1 : 0) - dim) * blend;
      load += (level - load) * blend;
      const angularSpeed = state === "late" ? 0.67 : 1.15 + load * 8;
      speed +=
        ((active && !still ? angularSpeed : 0) - speed) *
        (still ? 1 : 1 - Math.exp(-dt * 3.6));
      if (!still && speed > 0.01)
        model.rotors.forEach(
          (rotor, i) => (rotor.rotation.z -= speed * dt * (1 + i * 0.13)),
        );
      beat = Math.max(0, beat - dt * 2);
      const fanState = still ? "reduced" : speed > 0.01 ? "running" : "stopped";
      const dark = document.documentElement.dataset.theme === "dark";
      const signature = [
        state,
        key,
        dark,
        zoom.current,
        d.lastSeen,
        fanState,
        el.clientWidth,
        el.clientHeight,
        target.pitch,
        target.yaw,
      ].join("/");
      if (
        previousState === signature &&
        (still ||
          (!active &&
            speed < 0.01 &&
            dim < 0.005 &&
            Math.abs(zoom.current - magnification) < 0.001 &&
            Math.abs(target.yaw - rig.rotation.y) < 0.001 &&
            Math.abs(target.pitch - rig.rotation.x) < 0.001))
      )
        return;
      previousState = signature;
      model.update({
        state,
        still,
        dt,
        elapsed,
        load,
        beat,
        dim,
        dark,
        gpu: (d.metrics?.gpu ?? 0) / 100,
      });
      // Match the fitted frustum while keeping perspective constant as we zoom.
      camera.position.z = distance * rig.scale.x;
      camera.fov = T.MathUtils.radToDeg(
        2 * Math.atan(halfHeight / camera.position.z),
      );
      camera.setViewOffset(
        halfWidth * 2,
        halfHeight * 2,
        model.center.x * rig.scale.x,
        -model.center.y * rig.scale.x,
        halfWidth * 2,
        halfHeight * 2,
      );
      renderer.render(scene, camera);
      // Slow shader compilation must leave time for the sweep to be visible.
      if (revealAt.current)
        revealAt.current = Math.max(revealAt.current, performance.now() + 220);
      canvas.dataset.zoom = magnification.toFixed(2);
      canvas.dataset.state = state;
      canvas.dataset.model = d.type;
      canvas.dataset.fan = fanState;
      if (model.hinge) {
        const angle = model.hinge.rotation.x;
        canvas.dataset.lid =
          angle <= -0.215 ? "open" : active ? "opening" : "sleep";
      } else delete canvas.dataset.lid;
    }
    const lost = () => fail(true);
    canvas.addEventListener("webglcontextlost", lost);
    frame = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      inView.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      dispose(model.group);
      renderer.dispose();
      canvas.remove();
    };
  }, [failed]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  function reset() {
    rotation.current = { ...angles[d.type] };
    zoom.current = 1;
  }
  function adjustZoom(value: number) {
    zoom.current = T.MathUtils.clamp(value, 0.7, 1.65);
  }
  function move(x: number, y: number) {
    rotation.current.yaw += x * 0.012;
    rotation.current.pitch = T.MathUtils.clamp(
      rotation.current.pitch + y * 0.009,
      0.05,
      1.36,
    );
  }
  if (failed)
    return (
      <div className="fallback" role="img" aria-label="Static device view">
        <Icon size={76} />
        <span>3D view unavailable</span>
      </div>
    );
  return (
    <>
      <div
        className="machine"
        ref={host}
        role="group"
        aria-label="3D device. Drag or use arrow keys to rotate. Double click or press Home to reset."
        aria-description={"Use plus and minus or pinch to zoom."}
        tabIndex={0}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={(e) => {
          const p = pointers.current.get(e.pointerId);
          if (!p) return;
          const other =
            pointers.current.size === 2
              ? Array.from(pointers.current.values()).find((v) => v !== p)
              : undefined;
          if (other) {
            const length = Math.hypot(other.x - p.x, other.y - p.y);
            if (length > 0)
              adjustZoom(
                (zoom.current *
                  Math.hypot(other.x - e.clientX, other.y - e.clientY)) /
                  length,
              );
          } else if (pointers.current.size === 1) {
            move(e.clientX - p.x, e.clientY - p.y);
          }
          p.x = e.clientX;
          p.y = e.clientY;
        }}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onDoubleClick={reset}
        onKeyDown={(e) => {
          if (!e.ctrlKey && !e.metaKey && ["+", "=", "-"].includes(e.key)) {
            e.preventDefault();
            adjustZoom(zoom.current + (e.key === "-" ? -0.15 : 0.15));
          }
          if (e.key === "Home") {
            e.preventDefault();
            reset();
          }
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            move(
              e.key === "ArrowRight" ? 15 : e.key === "ArrowLeft" ? -15 : 0,
              e.key === "ArrowUp" ? 15 : e.key === "ArrowDown" ? -15 : 0,
            );
          }
        }}
      />
      <div className="modelZoom" role="group" aria-label="Device view">
        <button
          aria-label="Zoom out"
          title="Zoom out (−)"
          onClick={() => adjustZoom(zoom.current - 0.15)}
        >
          <Minus />
        </button>
        <button
          aria-label="Reset view"
          title="Reset view (Home)"
          onClick={reset}
        >
          <Scan />
        </button>
        <button
          aria-label="Zoom in"
          title="Zoom in (+)"
          onClick={() => adjustZoom(zoom.current + 0.15)}
        >
          <Plus />
        </button>
      </div>
    </>
  );
}
