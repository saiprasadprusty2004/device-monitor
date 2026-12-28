import { useEffect, useRef, useState } from "react";
import * as T from "three";
import type { Device } from "./api";
import { buildMachine, dispose, angles } from "./model";
import { Monitor, Server, Laptop, HardDrive } from "lucide-react";

export default function Machine({
  device: d,
  connected,
  onReady,
}: {
  device: Device;
  connected: boolean;
  onReady?: () => void;
}) {
  const [failed, fail] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const data = useRef({ d, connected, onReady });
  data.current = { d, connected, onReady };
  const rotation = useRef({ ...angles[d.type] });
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
    const camera = new T.OrthographicCamera(-5, 5, 3, -3, 0.1, 100);
    camera.position.set(0, 0, 12);
    const ambient = new T.HemisphereLight(0xfffefa, 0xc3cad3, 1.82);
    const main = new T.DirectionalLight(0xfffdf8, 2.13);
    main.position.set(-3, 6, 4);
    const rim = new T.DirectionalLight(0xfffdfc, 1.1);
    rim.position.set(1, 3, -4);
    scene.add(ambient, main, rim);
    const rig = new T.Group();
    rig.rotation.order = "XYZ";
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
      entered = 0,
      beat = 0,
      last = 0,
      dim = 0,
      load = 0;
    let previousState = "";
    let steadyFrames = 0;
    let notified = false;
    function resize() {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.8));
      renderer.setSize(w, h, false);
      const half = Math.max(2.69, (3.71 * h) / w);
      camera.top = half;
      camera.bottom = -half;
      camera.left = (-half * w) / h;
      camera.right = (half * w) / h;
      camera.updateProjectionMatrix();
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
      const { d, connected, onReady } = data.current;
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
        dim = 0;
        speed = 0;
        load = 0;
        last = 0;
        entered = 0;
      }
      const state = connected ? d.status : "unknown";
      const active = state === "online" || state === "late";
      const still = motion.matches || !!onReady;
      const level = (d.metrics?.cpu ?? 0) / 100;
      if (last !== d.lastSeen) {
        last = d.lastSeen;
        beat = 1;
      }
      const blend = still ? 1 : 1 - Math.exp(-dt * 6);
      const target = rotation.current;
      rig.rotation.y += (target.yaw - rig.rotation.y) * blend;
      rig.rotation.x += (target.pitch - rig.rotation.x) * blend;
      entered = still ? 1 : Math.min(1, entered + dt * 2.3);
      const entry = (1 - entered) ** 3;
      rig.position.y = -0.055 - 0.68 * entry;
      rig.position.x = 0.77 * entry;
      // Keep the full case in frame when the user turns a long side towards the camera.
      rig.scale.setScalar(model.fit(rig.rotation) * (1 - 0.18 * entry));
      dim += ((active ? 1 : 0) - dim) * blend;
      load += (level - load) * blend;
      speed += ((active && !still ? 0.85 + load * 5 : 0) - speed) * blend;
      if (!still && speed > 0.01)
        model.rotors.forEach(
          (rotor, i) => (rotor.rotation.z -= speed * dt * (1 + i * 0.13)),
        );
      model.led.color.set(
        state === "online"
          ? 0x25ef7c
          : state === "late"
            ? 0xff9a08
            : state === "offline"
              ? 0xd24328
              : 0x878787,
      );
      if (!still && state === "online")
        model.led.color.multiplyScalar(0.65 + beat * 2);
      beat = Math.max(0, beat - dt * 2);
      model.screen.color.set(0xffffff).multiplyScalar(0.004 + dim);
      model.axis.color.set(0xff560c).multiplyScalar(dim);
      model.switches.forEach((b) => (b.position.z = 0.012 + (1 - dim) * 0.04));
      model.bars.forEach((b, i) => {
        b.scale.y =
          0.06 +
          dim *
            (0.19 + load * 0.91) *
            (0.71 + 0.29 * Math.sin(i * 2.22 + (still ? 0 : elapsed * 5)));
        b.position.y = b.scale.y * 0.5;
        b.visible = dim > 0.025;
      });
      const fanState = still ? "reduced" : speed > 0.01 ? "running" : "stopped";
      const signature = [
        state,
        key,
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
            entered === 1 &&
            speed < 0.01 &&
            dim < 0.005 &&
            Math.abs(target.yaw - rig.rotation.y) < 0.001 &&
            Math.abs(target.pitch - rig.rotation.x) < 0.001))
      )
        return;
      previousState = signature;
      renderer.render(scene, camera);
      canvas.dataset.state = state;
      canvas.dataset.model = d.type;
      canvas.dataset.fan = fanState;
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
  const drag = useRef<{ x: number; y: number } | null>(null);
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
    <div
      className="machine"
      ref={host}
      role="group"
      aria-label="3D device. Drag or use arrow keys to rotate. Double click or press Home to reset."
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        move(e.clientX - drag.current.x, e.clientY - drag.current.y);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onLostPointerCapture={() => (drag.current = null)}
      onDoubleClick={() => (rotation.current = { ...angles[d.type] })}
      onKeyDown={(e) => {
        if (e.key === "Home") {
          e.preventDefault();
          rotation.current = { ...angles[d.type] };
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
  );
}
