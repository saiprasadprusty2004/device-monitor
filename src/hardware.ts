import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Device } from "./api";

const tau = 2 * Math.PI;
const silver = 0xb4b0ad,
  edge = 0x787470,
  body = 0x9b9996;
const graphite = 0x28282a,
  black = 0x131315,
  well = 0x060608,
  orange = 0xff5c00;
const top = -Math.PI / 2;

// Analytic softboxes keep the studio highlights attached to the viewing angle.
// All opaque chassis parts share a shader and one static draw call.
function studioFinish() {
  return new T.ShaderMaterial({
    uniforms: { daylight: { value: 0 } },
    vertexShader: `
      attribute vec3 finish;
      attribute float polish;
      varying vec3 tint, n, p, eye;
      varying float gloss;
      void main() {
        vec4 pos = modelViewMatrix * vec4(position, 1.);
        p = position;
        eye = pos.xyz;
        n = normalMatrix * normal;
        gloss = polish;
        tint = finish;
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader: `
      varying vec3 tint, n, p, eye;
      varying float gloss;
      uniform float daylight;
      float band(float x, float width) {return exp(-x*x/(width*width));}
      void main() {
        vec3 N = normalize(n);
        vec3 V = normalize(vec3(-eye.xy * .48, 10.));
        vec3 R = reflect(-V,N);
        float face = max(dot(N,V),0.);
        float edgeLight = pow(max(1.-face,0.),3.);
        float key = max(0.,dot(N,normalize(vec3(-.48,.79,.55))));
        float bounce = max(0.,dot(N,normalize(vec3(.74,.43,-.3))));
        float shade = .46 + .59 * key + .175 * bounce + daylight*.044;
        float spec = .29*band(R.y-.71+.16*R.x,.25)
                   + .40*band(R.x+.64,.21)*smoothstep(-.65,.1,R.y)
                   + .36*band(R.y+.34-.04*R.x,.095)
                   + .74*band(R.x-.76,.17)*smoothstep(-.8,.25,R.y)
                   + .75*band(R.y-.07,.085)*smoothstep(.18,.88,-R.z)
                   + .13*edgeLight;
        float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
        float ao = smoothstep(-.92,.55,p.y);
        vec3 c = tint * (shade * (.89+.13*ao) + .06*eye.x/4.0);
        c += mix(vec3(1.),tint,.62) * spec * max(0.,gloss);
        // Swept rotor vanes carry a narrow satin sheen. A brushed hub
        // catches a different pair of highlights as each fan turns.
        if (gloss < 0.) {
          float radius=length(p.xy);
          float a=atan(p.y,p.x);
          if(radius>.31){
            float light = band(R.y-.55,.19);
            float ridge = band(R.x-.08,.21);
            float satin=.19*band(R.y-.19,.17)*smoothstep(.5,.87,R.x);
            c=vec3(.024+.18*light*ridge+.06*ridge+.05*key+.095*band(R.x+.33,.12)*light+satin)*(1.-smoothstep(.89,1.22,radius));
          } else {
            float rings = sin(650.*radius);
            c=vec3(.68+.18*sin(a*2.+.8)+.05*cos(a*5.)+.026*rings)*vec3(1.,.97,.94);
          }
        }
        c += (.018 + .046 * tint.g) * grain;
        gl_FragColor = vec4(clamp(c,0.,1.),1.);
      }`,
  });
}

// Bake the bevels, vents, handles and screws together once. Fan blades are
// batched separately in rotor-local space so they can turn independently.
function parts(material: T.ShaderMaterial) {
  const pieces: T.BufferGeometry[] = [];
  function add(
    geometry: T.BufferGeometry,
    color: number,
    gloss: number,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.deleteAttribute("uv");
    geo.clearGroups();
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const count = geo.attributes.position.count;
    const tint = new Uint8Array(count * 3);
    for (let i = 0; i < count; i++) {
      tint[3 * i] = color >> 16;
      tint[3 * i + 1] = (color >> 8) & 255;
      tint[3 * i + 2] = color & 255;
    }
    geo.setAttribute("finish", new T.BufferAttribute(tint, 3, true));
    geo.setAttribute(
      "polish",
      new T.BufferAttribute(new Float32Array(count).fill(gloss), 1),
    );
    pieces.push(geo);
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r: number,
    color: number,
    gloss = 0.24,
    rz = 0,
  ) {
    add(
      r
        ? new RoundedBoxGeometry(w, h, d, r > 0.045 ? 3 : 1, r)
        : new T.BoxGeometry(w, h, d),
      color,
      gloss,
      x,
      y,
      z,
      0,
      0,
      rz,
    );
  }
  function cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    color: number,
    gloss = 0.28,
    front = false,
  ) {
    add(
      new T.CylinderGeometry(r * 0.98, r, h, r > 0.08 ? 64 : 16),
      color,
      gloss,
      x,
      y,
      z,
      front ? Math.PI / 2 : 0,
    );
  }
  function screw(x: number, y: number, z: number, front = false) {
    cyl(x, y, z, 0.055, 0.014, edge, 0.44, front);
    cyl(
      x,
      y + (front ? 0 : 0.008),
      z + (front ? 0.008 : 0),
      0.045,
      0.015,
      black,
      0.23,
      front,
    );
    add(
      new T.CylinderGeometry(0.021, 0.021, 0.01, 6),
      0x030303,
      0,
      x,
      y + (front ? 0 : 0.016),
      z + (front ? 0.016 : 0),
      front ? Math.PI / 2 : 0,
    );
  }
  function mesh() {
    const geo = mergeGeometries(pieces);
    pieces.forEach((g) => g.dispose());
    pieces.length = 0;
    return new T.Mesh(geo, material);
  }
  return { add, box, cyl, screw, mesh };
}

// A pitched, swept fan vane, with a shallow crown from hub to trailing edge.
function vane() {
  const positions: number[] = [],
    indices: number[] = [];
  const rows = 15,
    cols = 6;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    for (let j = 0; j <= cols; j++) {
      const v = j / cols;
      const r = 0.255 + (0.86 - 0.018 * Math.pow(2 * v - 1, 4)) * u;
      const a = -0.56 * u * u + v * (0.93 - 0.16 * u);
      positions.push(
        r * Math.cos(a),
        r * Math.sin(a),
        0.05 * (v - 0.48) +
          0.024 * Math.sin(v * Math.PI) +
          0.01 * Math.sin(u * 6),
      );
      const k = i * (cols + 1) + j;
      if (i < rows && j < cols)
        indices.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
function rotor(material: T.ShaderMaterial) {
  const b = parts(material);
  for (let i = 0; i < 8; i++)
    b.add(vane(), 0x242427, -1, 0, 0, 0, 0, 0, (i * tau) / 8);
  b.cyl(0, 0, 0.024, 0.305, 0.065, black, 0.6, true);
  b.cyl(0, 0, 0.063, 0.283, 0.028, silver, -1, true);
  b.box(0, 0, 0.08, 0.047, 0.285, 0.009, 0.004, orange, 0.25, -0.39);
  return b.mesh();
}
function handle() {
  // A continuous U-shaped pull with a real opening behind it.
  const s = new T.Shape();
  s.moveTo(0, -0.63);
  s.lineTo(0.187, -0.63);
  s.quadraticCurveTo(0.345, -0.63, 0.345, -0.47);
  s.lineTo(0.345, 0.47);
  s.quadraticCurveTo(0.345, 0.63, 0.187, 0.63);
  s.lineTo(0, 0.63);
  s.lineTo(0, 0.503);
  s.lineTo(0.142, 0.503);
  s.quadraticCurveTo(0.214, 0.503, 0.214, 0.415);
  s.lineTo(0.214, -0.415);
  s.quadraticCurveTo(0.214, -0.503, 0.142, -0.503);
  s.lineTo(0, -0.503);
  s.closePath();
  return new T.ExtrudeGeometry(s, {
    depth: 0.192,
    curveSegments: 18,
    bevelSegments: 4,
    bevelThickness: 0.022,
    bevelSize: 0.022,
  }).translate(0, 0, -0.096);
}

function surface(
  parent: T.Group,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rx = 0,
  ry = 0,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
  });
  const panel = new T.Mesh(new T.PlaneGeometry(w, h), mat);
  panel.rotation.set(rx, ry, 0);
  panel.position.set(x, y, z);
  parent.add(panel);
  return { ctx, map, mat, panel };
}
function grille(ctx: CanvasRenderingContext2D, cols: number, rows: number) {
  const w = ctx.canvas.width / cols,
    h = ctx.canvas.height / rows;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      ctx.beginPath();
      ctx.roundRect(
        i * w + 0.14 * w,
        j * h + 0.15 * h,
        0.72 * w,
        0.7 * h,
        0.18 * h,
      );
      ctx.strokeStyle = "#d6d5cf";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#151516";
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(
        i * w + 0.145 * w,
        j * h + 0.15 * h,
        0.68 * w,
        0.57 * h,
        0.17 * h,
      );
      ctx.fillStyle = "#080809";
      ctx.fill();
    }
}

type Frame = {
  state: Device["status"];
  elapsed: number;
  dt: number;
  still: boolean;
  dark: boolean;
  dim: number;
  beat: number;
  load: number;
  gpu: number;
};
const colors = {
  online: "#53ffad",
  late: "#ffba46",
  offline: "#ff4537",
  unknown: "#a5adad",
};

function glass(finish: T.ShaderMaterial) {
  return new T.ShaderMaterial({
    uniforms: finish.uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
        varying vec3 eye, n;
        void main(){
          vec4 pos=modelViewMatrix*vec4(position,1.);
          n=normalMatrix*normal;
          eye=pos.xyz;
          gl_Position=projectionMatrix*pos;
        }`,
    fragmentShader: `
        varying vec3 eye,n;
        uniform float daylight;
        void main(){
          vec3 ref=reflect(normalize(eye),normalize(n));
          float film=ref.x+.38*ref.y-.16;
          if(ref.x>.60) film=ref.y-.23*ref.x+.38;
          float sheen=smoothstep(-.027,-.013,film)*(1.-smoothstep(-.014,.037,film));
          float intensity=(.135+.045*daylight)*sheen;
          gl_FragColor=vec4(.06+intensity*3.6,.055+intensity*3.55,.07+intensity*3.49,.088+intensity);
        }`,
  });
}
export {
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
};

// All dimensions are in the parent part's local coordinates.
export function mount(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
) {
  const group = new T.Group();
  group.position.set(x, y, z);
  group.rotation.set(rx, ry, 0);
  parent.add(group);
  return group;
}
export function footprint(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
) {
  const shadow = surface(parent, 384, 384, x, y, z, w * 1.55, d * 1.58, top);
  const c = shadow.ctx;
  for (const [blur, opacity] of [
    [21, 0.51],
    [7, 0.6],
  ]) {
    c.filter = "blur(" + blur + "px)";
    c.fillStyle = "rgba(6,4,3," + opacity + ")";
    c.fillRect(69, 67, 246, 250);
  }
  return shadow.mat;
}
export function indicator(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry = 0,
) {
  const light = surface(parent, 448, 80, x, y, z, w * 1.2, h * 4, 0, ry);
  const c = light.ctx;
  c.fillStyle = c.shadowColor = "white";
  c.shadowBlur = 18;
  c.beginPath();
  c.roundRect(36, 30, 376, 20, 9);
  c.fill();
  c.fill();
  return light.mat;
}
export function pinholes(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  cols: number,
  rx = 0,
  ry = 0,
) {
  const rows = Math.round((cols * h) / w);
  const c = surface(parent, cols * 20, rows * 20, x, y, z, w, h, rx, ry).ctx;
  c.fillStyle = "#141315";
  c.strokeStyle = "#e3dfde";
  c.lineWidth = 1.6;
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      c.beginPath();
      c.arc(10 + i * 20, 10 + j * 20, 7.6, 0, tau);
      c.stroke();
      c.fill();
    }
}
// Anodized encoder, diamond knurling, separate power halo and rotating index.
export function encoder(
  parent: T.Group,
  finish: T.ShaderMaterial,
  x: number,
  y: number,
  z: number,
  r: number,
  rx = 0,
) {
  const base = mount(parent, x, y, z, rx);
  base.scale.setScalar(r);
  const outer = parts(finish);
  outer.cyl(0, 0, 0.033, 1.21, 0.112, black, 0.32, true);
  outer.cyl(0, 0, 0.113, 1.06, 0.095, graphite, 0.33, true);
  base.add(outer.mesh());
  const ring = surface(base, 240, 240, 0, 0, 0.161, 3.1, 3.1);
  const c = ring.ctx;
  c.lineWidth = 9;
  c.strokeStyle = c.shadowColor = "white";
  c.shadowBlur = 15;
  c.beginPath();
  c.arc(120, 120, 86, 0, tau);
  c.stroke();
  c.stroke();
  const knob = mount(base, 0, 0, 0.15);
  const b = parts(finish);
  b.cyl(0, 0, 0.363, 0.94, 0.73, orange, 0.82, true);
  b.cyl(0, 0, 0.74, 0.914, 0.072, orange, 0.71, true);
  knob.add(b.mesh());
  const face = surface(knob, 320, 320, 0, 0, 0.78, 1.8, 1.8);
  const g = face.ctx;
  const sheen = g.createConicGradient(0.32, 160, 160);
  for (let i = 0; i <= 8; i++)
    sheen.addColorStop(
      i / 8,
      ["#c64200", "#ff8421", "#ff5900", "#a02c00"][i % 4],
    );
  g.fillStyle = sheen;
  g.beginPath();
  g.arc(160, 160, 160, 0, tau);
  g.fill();
  g.strokeStyle = "#54150050";
  g.lineWidth = 1.3;
  for (let i = 3; i < 160; i += 4) {
    g.beginPath();
    g.arc(160, 160, i, 0, tau);
    g.stroke();
  }
  g.fillStyle = "#fff1db";
  g.fillRect(155, 6, 10, 78);
  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = 576;
  mapCanvas.height = 72;
  const stamp = mapCanvas.getContext("2d")!;
  for (let j = 0; j <= 6; j++)
    for (let i = 0; i <= 48; i++) {
      stamp.fillStyle = "#60140080";
      stamp.fillRect(12 * i + (j % 2) * 6, j * 12, 7, 7);
      stamp.fillStyle = "#ffc065ab";
      stamp.fillRect(12 * i + (j % 2) * 6, j * 12 + 6, 7, 3);
    }
  const map = new T.CanvasTexture(mapCanvas);
  map.colorSpace = T.SRGBColorSpace;
  const grip = new T.Mesh(
    new T.CylinderGeometry(0.93, 0.944, 0.63, 64, 1, true),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map }),
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.z = 0.364;
  knob.add(grip);
  return (frame: Frame) => {
    const { dim, beat, still, state, load, elapsed } = frame;
    knob.rotation.z = 0.48 - dim * load * 1.85;
    ring.mat.color.set(colors[state]);
    ring.mat.opacity =
      state === "late" && !still
        ? 0.67 + 0.26 * Math.sin(5 * elapsed)
        : 0.25 + dim * (0.58 + (still ? 0 : beat * 0.17));
  };
}
