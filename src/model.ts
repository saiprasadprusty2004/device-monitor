import * as T from "three";
import type { Device } from "./api";
import type { Frame } from "./hardware";
import { buildRack } from "./serverModel";
import { buildMini } from "./miniModel";
import { buildWorkstation, buildLaptop } from "./computerModels";

export const angles = {
  Workstation: { yaw: -0.28, pitch: 0.254 },
  Laptop: { yaw: -0.328, pitch: 0.378 },
  Server: { yaw: -0.313, pitch: 0.307 },
  "Mini PC": { yaw: -0.455, pitch: 0.495 },
};
const models = {
  Workstation: buildWorkstation,
  Laptop: buildLaptop,
  Server: buildRack,
  "Mini PC": buildMini,
};

export function buildMachine(device: Device) {
  const group = new T.Group();
  const hardware: {
    rotors: T.Group[];
    hinge?: T.Group;
    update: (frame: Frame) => void;
  } = models[device.type](group);
  // Keep the bounds of individual pieces. On the curved display and tower
  // a single box around the assembly would reserve space for empty corners.
  const corners: T.Vector3[] = [];
  group.updateMatrixWorld();
  group.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || obj.material.transparent) return;
    obj.geometry.computeBoundingBox();
    const { min, max } = obj.geometry.boundingBox;
    for (let i = 0; i < 8; i++)
      corners.push(
        new T.Vector3(
          i & 1 ? max.x : min.x,
          i & 2 ? max.y : min.y,
          i & 4 ? max.z : min.z,
        ).applyMatrix4(obj.matrixWorld),
      );
  });
  const temp = new T.Vector3();
  const center = new T.Vector2();
  const projected = new T.Box2();
  const point = new T.Vector2();
  function fit(
    rotation: T.Euler,
    halfHeight: number,
    halfWidth: number,
    distance: number,
  ) {
    projected.makeEmpty();
    for (const corner of corners) {
      temp.copy(corner).applyEuler(rotation);
      temp.multiplyScalar(distance / (distance - temp.z));
      projected.expandByPoint(point.set(temp.x, temp.y));
    }
    // The near face projects farther than the far face. Reframe on their
    // midpoint so that even the back of the model stays in view.
    projected.getCenter(center);
    projected.getSize(point);
    return Math.min(
      (halfHeight * 1.88) / point.y,
      (halfWidth * 1.82) / point.x,
    );
  }
  return { group, ...hardware, fit, center };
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
