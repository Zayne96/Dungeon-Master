import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
export type V = [number, number, number];
export type Paint = string | T.Color;
const geo = {
  stone: new RoundedBoxGeometry(1, 1, 1, 1, 0.075),
  box: new T.BoxGeometry(),
  ball: new T.SphereGeometry(0.5, 14, 10),
  gem: new T.IcosahedronGeometry(0.56, 0),
  rock: new T.DodecahedronGeometry(0.52),
  pipe: new T.CylinderGeometry(0.5, 0.5, 1, 18),
  oct: new T.CylinderGeometry(0.5, 0.5, 1, 8),
  flare: new T.CylinderGeometry(0.31, 0.5, 1, 12),
  cone: new T.ConeGeometry(0.5, 1, 12),
  fir: new T.ConeGeometry(0.5, 1, 7),
  rim: new T.TorusGeometry(0.48, 0.024, 6, 32),
};
export const color = (hex: Paint, scale: number) => new T.Color(hex).multiplyScalar(scale);
export const gold = "#e6b461",
  iron = "#313642",
  brass = "#9e6938",
  hide = "#552f26",
  ivory = "#f2e1bc";
const surface = new T.MeshStandardMaterial({ roughness: 0.76, metalness: 0.09 });
const metal = new T.MeshStandardMaterial({ roughness: 0.37, metalness: 0.48 });
const shine = new T.MeshBasicMaterial({ toneMapped: false });
const materials = { surface, metal, shine };
type Finish = keyof typeof materials;
type Shape = keyof typeof geo;
type Entry = { shape: Shape; finish: Finish; matrices: T.Matrix4[]; colors: T.Color[] };
const up = new T.Vector3(0, 1, 0);
// One instanced draw per primitive and finish, even across hundreds of pavers.
export class Sculpt {
  private batches = new Map<string, Entry>();
  origin = new T.Matrix4();
  at(x: number, y: number, z: number, angle = 0, size = 1) {
    this.origin
      .makeRotationY(angle)
      .scale(new T.Vector3(size, size, size))
      .setPosition(x, y, z);
  }
  add(
    shape: Shape,
    c: Paint,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    finish: Finish = "surface",
  ) {
    const rot = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    this.put(shape, c, new T.Vector3(x, y, z), new T.Vector3(w, h, d), rot, finish);
  }
  private put(
    shape: Shape,
    c: Paint,
    offset: T.Vector3,
    scale: T.Vector3,
    q: T.Quaternion,
    finish: Finish,
  ) {
    const k = shape + finish;
    let batch = this.batches.get(k);
    if (!batch) {
      batch = { shape, finish, matrices: [], colors: [] };
      this.batches.set(k, batch);
    }
    batch.matrices.push(new T.Matrix4().compose(offset, q, scale).premultiply(this.origin));
    batch.colors.push(new T.Color(c));
  }
  link(a: V, b: V, r: number, c: Paint, shape: Shape = "oct", finish: Finish = "surface") {
    const u = new T.Vector3(...a),
      v = new T.Vector3(...b),
      axis = v.clone().sub(u);
    this.put(
      shape,
      c,
      u.lerp(v, 0.5),
      new T.Vector3(r, axis.length(), r),
      new T.Quaternion().setFromUnitVectors(up, axis.normalize()),
      finish,
    );
  }
  finish() {
    const group = new T.Group();
    for (const b of this.batches.values()) {
      const obj = new T.InstancedMesh(geo[b.shape], materials[b.finish], b.matrices.length);
      b.matrices.forEach((m, i) => {
        obj.setMatrixAt(i, m);
        obj.setColorAt(i, b.colors[i]!);
      });
      obj.castShadow = b.finish !== "shine";
      obj.receiveShadow = true;
      group.add(obj);
    }
    return group;
  }
}
export function disposeGroup(root: T.Object3D) {
  root.traverse((m) => {
    if (m instanceof T.InstancedMesh) m.dispose();
  });
  root.removeFromParent();
}
