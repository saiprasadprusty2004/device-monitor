import * as T from "three";
import logoUrl from "./sagenex.png";
import {
  silver,
  edge,
  body,
  graphite,
  black,
  well,
  orange,
  top,
  tau,
  studioFinish,
  parts,
  rotor,
  surface,
  glass,
  handle,
  colors,
  mount,
  encoder,
  footprint,
  pinholes,
  indicator,
  type Frame,
} from "./hardware";

const side = Math.PI / 2;
type Build = ReturnType<typeof parts>;
// One small shared texture for both screens. Sample the supplied artwork
// directly so the emblem and lettering keep their original proportions.
const brand = new T.TextureLoader().load(logoUrl);
brand.anisotropy = 4;

// Project a grid of ridges into a transparent texture, one row at a time.
// Nearer ridges occlude distant grid lines and the sunset behind the peaks.
function terrain() {
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 800;
  const g = canvas.getContext("2d")!;
  const peak = (x: number, w: number) => Math.exp(-Math.abs(x) / w);
  const prev: number[][] = [];
  for (let j = 0; j <= 66; j++) {
    const v = j / 66;
    const row: number[][] = [];
    const shift = 0.038 * Math.sin(v * 13);
    g.beginPath();
    for (let i = -10; i <= 94; i++) {
      const u = i / 84 - 0.5;
      const x = 0.5 + u * (1 + v * 0.55) + shift * v;
      const mountains =
        0.25 * peak(u - 0.056, 0.098) +
        0.185 * peak(u + 0.123, 0.084) +
        0.058 * peak(u + 0.411, 0.095);
      const waves =
        0.064 * Math.sin(u * 13.8 - v * 9) + 0.021 * Math.cos(u * 23 + v * 7);
      const fine =
        (0.012 * Math.sin(u * 119 + v * 11) +
          0.009 * Math.sin(u * 74 - v * 15) +
          0.012 * Math.cos(i * 3.43)) *
        (1 - v) ** 2;
      const y =
        0.803 +
        0.267 * v -
        0.62 * mountains * (1 - v) ** 4 +
        Math.min(v * 4, 1) * waves * 0.58 +
        fine * 0.7;
      row.push([x * 1440, y * 800]);
      g.lineTo(x * 1440, y * 800);
    }
    g.strokeStyle = j % 6 === 0 ? "#ece7e1" : "#999897";
    g.lineWidth = 2.17 - v * 0.81;
    g.stroke();
    g.lineTo(1800, 950);
    g.lineTo(-400, 950);
    g.closePath();
    g.fillStyle = "#09090a";
    g.fill();
    if (j > 0) {
      g.beginPath();
      row.forEach(([x, y], i) => {
        g.moveTo(prev[i][0], prev[i][1]);
        g.lineTo(x, y);
      });
      g.strokeStyle = "#cac7c6";
      g.lineWidth = 1.27;
      g.stroke();
    }
    prev.splice(0, prev.length, ...row);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

function curved(geo: T.BufferGeometry, bend: number) {
  if (!bend) return geo;
  // Keep arc length and pixel spacing uniform across the bezel and display.
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = p.getX(i) / bend;
    const radius = bend - p.getZ(i);
    p.setX(i, radius * Math.sin(angle));
    p.setZ(i, bend - radius * Math.cos(angle));
  }
  geo.computeVertexNormals();
  return geo;
}

function display(parent: T.Group, w: number, h: number, z: number, bend = 0) {
  const grid = terrain();
  const uniforms = {
    grid: { value: grid },
    brand: { value: brand },
    logoWidth: { value: bend ? 0.64 : 0.746 },
    ready: { value: 0 },
    aspect: { value: w / h },
    level: { value: 1 },
    pulse: { value: 0 },
    heat: { value: 0 },
  };
  const screen = new T.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 tex;
      void main(){tex=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 tex;
      uniform sampler2D grid,brand;
      uniform float aspect,level,pulse,heat,logoWidth,ready;
      vec3 identity(vec3 background){
        vec2 extent=vec2(logoWidth,logoWidth*aspect*58./185.);
        vec2 coord=vec2(.44,.5)+(tex-vec2(.5,.637))/extent;
        if(ready<.5 || any(lessThan(coord,vec2(0.))) || any(greaterThan(coord,vec2(1.)))) return background;
        vec3 ink=texture2D(brand,coord).rgb;
        // Key the light background, retain the emblem colors and reverse
        // only the original dark letters for contrast on the black display.
        if(coord.x<.297){
          float coverage=1.-min(ink.r,min(ink.g,ink.b));
          float mask=smoothstep(.28,.72,coverage);
          vec3 pigment=max(vec3(0.), (ink-(1.-mask)*.55)/max(.4,mask));
          return mix(background,pigment*vec3(1.13,1.14,1.03),mask);
        }
        return mix(background,vec3(1.,.974,.948),1.-smoothstep(.25,.83,ink.g));
      }
      float rect(vec2 p,vec2 size){
        vec2 edge=abs(p)-size;
        return 1.-smoothstep(-.001,.001,max(edge.x,edge.y));
      }
      void main(){
        vec4 lines=texture2D(grid,tex);
        vec2 rel=tex-vec2(.844,.147+.042*level+.049*heat);
        rel.x*=aspect;
        float radius=length(rel);
        float size=.126+.005*pulse;
        vec3 sky=vec3(.022,.02,.027)+vec3(.53,.162,.032)*exp(-radius*9.)*(1.+.25*pulse);
        vec3 sun=mix(vec3(1.,.22,.0),vec3(1.,.66,.03),smoothstep(-.035,.14,rel.y));
        vec3 sunset=mix(sky,sun,1.-smoothstep(size-.003,size,radius));
        vec3 light=identity(mix(sunset,lines.rgb*(.84+.1*pulse),lines.a));
        vec2 m=vec2((tex.x-.056)*aspect,tex.y-.905);
        m.x-=.52*m.y;
        float stripes=0.;
        for(int i=0;i<3;i++)stripes+=rect(m-vec2(float(i)*.031,0.),vec2(.0105,.031));
        vec2 cursor=vec2((tex.x-.946)*aspect,tex.y-.905);
        float crosshair=max(rect(cursor,vec2(.003,.029)),rect(cursor,vec2(.029,.003)));
        float ticks=0.;
        for(int i=0;i<8;i++)ticks+=rect(tex-vec2(.049+float(i)*.013,.062),vec2(.0017,.012));
        light=mix(light,vec3(1.,.345,.025),min(1.,stripes+ticks));
        light=mix(light,vec3(.83),crosshair);
        vec3 glass=vec3(.029)+.056*pow(1.-tex.x,4.)*tex.y;
        gl_FragColor=vec4(glass+light*level,1.);
      }`,
  });
  screen.addEventListener("dispose", () => grid.dispose());
  const panel = new T.Mesh(
    curved(new T.PlaneGeometry(w, h, 64, 1).translate(0, 0, z), bend),
    screen,
  );
  parent.add(panel);
  return (f: Frame, wake = 1) => {
    uniforms.ready.value = brand.image ? 1 : 0;
    uniforms.level.value = wake * f.dim * (f.state === "late" ? 0.57 : 1);
    uniforms.pulse.value = f.still || f.state !== "online" ? 0 : f.beat;
    uniforms.heat.value = f.still ? 0.38 : f.load;
  };
}

function keys(
  parent: T.Group,
  b: Build,
  y: number,
  z: number,
  w: number,
  d: number,
  laptop: boolean,
) {
  const rows = [
    ["esc", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "−", "+", "⌫"],
    ["tab", "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "＼"],
    ["caps", "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "enter"],
    ["shift", "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "shift", "▲"],
    ["ctrl", "fn", "alt", "cmd", "", "alt", "◀", "▼", "▶"],
  ];
  const labels = surface(parent, 1500, 500, 0, y + 0.058, z, w, d, top).ctx;
  labels.textAlign = "center";
  labels.textBaseline = "middle";
  const pitch = w / 15,
    step = d / 5;
  b.box(
    0,
    y - 0.019,
    z,
    w + 0.044,
    0.064,
    d + 0.04,
    0.03,
    laptop ? well : 0xd4d2cf,
    0.12,
  );
  rows.forEach((row, j) => {
    let left = 0;
    const lengths: Record<string, number> = {
      "": 6,
      enter: 2.5,
      "⌫": 2,
      caps: 1.5,
      shift: 2,
      ctrl: 1.5,
      cmd: 1.5,
      tab: 1.5,
      "＼": 1.5,
    };
    row.forEach((key) => {
      const length = lengths[key] ?? 1;
      const offset = left + length / 2;
      const x = (offset - 7.5) * pitch;
      const accent = key === "esc" || (!laptop && key === "enter");
      b.box(
        x,
        y + 0.027,
        z + (j - 2) * step,
        pitch * length - 0.027,
        0.055,
        step - 0.027,
        0.02,
        accent ? orange : laptop ? 0x19191b : 0xfffefb,
        laptop ? 0.155 : 0.075,
      );
      labels.fillStyle = laptop || accent ? "#fffefa" : "#e65106";
      labels.font =
        (laptop ? "" : "bold ") + (key.length > 1 ? "26" : "34") + "px Arial";
      labels.fillText(key, offset * 100, j * 100 + 52);
      left += length;
    });
  });
}

export function buildLaptop(root: T.Group) {
  const finish = studioFinish(),
    b = parts(finish);
  const shadow = footprint(root, 0, -1.94, 0, 6.83, 4.48);
  b.box(0, -1.825, 0, 6.77, 0.177, 4.463, 0.087, edge, 0.4);
  b.box(0, -1.722, 0, 6.92, 0.177, 4.55, 0.086, silver, 0.38);
  b.box(0, -1.635, 1.48, 3.238, 0.028, 1.372, 0.013, graphite);
  b.box(0, -1.623, 1.48, 3.203, 0.022, 1.333, 0.01, body, 0.31);
  keys(root, b, -1.602, -0.266, 5.406, 1.787, true);
  for (const s of [-1, 1]) {
    pinholes(root, 3.047 * s, -1.625, -0.67, 0.445, 2.53, 7, top);
    for (let j = 0; j < 2; j++) {
      b.box(s * 3.46, -1.719, 0.8 + j * 0.47, 0.012, 0.091, 0.314, 0.005, edge);
      b.box(s * 3.47, -1.719, 0.8 + j * 0.47, 0.014, 0.076, 0.288, 0.006, well);
    }
    b.add(
      new T.CylinderGeometry(0.127, 0.127, 0.545, 48),
      orange,
      0.86,
      s * 2.86,
      -1.541,
      -2.115,
      0,
      0,
      side,
    );
    for (const k of [-1, 1])
      b.add(
        new T.CylinderGeometry(0.122, 0.122, 0.039, 32),
        graphite,
        0.3,
        s * 2.86 + k * 0.283,
        -1.541,
        -2.115,
        0,
        0,
        side,
      );
  }
  b.box(0, -1.617, -1.574, 4.26, 0.051, 0.655, 0.025, edge);
  b.box(0, -1.589, -1.574, 4.195, 0.037, 0.609, 0.017, well, 0.16);
  const turn = encoder(root, finish, 1.763, -1.562, -1.574, 0.185, top);
  const trace = surface(
    root,
    768,
    144,
    -0.218,
    -1.564,
    -1.572,
    3.35,
    0.542,
    top,
  );
  const c = trace.ctx;
  c.lineJoin = "round";
  c.strokeStyle = c.shadowColor = "#fff";
  c.lineWidth = 6;
  c.shadowBlur = 16;
  c.beginPath();
  for (const [x, y] of [
    [38, 72],
    [293, 72],
    [317, 59],
    [333, 79],
    [351, 71],
    [375, 18],
    [392, 122],
    [413, 60],
    [431, 71],
    [450, 71],
    [471, 58],
    [486, 72],
    [724, 72],
  ])
    c.lineTo(x, y);
  c.stroke();
  c.stroke();
  const flat = indicator(
    mount(root, -0.22, -1.567, -1.573, top),
    0,
    0,
    0,
    2.98,
    0.015,
  );
  root.add(b.mesh());
  const hinge = mount(root, 0, -1.54, -2.107, -0.216);
  const lid = mount(hinge, 0, 2.005, 0);
  const l = parts(finish);
  l.box(0, 0, 0, 6.92, 4.01, 0.168, 0.082, silver, 0.51);
  l.box(0, 0.052, 0.086, 6.86, 3.82, 0.051, 0.025, black, 0.21);
  l.box(0, 1.878, 0.114, 0.682, 0.111, 0.013, 0.006, well);
  l.cyl(0, 1.878, 0.126, 0.041, 0.018, graphite, 0.51, true);
  l.cyl(0, 1.878, 0.138, 0.024, 0.009, 0x0c1724, 0.31, true);
  for (let i = 0; i < 3; i++)
    l.box(
      (i - 1) * 0.181,
      0,
      -0.089,
      0.128,
      0.379,
      0.02,
      0.008,
      i === 0 ? orange : graphite,
      0.3,
      -0.34,
    );
  lid.add(l.mesh());
  const light = display(lid, 6.734, 3.568, 0.116);
  // Progress is reversible, so a new heartbeat mid-close never snaps the lid.
  let progress = 0;
  return {
    rotors: [],
    hinge,
    update(f: Frame) {
      turn(f);
      const awake = f.state === "online" || f.state === "late";
      const goal = awake ? 1 : 0.43;
      progress = f.still
        ? goal
        : progress +
          T.MathUtils.clamp(goal - progress, -f.dt / 1.12, f.dt / 1.12);
      const angle = T.MathUtils.smootherstep(progress, 0, 1);
      hinge.rotation.x = T.MathUtils.lerp(1.416, -0.216, angle);
      light(f, T.MathUtils.smoothstep(progress, 0.39, 0.87));
      shadow.opacity = f.dark ? 1 : 0.65;
      finish.uniforms.daylight.value = f.dark ? 0 : 1;
      trace.mat.color.set(colors[f.state]);
      flat.color.set(colors[f.state]);
      trace.mat.opacity = f.dim * angle;
      flat.opacity = 1 - f.dim;
      trace.panel.scale.y =
        f.state === "late" ? 0.32 : f.still ? 1 : 0.81 + 0.26 * f.beat;
    },
  };
}

function tower(root: T.Group, finish: T.ShaderMaterial) {
  const unit = mount(root, 3.72, 0.087, -0.48, 0, -0.455);
  const b = parts(finish);
  const shadow = footprint(unit, 0, -2.864, 0, 2.31, 4.0);
  b.box(-0.257, 0.007, 0, 1.782, 5.215, 3.84, 0.079, black, 0.18);
  b.box(-1.098, 0, 0, 0.151, 5.42, 4.022, 0.073, silver, 0.46);
  b.box(0, 0, 1.992, 2.344, 5.423, 0.174, 0.086, silver, 0.43);
  b.box(0, 0, -1.989, 2.344, 5.423, 0.174, 0.086, edge, 0.49);
  b.box(0, 2.652, 0, 2.341, 0.121, 4.042, 0.059, silver, 0.4);
  b.box(0, -2.625, 0, 2.345, 0.175, 4.026, 0.082, silver, 0.51);
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      b.cyl(s * 0.874, -2.752, k * 1.665, 0.246, 0.186, graphite, 0.38);
      b.cyl(s * 0.874, -2.762, k * 1.665, 0.25, 0.098, edge, 0.42);
      b.screw(s * 0.668 + 0.295, k * 2.522, 2.081, true);
    }
  }
  for (let j = 0; j < 10; j++) {
    b.box((j - 4.5) * 0.2, 2.72, 0, 0.128, 0.028, 3.726, 0.014, black, 0.18);
  }
  b.box(-0.858, 0, 2.09, 0.526, 5.241, 0.074, 0.036, graphite, 0.23);
  const rail = handle();
  rail.scale(1.09, 3.589, 1.075);
  b.add(rail, orange, 1.02, -0.853, 0, 2.122, 0, top);
  for (const y of [-2.484, 2.484]) b.screw(-0.858, y, 2.133, true);
  pinholes(unit, 0.259, -0.577, 2.084, 1.381, 3.552, 17);
  const turn = encoder(unit, finish, 0.638, 1.819, 2.091, 0.307);
  const front = indicator(unit, -0.142, 1.82, 2.099, 0.459, 0.043);
  const rotors: T.Group[] = [];
  const fan = rotor(finish);
  for (const s of [-1, 1]) {
    const z = s * 0.867;
    b.box(0.821, 1.186, z, 0.19, 1.697, 1.703, 0.071, graphite, 0.24);
    const p = mount(unit, 0.921, 1.186, z, 0, side);
    const housing = parts(finish);
    housing.cyl(0, 0, 0, 0.828, 0.045, well, 0.03, true);
    for (const i of [-1, 1])
      for (const j of [-1, 1]) housing.screw(i * 0.729, j * 0.727, 0.025, true);
    p.add(housing.mesh());
    const rotorGroup = mount(p, 0, 0, 0.073);
    rotorGroup.scale.setScalar(0.692);
    rotorGroup.add(s < 0 ? fan : fan.clone());
    rotors.push(rotorGroup);
  }
  // Metal GPU shroud, cooling fins and return pipes sit behind the window.
  b.box(0.751, -0.764, 0.256, 0.498, 0.627, 2.891, 0.068, black, 0.42);
  b.box(0.931, -0.862, 0.224, 0.255, 0.397, 2.793, 0.044, graphite, 0.55);
  b.box(0.814, -0.414, 0.257, 0.41, 0.043, 2.89, 0.018, edge, 0.57);
  for (let j = 0; j < 45; j++)
    b.box(
      1.004,
      -0.539,
      -1.097 + j * 0.061,
      0.025,
      0.202,
      0.017,
      0.004,
      edge,
      0.34,
    );
  const gpuStrip = indicator(unit, 1.067, -0.884, 0.228, 2.046, 0.049, side);
  for (let j = 0; j < 4; j++) {
    const path = new T.CatmullRomCurve3([
      new T.Vector3(0.838, 0.667, -1.17),
      new T.Vector3(0.84, 0.144, -1.634 - j * 0.071),
      new T.Vector3(0.91, -1.709, -1.568 - j * 0.073),
      new T.Vector3(0.935, -1.77, -0.411),
      new T.Vector3(0.845, -1.067, 0.138),
    ]);
    b.add(
      new T.TubeGeometry(path, 32, 0.031, 6, false),
      0x29292a,
      0.43,
      0,
      0,
      0,
    );
  }
  for (const s of [-1, 1]) {
    b.box(1.117, 0, s * 1.885, 0.121, 5.173, 0.157, 0.056, black, 0.31);
    b.box(1.109, s * 2.483, 0, 0.136, 0.19, 3.885, 0.053, black, 0.4);
  }
  b.box(0.802, 0, -1.831, 0.64, 4.926, 0.139, 0.044, black);
  b.box(0.857, -2.315, 0.03, 0.501, 0.247, 3.646, 0.057, graphite, 0.35);
  for (let k = 0; k < 7; k++)
    b.box(
      0.703,
      -1.697,
      0.684 + k * 0.114,
      0.071,
      0.978,
      0.042,
      0.02,
      graphite,
      0.42,
    );
  const pane = mount(unit, 1.179, 0, 0, 0, side);
  pane.add(new T.Mesh(new T.PlaneGeometry(3.924, 5.163), glass(finish)));
  const studs = parts(finish);
  for (const s of [-1, 1])
    for (const k of [-1, 1]) studs.screw(s * 1.84, k * 2.438, 0.017, true);
  pane.add(studs.mesh());
  b.box(0, 0, -2.078, 2.109, 5.138, 0.088, 0.04, graphite, 0.32);
  pinholes(unit, 0.027, 0.826, -2.128, 1.804, 2.654, 20, 0, Math.PI);
  for (let j = 0; j < 4; j++)
    b.box(0.096, -0.835 - j * 0.393, -2.123, 1.441, 0.226, 0.069, 0.023, well);
  unit.add(b.mesh());
  return {
    shadow,
    rotors,
    update(f: Frame) {
      turn(f);
      for (const led of [gpuStrip, front]) led.color.set(colors[f.state]);
      front.opacity = 0.22 + f.dim * (0.64 + (f.still ? 0 : 0.14 * f.beat));
      gpuStrip.opacity = f.dim * (f.still ? 1 : 0.57 + 0.43 * f.gpu);
    },
  };
}

export function buildWorkstation(root: T.Group) {
  const finish = studioFinish();
  const pc = tower(root, finish);
  const stand = mount(root, -3.1, 0, -1.192, 0, 0.452);
  const shadows = [pc.shadow, footprint(stand, 0, -2.777, 0, 4.418, 1.824)];
  const b = parts(finish);
  b.box(0, -2.696, 0, 4.482, 0.125, 1.824, 0.06, silver, 0.55);
  const neck = new T.Shape();
  neck.moveTo(-0.13, -2.674);
  neck.quadraticCurveTo(0.36, -2.645, 0.32, -2.26);
  neck.lineTo(0.154, -0.47);
  neck.lineTo(0.303, -0.47);
  neck.lineTo(0.5, -2.462);
  neck.quadraticCurveTo(0.518, -2.61, 0.794, -2.665);
  neck.closePath();
  b.add(
    new T.ExtrudeGeometry(neck, {
      depth: 0.653,
      bevelThickness: 0.035,
      bevelSize: 0.025,
      bevelSegments: 4,
    }),
    silver,
    0.51,
    -0.322,
    0,
    0,
    0,
    side,
  );
  b.box(0, -0.756, -0.21, 1.301, 0.911, 0.34, 0.128, edge, 0.42);
  stand.add(b.mesh());
  const monitor = mount(stand, 0, 0.538, -0.024, -0.026);
  const bodyParts = parts(finish);
  const bend = 5.28;
  bodyParts.add(
    curved(new T.BoxGeometry(8.13, 3.27, 0.149, 64, 1, 1), bend),
    silver,
    0.51,
    0,
    0,
    0,
  );
  bodyParts.add(
    curved(
      new T.BoxGeometry(8.07, 3.149, 0.045, 64, 1, 1).translate(0, 0, 0.08),
      bend,
    ),
    black,
    0.26,
    0,
    0.037,
    0,
  );
  monitor.add(bodyParts.mesh());
  const monitorLight = indicator(monitor, 0, -1.586, 0.09, 0.133, 0.031);
  const light = display(monitor, 7.987, 3.081, 0.111, bend);
  const keyboard = mount(root, -2.367, -2.675, 2.168, 0, 0.135);
  shadows.push(footprint(keyboard, 0, -0.102, 0, 4.439, 1.632));
  const deck = parts(finish);
  deck.box(0, -0.021, 0, 4.459, 0.132, 1.647, 0.058, 0xfaf9f6, 0.13);
  keys(keyboard, deck, 0.069, 0, 4.318, 1.502, false);
  keyboard.add(deck.mesh());
  const mouse = mount(root, 0.642, -2.635, 2.272, 0, -0.028);
  shadows.push(footprint(mouse, 0, -0.146, 0, 0.765, 1.274));
  const m = parts(finish);
  m.add(
    new T.SphereGeometry(1, 48, 14, 0, tau, Math.PI / 2, Math.PI / 2).scale(
      0.375,
      0.115,
      0.66,
    ),
    graphite,
    0.37,
    0,
    -0.025,
    0,
  );
  m.add(
    new T.SphereGeometry(1, 48, 20, 0, tau, 0, Math.PI / 2).scale(
      0.381,
      0.269,
      0.671,
    ),
    silver,
    0.53,
    0,
    -0.025,
    0,
  );
  m.box(0, 0.238, -0.073, 0.046, 0.029, 0.339, 0.013, orange, 0.58);
  mouse.add(m.mesh());
  return {
    rotors: pc.rotors,
    update(f: Frame) {
      finish.uniforms.daylight.value = f.dark ? 0 : 1;
      shadows.forEach((s) => (s.opacity = f.dark ? 1 : 0.66));
      pc.update(f);
      light(f);
      monitorLight.color.set(colors[f.state]);
      monitorLight.opacity = 0.2 + 0.8 * f.dim;
    },
  };
}
