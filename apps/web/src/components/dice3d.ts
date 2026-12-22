/**
 * Physically simulated dice that land on a chosen face.
 *
 * The throw is simulated first, off screen, with cannon-es. We then read which
 * face ended up on top and relabel the die so that face carries the number the
 * rules already rolled. Playback shows that recorded flight. The dice look
 * random because the flight is, and they are fair because the rules engine,
 * not the physics, picked the numbers.
 */
import { pace } from "../state/stores";
import * as THREE from "three";
import * as CANNON from "cannon-es";
import type { ThrownDie } from "../state/dice-theatre";

interface LogicalFace {
  normal: THREE.Vector3;
  centre: THREE.Vector3;
  /** Triangle indices (into the non-indexed geometry) that make up the face. */
  tris: number[];
  /** Ordered polygon vertex indices into `verts`. */
  poly: number[];
}

interface DieShape {
  geometry: THREE.BufferGeometry;
  faces: LogicalFace[];
  verts: THREE.Vector3[];
  /** Number printed on face i before relabelling. */
  labels: number[];
}

function d10Geometry(r: number): THREE.BufferGeometry {
  // Pentagonal trapezohedron: two apexes and a zig-zag belt of ten vertices.
  const verts: number[][] = [
    [0, r, 0],
    [0, -r, 0],
  ];
  // Belt height that makes every kite exactly planar.
  const cos36 = Math.cos(Math.PI / 5);
  const h = (r * (1 - cos36)) / (1 + cos36);
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI * 2) / 10;
    verts.push([Math.cos(a) * r * 0.9, i % 2 ? -h : h, Math.sin(a) * r * 0.9]);
  }
  const idx: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = 2 + 2 * i;
    const b = 2 + ((2 * i + 1) % 10);
    const c = 2 + ((2 * i + 2) % 10);
    const d = 2 + ((2 * i + 3) % 10);
    // Upper kite (top apex, upper, lower, upper) and lower kite (bottom apex, lower, upper, lower).
    // Winding is fixed up later in buildShape, which orients every face outward.
    idx.push(0, a, b, 0, b, c);
    idx.push(1, b, c, 1, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts.flat(), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function baseGeometry(sides: number, r: number): THREE.BufferGeometry {
  switch (sides) {
    case 4:
      return new THREE.TetrahedronGeometry(r * 1.2, 0);
    case 6:
      return new THREE.BoxGeometry(r * 1.25, r * 1.25, r * 1.25);
    case 8:
      return new THREE.OctahedronGeometry(r, 0);
    case 10:
      return d10Geometry(r);
    case 12:
      return new THREE.DodecahedronGeometry(r * 0.95, 0);
    default:
      return new THREE.IcosahedronGeometry(r, 0);
  }
}

/** Groups triangles that share a plane into the die's real faces. */
function buildShape(sides: number, r: number): DieShape {
  const g = baseGeometry(sides, r).toNonIndexed();
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const triCount = pos.count / 3;
  const verts: THREE.Vector3[] = [];
  const vIndex = (v: THREE.Vector3) => {
    const i = verts.findIndex((u) => u.distanceToSquared(v) < 1e-8);
    if (i >= 0) return i;
    verts.push(v.clone());
    return verts.length - 1;
  };
  const faces: LogicalFace[] = [];
  const flips: boolean[] = [];
  for (let t = 0; t < triCount; t++) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, t * 3);
    const b = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + 1);
    const c = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + 2);
    const n = new THREE.Vector3()
      .subVectors(b, a)
      .cross(new THREE.Vector3().subVectors(c, a))
      .normalize();
    // The die is centred on the origin, so an outward normal points away from it.
    const flipped = n.dot(new THREE.Vector3().add(a).add(b).add(c)) < 0;
    if (flipped) n.negate();
    flips[t] = flipped;
    let f = faces.find((x) => x.normal.dot(n) > 0.999);
    if (!f) {
      f = { normal: n, centre: new THREE.Vector3(), tris: [], poly: [] };
      faces.push(f);
    }
    f.tris.push(t);
    for (const v of [a, b, c]) if (!f.poly.includes(vIndex(v))) f.poly.push(vIndex(v));
  }
  for (const f of faces) {
    f.centre = f.poly
      .reduce((acc, i) => acc.add(verts[i]!), new THREE.Vector3())
      .divideScalar(f.poly.length);
    // Order the polygon counter-clockwise seen from outside (cannon needs this).
    const u = new THREE.Vector3().subVectors(verts[f.poly[0]!]!, f.centre).normalize();
    const w = new THREE.Vector3().crossVectors(f.normal, u);
    f.poly.sort((i, j) => {
      const pi = new THREE.Vector3().subVectors(verts[i]!, f.centre);
      const pj = new THREE.Vector3().subVectors(verts[j]!, f.centre);
      return Math.atan2(pi.dot(w), pi.dot(u)) - Math.atan2(pj.dot(w), pj.dot(u));
    });
  }
  // UVs: each face gets the whole texture, centred on the face.
  const uv = new Float32Array(pos.count * 2);
  for (const f of faces) {
    const u = new THREE.Vector3().subVectors(verts[f.poly[0]!]!, f.centre).normalize();
    const w = new THREE.Vector3().crossVectors(f.normal, u);
    const span = Math.max(...f.poly.map((i) => verts[i]!.distanceTo(f.centre))) * 1.15;
    for (const t of f.tris)
      for (let k = 0; k < 3; k++) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, t * 3 + k).sub(f.centre);
        uv[(t * 3 + k) * 2] = 0.5 + p.dot(u) / (2 * span);
        uv[(t * 3 + k) * 2 + 1] = 0.5 + p.dot(w) / (2 * span);
      }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.clearGroups();
  // Group triangles by face so each face can wear its own number.
  const order = faces.flatMap((f, fi) => f.tris.map((t) => ({ t, fi })));
  const sorted = new Float32Array(pos.count * 3);
  const sortedUv = new Float32Array(pos.count * 2);
  let cursor = 0;
  faces.forEach((f, fi) => {
    const start = cursor;
    for (const { t } of order.filter((o) => o.fi === fi)) {
      for (const k of flips[t] ? [0, 2, 1] : [0, 1, 2]) {
        sorted.set([pos.getX(t * 3 + k), pos.getY(t * 3 + k), pos.getZ(t * 3 + k)], cursor * 3);
        sortedUv.set([uv[(t * 3 + k) * 2]!, uv[(t * 3 + k) * 2 + 1]!], cursor * 2);
        cursor++;
      }
    }
    g.addGroup(start, cursor - start, fi);
  });
  g.setAttribute("position", new THREE.BufferAttribute(sorted, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(sortedUv, 2));
  g.computeVertexNormals();
  const labels = faces.map((_, i) => (sides === 10 ? i : i + 1));
  return { geometry: g, faces, verts, labels };
}

const textureCache = new Map<string, THREE.Texture>();
function faceTexture(label: string, tone: "ivory" | "gold" | "blood"): THREE.Texture {
  const key = `${label}-${tone}`;
  const hit = textureCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d")!;
  const bg = {
    ivory: ["#f6ead0", "#dcc49a"],
    gold: ["#ffe9a8", "#c99a3b"],
    blood: ["#a3231a", "#5a0f0a"],
  }[tone];
  const g = x.createRadialGradient(54, 50, 10, 64, 64, 90);
  g.addColorStop(0, bg[0]!);
  g.addColorStop(1, bg[1]!);
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = tone === "blood" ? "#f8eed6" : "#2b1a10";
  x.font = `600 ${label.length > 1 ? 44 : 54}px "Cormorant SC", Georgia, serif`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(label, 64, 66);
  if (label === "6" || label === "9") x.fillRect(48, 92, 32, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  textureCache.set(key, t);
  return t;
}

interface Flight {
  frames: { p: CANNON.Vec3; q: CANNON.Quaternion }[][];
  topFace: number[];
}

function simulate(shapes: DieShape[], seedThrow: () => number, hx: number, hz: number): Flight {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -38, 0) });
  world.allowSleep = true;
  const floorMat = new CANNON.Material("floor");
  const dieMat = new CANNON.Material("die");
  world.addContactMaterial(
    new CANNON.ContactMaterial(floorMat, dieMat, { friction: 0.25, restitution: 0.35 }),
  );
  const floor = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(floor);
  // Tray walls.
  const wall = (x: number, z: number, ry: number) => {
    const b = new CANNON.Body({ mass: 0, material: floorMat, shape: new CANNON.Plane() });
    b.position.set(x, 0, z);
    b.quaternion.setFromEuler(0, ry, 0);
    world.addBody(b);
  };
  wall(-hx, 0, Math.PI / 2);
  wall(hx, 0, -Math.PI / 2);
  wall(0, -hz, 0);
  wall(0, hz, Math.PI);

  const bodies = shapes.map((s, i) => {
    const shape = new CANNON.ConvexPolyhedron({
      vertices: s.verts.map((v) => new CANNON.Vec3(v.x, v.y, v.z)),
      faces: s.faces.map((f) => f.poly),
    });
    const b = new CANNON.Body({
      mass: 1,
      material: dieMat,
      shape,
      sleepSpeedLimit: 0.15,
      sleepTimeLimit: 0.3,
    });
    b.position.set(-hx + 1.2 + seedThrow(), 2.5 + i * 1.4, (seedThrow() - 0.5) * hz);
    b.quaternion.setFromEuler(seedThrow() * 6, seedThrow() * 6, seedThrow() * 6);
    b.velocity.set(hx * 1.4 + seedThrow() * 4, -1, (seedThrow() - 0.5) * hz);
    b.angularVelocity.set(
      (seedThrow() - 0.5) * 30,
      (seedThrow() - 0.5) * 30,
      (seedThrow() - 0.5) * 30,
    );
    b.linearDamping = 0.1;
    b.angularDamping = 0.1;
    world.addBody(b);
    return b;
  });
  const frames: Flight["frames"] = [];
  let stillFor = 0;
  for (let step = 0; step < 60 * 4; step++) {
    world.step(1 / 60);
    frames.push(bodies.map((b) => ({ p: b.position.clone(), q: b.quaternion.clone() })));
    const still = bodies.every(
      (b) => b.velocity.length() < 0.08 && b.angularVelocity.length() < 0.2,
    );
    stillFor = still ? stillFor + 1 : 0;
    if (step > 30 && stillFor > 12) break;
  }
  const up = new CANNON.Vec3(0, 1, 0);
  const topFace = bodies.map((b, i) => {
    let best = 0;
    let bestDot = -Infinity;
    shapes[i]!.faces.forEach((f, fi) => {
      const n = b.quaternion.vmult(new CANNON.Vec3(f.normal.x, f.normal.y, f.normal.z));
      const d = n.dot(up);
      if (d > bestDot) {
        bestDot = d;
        best = fi;
      }
    });
    return best;
  });
  return { frames, topFace };
}

export interface DiceStageHandle {
  throwDice(dice: ThrownDie[]): Promise<void>;
  dispose(): void;
}

export function createDiceStage(canvas: HTMLCanvasElement): DiceStageHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 18, 2.5);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xfff1d6, 0x2a1a10, 1.1));
  const key = new THREE.DirectionalLight(0xffe2b0, 2.2);
  key.position.set(-6, 14, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 });
  scene.add(key);
  const shadowCatcher = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.ShadowMaterial({ opacity: 0.45 }),
  );
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  let meshes: THREE.Mesh[] = [];
  let raf = 0;

  const throwDice = (dice: ThrownDie[]) =>
    new Promise<void>((resolve) => {
      cancelAnimationFrame(raf);
      for (const m of meshes) scene.remove(m);
      meshes = [];
      resize();
      const shapes = dice.map((d) => buildShape(d.sides === 100 ? 10 : d.sides, 0.85));
      // Fit the tray to what the camera sees, so dice never leave the screen.
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.y;
      const hz = Math.max(2.2, halfH - 1.4);
      const hx = Math.max(2.2, halfH * camera.aspect - 1.4);
      const flight = simulate(shapes, Math.random, hx, hz);
      dice.forEach((d, i) => {
        const s = shapes[i]!;
        const top = flight.topFace[i]!;
        const want = d.sides === 10 || d.sides === 100 ? d.value % 10 : d.value;
        // Swap labels so the face that lands on top shows the rolled number.
        const labels = [...s.labels];
        const at = labels.indexOf(want);
        if (at >= 0) [labels[at], labels[top]] = [labels[top]!, labels[at]!];
        const tone =
          d.sides === 20 && d.value === 20
            ? "gold"
            : d.sides === 20 && d.value === 1
              ? "blood"
              : "ivory";
        // A d4 rests on a face with a point up; show its result on every face.
        if (d.sides === 4) labels.fill(want);
        const mats = labels.map(
          (l) =>
            new THREE.MeshStandardMaterial({
              map: faceTexture(d.sides === 100 ? `${l}0` : String(l), tone),
              roughness: 0.38,
              metalness: tone === "gold" ? 0.35 : 0.05,
            }),
        );
        const mesh = new THREE.Mesh(s.geometry, mats);
        mesh.castShadow = true;
        scene.add(mesh);
        meshes.push(mesh);
      });
      // By the clock, not by the frame, so a slow screen doesn't mean slow dice
      const start = performance.now();
      const rate = 72 * pace();
      const tick = () => {
        const f = Math.floor(((performance.now() - start) / 1000) * rate);
        const frame = flight.frames[Math.min(f, flight.frames.length - 1)]!;
        frame.forEach((st, i) => {
          meshes[i]!.position.set(st.p.x, st.p.y, st.p.z);
          meshes[i]!.quaternion.set(st.q.x, st.q.y, st.q.z, st.q.w);
        });
        renderer.render(scene, camera);
        if (f < flight.frames.length + 36) raf = requestAnimationFrame(tick);
        else resolve();
      };
      tick();
    });

  return {
    throwDice,
    dispose() {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      renderer.dispose();
    },
  };
}

/** Exposed for tests: the label each face of a fresh die shows, and the face count. */
export function dieFaceCount(sides: number): number {
  return buildShape(sides, 1).faces.length;
}
