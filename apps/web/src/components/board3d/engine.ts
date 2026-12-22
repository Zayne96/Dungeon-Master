/**
 * The 3D tabletop: a three.js scene built from the procedural map, with
 * KayKit (CC0) dungeon pieces and animated miniatures. React owns the data;
 * this class owns the GPU side and is told what changed.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { findPath, isPassable, tileAt, T, type GameMap, type Pt } from "@dnd/mapgen";
import { KIT, OPTIONAL, mini, pieceParts, type PiecePart } from "./assets";
import {
  Air,
  Burst,
  beam,
  blot,
  puff,
  roughGround,
  shingleMaterial,
  stepTile,
  terrainMaterial,
  waterMaterial,
} from "./fx";
import { PieceMotion, type Spot } from "./piece";
import { playSound } from "./sounds";
import { gradeFor, themeFor, type Grade, type SceneTheme } from "./theme";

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
  /** Someone in the story rather than in the fight: no weapons, no health bar. */
  townsfolk?: boolean;
}

/** Something on the board to look into, or a way on. */
export interface MarkSpec {
  id: string;
  kind: "thing" | "way";
  label: string;
  at: Pt;
  done: boolean;
}
interface Mark {
  spec: MarkSpec;
  root: THREE.Group;
  glow: THREE.Sprite;
  shaft: THREE.Mesh;
  labelEl: HTMLDivElement;
}
export interface EngineOptions {
  /** `table` is the angled view for the big screen, `above` the phone's, nearly overhead. */
  view?: "table" | "above";
}

interface Mini {
  spec: MiniSpec;
  /** Where it stands. */
  root: THREE.Group;
  /** The piece itself, which tips and squashes about its foot. */
  piece: THREE.Group;
  motion: PieceMotion;
  /** Hit points on show: they change when the blow lands, not before. */
  shownHp: number;
  /** A blow on its way, and whose. */
  incoming: Spot | null;
  body: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  current?: THREE.AnimationAction;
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

/** Exposure by kind of place and how well lit its plan says it is. */
const EXPOSURE = { dark: 1.45, dim: 1.5, bright: 1.45 } as const;

/** Tongues of fire: one tall, the rest leaning out around it. */
function flameGeometry(): THREE.BufferGeometry {
  const tongues = [0, 1, 2, 3, 4].map((i) => {
    const tall = i ? 0.55 + (i % 2) * 0.16 : 1.05;
    const g = new THREE.ConeGeometry(i ? 0.15 : 0.22, tall, 6).translate(0, tall / 2 - 0.35, 0);
    const a = (i / 4) * Math.PI * 2;
    return i ? g.rotateZ(-0.2).translate(0.17, 0, 0).rotateY(a) : g;
  });
  return mergeGeometries(tongues);
}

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
    /** A campfire: bigger, and it dances. */
    fire?: true;
    flame: THREE.Mesh;
  }[] = [];
  private lightPool: THREE.PointLight[] = [];
  private minis = new Map<string, Mini>();
  /** A warm light carried by the party, so dark caves are never pitch black around the heroes. */
  private lantern = new THREE.PointLight(0xffb070, 0, 22, 1.6);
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
  private air: Air;
  private readonly above: boolean;
  private theme: SceneTheme = themeFor({ kind: "dungeon" });
  private grade: Grade = gradeFor({ fighting: false, hurt: 0, progress: 0 }, false);
  private lift = 1;
  private waterTime: { value: number } | null = null;
  private apron: THREE.Mesh;
  private mist: THREE.InstancedMesh;
  private shafts: { mesh: THREE.Mesh; owner: string }[] = [];
  private bursts: Burst[] = [];
  private bolts: {
    mesh: THREE.Mesh;
    from: THREE.Vector3;
    to: THREE.Vector3;
    t: number;
    hit: () => void;
  }[] = [];
  /** Lights a spell or a blow for a moment. Always in the scene, so nothing recompiles. */
  private flash = new THREE.PointLight(0xffc080, 0, 16, 1.6);
  private shake = 0;
  private punch = 0;
  private lightning = 0;
  private marks = new Map<string, Mark>();
  private targetRing: THREE.Mesh;
  private disposed = false;
  private building = 0;
  ready: Promise<void> = Promise.resolve();
  onReady?: () => void;

  constructor(host: HTMLElement, opts: EngineOptions = {}) {
    this.above = opts.view === "above";
    // From above the board reads like a map; a little tilt keeps the figures standing
    if (this.above) this.dir.set(0, 1.75, 1).normalize();
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.above ? 2 : 1.5));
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
    this.sun.shadow.mapSize.setScalar(this.above ? 1024 : 2048);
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
    this.scene.add(this.lantern, this.flash);
    for (let i = 0; i < (this.above ? 5 : 8); i++) {
      const l = new THREE.PointLight(0xff8a3a, 0, 14, 1.8);
      this.lightPool.push(l);
      this.scene.add(l);
    }

    const ringGeo = new THREE.RingGeometry(0.74, 0.95, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this.turnRing = new THREE.Mesh(ringGeo, glowMat(0xffc85a, 0.95));
    this.selRing = new THREE.Mesh(ringGeo, glowMat(0x7fd8ff, 0.8));
    this.targetRing = new THREE.Mesh(ringGeo, glowMat(0xff4a2a, 1));
    this.turnRing.visible = this.selRing.visible = this.targetRing.visible = false;
    const tile = new THREE.PlaneGeometry(1.84, 1.84);
    tile.rotateX(-Math.PI / 2);
    this.reach = new THREE.InstancedMesh(
      tile,
      new THREE.MeshBasicMaterial({
        map: stepTile(),
        color: 0x8fdcff,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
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
    for (const o of [
      this.reach,
      this.pathDots,
      this.hoverTile,
      this.turnRing,
      this.selRing,
      this.targetRing,
    ]) {
      o.renderOrder = 2;
      o.frustumCulled = false;
      this.overlay.add(o);
    }
    this.air = new Air(this.above ? 0.7 : 1);
    this.scene.add(this.air.points);

    const ground = roughGround();
    ground.repeat.set(26, 26);
    this.apron = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: ground, bumpMap: ground, bumpScale: 3, roughness: 1 }),
    );
    this.apron.position.y = -0.5;
    this.apron.receiveShadow = true;
    this.scene.add(this.apron);
    this.mist = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(CELL * 3.6, CELL * 3.6).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: puff(),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        fog: false,
      }),
      520,
    );
    this.mist.count = 0;
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 4;
    this.scene.add(this.mist);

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
  private insetsNow = { top: 0, right: 0, bottom: 0, left: 0 };
  setInsets(i: { top: number; right: number; bottom: number; left: number }) {
    this.insets = i;
  }
  /** Slide the view over as the panels around it open and close. */
  private easeInsets(k: number) {
    const { insets: to, insetsNow: now } = this;
    let far = 0;
    for (const side of ["top", "right", "bottom", "left"] as const) {
      far = Math.max(far, Math.abs(to[side] - now[side]));
      now[side] += (to[side] - now[side]) * k;
    }
    if (far > 0.3) this.applyOffset();
  }
  private size = { w: 1, h: 1 };
  private applyOffset() {
    const { w, h } = this.size;
    const i = this.insetsNow;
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

  setMap(m: GameMap, theme: SceneTheme = themeFor({ kind: m.kind })) {
    if (
      this.map &&
      this.map.kind === m.kind &&
      this.map.seed === m.seed &&
      this.theme.name === theme.name &&
      JSON.stringify(this.map.plan ?? {}) === JSON.stringify(m.plan ?? {})
    )
      return this.ready;
    this.map = m;
    this.outdoor = m.kind === "town" || m.kind === "wilderness";
    const job = ++this.building;
    this.clearWorld();
    this.theme = theme;
    this.scene.background = new THREE.Color(theme.sky);
    this.scene.fog = new THREE.Fog(theme.sky, 60, 140);
    // A scene's plan can make it darker or brighter than its kind.
    const light = m.light ?? "dim";
    this.lift = light === "dark" ? 0.7 : light === "bright" ? 1.3 : 1;
    this.renderer.toneMappingExposure = EXPOSURE[light] * (this.outdoor ? 0.85 : 1);
    this.fill.intensity = this.outdoor ? 0.4 : 0.55;
    this.lantern.color.set(theme.lantern);
    for (const l of this.lightPool) l.color.set(theme.flame);
    // Rain stays out of doors; under a roof a storm is thunder and lightning
    const dry = theme.weather === "rain" && !this.outdoor;
    this.air.set(dry ? "mote" : theme.weather, theme.weatherColor);
    (this.apron.material as THREE.MeshStandardMaterial).color
      .set(theme.sky)
      .lerp(new THREE.Color(theme.mist), 0.55);
    (this.mist.material as THREE.MeshBasicMaterial).color
      .set(theme.mist)
      .lerp(new THREE.Color(theme.sky), 0.45);
    this.applyGrade(1);
    this.ready = this.build(m, job).then(() => {
      if (job !== this.building) return;
      this.applyLook();
      this.onReady?.();
    });
    return this.ready;
  }

  /** The story moved: shift the light with it. */
  setGrade(g: Grade) {
    this.grade = g;
  }
  private now = { hemi: 1, key: 1, flame: 1, mist: 1, lean: 0, tint: new THREE.Color(1, 1, 1) };
  /** Ease the light toward what the moment asks for. */
  private applyGrade(k: number) {
    const { now, grade: g, theme: th } = this;
    now.hemi += (g.hemi - now.hemi) * k;
    now.key += (g.key - now.key) * k;
    now.flame += (g.flame - now.flame) * k;
    now.mist += (g.mist - now.mist) * k;
    now.lean += (g.lean - now.lean) * k;
    now.tint.lerp(TMP.set(g.tint), k);
    const flash = 1 + this.lightning * 5;
    this.hemi.color.set(th.hemi[0]).lerp(now.tint, now.lean);
    this.hemi.groundColor.set(th.hemi[1]);
    this.hemi.intensity = th.hemi[2] * now.hemi * this.lift * (1 + this.lightning);
    this.sun.color.set(th.key[0]).lerp(now.tint, now.lean);
    this.sun.intensity = th.key[1] * now.key * this.lift * flash;
    (this.mist.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.8 * now.mist);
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
    this.shafts = [];
    this.waterTime = null;
    this.mist.count = 0;
    for (const mk of this.marks.values()) mk.labelEl.remove();
    this.marks.clear();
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
    const th = this.theme;
    const floorTint = new THREE.Color(th.floor);
    const cave = m.kind === "cave";
    const outdoor = m.kind === "town" || m.kind === "wilderness";
    const boulders = proc(
      rockGeometry(),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x5a524c).multiply(floorTint),
        roughness: 0.95,
        flatShading: true,
      }),
    );
    const trunks = proc(
      new THREE.CylinderGeometry(0.16, 0.24, 1.4, 7).translate(0, 0.7, 0),
      new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1, flatShading: true }),
    );
    const crowns = proc(
      treeGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
    );
    const ground = proc(
      new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2),
      terrainMaterial(
        th.name === "frost" ? 0xffffff : cave ? 0x7a6a52 : 0x8a7a48,
        th.name === "frost" ? 0.8 : 0.45,
      ),
      false,
    );
    // Soft-edged ground laid over the squares: paths
    const soft = proc(
      new THREE.PlaneGeometry(CELL * 1.75, CELL * 1.75).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        map: blot(),
        roughness: 1,
        transparent: true,
        depthWrite: false,
      }),
      false,
    );
    const pathTint = new THREE.Color(0x6a5238).multiply(floorTint);
    const landTint = cave
      ? new THREE.Color(0x4a3e32).multiply(floorTint)
      : new THREE.Color(th.grass).multiplyScalar(1.1);
    const wild = outdoor || cave;
    const isWater = (x: number, y: number) => {
      const t = tileAt(m, x, y);
      return t === T.water || t === T.deep;
    };
    let shore: { mask: THREE.Texture; width: number; height: number } | undefined;
    if (wild) {
      const px = new Uint8Array(m.width * m.height * 4);
      for (let y = 0; y < m.height; y++)
        for (let x = 0; x < m.width; x++) {
          const i = (y * m.width + x) * 4;
          px[i] = isWater(x, y) ? 255 : 0;
          px[i + 1] = tileAt(m, x, y) === T.deep ? 255 : 0;
          px[i + 3] = 255;
        }
      const mask = new THREE.DataTexture(px, m.width, m.height);
      mask.magFilter = mask.minFilter = THREE.LinearFilter;
      mask.needsUpdate = true;
      shore = { mask, width: m.width * CELL, height: m.height * CELL };
    }
    const pool = waterMaterial(th.water, th.shimmer, th.name === "forge", shore);
    this.waterTime = pool.time;
    const water = proc(
      new THREE.PlaneGeometry(CELL, CELL).rotateX(-Math.PI / 2),
      pool.material,
      false,
    );
    const plaster = proc(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
    );
    const beams = proc(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x3a2413, roughness: 1 }),
    );
    const roofs = proc(gableGeometry(), shingleMaterial());
    const panes = proc(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffc66a }),
      false,
    );
    // The squares only show when they matter: in a fight
    const grid = proc(
      gridGeometry(),
      new THREE.MeshBasicMaterial({
        color: 0xf0d9a0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
      false,
    );
    this.gridMat = grid.mat as THREE.MeshBasicMaterial;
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
            m: M(c.clone().setY(wild ? 0.02 : -0.08)),
            owners: [k],
            tint: new THREE.Color(t === T.deep && !wild ? 0x8090a0 : 0xffffff),
          });
          // The bank runs on under the water, so its edge can wander
          if (wild)
            ground.list.push({ m: M(c), owners: [k], tint: landTint.clone().multiplyScalar(1.15) });
          else
            put(
              "floor_dirt_small_A",
              M(c.clone().setY(-0.35)),
              [k],
              new THREE.Color(0.6, 0.55, 0.45).multiply(floorTint),
            );
        } else if (
          t === T.grass ||
          (outdoor && (t === T.tree || t === T.building || t === T.rock))
        ) {
          const g = 0.94 + r * 0.12;
          ground.list.push({
            m: M(c),
            owners: [k],
            tint: new THREE.Color(th.grass).multiplyScalar(1.5 * g),
          });
        } else if (t === T.road) {
          ground.list.push({ m: M(c), owners: [k], tint: new THREE.Color(th.grass) });
          soft.list.push({
            m: M(c.clone().setY(0.012), r * 6.28, 1.05, 1, 1.05),
            owners: [k],
            tint: pathTint,
          });
          if (r < 0.25)
            put(
              "floor_dirt_small_weeds",
              M(c.clone().setY(-0.09), r * 25),
              [k],
              new THREE.Color(0.8, 0.7, 0.55).multiply(floorTint),
            );
        } else if (pass(x, y)) {
          if (cave) {
            ground.list.push({ m: M(c), owners: [k], tint: landTint.clone().multiplyScalar(1.7) });
            if (r < 0.2)
              put(
                "floor_dirt_small_weeds",
                M(c.clone().setY(-0.09), Math.floor(hash(x, y, 2) * 4) * (Math.PI / 2)),
                [k],
                new THREE.Color(0.8, 0.68, 0.54).multiply(floorTint),
              );
          } else if (outdoor) put("floor_wood_small", M(c), [k], floorTint);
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
            {
              const v = 0.86 + hash(x, y, 12) * 0.22;
              put(
                name,
                M(c, Math.floor(hash(x, y, 2) * 4) * (Math.PI / 2)),
                [k],
                floorTint.clone().multiplyScalar(v),
              );
            }
          }
          if (t === T.rubble)
            put(r < 0.5 ? "rubble_half" : "rubble_large", M(c, r * 6, 0.6, 0.6, 0.6), [k]);
          if (t === T.stairs) put("stairs", M(c.clone().setY(-0.01), 0, 0.5, 0.5, 0.5), [k]);
        }
        // Stones along the waterline
        if (wild && !isWater(x, y) && (pass(x, y) || t === T.tree))
          for (const [dx, dy] of [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
          ] as const) {
            if (!isWater(x + dx, y + dy)) continue;
            if (hash(x, y, 95 + dx + 2 * dy) < 0.4) {
              const q = 0.16 + hash(x, y, 96) * 0.22;
              boulders.list.push({
                m: M(c.clone().add(new THREE.Vector3(dx * 1.05, -0.05, dy * 1.05)), r * 6, q, q, q),
                owners: [k],
              });
            }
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
            tint: new THREE.Color(th.leaf).offsetHSL(
              (hash(x, y, 6) - 0.5) * 0.05,
              0,
              (hash(x, y, 7) - 0.5) * 0.1,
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

    // Houses: one roof each, timbered, with somebody home
    if (m.kind === "town")
      m.rooms.forEach((h, i) => {
        const owners: string[] = [];
        for (let y = h.y; y < h.y + h.h; y++)
          for (let x = h.x; x < h.x + h.w; x++) owners.push(key(x, y));
        const mid = at(h.x, h.y)
          .add(at(h.x + h.w - 1, h.y + h.h - 1))
          .multiplyScalar(0.5);
        const w = h.w * CELL - 0.3;
        const d = h.h * CELL - 0.3;
        const tall = 1.9 + hash(i, h.x, 100) * 0.9;
        plaster.list.push({
          m: M(mid, 0, w, tall, d),
          owners,
          tint: new THREE.Color(0xd8c29a).offsetHSL(0, 0, (hash(i, 1, 101) - 0.5) * 0.12),
        });
        for (const sx of [-1, 1])
          for (const sz of [-1, 1])
            beams.list.push({
              m: M(
                mid.clone().add(new THREE.Vector3((sx * w) / 2, 0, (sz * d) / 2)),
                0,
                0.24,
                tall,
                0.24,
              ),
              owners,
            });
        const wide = w >= d;
        roofs.list.push({
          m: M(
            mid.clone().setY(tall),
            wide ? 0 : Math.PI / 2,
            (wide ? w : d) + 0.9,
            Math.min(2.6, (wide ? d : w) * 0.42),
            (wide ? d : w) + 0.9,
          ),
          owners,
          tint:
            th.name === "frost"
              ? new THREE.Color(0x8fa6ba)
              : new THREE.Color().setHSL(
                  0.02 + hash(i, 2, 102) * 0.07,
                  0.42,
                  0.2 + hash(i, 3, 103) * 0.1,
                ),
        });
        plaster.list.push({
          m: M(
            mid.clone().add(new THREE.Vector3(w * 0.28, tall + 0.3, wide ? -d * 0.18 : 0)),
            0,
            0.55,
            2.1,
            0.55,
          ),
          owners,
          tint: new THREE.Color(0x6a605a),
        });
        const n = Math.max(1, Math.floor(h.w / 2));
        for (let j = 0; j < n; j++)
          panes.list.push({
            m: M(
              mid.clone().add(new THREE.Vector3(((j + 0.5) / n - 0.5) * w, 1.05, d / 2 + 0.02)),
              0,
              0.55,
              0.6,
              0.06,
            ),
            owners,
          });
      });

    // Features
    const featurePiece: Record<string, [string, number]> = {
      chest: ["chest", 0.85],
      barrel: ["barrel_large", 0.8],
      pillar: ["pillar", 0.6],
      statue: ["pillar_decorated", 0.6],
      altar: ["table_small_decorated_A", 0.9],
      well: ["keg", 1.1],
      table: ["table_long_decorated_A", 0.85],
      bookshelf: ["wall_shelves", 0.5],
      bed: ["bed_decorated", 0.8],
      crates: ["crates_stacked", 0.8],
      throne: ["chair", 1.5],
    };
    const hearth = proc(
      new THREE.DodecahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({ color: 0x6a645e, roughness: 1, flatShading: true }),
    );
    const logs = proc(
      new THREE.CylinderGeometry(0.1, 0.12, 1.15, 7),
      new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 1, flatShading: true }),
    );
    for (const f of m.features.filter((x) => x.type === "campfire")) {
      const c = at(f.x, f.y);
      const owners = [key(f.x, f.y)];
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const q = 0.85 + hash(f.x, i, 90) * 0.5;
        hearth.list.push({
          m: M(
            c.clone().add(new THREE.Vector3(Math.cos(a) * 0.82, 0.1, Math.sin(a) * 0.82)),
            a * 3,
            q,
            q,
            q,
          ),
          owners,
        });
      }
      // Logs leaning on each other like a tent
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a, 0.72, "YXZ"));
        logs.list.push({
          m: new THREE.Matrix4().compose(
            c.clone().add(new THREE.Vector3(Math.cos(a) * 0.34, 0.42, Math.sin(a) * 0.34)),
            lean,
            new THREE.Vector3(1, 1, 1),
          ),
          owners,
        });
      }
    }
    for (const f of m.features) {
      if (f.type === "campfire") continue;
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
    const torchSpots: { pos: THREE.Vector3; owners: string[]; fire?: true }[] = m.features
      .filter((f) => f.type === "campfire")
      .map((f) => ({
        pos: at(f.x, f.y).add(new THREE.Vector3(0, 0.75, 0)),
        owners: [key(f.x, f.y)],
        fire: true as const,
      }));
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

    // What grows or lies about here, thickest by the walls
    const grown = proc(
      growthGeometry(th.growth),
      new THREE.MeshStandardMaterial({
        color: th.growthColor,
        roughness: th.growth === "ice" ? 0.15 : 0.8,
        flatShading: true,
        ...(/ice|fungus|crystal/.test(th.growth)
          ? { emissive: th.growthColor, emissiveIntensity: th.growth === "ice" ? 0.22 : 0.75 }
          : {}),
      }),
    );
    const busy = new Set([...m.features, ...m.start, ...m.lights].map((p) => key(p.x, p.y)));
    for (let y = 0; y < m.height; y++)
      for (let x = 0; x < m.width; x++) {
        const t = tileAt(m, x, y);
        if (!pass(x, y) || t === T.door || t === T.stairs || busy.has(key(x, y))) continue;
        const sides = (
          [
            [0, -1],
            [1, 0],
            [0, 1],
            [-1, 0],
          ] as const
        ).filter(([dx, dy]) => !pass(x + dx, y + dy));
        const wet = t === T.water && th.growth !== "fungus" && th.growth !== "ice";
        const odds = th.growth === "grass" ? 0.4 : sides.length ? 0.3 : 0.05;
        if (wet || hash(x, y, 50) > odds) continue;
        const n = 1 + Math.floor(hash(x, y, 51) * 3);
        for (let i = 0; i < n; i++) {
          const [dx, dy] = sides[i % Math.max(1, sides.length)] ?? [0, 0];
          const off = new THREE.Vector3(
            dx * 0.62 + (hash(x, y, 52 + i) - 0.5) * (dx ? 0.4 : 1.5),
            0,
            dy * 0.62 + (hash(x, y, 56 + i) - 0.5) * (dy ? 0.4 : 1.5),
          );
          const q = 0.5 + hash(x, y, 60 + i) * 0.7;
          grown.list.push({
            m: M(at(x, y).add(off), hash(x, y, 64 + i) * 6.28, q, q, q),
            owners: [key(x, y)],
          });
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

    // Light falling in from above: through cracks underground, between trees outside
    const spots = m.rooms.length
      ? m.rooms.map((q) => ({ x: q.x + (q.w >> 1), y: q.y + (q.h >> 1) }))
      : m.foes.concat(m.start);
    spots.slice(0, 14).forEach((p, i) => {
      if (!pass(p.x, p.y)) return;
      for (let j = 0; j < 2; j++) {
        const w = 1.6 + hash(i, j, 70) * 1.6;
        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(w, 9).translate(0, 4.5, 0),
          new THREE.MeshBasicMaterial({
            map: beam(),
            color: th.key[0],
            transparent: true,
            opacity: 0.13,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          }),
        );
        mesh.position
          .copy(at(p.x, p.y))
          .add(new THREE.Vector3((hash(i, j, 71) - 0.5) * 5, 0, (hash(i, j, 72) - 0.5) * 4));
        mesh.rotation.z = 0.42;
        mesh.renderOrder = 3;
        this.world.add(mesh);
        this.shafts.push({ mesh, owner: key(p.x, p.y) });
      }
    });

    const halo = haloTexture();
    for (const t of torchSpots) {
      const flame = new THREE.Mesh(
        t.fire ? flameGeometry() : new THREE.SphereGeometry(0.13, 10, 8),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(th.flame).lerp(WHITE, 0.45) }),
      );
      flame.position.copy(t.pos);
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: halo,
          color: th.flame,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      sprite.scale.setScalar(t.fire ? 5.5 : 3);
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
    for (const x of this.shafts) x.mesh.visible = explored.has(x.owner);
    this.layMist();
    this.assignLights();
  }

  /** Banks of mist over everything nobody has seen yet, so the edge of the known is never a hard line. */
  private layMist() {
    const m = this.map;
    if (!m) return;
    const { explored } = this.look;
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let n = 0;
    for (let y = -2; y < m.height + 2 && n < 520; y++)
      for (let x = -2; x < m.width + 2 && n < 520; x++) {
        if (explored.has(key(x, y))) continue;
        // Cells just past the known, and every other one beyond that
        let near = 9;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++)
            if (explored.has(key(x + dx, y + dy)))
              near = Math.min(near, Math.max(Math.abs(dx), Math.abs(dy)));
        if (near > 3 || (near > 1 && (x + y) % 2)) continue;
        // A wall is not a mystery: keep the mist off the stone right beside a room
        if (near === 1 && !this.outdoor && !isPassable(tileAt(m, x, y))) continue;
        const h = hash(x, y, 80);
        mtx.compose(
          at(x, y).setY(near === 1 ? 0.5 + h : 0.3 + h * 1.6),
          q.setFromAxisAngle(up, h * 6.28),
          new THREE.Vector3().setScalar(near === 1 ? 0.85 : 1.15 + h * 0.4),
        );
        this.mist.setMatrixAt(n++, mtx);
      }
    this.mist.count = n;
    this.mist.instanceMatrix.needsUpdate = true;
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
        if (OPTIONAL.test(m.name) && (spec.townsfolk || !keep.includes(m.name))) m.visible = false;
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
          // Turned wood, stained for whose side it is on
          color: spec.townsfolk ? 0x4a5a38 : spec.hero ? 0x7a5228 : 0x64201a,
          roughness: 0.5,
          metalness: 0.05,
        }),
      );
      base.position.y = 0.065;
      base.castShadow = base.receiveShadow = true;
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.85 * (spec.scale ?? 1), 0.035, 8, 48).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: spec.townsfolk ? 0x6fa86a : spec.hero ? 0xc9a14a : 0x8a2a20,
          metalness: 0.8,
          roughness: 0.3,
          emissive: spec.townsfolk ? 0x0c2410 : spec.hero ? 0x2a1a00 : 0x200000,
        }),
      );
      rim.position.y = 0.13;
      const piece = new THREE.Group();
      piece.add(base, rim, body);
      root.add(piece);
      root.position.copy(at(spec.at.x, spec.at.y));
      body.rotation.y = spec.hero ? Math.PI * 0.15 : -Math.PI * 0.15;
      const labelEl = document.createElement("div");
      labelEl.className = `mini-plate ${spec.townsfolk ? "folk" : spec.hero ? "hero" : "foe"}`;
      const label = new CSS2DObject(labelEl);
      label.position.set(0, 2.55 * (spec.scale ?? 1), 0);
      root.add(label);
      this.world.add(root);
      const mixer = new THREE.AnimationMixer(body);
      const motion = new PieceMotion({ x: root.position.x, z: root.position.z }, (x) => {
        if (mi!.root.visible) this.sound(x);
        if (x !== "tap") this.puff(mi!.root.position);
      });
      mi = {
        spec,
        root,
        piece,
        motion,
        shownHp: spec.hp,
        incoming: null,
        body,
        mixer,
        clips: g.animations,
        label,
        labelEl,
        dead: false,
      };
      // Set down on the table one after another
      if (spec.hp > 0) motion.drop(0.15 + (this.dropped++ % 6) * 0.16);
      this.minis.set(spec.id, mi);
      mixer.update(hash(spec.at.x, spec.at.y) * 2);
      if (spec.hp <= 0) {
        mi.dead = true;
        motion.topple(null, true);
      }
    }
    const prev = mi.spec;
    mi.spec = spec;
    mi.root.visible = spec.shown;
    mi.labelEl.style.display = spec.shown ? "" : "none";
    // Movement: hop along the path between the old and new squares
    if (prev.at.x !== spec.at.x || prev.at.y !== spec.at.y) {
      const to = at(spec.at.x, spec.at.y);
      const steps = (this.map && findPath(this.map, prev.at, spec.at)) ?? [prev.at, spec.at];
      if (spec.shown || prev.shown)
        mi.motion.walk(
          steps.slice(1).map((p) => {
            const c = at(p.x, p.y);
            return { x: c.x, z: c.z };
          }),
        );
      else mi.motion.place({ x: to.x, z: to.z });
    }
    if (spec.hp !== prev.hp) {
      // Give an attack in the same breath the chance to claim this blow
      const id = spec.id;
      setTimeout(() => {
        const now = this.minis.get(id);
        if (!now || this.disposed) return;
        if (!now.incoming) return this.strike(id);
        // Never leave the numbers behind if the attacker was lost on the way
        setTimeout(() => !this.disposed && this.strike(id), 5000 / this.speed);
      }, 40);
    }
    this.plate(mi);
    return mi;
  }

  private plate(mi: Mini) {
    const { spec } = mi;
    const pct = Math.max(0, Math.min(1, mi.shownHp / Math.max(1, spec.maxHp)));
    mi.labelEl.innerHTML =
      `<span class="mini-name">${escapeHtml(spec.name)}</span>` +
      (spec.townsfolk ? "" : `<span class="mini-hp"><i style="width:${pct * 100}%"></i></span>`);
    mi.labelEl.classList.toggle("low", pct <= 0.35);
    mi.labelEl.classList.toggle("down", mi.shownHp <= 0);
  }

  private dropped = 0;
  /** How fast everything on the board plays, 1 being normal. */
  speed = 1;
  /** Loudness of the knocks and blows; 0 is silent. */
  volume = 0;
  private sound(x: Parameters<typeof playSound>[0]) {
    playSound(x, this.volume);
  }
  private puff(p: THREE.Vector3) {
    const b = new Burst(p.clone().setY(0.2), 0x8a7a66, 14, 2.4);
    this.bursts.push(b);
    this.scene.add(b.points);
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

  private gridMat: THREE.MeshBasicMaterial | null = null;
  private combat = false;
  setCombat(on: boolean) {
    this.combat = on;
  }
  private idleName(mi: Mini) {
    if (!this.combat) return "Idle";
    return /Barbarian|Rogue_Hooded/.test(mi.spec.model) ? "2H_Melee_Idle" : "Idle_Combat";
  }

  /** Swing, cast or shoot at another miniature. */
  attack(fromId: string, toId: string, spell?: number) {
    const a = this.minis.get(fromId);
    const b = this.minis.get(toId);
    if (!a || !b || a.dead) return;
    const from = { x: a.motion.x, z: a.motion.z };
    b.incoming = from;
    // Walk up first, then swing
    if (a.motion.moving) return a.motion.after(() => this.attack(fromId, toId, spell));
    this.face(a, b.root.position);
    if (!b.dead) this.face(b, a.root.position);
    this.punch = 1;
    if (spell !== undefined || a.root.position.distanceTo(b.root.position) > CELL * 1.8) {
      const color = spell ?? 0xffe0a0;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(spell === undefined ? 0.1 : 0.26, 12, 10),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(WHITE, 0.4) }),
      );
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTexture(),
          color,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.scale.setScalar(spell === undefined ? 1 : 2.6);
      mesh.add(halo);
      this.scene.add(mesh);
      this.flash.color.set(color);
      this.bolts.push({
        mesh,
        from: a.root.position.clone().setY(1.5),
        to: b.root.position.clone().setY(1.1),
        t: -0.25,
        hit: () => {
          if (spell !== undefined) this.spark(b.root.position, color, 46);
          this.strike(toId);
        },
      });
      a.motion.knock(null, 0.25);
      if (spell !== undefined) this.sound("cast");
    } else a.motion.strike({ x: b.motion.x, z: b.motion.z }, () => this.strike(toId));
    if (spell !== undefined) return this.play(a, "Spellcast_Shoot", true, true);
    const name = /Mage/.test(a.spec.model)
      ? "Spellcast_Shoot"
      : /Rogue$/.test(a.spec.model)
        ? "1H_Ranged_Shoot"
        : /Barbarian/.test(a.spec.model)
          ? "2H_Melee_Attack_Chop"
          : "1H_Melee_Attack_Chop";
    this.play(a, name, true, true);
  }

  private spark(p: THREE.Vector3, color: number, n = 34, rise = false) {
    const b = new Burst(p.clone().setY(rise ? 0.3 : 1.1), color, n, rise ? 2.2 : 5, rise);
    this.bursts.push(b);
    this.scene.add(b.points);
  }

  /** Show the harm or the healing where it lands, and what it does to the piece. */
  private strike(id: string) {
    const mi = this.minis.get(id);
    if (!mi) return;
    const from = mi.incoming;
    mi.incoming = null;
    const d = mi.spec.hp - mi.shownHp;
    mi.shownHp = mi.spec.hp;
    this.plate(mi);
    if (mi.spec.hp <= 0 && !mi.dead) {
      mi.dead = true;
      mi.motion.topple(from);
    } else if (mi.spec.hp > 0 && mi.dead) {
      mi.dead = false;
      mi.motion.rise();
    } else if (d < 0) {
      mi.motion.knock(from, Math.min(1.5, 0.6 + -d / 10));
      this.play(mi, "Hit_A", true, true);
    }
    if (!mi.root.visible) return;
    if (d === 0) {
      // A miss: the piece sways out of the way
      if (from) {
        mi.motion.knock(from, 0.3);
        this.floater(mi, "miss", "miss");
      }
      return;
    }
    this.floater(mi, d < 0 ? "harm" : "heal", d < 0 ? `${d}` : `+${d}`);
    this.spark(mi.root.position, d < 0 ? 0xff5a30 : 0x8dff9a, 34, d > 0);
    this.flash.color.set(d < 0 ? 0xff6a3a : 0x90ffa0);
    this.flash.position.copy(mi.root.position).setY(2.2);
    this.flash.intensity = 60;
    this.sound(d < 0 ? "hit" : "heal");
    if (d < 0) this.shake = Math.min(1, 0.35 + Math.abs(d) / 14);
  }
  private floater(mi: Mini, kind: "harm" | "heal" | "miss", text: string) {
    const el = document.createElement("div");
    el.className = `mini-float ${kind}`;
    el.innerHTML = `<b>${text}</b>`;
    const o = new CSS2DObject(el);
    o.position.copy(mi.root.position).setY(2.4);
    this.scene.add(o);
    setTimeout(() => {
      this.scene.remove(o);
      el.remove();
    }, 1500);
  }
  /** Everyone still standing hops for joy. */
  cheer() {
    [...this.minis.values()]
      .filter((mi) => mi.spec.hero && !mi.dead)
      .forEach((mi, i) => {
        for (const n of [0, 1])
          setTimeout(
            () => !this.disposed && mi.motion.bounce(1.1),
            (i * 130 + n * 520 + 500) / this.speed,
          );
        this.play(mi, "Cheer", true, true);
      });
  }

  // ---------------------------------------------------------------- places to go, things to see

  setMarks(specs: MarkSpec[]) {
    const ids = new Set(specs.map((x) => x.id));
    for (const [id, mk] of this.marks)
      if (!ids.has(id)) {
        this.world.remove(mk.root);
        mk.labelEl.remove();
        this.marks.delete(id);
      }
    for (const spec of specs) {
      let mk = this.marks.get(spec.id);
      if (!mk) {
        const color = spec.kind === "way" ? 0x8fd0ff : 0xffd070;
        const root = new THREE.Group();
        root.position.copy(at(spec.at.x, spec.at.y));
        const glow = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: haloTexture(),
            color,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        glow.position.y = 0.9;
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(0.62, 0.62, 3.2, 20, 1, true).translate(0, 1.6, 0),
          new THREE.MeshBasicMaterial({
            map: riseTexture(),
            color,
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
          }),
        );
        shaft.visible = spec.kind === "way";
        const labelEl = document.createElement("div");
        labelEl.className = `mini-mark ${spec.kind}`;
        labelEl.textContent = spec.label;
        const label = new CSS2DObject(labelEl);
        label.position.set(0, spec.kind === "way" ? 2.4 : 1.7, 0);
        root.add(glow, shaft, label);
        this.world.add(root);
        this.marks.set(spec.id, (mk = { spec, root, glow, shaft, labelEl }));
      }
      mk.spec = spec;
      mk.labelEl.classList.toggle("done", spec.done);
    }
  }
  get markCells(): MarkSpec[] {
    return [...this.marks.values()].map((x) => x.spec);
  }

  private face(mi: Mini, to: THREE.Vector3) {
    const d = to.clone().sub(mi.root.position);
    if (d.lengthSq() < 0.01) return;
    mi.body.rotation.y = Math.atan2(d.x, d.z);
  }

  // ---------------------------------------------------------------- overlays

  setRings(turnId: string | null, selectedId: string | null, targetId: string | null = null) {
    // The piece whose turn it is gives a little hop: over here
    if (turnId && turnId !== this.ringFor.turn)
      this.minis.get(turnId)?.motion.after(() => {
        const mi = this.minis.get(turnId);
        if (mi && !mi.dead) mi.motion.bounce(0.55);
      });
    this.ringFor = { turn: turnId, sel: selectedId, target: targetId };
    for (const [id, mi] of this.minis) mi.labelEl.classList.toggle("target", id === targetId);
  }
  private ringFor: { turn: string | null; sel: string | null; target: string | null } = {
    turn: null,
    sel: null,
    target: null,
  };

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
    this.camGoal.dist = Math.max(this.above ? 20 : 14, Math.max(dv, dh) * 0.95);
    if (instant) {
      this.easeInsets(1);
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
  /** Has someone dragged or zoomed away from where the camera wants to be? */
  get strayed() {
    return this.userPan.lengthSq() > 1 || Math.abs(this.userZoom - 1) > 0.05;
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

  private tick = false;
  private loop() {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    // A phone in the hand has a battery: thirty frames a second is plenty
    if (this.above && (this.tick = !this.tick)) return;
    const dt = Math.min(0.06, this.clock.getDelta()) * this.speed;
    const t = this.clock.elapsedTime;
    this.punch = Math.max(0, this.punch - dt * 0.9);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    this.flash.intensity *= Math.pow(0.004, dt);
    if (this.theme.name === "storm") {
      // Two quick flickers, every so often
      const c = t % 11;
      this.lightning = c < 0.09 || (c > 0.2 && c < 0.42) ? 1 : this.lightning * Math.pow(0.02, dt);
    } else this.lightning = 0;
    this.applyGrade(1 - Math.pow(0.25, dt));
    if (this.waterTime) this.waterTime.value = t;
    if (this.gridMat)
      this.gridMat.opacity +=
        ((this.combat ? 0.24 : 0) - this.gridMat.opacity) * Math.min(1, dt * 3);
    // Camera glides toward its goal
    const k = 1 - Math.pow(0.02, dt);
    this.easeInsets(k);
    this.camNow.target.lerp(this.camGoal.target, k);
    this.camNow.dist += (this.camGoal.dist - this.camNow.dist) * k;
    const target = this.camNow.target.clone().add(this.userPan);
    const dist =
      this.camNow.dist * this.userZoom * (1 - 0.13 * Math.sin(this.punch * Math.PI) ** 2);
    this.cam.position.copy(target).addScaledVector(this.dir, dist);
    this.cam.lookAt(target);
    if (this.shake > 0) {
      this.cam.position.x += Math.sin(t * 71) * this.shake * 0.28;
      this.cam.position.z += Math.cos(t * 83) * this.shake * 0.28;
    }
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
    this.air.update(dt, t, target);
    this.mist.position.set(Math.sin(t * 0.16) * 0.7, 0, Math.cos(t * 0.12) * 0.6);
    this.bursts = this.bursts.filter((b) => {
      if (b.update(dt)) return true;
      this.scene.remove(b.points);
      b.dispose();
      return false;
    });
    this.bolts = this.bolts.filter((b) => {
      b.t += dt * 2.6;
      b.mesh.visible = b.t > 0;
      if (b.t < 1) {
        b.mesh.position.lerpVectors(b.from, b.to, Math.max(0, b.t));
        b.mesh.position.y += Math.sin(Math.max(0, b.t) * Math.PI) * 0.6;
        this.flash.position.copy(b.mesh.position);
        if (b.t > 0) this.flash.intensity = Math.max(this.flash.intensity, 26);
        return true;
      }
      b.hit();
      this.scene.remove(b.mesh);
      return false;
    });
    for (const [i, x] of this.shafts.entries())
      (x.mesh.material as THREE.MeshBasicMaterial).opacity =
        (0.1 + 0.05 * Math.sin(t * 0.5 + i * 1.9)) * this.now.key;
    let mi = 0;
    for (const mk of this.marks.values()) {
      const beat = 0.5 + 0.5 * Math.sin(t * 2.2 + mi++ * 1.3);
      mk.glow.scale.setScalar((mk.spec.kind === "way" ? 2.4 : 1.7) + beat * 0.5);
      mk.glow.material.opacity = mk.spec.done ? 0.12 : 0.4 + beat * 0.3;
      (mk.shaft.material as THREE.MeshBasicMaterial).opacity = 0.35 + beat * 0.25;
    }
    // Torches flicker
    this.lightPool.forEach((l, i) => {
      if (!l.visible) return;
      const base = (l.userData.base as number) ?? 30;
      l.intensity =
        base *
        this.now.flame *
        (0.86 + 0.1 * Math.sin(t * 9 + i * 1.7) + 0.06 * Math.sin(t * 23 + i));
    });
    for (const [i, tc] of this.torches.entries()) {
      tc.halo.material.opacity = 0.45 + 0.1 * Math.sin(t * 11 + i);
      if (tc.fire) {
        tc.flame.scale.set(
          1 + 0.09 * Math.sin(t * 8.3),
          1 + 0.17 * Math.sin(t * 10.7) + 0.08 * Math.sin(t * 23),
          1 + 0.09 * Math.sin(t * 7.1 + 2),
        );
        tc.flame.rotation.y = t * 0.8;
      }
    }
    // Miniatures
    for (const mi of this.minis.values()) {
      const mo = mi.motion;
      mo.update(dt);
      mi.root.position.set(mo.x, 0, mo.z);
      // Tipped over its own rim, a piece rides up on the edge of its base
      const tip = Math.hypot(mo.tiltX, mo.tiltZ);
      const wide = 0.86 * (mi.spec.scale ?? 1);
      mi.piece.position.y = mo.y + Math.sin(Math.min(1.5, tip)) * wide;
      mi.piece.quaternion.setFromAxisAngle(
        TIP.set(mo.tiltX, 0, -mo.tiltZ).normalize(),
        tip > 1e-4 ? tip : 0,
      );
      mi.piece.scale.set(1 / Math.sqrt(mo.squash), mo.squash, 1 / Math.sqrt(mo.squash));
      const head = mo.heading;
      if (head) this.face(mi, TMP3.set(head.x, 0, head.z));
      if (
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
        mi.current.getClip().name !== this.idleName(mi)
      ) {
        this.play(mi, this.idleName(mi));
      }
      mi.mixer.update(dt);
    }
    // The lantern rides with the heroes
    const heroes = [...this.minis.values()].filter((mi) => mi.spec.hero && !mi.dead);
    this.lantern.intensity = (this.outdoor ? 26 : 62) * this.now.flame;
    if (heroes.length) {
      const mid = new THREE.Vector3();
      for (const h of heroes) mid.add(h.root.position);
      mid.divideScalar(heroes.length).setY(6.2);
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
    place(this.targetRing, this.ringFor.target, 7);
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
    for (const b of this.bursts) b.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.domElement.remove();
  }
}

const WHITE = new THREE.Color(1, 1, 1);
const DIM = new THREE.Color(0.1, 0.12, 0.2);
const TMP = new THREE.Color();
const TMP3 = new THREE.Vector3();
const TIP = new THREE.Vector3();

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

/** Brightest at the foot, fading upward: a way on. */
let riseTex: THREE.Texture | null = null;
function riseTexture() {
  if (riseTex) return riseTex;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 64;
  const g = c.getContext("2d")!;
  const v = g.createLinearGradient(0, 64, 0, 0);
  v.addColorStop(0, "rgba(255,255,255,0.9)");
  v.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = v;
  g.fillRect(0, 0, 4, 64);
  return (riseTex = new THREE.CanvasTexture(c));
}

/** One small cluster of whatever a place is strewn with. */
function growthGeometry(kind: SceneTheme["growth"]) {
  const lean = (g: THREE.BufferGeometry, a: number, x: number, z: number) =>
    g.rotateZ(a).translate(x, 0, z);
  switch (kind) {
    case "ice":
    case "crystal":
      return mergeGeos([
        lean(new THREE.ConeGeometry(0.17, 1.15, 5).translate(0, 0.55, 0), 0.12, 0, 0),
        lean(new THREE.ConeGeometry(0.12, 0.75, 5).translate(0, 0.35, 0), -0.4, 0.2, 0.08),
        lean(new THREE.ConeGeometry(0.1, 0.55, 5).translate(0, 0.25, 0), 0.5, -0.2, 0.1),
      ]);
    case "fungus":
      return mergeGeos(
        [
          [0, 0, 1],
          [0.26, 0.1, 0.7],
          [-0.2, 0.2, 0.55],
        ].flatMap(([x, z, q]) => [
          new THREE.CylinderGeometry(0.04 * q!, 0.06 * q!, 0.36 * q!, 6).translate(
            x!,
            0.18 * q!,
            z!,
          ),
          new THREE.SphereGeometry(0.2 * q!, 9, 5, 0, 6.3, 0, 1.5).translate(x!, 0.33 * q!, z!),
        ]),
      );
    case "bones":
      return mergeGeos([
        new THREE.SphereGeometry(0.15, 8, 6).translate(0, 0.14, 0),
        new THREE.BoxGeometry(0.14, 0.09, 0.1).translate(0, 0.05, 0.11),
        new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5)
          .rotateZ(1.57)
          .rotateY(0.6)
          .translate(0.3, 0.04, 0.1),
        new THREE.CylinderGeometry(0.03, 0.03, 0.42, 5)
          .rotateZ(1.57)
          .rotateY(-0.8)
          .translate(0.26, 0.05, -0.12),
      ]);
    case "stones":
      return mergeGeos([
        new THREE.DodecahedronGeometry(0.2, 0).translate(0, 0.1, 0),
        new THREE.DodecahedronGeometry(0.13, 0).translate(0.28, 0.06, 0.12),
        lean(new THREE.ConeGeometry(0.13, 0.8, 6).translate(0, 0.4, 0), 0.06, -0.24, 0),
      ]);
    case "grass":
      return mergeGeos(
        [0, 1, 2, 3, 4, 5].map((i) =>
          lean(
            new THREE.ConeGeometry(0.035, 0.42, 3).translate(0, 0.2, 0),
            (i - 2.5) * 0.17,
            (i - 2.5) * 0.06,
            ((i * 7) % 5) * 0.05 - 0.1,
          ),
        ),
      );
  }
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

/** A pitched roof, one unit each way, ridge along x. */
function gableGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0, 1).lineTo(-0.5, 0);
  return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
    .translate(0, 0, -0.5)
    .rotateY(Math.PI / 2);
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
