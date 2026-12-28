import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Device } from "./api";

function texture(
  width: number,
  height: number,
  draw: (g: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
const tau = Math.PI * 2;
const flat = -Math.PI / 2;
const side = Math.PI / 2;
export const angles = {
  Workstation: { yaw: -0.36, pitch: 0.3 },
  Laptop: { yaw: -0.46, pitch: 0.39 },
  Server: { yaw: -0.51, pitch: 0.42 },
  "Mini PC": { yaw: -0.59, pitch: 0.53 },
};

function landscape(g: CanvasRenderingContext2D) {
  const sky = g.createLinearGradient(0, 0, 700, 460);
  sky.addColorStop(0, "#363837");
  sky.addColorStop(1, "#0e1011");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 576);
  g.fillStyle = "#ff5b13";
  g.beginPath();
  g.arc(680, 220, 142, 0, tau);
  g.fill();
  g.strokeStyle = "#b5bbb8";
  g.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    for (let x = -5; x <= 1030; x += 4) {
      const offset = x + i * 10;
      const y =
        315 +
        i * 10 -
        Math.pow(Math.abs(Math.sin(offset * 0.006)), 2) * 98 -
        28 * Math.sin(offset * 0.018 + i * 0.07) -
        13 * Math.cos(offset * 0.031 - i * 0.18) -
        10 * Math.cos(offset * 0.067) * Math.sin(offset * 0.022);
      g.lineTo(x, y);
    }
    g.lineTo(1030, 580);
    g.lineTo(-5, 580);
    g.closePath();
    g.fillStyle = "#171918";
    g.fill();
    g.strokeStyle = i % 5 === 0 ? "#f8f6ee" : "#9fa4a2";
    g.stroke();
  }
  g.fillStyle = "#ecefe9";
  g.font = "bold 32px monospace";
  g.fillText("DM—01", 44, 65);
  g.font = "18px monospace";
  g.fillText("SYSTEM MONITOR", 46, 94);
  for (let i = 0; i < 40; i++) g.fillRect(45 + i * 24, 534, 2, i % 5 ? 6 : 14);
  g.fillStyle = "#f95710";
  g.fillRect(44, 523, 94, 6);
}

export function buildMachine(device: Device) {
  const group = new T.Group();
  const rotors: T.Group[] = [];
  const switches: T.Group[] = [];
  const bars: T.Mesh[] = [];
  const paint = (color: number, metalness = 0.13, roughness = 0.53) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const alloy = paint(0xdededa, 0.24),
    trim = paint(0x91948f, 0.23),
    dark = paint(0x383a39),
    black = paint(0x141615),
    white = paint(0xf7f6ee),
    orange = paint(0xff5708, 0.01, 0.4);
  const led = new T.MeshBasicMaterial({ color: 0x51ff92 });
  const screen = new T.MeshBasicMaterial({ color: 0xffffff });
  const axis = new T.MeshBasicMaterial({ color: 0xfb590a });
  const cache = new Map<string, T.BufferGeometry>();
  function place<O extends T.Object3D>(
    parent: T.Object3D,
    item: O,
    x: number,
    y: number,
    z: number,
  ) {
    parent.add(item);
    item.position.set(x, y, z);
    return item;
  }
  function box(
    p: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.02,
  ) {
    const key = [w, h, d, r].join("/");
    if (!cache.has(key))
      cache.set(
        key,
        r
          ? new RoundedBoxGeometry(w, h, d, r > 0.08 ? 4 : 1, r)
          : new T.BoxGeometry(w, h, d),
      );
    return place(p, new T.Mesh(cache.get(key), m), x, y, z);
  }
  function disc(
    p: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
  ) {
    const key = "r" + r;
    if (!cache.has(key)) cache.set(key, new T.CircleGeometry(r, 48));
    return place(p, new T.Mesh(cache.get(key), m), x, y, z);
  }
  function panel(
    p: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rx = 0,
    ry = 0,
  ) {
    const plane = place(p, new T.Mesh(new T.PlaneGeometry(w, h), m), x, y, z);
    plane.rotation.set(rx, ry, 0);
    return plane;
  }
  function decal(
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ) {
    return new T.MeshBasicMaterial({
      map: texture(w, h, draw),
      transparent: true,
      depthWrite: false,
    });
  }
  function mark(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    title: string,
    rx = 0,
    ry = 0,
  ) {
    const m = decal(640, 156, (g) => {
      g.fillStyle = "#262827";
      g.font = "bold 95px Arial";
      g.fillText(title, 0, 87);
      g.font = "bold 30px monospace";
      g.fillText("DEVICE MONITOR   /   SYSTEMS", 4, 144);
      g.fillStyle = "#ff590e";
      g.fillRect(529, 8, 95, 80);
      g.fillStyle = "#303230";
      for (let i = 0; i < 6; i++) g.fillRect(531 + i * 17, 120, 9, 25);
    });
    panel(p, m, x, y, z, w, w * 0.244, rx, ry);
  }
  function shadow(x: number, y: number, z: number, w: number, d: number) {
    const m = decal(512, 512, (g) => {
      g.filter = "blur(25px)";
      g.fillStyle = "rgba(25,22,18,.38)";
      g.fillRect(66, 68, 380, 370);
      g.filter = "blur(10px)";
      g.fillStyle = "rgba(0,0,0,.22)";
      g.fillRect(80, 95, 352, 330);
    });
    panel(group, m, x, y, z, w * 1.39, d * 1.45, flat);
  }
  function vents(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rx = 0,
    ry = 0,
    light = false,
  ) {
    const width = 512,
      height = Math.round((512 * h) / w);
    const m = decal(width, height, (g) => {
      g.fillStyle = light ? "#252826" : "#080909";
      const pitch = Math.max(9, Math.round(512 / (w * 13)));
      for (let i = pitch / 2; i < width; i += pitch)
        for (let j = pitch / 2; j < height; j += pitch) {
          g.beginPath();
          g.arc(i, j, pitch * 0.35, 0, tau);
          g.fill();
        }
    });
    panel(p, m, x, y, z, w, h, rx, ry);
  }
  function fan(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    rx = 0,
    ry = 0,
  ) {
    const housing = place(p, new T.Group(), x, y, z);
    housing.rotation.set(rx, ry, 0);
    disc(housing, trim, 0, 0, 0, r);
    disc(housing, black, 0, 0, 0.006, r * 0.96);
    const rotor = place(housing, new T.Group(), 0, 0, 0.012);
    rotors.push(rotor);
    const blade = new T.Shape();
    const graphite = paint(0x575a58, 0.29);
    blade.moveTo(0.08, 0.1);
    blade.quadraticCurveTo(0.08, 0.66, -0.33, 0.77);
    blade.quadraticCurveTo(-0.02, 0.95, 0.24, 0.8);
    blade.quadraticCurveTo(0.52, 0.45, 0.08, 0.1);
    const geo = new T.ShapeGeometry(blade);
    for (let i = 0; i < 9; i++) {
      const b = place(rotor, new T.Mesh(geo, graphite), 0, 0, 0);
      b.scale.setScalar(r);
      b.rotation.z = (tau * i) / 9;
    }
    disc(rotor, trim, 0, 0, 0.004, r * 0.22);
    disc(rotor, black, 0, 0, 0.008, r * 0.17);
    disc(rotor, orange, 0, r * 0.1, 0.012, r * 0.037);
    const guard = decal(512, 512, (g) => {
      g.strokeStyle = "#080908";
      g.lineWidth = 5;
      for (let j = 70; j < 247; j += 28) {
        g.beginPath();
        g.arc(256, 256, j, 0, tau);
        g.stroke();
      }
      for (let j = 0; j < 4; j++) {
        g.beginPath();
        g.moveTo(256, 256);
        g.lineTo(
          256 + 238 * Math.cos((tau * j) / 4 + 0.73),
          256 + 238 * Math.sin((tau * j) / 4 + 0.73),
        );
        g.stroke();
      }
    });
    panel(housing, guard, 0, 0, 0.03, r * 2, r * 2);
  }
  function power(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    r: number,
    rx = 0,
  ) {
    const button = place(p, new T.Group(), x, y, z);
    button.rotation.x = rx;
    disc(button, black, 0, 0, 0, r * 1.08);
    const key = place(button, new T.Group(), 0, 0, 0.012);
    switches.push(key);
    const cap = place(
      key,
      new T.Mesh(new T.CylinderGeometry(r * 0.88, r * 0.88, 0.052, 48), orange),
      0,
      0,
      0,
    );
    cap.rotation.x = side;
    const glyph = decal(128, 128, (g) => {
      g.lineWidth = 10;
      g.strokeStyle = "#332518";
      g.lineCap = "round";
      g.beginPath();
      g.arc(64, 68, 35, -0.96, 4.1);
      g.moveTo(64, 18);
      g.lineTo(64, 56);
      g.stroke();
    });
    panel(key, glyph, 0, 0, 0.028, r * 1.65, r * 1.65);
  }
  function meter(
    p: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ) {
    const display = place(p, new T.Group(), x, y, z);
    display.scale.set(w, h, 1);
    for (let i = 0; i < 16; i++)
      bars.push(
        box(
          display,
          i > 12 ? axis : led,
          (i - 7.5) / 16,
          0,
          0.007,
          0.041,
          1,
          0.008,
          0,
        ),
      );
  }
  function lcd(p: T.Object3D, w: number, h: number, z: number) {
    screen.map = texture(1024, 576, landscape);
    panel(p, screen, 0, 0, z, w, h);
    meter(p, w * 0.37, -h * 0.38, z + 0.008, w * 0.16, h * 0.1);
  }
  function keyboard(x: number, y: number, z: number, w: number, depth: number) {
    const p = place(group, new T.Group(), x, y, z);
    box(p, dark, 0, 0, 0, w, 0.054, depth, 0.026);
    const cw = w / 15,
      ch = depth / 5;
    const keyGeo = new RoundedBoxGeometry(cw * 0.88, 0.07, ch * 0.84, 1, 0.022);
    const instances = new T.InstancedMesh(keyGeo, white, 75);
    p.add(instances);
    let index = 0;
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 15; col++) {
        const space = row === 4 && col >= 4 && col <= 10,
          enter = row === 2 && col >= 13;
        if ((space && col !== 7) || (enter && col === 13)) continue;
        const mat = new T.Matrix4().makeScale(
          space ? 7.77 : enter ? 2.1 : 1,
          1,
          1,
        );
        mat.setPosition(
          (col - 7 - (enter ? 0.5 : 0)) * cw,
          0.055,
          (row - 2) * ch,
        );
        instances.setMatrixAt(index, mat);
        const color =
          enter || (!col && !row)
            ? 0xff600e
            : row === 4 || col === 0 || col === 14 || row === 0
              ? 0x787c78
              : 0xe9e9df;
        instances.setColorAt(index++, new T.Color(color));
      }
    instances.count = index;
  }
  function workstation() {
    // Separate cast stand, screen, full-height tower, keycaps and mouse.
    const center = -0.98;
    shadow(center, -1.64, -0.42, 2.26, 1.25);
    shadow(2.03, -1.64, -0.12, 1.57, 2.5);
    shadow(center - 0.13, -1.64, 1.12, 3.16, 1.05);
    shadow(1.03, -1.64, 1.12, 0.56, 0.9);
    box(group, trim, center, -1.56, -0.46, 1.8, 0.11, 0.99, 0.05);
    box(group, alloy, center, -1.51, -0.46, 1.79, 0.05, 0.99);
    box(group, trim, center, -0.83, -0.75, 0.42, 1.38, 0.18, 0.06);
    const display = place(group, new T.Group(), center, 0.39, -0.55);
    display.rotation.x = -0.07;
    box(display, alloy, 0, -0.05, 0, 4.24, 2.67, 0.22, 0.11);
    box(display, black, 0, 0.03, 0.095, 4.178, 2.44, 0.071, 0.035);
    lcd(display, 4, 2.25, 0.135);
    mark(display, -1.6, -1.288, 0.115, 0.52, "WS—01");
    disc(display, led, 1.87, -1.28, 0.119, 0.027);
    box(display, trim, 0, 0, -0.12, 2.22, 1.53, 0.22, 0.1);
    box(group, alloy, center - 0.13, -1.54, 1.12, 3.14, 0.15, 0.98, 0.069);
    keyboard(center - 0.13, -1.46, 1.12, 3, 0.86);
    box(group, alloy, 1, -1.48, 1.22, 0.48, 0.27, 0.78, 0.134);
    box(group, black, 1, -1.34, 1.09, 0.053, 0.05, 0.16);
    const tower = place(group, new T.Group(), 2.09, -0.035, -0.11);
    box(tower, black, 0, -1.52, 0, 1.34, 0.15, 2.01, 0.05);
    box(tower, alloy, 0, 0, 0, 1.55, 3.04, 2.29, 0.113);
    box(tower, dark, 0, 0.22, 1.139, 1.36, 2.43, 0.045, 0.022);
    fan(tower, 0, 0.81, 1.17, 0.56);
    fan(tower, 0, -0.36, 1.17, 0.56);
    box(tower, black, -0.24, -1.24, 1.148, 0.83, 0.229, 0.019);
    meter(tower, -0.24, -1.313, 1.16, 0.74, 0.15);
    power(tower, 0.462, -1.238, 1.153, 0.157);
    vents(tower, 0.78, 0.42, -0.32, 1.29, 1.65, 0, side, true);
    mark(tower, 0.78, -0.97, 0.12, 1.3, "WS—01", 0, side);
    vents(tower, 0, 1.523, -0.21, 1.15, 1.28, flat, 0, true);
    box(tower, dark, 0, 0, -1.147, 1.26, 2.66, 0.02);
    vents(tower, 0, 0.5, -1.16, 1, 1.4, 0, Math.PI);
    for (let i = 0; i < 3; i++)
      box(tower, trim, 0, -0.5 - i * 0.25, -1.17, 0.92, 0.15, 0.05);
  }

  function laptop() {
    shadow(0, -1.51, 0.14, 4.78, 3.12);
    box(group, dark, 0, -1.421, 0.14, 4.68, 0.123, 2.96, 0.06);
    box(group, alloy, 0, -1.331, 0.14, 4.89, 0.166, 3.13, 0.078);
    for (const x of [-1.68, 1.68])
      box(group, black, x, -1.205, -1.26, 0.75, 0.18, 0.195, 0.074);
    const lid = place(group, new T.Group(), 0, 0.156, -1.55);
    lid.rotation.x = -0.205;
    box(lid, alloy, 0, 0, 0, 4.885, 2.96, 0.159, 0.077);
    box(lid, black, 0, 0, 0.063, 4.79, 2.876, 0.054, 0.027);
    lcd(lid, 4.56, 2.565, 0.095);
    disc(lid, trim, 0, 1.362, 0.103, 0.04);
    disc(lid, black, 0, 1.362, 0.105, 0.023);
    disc(lid, led, 0.131, 1.362, 0.103, 0.019);
    mark(lid, 0, 0, -0.081, 1.12, "LT—02", 0, Math.PI);
    keyboard(0, -1.225, -0.29, 3.91, 1.44);
    for (const sign of [-1, 1]) {
      vents(group, sign * 2.17, -1.245, -0.3, 0.24, 1.29, flat, 0, true);
      for (let j = 0; j < 3; j++)
        box(
          group,
          black,
          sign * 2.444,
          -1.32,
          -0.78 + j * 0.4,
          0.01,
          0.055,
          j === 1 ? 0.27 : 0.16,
        );
    }
    power(group, 2.14, -1.239, -1.098, 0.093, flat);
    box(group, trim, 0, -1.244, 1.02, 1.7, 0.024, 0.965);
    box(group, alloy, 0, -1.229, 1.02, 1.656, 0.011, 0.922);
    box(group, dark, 0, -1.295, 1.704, 0.91, 0.056, 0.015);
    mark(group, -1.606, -1.241, 1.209, 0.96, "LT—02", flat);
    disc(group, led, 2.094, -1.326, 1.707, 0.036);
    fan(group, 0, -1.49, -0.66, 0.6, Math.PI / 2);
  }

  function server() {
    shadow(0, -1.154, 0, 5.84, 3.29);
    for (let row = 0; row < 2; row++) {
      const p = place(group, new T.Group(), 0, row ? -0.564 : 0.558, 0);
      box(p, black, 0, -0.54, 0, 5.56, 0.083, 3.1);
      box(p, trim, 0, 0, 0, 5.69, 1.073, 3.29, 0.063);
      box(p, alloy, 0, 0.506, -0.02, 5.68, 0.059, 3.185);
      box(p, alloy, 0, 0, 1.58, 5.86, 1.06, 0.213, 0.052);
      box(p, black, -0.31, 0, 1.69, 4.32, 0.87, 0.048);
      for (const sign of [-1, 1]) {
        const x = sign * 2.77;
        for (const k of [-1, 1]) {
          disc(p, dark, x, k * 0.39, 1.689, 0.066);
          box(p, dark, x, k * 0.25, 1.816, 0.12, 0.1, 0.275);
        }
        box(p, black, x, 0, 1.939, 0.127, 0.59, 0.148, 0.05);
      }
      for (let i = 0; i < 6; i++) {
        const x = -2.098 + i * 0.712;
        box(p, dark, x, 0, 1.736, 0.657, 0.789, 0.098);
        vents(p, x, 0.112, 1.79, 0.54, 0.455);
        box(p, black, x, -0.27, 1.8, 0.563, 0.17, 0.055);
        box(
          p,
          i === row || i === 4 ? orange : trim,
          x - 0.075,
          -0.27,
          1.844,
          0.359,
          0.124,
          0.05,
        );
        disc(p, led, x + 0.191, -0.259, 1.842, 0.035);
      }
      box(p, black, 2.201, 0.159, 1.692, 0.59, 0.425, 0.044);
      meter(p, 2.196, 0.02, 1.718, 0.51, 0.266);
      power(p, 2.307, -0.237, 1.706, 0.122);
      disc(p, led, 2.025, -0.235, 1.697, 0.045);
      vents(p, 2.849, 0.017, -0.37, 1.94, 0.725, 0, side, true);
      for (let i = 0; i < 4; i++)
        box(p, black, -1.88 + i * 1.25, 0, -1.663, 1.12, 0.727, 0.08);
    }
    for (const x of [-1.827, -0.075, 1.677])
      fan(group, x, 1.102, -0.48, 0.788, flat);
    mark(group, -1.563, 1.099, 0.958, 1.954, "SR—04", flat);
    vents(group, 1.06, 1.1, 0.913, 2.82, 0.55, flat, 0, true);
  }

  function mini() {
    shadow(0, -0.929, 0, 3.969, 3.833);
    box(group, black, 0, -0.834, 0, 3.695, 0.173, 3.499, 0.078);
    box(group, alloy, 0, -0.033, 0, 4.055, 1.551, 3.917, 0.271);
    box(group, trim, 0, 0.669, 0, 4.009, 0.047, 3.843);
    box(group, alloy, 0, 0.716, 0, 4.072, 0.18, 3.954, 0.084);
    fan(group, 0.376, 0.82, -0.37, 1.196, flat);
    mark(group, -0.933, 0.81, 1.347, 1.574, "MC—04", flat);
    for (let i = 0; i < 14; i++) {
      box(
        group,
        i < 3 ? orange : dark,
        0.51 + i * 0.086,
        0.817,
        1.403,
        0.036,
        0.015,
        0.287,
        0.006,
      );
    }
    for (let i = 0; i < 22; i++)
      box(
        group,
        black,
        2.027,
        -0.037,
        -1.319 + i * 0.126,
        0.023,
        0.864,
        0.063,
        0.011,
      );
    vents(group, -2.035, 0.009, 0, 2.959, 0.91, 0, -side, true);
    power(group, 1.336, -0.069, 1.971, 0.281);
    box(group, black, -0.967, -0.036, 1.963, 1.349, 0.491, 0.043, 0.019);
    for (let i = 0; i < 2; i++) {
      box(group, trim, -1.268 + i * 0.598, -0.043, 1.99, 0.45, 0.219, 0.03);
      box(group, black, -1.268 + i * 0.598, -0.043, 2.01, 0.395, 0.178, 0.014);
      box(
        group,
        orange,
        -1.268 + i * 0.598,
        -0.079,
        2.022,
        0.345,
        0.041,
        0.012,
      );
    }
    box(group, black, 0.063, -0.048, 1.968, 0.344, 0.14, 0.039);
    box(group, trim, 0.063, -0.048, 1.994, 0.245, 0.035, 0.019);
    disc(group, dark, 0.531, -0.046, 1.967, 0.111);
    disc(group, led, 0.531, -0.046, 1.974, 0.063);
    box(group, black, 0, 0, -1.953, 3.09, 0.82, 0.054);
    for (let i = 0; i < 5; i++)
      box(group, trim, -1.176 + i * 0.583, 0, -1.994, 0.435, 0.213, 0.057);
  }
  switch (device.type) {
    case "Workstation":
      workstation();
      break;
    case "Server":
      server();
      break;
    case "Laptop":
      laptop();
      break;
    case "Mini PC":
      mini();
      break;
  }
  const bounds = new T.Box3();
  group.updateMatrixWorld();
  group.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.material.transparent !== true) {
      obj.geometry.computeBoundingBox();
      bounds.union(
        obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld),
      );
    }
  });
  const corners = Array.from(
    { length: 8 },
    (_, i) =>
      new T.Vector3(
        ...(["x", "y", "z"] as const).map((key, j) =>
          i & (1 << j) ? bounds.max[key] : bounds.min[key],
        ),
      ),
  );
  const temp = new T.Vector3();
  function fit(rotation: T.Euler) {
    let height = 0,
      width = 0;
    for (const corner of corners) {
      temp.copy(corner).applyEuler(rotation);
      height = Math.max(height, Math.abs(temp.y));
      width = Math.max(width, Math.abs(temp.x));
    }
    return Math.min(2.46 / height, 3.52 / width, 1.25);
  }
  return { group, led, rotors, bars, switches, screen, axis, fit };
}

export function dispose(group: T.Group) {
  const resources = new Set<{ dispose: () => void }>();
  group.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    if (obj instanceof T.InstancedMesh) resources.add(obj);
    resources.add(obj.geometry);
    resources.add(obj.material);
    if (obj.material.map) resources.add(obj.material.map);
  });
  resources.forEach((r) => r.dispose());
}
