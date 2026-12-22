/**
 * The 3D tabletop: a three.js scene built from the procedural map, with
 * KayKit (CC0) dungeon pieces and animated miniatures. React owns the data;
 * this class owns the GPU side and is told what changed.
 */
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { findPath, isPassable, tileAt, T, type GameMap, type Pt } from "@dnd/mapgen";
import { KIT, OPTIONAL, mini, pieceParts, type PiecePart } from "./assets";

export const CELL = 2;
const WALL_H = 0.78; // walls are 4 units tall; scaled to about 3
const LOW_WALL = 0.1; // walls between the camera and the room stay low
export const at = (x: number, y: number) =>
  new THREE.Vector3(x * CELL + CELL / 2, 0, y * CELL + CELL / 2);
const key = (x: number, y: number) => `${x},${y}`;

/** A seeded number in [0,1) for a cell, so the same map always dresses the same way. */
function hash(x: number, y: number, s = 0) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface Inst {
  mesh: THREE.InstancedMesh;
  idx: number;
  matrix: THREE.Matrix4;
  owners: string[];
}

export interface MiniSpec {
  id: string;
  name: string;
  model: string;
  tint?: number;
  scale?: number;
  hero: boolean;
  hp: number;
  maxHp: number;
  at: Pt;
  shown: boolean;
}

interface Mini {
  spec: MiniSpec;
  root: THREE.Group;
  body: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  current?: THREE.AnimationAction;
  path: THREE.Vector3[];
  label: CSS2DObject;
  labelEl: HTMLDivElement;
  dead: boolean;
}

export interface Look {
  /** Cells the party has seen at some point. */
  explored: Set<string>;
  /** Cells someone in the party can see now. */
  visible: Set<string>;
}

const PRESET = {
  dungeon: {
    bg: 0x0b0807,
    hemi: [0xb8b0d0, 0x2a1a0c, 0.75],
    key: [0xc8c8ff, 0.6],
    fill: 0.7,
    exposure: 1.1,
  },
  cave: {
    bg: 0x090807,
    hemi: [0xa8b4c4, 0x20180e, 0.7],
    key: [0xb8c8ff, 0.55],
    fill: 0.65,
    exposure: 1.1,
  },
  town: {
    bg: 0x0d100c,
    hemi: [0xc8d4f0, 0x3a2e1a, 0.75],
    key: [0xffe8c8, 1.25],
    fill: 0.3,
    exposure: 0.95,
  },
  wilderness: {
    bg: 0x0c110b,
    hemi: [0xc8dcf0, 0x2e3a1a, 0.75],
    key: [0xffecd0, 1.25],
    fill: 0.3,
    exposure: 0.95,
  },
} as const;

export class BoardEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly labels: CSS2DRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.5, 400);
  private clock = new THREE.Clock();
  private sun = new THREE.DirectionalLight(0xc8c8ff, 0.6);
  private hemi = new THREE.HemisphereLight(0xb0a8c8, 0x2a1a0c, 0.6);
  private fill = new THREE.DirectionalLight(0xffd7a8, 0.55);
  private world = new THREE.Group();
  private overlay = new THREE.Group();
  private insts: Inst[] = [];
  private torches: {
    pos: THREE.Vector3;
    owners: string[];
    halo: THREE.Sprite;
    flame: THREE.Mesh;
  }[] = [];
  private lightPool: THREE.PointLight[] = [];
  private minis = new Map<string, Mini>();
  /** A warm light carried by the party, so dark caves are never pitch black around the heroes. */
  private lantern = new THREE.PointLight(0xffb070, 0, 18, 1.6);
  private raf = 0;
  private map: GameMap | null = null;
  private look: Look = { explored: new Set(), visible: new Set() };
  private outdoor = false;
  private camGoal = { target: new THREE.Vector3(), dist: 40 };
  private camNow = { target: new THREE.Vector3(), dist: 40 };
  private dir = new THREE.Vector3(0.05, 1.15, 1).normalize();
  private userZoom = 1;
  private userPan = new THREE.Vector3();
  private turnRing: THREE.Mesh;
  private selRing: THREE.Mesh;
  private reach: THREE.InstancedMesh;
  private pathDots: THREE.InstancedMesh;
  private hoverTile: THREE.Mesh;
  private dust: THREE.Points;
  private disposed = false;
  private building = 0;
  ready: Promise<void> = Promise.resolve();
  onReady?: () => void;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = "board3d-canvas";
    host.appendChild(this.renderer.domElement);
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = "board3d-labels";
    host.appendChild(this.labels.domElement);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(
      this.hemi,
      this.sun,
      this.sun.target,
      this.fill,
      this.fill.target,
      this.world,
      this.overlay,
    );
    this.scene.add(this.lantern);
    for (let i = 0; i < 8; i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 14, 1.8);
      this.lightPool.push(l);
      this.scene.add(l);
    }

    const ringGeo = new THREE.RingGeometry(0.74, 0.95, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.turnRing = new THREE.Mesh(ringGeo, glowMat(0xffc85a, 0.95));
    this.selRing = new THREE.Mesh(ringGeo, glowMat(0x7fd8ff, 0.8));
    this.turnRing.visible = this.selRing.visible = false;
    const tile = new THREE.PlaneGeometry(1.84, 1.84);
    tile.rotateX(-Math.PI / 2);
    this.reach = new THREE.InstancedMesh(
      tile,
      new THREE.MeshBasicMaterial({
        color: 0x5fd0ff,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
      400,
    );
    this.reach.count = 0;
    const dot = new THREE.CircleGeometry(0.17, 16);
    dot.rotateX(-Math.PI / 2);
    this.pathDots = new THREE.InstancedMesh(dot, glowMat(0xf0cf7a, 0.95), 200);
    this.pathDots.count = 0;
    this.hoverTile = new THREE.Mesh(
      tile,
      new THREE.MeshBasicMaterial({
        color: 0xf0cf7a,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    this.hoverTile.visible = false;
    for (const o of [this.reach, this.pathDots, this.hoverTile, this.turnRing, this.selRing]) {
      o.renderOrder = 2;
      o.frustumCulled = false;
      this.overlay.add(o);
    }
    this.dust = makeDust();
    this.scene.add(this.dust);

    this.cam.position.set(0, 40, 40);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
    document.addEventListener("visibilitychange", this.onVisibility);
  }

  private onVisibility = () => {
    cancelAnimationFrame(this.raf);
    if (!document.hidden && !this.disposed) {
      this.clock.getDelta();
      this.raf = requestAnimationFrame(this.loop);
    }
  };

  /** Screen space covered by overlays (px): the camera frames the rest. */
  private insets = { top: 0, right: 0, bottom: 0, left: 0 };
  setInsets(i: { top: number; right: number; bottom: number; left: number }) {
    this.insets = i;
    this.applyOffset();
  }
  private size = { w: 1, h: 1 };
  private applyOffset() {
    const { w, h } = this.size;
    const i = this.insets;
    if (i.top || i.right || i.bottom || i.left)
      this.cam.setViewOffset(w, h, (i.right - i.left) / 2, (i.bottom - i.top) / 2, w, h);
    else this.cam.clearViewOffset();
  }

  resize(w: number, h: number) {
    this.size = { w: Math.max(1, w), h: Math.max(1, h) };
    this.applyOffset();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.labels.setSize(w, h);
    this.cam.aspect = w / Math.max(1, h);
    this.cam.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- the map

  setMap(m: GameMap) {
    if (
      this.map &&
      this.map.kind === m.kind &&
      this.map.seed === m.seed &&
      JSON.stringify(this.map.plan ?? {}) === JSON.stringify(m.plan ?? {})
    )
      return this.ready;
    this.map = m;
    this.outdoor = m.kind === "town" || m.kind === "wilderness";
    const job = ++this.building;
    this.clearWorld();
    const p = PRESET[m.kind];
    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.Fog(p.bg, 60, 140);
    this.hemi.color.set(p.hemi[0]);
    this.hemi.groundColor.set(p.hemi[1]);
    this.hemi.intensity = p.hemi[2];
    this.sun.color.set(p.key[0]);
    this.sun.intensity = p.key[1];
    this.fill.intensity = p.fill;
    // A scene's plan can make it darker or brighter than its kind.
    const light = m.light ?? "dim";
    const lift = light === "dark" ? 0.55 : light === "bright" ? 1.35 : 1;
    this.hemi.intensity *= lift;
    this.sun.intensity *= lift;
    this.renderer.toneMappingExposure =
      p.exposure * (light === "dark" ? 1.25 : light === "bright" ? 1.35 : 1.35);
    this.lantern.intensity = m.kind === "dungeon" || m.kind === "cave" ? 22 : 0;
    (this.dust.material as THREE.PointsMaterial).opacity =
      m.kind === "dungeon" || m.kind === "cave" ? 0.5 : 0.15;
    this.ready = this.build(m, job).then(() => {
      if (job !== this.building) return;
      this.applyLook();
      this.onReady?.();
    });
    return this.ready;
  }

  private clearWorld() {
    for (const o of [...this.world.children]) {
      this.world.remove(o);
      o.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if ((mesh as THREE.InstancedMesh).isInstancedMesh) (mesh as THREE.InstancedMesh).dispose();
      });
    }
    this.insts = [];
    this.torches = [];
    for (const mi of this.minis.values()) this.dropMini(mi);
    this.minis.clear();
  }

  private async build(m: GameMap, job: number) {
    const placements = new Map<
      string,
      { m: THREE.Matrix4; owners: string[]; tint?: THREE.Color }[]
    >();
    const put = (name: string, mtx: THREE.Matrix4, owners: string[], tint?: THREE.Color) => {
      let list = placements.get(name);
      if (!list) placements.set(name, (list = []));
      list.push({ m: mtx, owners, ...(tint ? { tint } : {}) });
    };
    const procedural: {
      geo: THREE.BufferGeometry;
      mat: THREE.Material;
      list: { m: THREE.Matrix4; owners: string[]; tint?: THREE.Color }[];
      shadow: boolean;
    }[] = [];
    const proc = (geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true) => {
      const entry = {
        geo,
        mat,
        list: [] as { m: THREE.Matrix4; owners: string[]; tint?: THREE.Color }[],
        shadow,
      };
      procedural.push(entry);
      return entry;
    };
    const cave = m.kind === "cave";
    const outdoor = m.kind === "town" || m.kind === "wilderness";
    const boulders = proc(
      rockGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x4a4440, roughness: 0.95, flatShading: true }),
    );
    const trunks = proc(
      new THREE.CylinderGeometry(0.16, 0.24, 1.4, 7).translate(0, 0.7, 0),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1, flatShading: true }),
    );
    const crowns = proc(
      treeGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x3f6a32, roughness: 0.9, flatShading: true }),
    );
    const ground = proc(
      new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
      false,
    );
    const water = proc(
      new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: 0x2a5a78,
        roughness: 0.15,
        metalness: 0.2,
        transparent: true,
        opacity: 0.85,
      }),
      false,
    );
    const houses = proc(
      houseGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xa89878, roughness: 0.9, flatShading: true }),
    );
    const roofs = proc(
      roofGeometry(),
      new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.8, flatShading: true }),
    );
    const grid = proc(
      gridGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xf0d9a0,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
      }),
      false,
    );
    const posts = proc(
      new THREE.BoxGeometry(0.62, 1, 0.62).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x5c5650, roughness: 0.9 }),
    );

    const M = (pos: THREE.Vector3, rot = 0, sx = 1, sy = 1, sz = 1) =>
      new THREE.Matrix4().compose(
        pos,
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot),
        new THREE.Vector3(sx, sy, sz),
      );
    const pass = (x: number, y: number) => isPassable(tileAt(m, x, y));
    const solid = (x: number, y: number) => {
      const t = tileAt(m, x, y);
      return t === T.rock;
    };

    for (let y = 0; y < m.height; y++)
      for (let x = 0; x < m.width; x++) {
        const t = tileAt(m, x, y);
        const c = at(x, y);
        const k = key(x, y);
        const r = hash(x, y);
        // Floors
        if (t === T.water || t === T.deep) {
          water.list.push({
            m: M(c.clone().setY(-0.08)),
            owners: [k],
            tint: new THREE.Color(t === T.deep ? 0x8090a0 : 0xffffff),
          });
          put(
            "floor_dirt_small_A",
            M(c.clone().setY(-0.35)),
            [k],
            new THREE.Color(0.6, 0.55, 0.45),
          );
        } else if (
          t === T.grass ||
          (outdoor && (t === T.tree || t === T.building || t === T.rock))
        ) {
          const g = 0.94 + r * 0.12;
          ground.list.push({
            m: M(c),
            owners: [k],
            tint: new THREE.Color(0.17 * g, 0.27 * g, 0.1 * g),
          });
        } else if (t === T.road) {
          put(
            [
              "floor_dirt_small_A",
              "floor_dirt_small_B",
              "floor_dirt_small_C",
              "floor_dirt_small_D",
            ][Math.floor(r * 4)]!,
            M(c, Math.floor(hash(x, y, 2) * 4) * (Math.PI / 2)),
            [k],
          );
        } else if (pass(x, y)) {
          if (cave) {
            const v = 0.9 + hash(x, y, 11) * 0.2;
            put(
              [
                "floor_dirt_small_A",
                "floor_dirt_small_B",
                "floor_dirt_small_C",
                "floor_dirt_small_D",
                "floor_dirt_small_weeds",
              ][Math.floor(r * 5)]!,
              M(c, Math.floor(hash(x, y, 2) * 4) * (Math.PI / 2)),
              [k],
              new THREE.Color(0.95 * v, 0.8 * v, 0.64 * v),
            );
          } else if (outdoor) put("floor_wood_small", M(c), [k]);
          else {
            const name =
              r < 0.62
                ? "floor_tile_small"
                : r < 0.72
                  ? "floor_tile_small_broken_A"
                  : r < 0.8
                    ? "floor_tile_small_broken_B"
                    : r < 0.87
                      ? "floor_tile_small_weeds_A"
                      : r < 0.93
                        ? "floor_tile_small_weeds_B"
                        : r < 0.98
                          ? "floor_tile_small_decorated"
                          : "floor_tile_grate";
            put(name, M(c, Math.floor(hash(x, y, 2) * 4) * (Math.PI / 2)), [k]);
          }
          if (t === T.rubble)
            put(r < 0.5 ? "rubble_half" : "rubble_large", M(c, r * 6, 0.6, 0.6, 0.6), [k]);
          if (t === T.stairs) put("stairs", M(c.clone().setY(-0.01), 0, 0.5, 0.5, 0.5), [k]);
        }
        if (pass(x, y))
          grid.list.push({
            m: M(c.clone().setY(t === T.water || t === T.deep ? 0 : 0.03)),
            owners: [k],
          });
        // Trees and buildings
        if (t === T.tree) {
          const s = 0.8 + hash(x, y, 3) * 0.6;
          const off = new THREE.Vector3(
            (hash(x, y, 4) - 0.5) * 0.6,
            0,
            (hash(x, y, 5) - 0.5) * 0.6,
          );
          trunks.list.push({ m: M(c.clone().add(off), r * 6, s, s, s), owners: [k] });
          crowns.list.push({
            m: M(c.clone().add(off), r * 6, s, s, s),
            owners: [k],
            tint: new THREE.Color().setHSL(
              0.27 + hash(x, y, 6) * 0.06,
              0.45,
              0.3 + hash(x, y, 7) * 0.1,
            ),
          });
        }
        if (t === T.building) {
          houses.list.push({ m: M(c), owners: [k] });
          roofs.list.push({
            m: M(c),
            owners: [k],
            tint: new THREE.Color().setHSL(
              0.03 + hash(x, y, 8) * 0.06,
              0.35,
              0.22 + hash(x, y, 9) * 0.1,
            ),
          });
        }
        // Walls on the edges between floor and rock
        if (!pass(x, y) || outdoor) continue;
        const edges: [number, number, number][] = [
          [0, -1, 0],
          [1, 0, -Math.PI / 2],
          [0, 1, Math.PI],
          [-1, 0, Math.PI / 2],
        ];
        for (const [dx, dy, rot] of edges) {
          if (!solid(x + dx, y + dy)) continue;
          const p = c
            .clone()
            .add(new THREE.Vector3(dx * (CELL / 2 + 0.22), 0, dy * (CELL / 2 + 0.22)));
          if (cave) {
            for (let i = 0; i < 2; i++) {
              const s = 0.75 + hash(x, y, 10 + i + dx * 3 + dy * 5) * 0.5;
              const along = new THREE.Vector3(
                dy !== 0 ? (i - 0.5) * 1.1 : 0,
                0,
                dx !== 0 ? (i - 0.5) * 1.1 : 0,
              );
              boulders.list.push({
                m: M(
                  c
                    .clone()
                    .add(
                      new THREE.Vector3(dx * (CELL / 2 + 0.75 * s), 0, dy * (CELL / 2 + 0.75 * s)),
                    )
                    .add(along),
                  hash(x, y, 20 + i) * 6,
                  s,
                  s * (dy === 1 ? 0.4 : 1.5),
                  s,
                ),
                owners: [k],
              });
            }
            continue;
          }
          const low = dy === 1; // the wall nearest the camera
          const w =
            r < 0.75
              ? "wall"
              : r < 0.85
                ? "wall_cracked"
                : r < 0.92
                  ? "wall_broken"
                  : "wall_shelves";
          put(low ? "wall" : w, M(p, rot, 0.5, low ? LOW_WALL : WALL_H, 0.45), [k]);
        }
        // Corner posts hide the seams where walls meet
        if (!cave)
          for (const [dx, dy] of [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ] as const) {
            const a = solid(x + dx, y);
            const b = solid(x, y + dy);
            if (!(a || b) && !solid(x + dx, y + dy)) continue;
            if (a && b) {
              const low = dy === 1;
              const p = c
                .clone()
                .add(new THREE.Vector3(dx * (CELL / 2 + 0.22), 0, dy * (CELL / 2 + 0.22)));
              posts.list.push({ m: M(p, 0, 1, low ? 0.42 : 3.1, 1), owners: [k] });
            }
          }
        // Door frames
        if (t === T.door) {
          const across = pass(x - 1, y) && pass(x + 1, y) ? Math.PI / 2 : 0;
          put("wall_doorway", M(c, across, 0.5, WALL_H, 0.45), [k]);
        }
      }

    // Features
    const featurePiece: Record<string, [string, number]> = {
      chest: ["chest", 0.85],
      barrel: ["barrel_large", 0.8],
      pillar: ["pillar", 0.6],
      statue: ["pillar_decorated", 0.6],
      altar: ["table_small_decorated_A", 0.9],
      well: ["keg", 1.1],
      campfire: ["candle_triple", 1.6],
      table: ["table_long_decorated_A", 0.85],
      bookshelf: ["wall_shelves", 0.5],
      bed: ["bed_decorated", 0.8],
      crates: ["crates_stacked", 0.8],
      throne: ["chair", 1.5],
    };
    for (const f of m.features) {
      const [name, s] = featurePiece[f.type] ?? ["barrel_small", 1];
      put(name, M(at(f.x, f.y), hash(f.x, f.y, 30) * 6.28, s, s, s), [key(f.x, f.y)]);
      if (f.type === "chest" && hash(f.x, f.y, 31) < 0.5)
        put(
          "coin_stack_large",
          M(at(f.x, f.y).add(new THREE.Vector3(0.6, 0, 0.5)), 0, 0.6, 0.6, 0.6),
          [key(f.x, f.y)],
        );
    }
    // Room dressing: a few props along walls, seeded
    if (m.kind === "dungeon")
      m.rooms.forEach((room, i) => {
        const props = [
          "barrel_small_stack",
          "crates_stacked",
          "box_stacked",
          "barrel_large",
          "shelf_small_candles",
          "trunk_large_A",
          "banner_thin_red",
          "sword_shield",
          "keg",
          "table_medium",
        ];
        const n = 1 + Math.floor(hash(i, room.x, 40) * 3);
        for (let j = 0; j < n; j++) {
          const side = Math.floor(hash(i, j, 41) * 4);
          const x =
            side === 1
              ? room.x + room.w - 1
              : side === 3
                ? room.x
                : room.x + Math.floor(hash(i, j, 42) * room.w);
          const y =
            side === 0
              ? room.y
              : side === 2
                ? room.y + room.h - 1
                : room.y + Math.floor(hash(i, j, 43) * room.h);
          if (
            tileAt(m, x, y) !== T.floor ||
            m.start.some((p) => p.x === x && p.y === y) ||
            m.features.some((f) => f.x === x && f.y === y)
          )
            continue;
          const name = props[Math.floor(hash(i, j, 44) * props.length)]!;
          const wallRot = [0, -Math.PI / 2, Math.PI, Math.PI / 2][side]!;
          const push = new THREE.Vector3(
            side === 1 ? 0.45 : side === 3 ? -0.45 : 0,
            0,
            side === 0 ? -0.45 : side === 2 ? 0.45 : 0,
          );
          put(
            name,
            M(at(x, y).add(push), wallRot + (hash(i, j, 45) - 0.5) * 0.4, 0.75, 0.75, 0.75),
            [key(x, y)],
          );
        }
      });

    // Torches from the map's light sources
    const torchSpots: { pos: THREE.Vector3; owners: string[] }[] = [];
    for (const l of m.lights) {
      const k = key(l.x, l.y);
      const c = at(l.x, l.y);
      const wallDir =
        !outdoor && !cave
          ? (
              [
                [0, -1, 0],
                [-1, 0, Math.PI / 2],
                [1, 0, -Math.PI / 2],
              ] as const
            ).find(([dx, dy]) => solid(l.x + dx, l.y + dy))
          : undefined;
      if (wallDir) {
        const [dx, dy, rot] = wallDir;
        const p = c.clone().add(new THREE.Vector3(dx * 0.95, 2.0, dy * 0.95));
        put("torch_mounted", M(p, rot, 0.8, 0.8, 0.8), [k]);
        torchSpots.push({
          pos: p.clone().add(new THREE.Vector3(-dx * 0.45, 0.62, -dy * 0.45)),
          owners: [k],
        });
      } else {
        put("torch_lit", M(c.clone(), 0, 0.9, 0.9, 0.9), [k]);
        torchSpots.push({ pos: c.clone().add(new THREE.Vector3(0, 2.0, 0)), owners: [k] });
      }
    }

    // Load and instance every piece
    const names = [...placements.keys()];
    const parts = await Promise.all(names.map((n) => pieceParts(n).catch(() => [] as PiecePart[])));
    if (job !== this.building) return;
    names.forEach((name, i) =>
      this.instance(parts[i]!, placements.get(name)!, !/^floor/.test(name)),
    );
    for (const p of procedural)
      if (p.list.length)
        this.instance(
          [{ geometry: p.geo, material: p.mat, matrix: new THREE.Matrix4() }],
          p.list,
          p.shadow,
        );

    const halo = haloTexture();
    for (const t of torchSpots) {
      const flame = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffc070 }),
      );
      flame.position.copy(t.pos);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: halo,
          color: 0xff9a40,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sprite.scale.setScalar(3);
      sprite.position.copy(t.pos);
      this.world.add(flame, sprite);
      this.torches.push({ ...t, halo: sprite, flame });
    }
  }

  private instance(
    parts: PiecePart[],
    list: { m: THREE.Matrix4; owners: string[]; tint?: THREE.Color }[],
    shadow: boolean,
  ) {
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      list.forEach((p, idx) => {
        const matrix = p.m.clone().multiply(part.matrix);
        mesh.setMatrixAt(idx, matrix);
        mesh.setColorAt(idx, p.tint ?? WHITE);
        this.insts.push({ mesh, idx, matrix, owners: p.owners });
      });
      if (list.some((p) => p.tint))
        (mesh.userData as { tints?: THREE.Color[] }).tints = list.map((p) => p.tint ?? WHITE);
      mesh.computeBoundingSphere();
      this.world.add(mesh);
    }
  }

  // ---------------------------------------------------------------- fog of war

  setLook(look: Look) {
    this.look = look;
    this.applyLook();
  }

  private applyLook() {
    const { explored, visible } = this.look;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const c = new THREE.Color();
    const touched = new Set<THREE.InstancedMesh>();
    for (const i of this.insts) {
      const seen = i.owners.some((o) => explored.has(o));
      const lit = i.owners.some((o) => visible.has(o));
      // Outdoors the land runs on into the dark; underground, unseen stone is simply not there.
      i.mesh.setMatrixAt(i.idx, seen || this.outdoor ? i.matrix : zero);
      const tints = (i.mesh.userData as { tints?: THREE.Color[] }).tints;
      c.copy(tints?.[i.idx] ?? WHITE);
      if (!seen) c.multiplyScalar(0.12);
      else if (!lit) c.multiplyScalar(this.outdoor ? 0.45 : 0.28).lerp(DIM, 0.12);
      i.mesh.setColorAt(i.idx, c);
      touched.add(i.mesh);
    }
    for (const m of touched) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    }
    for (const t of this.torches) {
      const on = t.owners.some((o) => explored.has(o));
      t.halo.visible = t.flame.visible = on;
    }
    this.assignLights();
  }

  /** Point lights are costly: give the few we have to the torches nearest what the party sees. */
  private assignLights() {
    const focus = this.camGoal.target;
    const lit = this.torches
      .filter((t) => t.owners.some((o) => this.look.explored.has(o)))
      .sort((a, b) => a.pos.distanceTo(focus) - b.pos.distanceTo(focus));
    this.lightPool.forEach((l, i) => {
      const t = lit[i];
      l.visible = Boolean(t);
      if (t) {
        l.position.copy(t.pos);
        l.userData.base = this.look.visible.has(t.owners[0]!) ? 34 : 14;
      }
    });
  }

  // ---------------------------------------------------------------- miniatures

  async setMinis(specs: MiniSpec[]) {
    const ids = new Set(specs.map((s) => s.id));
    for (const [id, mi] of this.minis)
      if (!ids.has(id)) {
        this.dropMini(mi);
        this.minis.delete(id);
      }
    await Promise.all(specs.map((s) => this.updateMini(s)));
  }

  private dropMini(mi: Mini) {
    this.world.remove(mi.root);
    mi.label.element.remove();
    mi.mixer.stopAllAction();
  }

  private async updateMini(spec: MiniSpec): Promise<Mini | undefined> {
    let mi = this.minis.get(spec.id);
    if (!mi) {
      const g = await mini(spec.model).catch(() => null);
      if (!g || this.disposed || this.minis.has(spec.id))
        return this.minis.get(spec.id) && this.updateMini(spec);
      const body = SkeletonUtils.clone(g.scene);
      const keep = KIT[spec.model] ?? [];
      body.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        if (OPTIONAL.test(m.name) && !keep.includes(m.name)) m.visible = false;
        if (spec.tint) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          mat.color = new THREE.Color(spec.tint);
          m.material = mat;
        }
      });
      const s = 0.82 * (spec.scale ?? 1);
      body.scale.setScalar(s);
      body.position.y = 0.12;
      const root = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.8 * (spec.scale ?? 1), 0.88 * (spec.scale ?? 1), 0.13, 40),
        new THREE.MeshStandardMaterial({
          color: spec.hero ? 0x3b2a16 : 0x2a1414,
          roughness: 0.45,
          metalness: 0.4,
        }),
      );
      base.position.y = 0.065;
      base.castShadow = base.receiveShadow = true;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.85 * (spec.scale ?? 1), 0.035, 8, 48).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: spec.hero ? 0xc9a14a : 0x8a2a20,
          metalness: 0.8,
          roughness: 0.3,
          emissive: spec.hero ? 0x2a1a00 : 0x200000,
        }),
      );
      rim.position.y = 0.13;
      root.add(base, rim, body);
      root.position.copy(at(spec.at.x, spec.at.y));
      body.rotation.y = spec.hero ? Math.PI * 0.15 : -Math.PI * 0.15;
      const labelEl = document.createElement("div");
      labelEl.className = `mini-plate${spec.hero ? " hero" : " foe"}`;
      const label = new CSS2DObject(labelEl);
      label.position.set(0, 2.55 * (spec.scale ?? 1), 0);
      root.add(label);
      this.world.add(root);
      const mixer = new THREE.AnimationMixer(body);
      mi = { spec, root, body, mixer, clips: g.animations, path: [], label, labelEl, dead: false };
      this.minis.set(spec.id, mi);
      mixer.update(hash(spec.at.x, spec.at.y) * 2);
      if (spec.hp <= 0) {
        mi.dead = true;
        this.play(mi, "Death_A_Pose", true);
      }
    }
    const prev = mi.spec;
    mi.spec = spec;
    mi.root.visible = spec.shown;
    mi.labelEl.style.display = spec.shown ? "" : "none";
    const pct = Math.max(0, Math.min(1, spec.hp / Math.max(1, spec.maxHp)));
    mi.labelEl.innerHTML = `<span class="mini-name">${escapeHtml(spec.name)}</span><span class="mini-hp"><i style="width:${pct * 100}%"></i></span>`;
    mi.labelEl.classList.toggle("low", pct <= 0.35);
    // Movement: walk the path between the old and new squares
    if (prev.at.x !== spec.at.x || prev.at.y !== spec.at.y) {
      const steps = (this.map && findPath(this.map, prev.at, spec.at)) ?? [prev.at, spec.at];
      mi.path = steps.slice(1).map((p) => at(p.x, p.y));
      if (!spec.shown) {
        mi.root.position.copy(at(spec.at.x, spec.at.y));
        mi.path = [];
      }
    }
    // Hurt, downed, back up
    if (spec.hp <= 0 && !mi.dead) {
      mi.dead = true;
      this.play(mi, "Death_A", true);
    } else if (spec.hp > 0 && mi.dead) {
      mi.dead = false;
    } else if (spec.hp < prev.hp && spec.hp > 0) {
      this.play(mi, "Hit_A", true, true);
    }
    return mi;
  }

  private play(mi: Mini, name: string, once = false, thenIdle = false) {
    const clip = mi.clips.find((c) => c.name === name) ?? mi.clips.find((c) => c.name === "Idle");
    if (!clip) return;
    const action = mi.mixer.clipAction(clip);
    if (mi.current === action && !once) return;
    action.reset();
    action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    action.clampWhenFinished = once;
    if (mi.current && mi.current !== action) action.crossFadeFrom(mi.current, 0.2, false);
    action.play();
    mi.current = action;
    if (thenIdle) {
      const done = (e: { action: THREE.AnimationAction }) => {
        if (e.action !== action) return;
        mi.mixer.removeEventListener("finished", done);
        if (!mi.dead && mi.current === action) this.play(mi, this.idleName(mi));
      };
      mi.mixer.addEventListener("finished", done);
    }
  }

  private combat = false;
  setCombat(on: boolean) {
    this.combat = on;
  }
  private idleName(mi: Mini) {
    if (!this.combat) return "Idle";
    return /Barbarian|Rogue_Hooded/.test(mi.spec.model) ? "2H_Melee_Idle" : "Idle_Combat";
  }

  /** Swing, cast or shoot at another miniature. */
  attack(fromId: string, toId: string) {
    const a = this.minis.get(fromId);
    const b = this.minis.get(toId);
    if (!a || !b || a.dead) return;
    this.face(a, b.root.position);
    const name = /Mage/.test(a.spec.model)
      ? "Spellcast_Shoot"
      : /Rogue$/.test(a.spec.model)
        ? "1H_Ranged_Shoot"
        : /Barbarian/.test(a.spec.model)
          ? "2H_Melee_Attack_Chop"
          : "1H_Melee_Attack_Chop";
    this.play(a, name, true, true);
  }

  private face(mi: Mini, to: THREE.Vector3) {
    const d = to.clone().sub(mi.root.position);
    if (d.lengthSq() < 0.01) return;
    mi.body.rotation.y = Math.atan2(d.x, d.z);
  }

  // ---------------------------------------------------------------- overlays

  setRings(turnId: string | null, selectedId: string | null) {
    this.ringFor = { turn: turnId, sel: selectedId };
  }
  private ringFor: { turn: string | null; sel: string | null } = { turn: null, sel: null };

  setReach(cells: Pt[]) {
    const m = new THREE.Matrix4();
    this.reach.count = Math.min(cells.length, 400);
    cells
      .slice(0, 400)
      .forEach((c, i) => this.reach.setMatrixAt(i, m.makeTranslation(at(c.x, c.y).setY(0.07))));
    this.reach.instanceMatrix.needsUpdate = true;
  }

  setPath(cells: Pt[] | null, hover: Pt | null) {
    const m = new THREE.Matrix4();
    const pts = cells ?? [];
    // Dots every half square along the path
    const dots: THREE.Vector3[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = at(pts[i - 1]!.x, pts[i - 1]!.y);
      const b = at(pts[i]!.x, pts[i]!.y);
      dots.push(a.clone().lerp(b, 0.5), b);
    }
    this.pathDots.count = Math.min(dots.length, 200);
    dots
      .slice(0, 200)
      .forEach((d, i) => this.pathDots.setMatrixAt(i, m.makeTranslation(d.setY(0.09))));
    this.pathDots.instanceMatrix.needsUpdate = true;
    this.hoverTile.visible = Boolean(hover);
    (this.hoverTile.material as THREE.MeshBasicMaterial).color.set(cells ? 0xf0cf7a : 0xc0392b);
    if (hover) this.hoverTile.position.copy(at(hover.x, hover.y).setY(0.08));
  }

  // ---------------------------------------------------------------- camera

  /** Frame a region of cells (inclusive bounds). */
  frame(x0: number, y0: number, x1: number, y1: number, instant = false) {
    const a = at(x0, y0);
    const b = at(x1, y1);
    const w = b.x - a.x + CELL * 1.5;
    const d = b.z - a.z + CELL * 1.5;
    const target = a.clone().add(b).multiplyScalar(0.5);
    const i = this.insets;
    const safeW = Math.max(100, this.size.w - i.left - i.right);
    const safeH = Math.max(100, this.size.h - i.top - i.bottom);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * (safeH / this.size.h);
    const elev = Math.asin(this.dir.y);
    const dv = (d * Math.sin(elev) + 3 * Math.cos(elev)) / (2 * tan);
    const dh = w / (2 * tan * (safeW / safeH));
    // The camera looks a little behind the centre, so lift the target toward the back
    this.camGoal.target.copy(target).add(new THREE.Vector3(0, 0, CELL * 0.4));
    this.camGoal.dist = Math.max(14, Math.max(dv, dh) * 0.95);
    if (instant) {
      this.camNow.target.copy(this.camGoal.target);
      this.camNow.dist = this.camGoal.dist;
    }
    this.assignLights();
  }

  zoomBy(f: number) {
    this.userZoom = Math.max(0.35, Math.min(1.6, this.userZoom * f));
  }
  panBy(dxPx: number, dyPx: number) {
    const h = this.renderer.domElement.clientHeight || 1;
    const units =
      (2 *
        this.camNow.dist *
        this.userZoom *
        Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2))) /
      h;
    this.userPan.x -= dxPx * units;
    this.userPan.z -= (dyPx * units) / this.dir.y;
  }
  resetView() {
    this.userZoom = 1;
    this.userPan.set(0, 0, 0);
  }

  /** The board square under a point on the canvas, if any. */
  pick(clientX: number, clientY: number): { cell: Pt; miniId: string | null } | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.cam);
    let miniId: string | null = null;
    let best = Infinity;
    for (const [id, mi] of this.minis) {
      if (!mi.root.visible) continue;
      const box = new THREE.Box3().setFromCenterAndSize(
        mi.root.position.clone().setY(1.1),
        new THREE.Vector3(1.4, 2.4, 1.4),
      );
      const hit = ray.ray.intersectBox(box, new THREE.Vector3());
      if (hit) {
        const dd = hit.distanceTo(ray.ray.origin);
        if (dd < best) {
          best = dd;
          miniId = id;
        }
      }
    }
    const p = ray.ray.intersectPlane(
      new THREE.Plane(new THREE.Vector3(0, 1, 0), 0),
      new THREE.Vector3(),
    );
    if (!p || !this.map) return null;
    const cell = { x: Math.floor(p.x / CELL), y: Math.floor(p.z / CELL) };
    if (cell.x < 0 || cell.y < 0 || cell.x >= this.map.width || cell.y >= this.map.height)
      return null;
    return { cell, miniId };
  }

  // ---------------------------------------------------------------- frame loop

  private loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    // Camera glides toward its goal
    const k = 1 - Math.pow(0.02, dt);
    this.camNow.target.lerp(this.camGoal.target, k);
    this.camNow.dist += (this.camGoal.dist - this.camNow.dist) * k;
    const target = this.camNow.target.clone().add(this.userPan);
    const dist = this.camNow.dist * this.userZoom;
    this.cam.position.copy(target).addScaledVector(this.dir, dist);
    this.cam.lookAt(target);
    this.cam.far = dist * 3 + 60;
    this.cam.updateProjectionMatrix();
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = dist * 1.05;
      fog.far = dist * 2.2;
    }
    // The moon follows the view so its shadows cover what is on screen
    const span = Math.max(20, dist * 0.75);
    this.sun.position.copy(target).add(new THREE.Vector3(-0.45, 1, 0.3).multiplyScalar(60));
    this.sun.target.position.copy(target);
    const sc = this.sun.shadow.camera;
    if (sc.right !== span) {
      Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 160 });
      sc.updateProjectionMatrix();
    }
    this.fill.position.copy(target).add(new THREE.Vector3(6, 20, 40));
    this.fill.target.position.copy(target);
    this.dust.position.copy(target).setY(0);
    // Torches flicker
    this.lightPool.forEach((l, i) => {
      if (!l.visible) return;
      const base = (l.userData.base as number) ?? 30;
      l.intensity = base * (0.86 + 0.1 * Math.sin(t * 9 + i * 1.7) + 0.06 * Math.sin(t * 23 + i));
    });
    for (const [i, tc] of this.torches.entries())
      tc.halo.material.opacity = 0.45 + 0.1 * Math.sin(t * 11 + i);
    // Miniatures
    for (const mi of this.minis.values()) {
      if (mi.path.length) {
        const goal = mi.path[0]!;
        const pos = mi.root.position;
        const d = goal.clone().sub(pos);
        const step = dt * 5.2;
        if (d.length() <= step) {
          pos.copy(goal);
          mi.path.shift();
        } else {
          pos.addScaledVector(d.normalize(), step);
          this.face(mi, goal);
        }
        if (mi.current?.getClip().name !== "Walking_A" && !mi.dead) this.play(mi, "Walking_A");
        if (!mi.path.length && !mi.dead) this.play(mi, this.idleName(mi));
      } else if (
        !mi.dead &&
        mi.current &&
        !mi.current.isRunning() &&
        mi.current.loop === THREE.LoopRepeat
      ) {
        this.play(mi, this.idleName(mi));
      } else if (!mi.current && !mi.dead) {
        this.play(mi, this.idleName(mi));
      } else if (
        !mi.dead &&
        mi.current?.loop === THREE.LoopRepeat &&
        mi.current.getClip().name !== this.idleName(mi) &&
        mi.current.getClip().name !== "Walking_A"
      ) {
        this.play(mi, this.idleName(mi));
      }
      mi.mixer.update(dt);
    }
    // The lantern rides with the heroes
    const heroes = [...this.minis.values()].filter((mi) => mi.spec.hero && !mi.dead);
    if (heroes.length) {
      const mid = new THREE.Vector3();
      for (const h of heroes) mid.add(h.root.position);
      mid.divideScalar(heroes.length).setY(3.2);
      this.lantern.position.lerp(mid, this.lantern.position.y ? k : 1);
    }
    const place = (ring: THREE.Mesh, id: string | null, pulse: number) => {
      const mi = id ? this.minis.get(id) : undefined;
      ring.visible = Boolean(mi && mi.root.visible);
      if (mi) {
        ring.position.copy(mi.root.position).setY(0.15);
        ring.scale.setScalar((mi.spec.scale ?? 1) * (1 + 0.05 * Math.sin(t * pulse)));
      }
    };
    place(this.turnRing, this.ringFor.turn, 3);
    place(this.selRing, this.ringFor.sel !== this.ringFor.turn ? this.ringFor.sel : null, 4);
    this.renderer.render(this.scene, this.cam);
    this.labels.render(this.scene, this.cam);
  }

  /** Render one frame now (for tests and screenshots). */
  renderOnce() {
    this.renderer.render(this.scene, this.cam);
    this.labels.render(this.scene, this.cam);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.clearWorld();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const DIM = new THREE.Color(0.1, 0.12, 0.2);

function glowMat(color: number, opacity: number) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

let haloTex: THREE.Texture | null = null;
function haloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,220,160,1)");
  r.addColorStop(0.25, "rgba(255,150,60,0.5)");
  r.addColorStop(1, "rgba(255,120,40,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

function makeDust() {
  const g = new THREE.BufferGeometry();
  const pts: number[] = [];
  for (let i = 0; i < 320; i++)
    pts.push((Math.random() - 0.5) * 50, Math.random() * 5, (Math.random() - 0.5) * 40);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const p = new THREE.Points(
    g,
    new THREE.PointsMaterial({
      color: 0xffd9a0,
      size: 0.06,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  p.frustumCulled = false;
  return p;
}

function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(0.85, 0);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const n =
      0.8 +
      hash(Math.round(p.getX(i) * 100), Math.round(p.getZ(i) * 100), Math.round(p.getY(i) * 100)) *
        0.4;
    p.setXYZ(i, p.getX(i) * n, Math.max(-0.1, p.getY(i)) * n + 0.4, p.getZ(i) * n);
  }
  g.computeVertexNormals();
  return g;
}

function treeGeometry() {
  const a = new THREE.ConeGeometry(0.95, 1.6, 7).translate(0, 1.9, 0);
  const b = new THREE.ConeGeometry(0.75, 1.3, 7).translate(0, 2.7, 0);
  const c = new THREE.ConeGeometry(0.5, 1.0, 7).translate(0, 3.35, 0);
  return mergeGeos([a, b, c]);
}

/** A thin square outline, one per walkable square. */
function gridGeometry() {
  const s = new THREE.Shape();
  const h = CELL / 2;
  s.moveTo(-h, -h).lineTo(h, -h).lineTo(h, h).lineTo(-h, h).lineTo(-h, -h);
  const i = h - 0.035;
  const hole = new THREE.Path();
  hole.moveTo(-i, -i).lineTo(-i, i).lineTo(i, i).lineTo(i, -i).lineTo(-i, -i);
  s.holes.push(hole);
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

function houseGeometry() {
  return new THREE.BoxGeometry(CELL * 0.96, 2.3, CELL * 0.96).translate(0, 1.15, 0);
}

function roofGeometry() {
  const g = new THREE.ConeGeometry(CELL * 0.72, 1.3, 4, 1)
    .rotateY(Math.PI / 4)
    .translate(0, 2.95, 0);
  return g;
}

function mergeGeos(geos: THREE.BufferGeometry[]) {
  const pos: number[] = [];
  const norm: number[] = [];
  for (const g of geos) {
    const n = g.index ? g.toNonIndexed() : g;
    pos.push(...(n.attributes.position!.array as Float32Array));
    norm.push(...(n.attributes.normal!.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  return out;
}
