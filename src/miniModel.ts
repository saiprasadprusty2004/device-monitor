import * as T from "three";
import {
  silver,
  edge,
  body,
  graphite,
  black,
  well,
  top,
  tau,
  studioFinish,
  parts,
  rotor,
  surface,
  glass,
  colors,
  mount,
  encoder,
  footprint,
  type Frame,
} from "./hardware";

export function buildMini(root: T.Group) {
  const finish = studioFinish(),
    b = parts(finish);
  const shadow = footprint(root, 0, -0.966, 0, 5.37, 5.01);
  // Large corner radius on the unibody shell, tiny bevel on its cut edges.
  function shell(
    y: number,
    h: number,
    w: number,
    d: number,
    color: number,
    r: number,
    lip = false,
  ) {
    const x = w / 2,
      z = d / 2;
    const outline = new T.Shape();
    outline.moveTo(-x + r, -z);
    outline.lineTo(x - r, -z);
    outline.quadraticCurveTo(x, -z, x, -z + r);
    outline.lineTo(x, z - r);
    outline.quadraticCurveTo(x, z, x - r, z);
    outline.lineTo(-x + r, z);
    outline.quadraticCurveTo(-x, z, -x, z - r);
    outline.lineTo(-x, -z + r);
    outline.quadraticCurveTo(-x, -z, -x + r, -z);
    if (lip) {
      const hole = new T.Path();
      hole.absarc(0, 0, 2.33, 0, tau, true);
      outline.holes.push(hole);
    }
    const bevel = 0.029;
    const geo = new T.ExtrudeGeometry(outline, {
      depth: h - bevel * 2,
      bevelSegments: 3,
      curveSegments: 64,
      bevelSize: bevel,
      bevelThickness: bevel,
    });
    b.add(geo, color, 0.47, 0, y + bevel, 0, top);
  }
  shell(-0.948, 0.21, 5.29, 4.94, graphite, 0.53);
  shell(-0.75, 1.285, 5.5, 5.12, body, 0.53);
  shell(0.512, 0.293, 5.505, 5.125, silver, 0.53, true);
  b.cyl(0, 0.543, 0, 2.324, 0.058, edge, 0.55);
  b.cyl(0, 0.613, 0, 2.31, 0.111, well, 0.08);
  b.add(new T.RingGeometry(1.97, 2.305, 144), black, 0.28, 0, 0.805, 0, top);
  b.add(
    new T.CylinderGeometry(1.97, 1.97, 0.157, 112, 1, true).scale(-1, 1, 1),
    black,
    0.07,
    0,
    0.734,
    0,
  );
  const ticks = surface(root, 1200, 1200, 0, 0.812, 0, 4.61, 4.61, top);
  const ctx = ticks.ctx;
  ctx.translate(600, 600);
  ctx.rotate(Math.PI);
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = i === 0 ? "#ff640e" : i % 10 ? "#b5b4b4" : "#f5f4f2";
    ctx.fillRect(
      i === 0 ? -6 : -1.5,
      518,
      i === 0 ? 12 : 3,
      i === 0 ? 65 : i % 10 ? 17 : 32,
    );
    ctx.rotate(tau / 160);
  }
  ctx.strokeStyle = "#63605e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 594, 0, tau);
  ctx.stroke();
  const turbine = mount(root, 0, 0.727, 0, top);
  const spin = mount(turbine, 0, 0, 0);
  const blades = rotor(finish);
  blades.scale.set(1.715, 1.715, 1);
  spin.add(blades);
  const window = new T.Mesh(new T.CircleGeometry(2.308, 128), glass(finish));
  window.rotation.x = top;
  window.position.y = 0.816;
  root.add(window);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) {
      b.cyl(2.264 * s, 0.812, 2.047 * t, 0.12, 0.016, edge, 0.53);
      b.cyl(2.264 * s, 0.82, 2.047 * t, 0.099, 0.015, black, 0.14);
      b.screw(2.264 * s, 0.832, 2.047 * t);
    }
    b.box(s * 2.778, 0.025, 0, 0.035, 1.27, 3.96, 0.016, well, 0.12);
    for (let j = 0; j < 29; j++)
      b.box(
        s * 2.802,
        0.023,
        (j - 14) * 0.134,
        0.099,
        1.212,
        0.059,
        0.021,
        graphite,
        0.42,
      );
  }
  function fascia(w: number, h: number, z: number, color: number) {
    const profile = new T.Shape();
    const x = w / 2,
      y = h / 2,
      r = 0.19;
    profile.moveTo(-x + r, -y);
    profile.lineTo(x - r, -y);
    profile.quadraticCurveTo(x, -y, x, -y + r);
    profile.lineTo(x, y - r);
    profile.quadraticCurveTo(x, y, x - r, y);
    profile.lineTo(-x + r, y);
    profile.quadraticCurveTo(-x, y, -x, y - r);
    profile.lineTo(-x, -y + r);
    profile.quadraticCurveTo(-x, -y, -x + r, -y);
    b.add(
      new T.ExtrudeGeometry(profile, {
        depth: 0.019,
        bevelSegments: 3,
        bevelSize: 0.01,
        bevelThickness: 0.01,
      }),
      color,
      0.21,
      0,
      0.052,
      z,
    );
  }
  fascia(4.24, 1.085, 2.588, edge);
  fascia(4.194, 1.035, 2.612, well);
  for (const x of [-1.56, -0.92]) {
    b.box(x, 0.1, 2.663, 0.46, 0.18, 0.045, 0.021, edge, 0.47);
    b.box(x, 0.1, 2.68, 0.435, 0.149, 0.035, 0.017, well, 0.04);
    b.box(x, 0.098, 2.701, 0.27, 0.034, 0.019, 0.008, graphite, 0.37);
  }
  const mark = surface(root, 420, 86, -1.448, -0.604, 2.593, 0.86, 0.169).ctx;
  mark.fillStyle = "#161617";
  mark.font = "500 78px monospace";
  mark.fillText("MC–04", 21, 69);
  const turn = encoder(root, finish, 1.466, 0.054, 2.66, 0.355);
  const bars = Array.from({ length: 21 }, (_, i) => {
    const bar = surface(
      root,
      32,
      192,
      0.224 + (i - 10) * 0.053,
      -0.067,
      2.67,
      0.095,
      0.6,
    );
    const c = bar.ctx;
    c.shadowColor = c.fillStyle = "#fff";
    c.shadowBlur = 8;
    c.fillRect(9, 14, 14, 164);
    return bar;
  });
  b.box(0, 0, -2.598, 4, 1.03, 0.065, 0.03, black, 0.22);
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.62;
    b.box(x, 0, -2.643, 0.46, i % 2 ? 0.245 : 0.424, 0.084, 0.032, edge);
    b.box(x, 0, -2.677, 0.42, i % 2 ? 0.193 : 0.364, 0.052, 0.022, well);
    b.box(x, 0, -2.709, 0.28, 0.035, 0.023, 0.01, graphite);
  }
  root.add(b.mesh());
  function update(f: Frame) {
    turn(f);
    finish.uniforms.daylight.value = f.dark ? 0 : 1;
    shadow.opacity = f.dark ? 1 : 0.62;
    const t = f.still ? 0 : f.elapsed;
    bars.forEach(({ mat, panel }, i) => {
      const amp =
        f.state === "online"
          ? 0.12 + 0.5 * f.load + (f.still ? 0 : f.beat * 0.16)
          : f.state === "late"
            ? 0.055
            : 0.002;
      const h =
        0.019 +
        amp *
          Math.exp(-0.029 * (i - 10) ** 2) *
          (0.78 + 0.19 * Math.sin(t * 7 + i * 1.4)) *
          (f.still ? 1 : f.dim);
      panel.scale.y = h / 0.6;
      panel.position.y = -0.108 + h / 2;
      mat.color.set(colors[f.state]);
    });
  }
  return { rotors: [spin], update };
}
