import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Device } from "./api";
import {
  tau,
  silver,
  edge,
  body,
  graphite,
  black,
  well,
  orange,
  top,
  studioFinish,
  parts,
  rotor,
  handle,
  surface,
  grille,
  glass,
  colors,
  type Frame,
} from "./hardware";
function housing(root: T.Group, finish: T.ShaderMaterial) {
  const b = parts(finish);
  const rotors: T.Group[] = [];
  const bladeGroup = rotor(finish);
  b.box(0, -0.086, 0, 7.66, 1.368, 4, 0.108, body, 0.46);
  b.box(0, -0.735, 0.02, 7.5, 0.105, 3.82, 0.05, graphite);
  // The fan openings continue through the lid and the inset smoked bezel.
  const centers = [-2.17, 0.266];
  function lid(
    cx: number,
    cz: number,
    w: number,
    h: number,
    bottom: number,
    depth: number,
    color: number,
    gloss: number,
    bevel: number,
  ) {
    const left = cx - w / 2,
      right = cx + w / 2,
      near = -cz - h / 2,
      far = -cz + h / 2,
      r = 0.083;
    const shape = new T.Shape();
    shape.moveTo(left + r, near);
    shape.lineTo(right - r, near);
    shape.quadraticCurveTo(right, near, right, near + r);
    shape.lineTo(right, far - r);
    shape.quadraticCurveTo(right, far, right - r, far);
    shape.lineTo(left + r, far);
    shape.quadraticCurveTo(left, far, left, far - r);
    shape.lineTo(left, near + r);
    shape.quadraticCurveTo(left, near, left + r, near);
    for (const x of centers) {
      const hole = new T.Path();
      hole.absarc(x, 0.1, 1.16 + bevel, 0, tau, true);
      shape.holes.push(hole);
    }
    const mesh = new T.ExtrudeGeometry(shape, {
      depth: depth - 2 * bevel,
      curveSegments: 42,
      bevelSegments: 3,
      bevelSize: bevel,
      bevelThickness: bevel,
    });
    b.add(mesh, color, gloss, 0, bottom + bevel, 0, top);
  }
  lid(0, 0, 7.65, 3.96, 0.581, 0.193, silver, 0.33, 0.04);
  b.box(0, 0.013, 1.966, 7.77, 1.519, 0.181, 0.073, silver, 0.49);
  b.box(0, -0.726, 2.071, 7.57, 0.144, 0.132, 0.033, silver, 0.47);
  b.box(0, 0.709, 2.061, 7.58, 0.13, 0.157, 0.026, silver, 0.44);
  b.box(0, 0.008, 2.057, 6.56, 1.365, 0.047, 0.023, edge, 0.38);
  b.box(0, 0.008, 2.083, 6.53, 1.334, 0.056, 0.028, black, 0.12);
  b.box(0, 0.01, 2.111, 6.48, 1.271, 0.02, 0.01, 0x242425, 0.1);
  b.box(-1.17, 0, 2.12, 4.06, 1.249, 0.045, 0.022, well, 0.04);
  for (const side of [-1, 1]) {
    const x = side * 3.692;
    b.box(x, 0, 2, 0.775, 1.424, 0.256, 0.092, edge, 0.5);
    b.box(x, 0, 2.119, 0.733, 1.388, 0.128, 0.061, black, 0.32);
    for (const k of [-1, 1]) {
      b.screw(x + side * 0.227, k * 0.55, 2.185, true);
      b.screw(x - side * 0.227, k * 0.55, 2.185, true);
      b.box(side * 3.135, -0.79, k * 1.48, 0.67, 0.13, 0.466, 0.058, black);
      b.screw(side * 3.576, 0.778, k * 1.787);
    }
    b.add(handle(), orange, 1.02, x, 0, 2.179, 0, top);
    grille(
      surface(
        root,
        896,
        256,
        side * 3.835,
        0,
        -0.03,
        3.63,
        0.998,
        0,
        (side * Math.PI) / 2,
      ).ctx,
      21,
      6,
    );
  }
  // Five removable drive trays, individual activity lamps and latches.
  const drives: T.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const x = -2.76 + 0.79 * i;
    b.box(x, 0, 2.162, 0.742, 1.204, 0.12, 0.058, graphite, 0.24);
    b.box(x, -0.405, 2.22, 0.705, 0.375, 0.049, 0.021, 0x2e2e30, 0.18);
    const c = surface(root, 240, 312, x, 0.244, 2.224, 0.641, 0.725).ctx;
    for (let j = 0; j < 8; j++) {
      c.beginPath();
      c.roundRect(j * 30 + 6, 9, 19, 290, 9);
      c.fillStyle = "#080809";
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = "#5a5957";
      c.stroke();
      c.fillStyle = "#000";
      c.fillRect(j * 30 + 7, 17, 12, 270);
    }
    b.box(x, -0.179, 2.236, 0.6, 0.118, 0.075, 0.036, 0x0c0c0d);
    b.box(x - 0.058, -0.172, 2.273, 0.462, 0.105, 0.099, 0.039, 0x4f4e4d, 0.61);
    const label = surface(
      root,
      112,
      78,
      x - 0.17,
      -0.393,
      2.249,
      0.225,
      0.166,
    ).ctx;
    label.font = "bold 73px Arial";
    label.fillStyle = "#e9e6df";
    label.fillText("0" + (i + 1), 7, 65);
    b.box(x + 0.192, -0.404, 2.25, 0.15, 0.08, 0.029, 0.014, black);
    const lamp = surface(root, 100, 78, x + 0.192, -0.404, 2.269, 0.32, 0.25);
    lamp.ctx.shadowColor = "#fff";
    lamp.ctx.shadowBlur = 8;
    lamp.ctx.fillStyle = "white";
    lamp.ctx.beginPath();
    lamp.ctx.roundRect(29, 30, 42, 18, 8);
    lamp.ctx.fill();
    drives.push(lamp.mat);
  }
  b.box(1.804, 0, 2.125, 1.853, 1.111, 0.083, 0.041, well, 0.14);
  b.cyl(2.945, 0, 2.143, 0.231, 0.075, edge, 0.33, true);
  b.cyl(2.945, 0, 2.165, 0.219, 0.051, well, 0.13, true);
  b.cyl(2.945, 0, 2.184, 0.166, 0.04, graphite, 0.58, true);
  lid(-0.952, -0.102, 5.08, 3.22, 0.766, 0.039, edge, 0.36, 0.009);
  lid(-0.952, -0.102, 5.035, 3.17, 0.794, 0.024, black, 0.16, 0.007);
  for (const x of centers) {
    b.cyl(x, 0.61, -0.1, 1.16, 0.025, well, 0.02);
    b.add(
      new T.CylinderGeometry(1.158, 1.158, 0.201, 96, 1, true).scale(-1, 1, 1),
      black,
      0.06,
      x,
      0.711,
      -0.1,
    );
    const g = new T.Group();
    g.position.set(x, 0.718, -0.1);
    g.rotation.x = top;
    const spin = new T.Group();
    spin.add(rotors.length ? bladeGroup.clone() : bladeGroup);
    g.add(spin);
    root.add(g);
    rotors.push(spin);
  }
  const cover = new T.Mesh(
    new RoundedBoxGeometry(5.04, 0.016, 3.18, 2, 0.008),
    glass(finish),
  );
  cover.position.set(-0.952, 0.825, -0.102);
  root.add(cover);
  for (const x of [-3.332, 1.421])
    for (const z of [-1.555, 1.34]) b.screw(x, 0.838, z);
  for (let i = 0; i < 14; i++) {
    const x = 1.772 + i * 0.126;
    b.box(x, 0.776, -0.09, 0.088, 0.015, 3.11, 0.007, 0x212023, 0.09);
    b.box(x + 0.046, 0.784, -0.09, 0.018, 0.021, 3.08, 0.006, edge, 0.57);
  }
  const mark = surface(root, 676, 96, 2.07, 0.779, 1.73, 2.37, 0.416, top).ctx;
  mark.fillStyle = "#181717";
  mark.font = "italic 900 80px Arial";
  mark.fillText("SR–02", 0, 75);
  for (let i = 0; i < 11; i++)
    mark.fillRect(367 + i * 28, 34, 4, i % 5 ? 25 : 44);
  // Opposite face remains detailed when the model is turned around.
  b.box(0, 0, -2.01, 7.29, 1.19, 0.117, 0.045, black);
  for (const s of [-1, 1]) {
    grille(
      surface(root, 612, 232, s * 2.275, 0, -2.072, 2.45, 0.936, 0, Math.PI)
        .ctx,
      16,
      6,
    );
    for (let i = 0; i < 3; i++) {
      const x = s * (0.24 + i * 0.312);
      b.box(x, 0.09, -2.105, 0.283, 0.29, 0.129, 0.025, edge);
      b.box(x, 0.09, -2.166, 0.232, 0.213, 0.055, 0.016, well);
      b.box(
        x,
        -0.188,
        -2.075,
        0.18,
        0.06,
        0.029,
        0.013,
        i === 0 ? orange : edge,
      );
    }
  }
  root.add(b.mesh());
  const shadow = surface(root, 512, 256, 0, -0.874, 0, 11.5, 7.5, top);
  for (const [blur, opacity] of [
    [19, 0.51],
    [10, 0.69],
  ]) {
    shadow.ctx.filter = "blur(" + blur + "px)";
    shadow.ctx.fillStyle = "rgba(8,5,3," + opacity + ")";
    shadow.ctx.fillRect(82, 57, 348, 155);
  }
  return { rotors, drives, shadow: shadow.mat };
}

function drawTrace(
  ctx: CanvasRenderingContext2D,
  state: Device["status"],
  strength: number,
  beat: number,
) {
  const ink = colors[state];
  ctx.clearRect(0, 0, 512, 288);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 512, 288, 21);
  ctx.clip();
  const glow = ctx.createRadialGradient(256, 144, 1, 256, 144, 250);
  glow.addColorStop(
    0,
    state === "online"
      ? "#081e14"
      : state === "late"
        ? "#19140b"
        : state === "offline"
          ? "#190c0d"
          : "#151515",
  );
  glow.addColorStop(1, "#09090a");
  ctx.fillStyle = "#060707";
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 288);
  ctx.fillStyle = ink + "85";
  for (let x = 31; x < 500; x += 30)
    for (let y = 31; y < 273; y += 28) ctx.fillRect(x, y, 3, 3);
  ctx.beginPath();
  ctx.moveTo(18, 144);
  if (state === "online") {
    for (const [x, y] of [
      [175, 0],
      [192, -19],
      [206, 0],
      [219, 0],
      [229, 9],
      [247, -98],
      [267, 77],
      [283, -5],
      [298, 0],
      [311, 0],
      [325, -15],
      [342, 0],
    ]) {
      ctx.lineTo(x, 144 + y * strength);
    }
  } else if (state === "late") {
    ctx.lineTo(220, 144);
    ctx.bezierCurveTo(
      243,
      144,
      235,
      144 - 30 * strength,
      256,
      144 - 30 * strength,
    );
    ctx.bezierCurveTo(277, 144 - 30 * strength, 269, 144, 292, 144);
  } else if (state === "unknown") ctx.setLineDash([13, 16]);
  ctx.lineTo(494, 144);
  const line = ctx.createLinearGradient(16, 0, 495, 0);
  line.addColorStop(0, ink + "18");
  line.addColorStop(0.18, ink);
  line.addColorStop(0.8, ink);
  line.addColorStop(1, ink + "2a");
  ctx.strokeStyle = line;
  ctx.shadowBlur = 10;
  ctx.shadowColor = ink;
  ctx.lineJoin = "round";
  ctx.lineWidth = state === "online" ? 6 : 4;
  ctx.stroke();
  ctx.fillStyle = ink;
  if (state === "offline") {
    ctx.beginPath();
    ctx.arc(484, 144, 8, 0, tau);
    ctx.fill();
  } else if (state === "online" && beat > 0) {
    ctx.save();
    ctx.globalAlpha = beat;
    ctx.strokeStyle = "#e0fff8";
    ctx.setLineDash([65, 1100]);
    ctx.lineDashOffset = 65 - 970 * (1 - beat);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}
function powerIcon(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = "white";
  ctx.lineCap = "round";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(96, 96, 19, -1.04, Math.PI + 1.04);
  ctx.moveTo(96, 72);
  ctx.lineTo(96, 96);
  ctx.stroke();
}
export function buildRack(root: T.Group) {
  const finish = studioFinish();
  const { rotors, drives, shadow } = housing(root, finish);
  const screen = surface(root, 512, 288, 1.804, 0, 2.169, 1.795, 1.044);
  const ring = surface(root, 192, 192, 2.945, 0, 2.208, 0.72, 0.72);
  const power = surface(root, 192, 192, 2.945, 0, 2.212, 0.72, 0.72);
  powerIcon(power.ctx);
  const ctx = ring.ctx;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 9;
  ctx.shadowColor = "white";
  ctx.shadowBlur = 6;
  ctx.beginPath();
  ctx.arc(96, 96, 50, 0, tau);
  ctx.stroke();
  ctx.stroke();
  let lastPulse = -1;
  let previous: Device["status"] | undefined;
  let startup = 1,
    paintedAt = -1;
  function update({ state, elapsed, dt, still, dark, dim, beat, load }: Frame) {
    const alive = state === "online" || state === "late";
    if (alive && (previous === "offline" || previous === "unknown"))
      startup = 0;
    startup = still ? 1 : Math.min(1, startup + dt * 1.4);
    finish.uniforms.daylight.value = dark ? 0 : 1;
    shadow.opacity = dark ? 1 : 0.59;
    const pulse = still ? 0 : beat;
    const breathe =
      state === "late" && !still ? 0.7 + 0.28 * Math.sin(elapsed * 5) : 1;
    const color = colors[state];
    ring.mat.color.set(alive ? color : "#92918e");
    ring.mat.opacity = alive
      ? (0.83 + 0.17 * pulse) * breathe * (0.3 + 0.7 * dim)
      : 0.5;
    power.mat.opacity = 0.56 + 0.44 * dim;
    drives.forEach((lamp, i) => {
      const sequence = T.MathUtils.clamp(startup * 6 - i, 0, 1);
      const blink = still
        ? 1
        : 0.81 +
          0.22 * Math.sin(elapsed * (6 + load * 7) + i * 2.5) +
          pulse * 0.4;
      if (alive) lamp.color.set(color);
      lamp.opacity = Math.min(1, dim * sequence * breathe * blink);
    });
    // Upload a new texture only when the trace changes, independently of fan FPS.
    if (
      previous !== state ||
      (alive &&
        (lastPulse !== pulse || startup < 1 || state === "late") &&
        (still || elapsed - paintedAt >= 1 / 30))
    ) {
      const amplitude =
        state === "late"
          ? breathe
          : (0.9 + 0.19 * pulse) * (0.15 + 0.85 * startup);
      drawTrace(screen.ctx, state, amplitude, pulse);
      screen.map.needsUpdate = true;
      paintedAt = elapsed;
      lastPulse = startup < 1 ? -1 : pulse;
    }
    previous = state;
  }
  return { rotors, update };
}
