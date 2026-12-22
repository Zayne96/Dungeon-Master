/** Air, water and sparks for the 3D board: everything that moves by itself. */
import * as THREE from "three";
import type { Weather } from "./theme";

const canvasTexture = (size: number, draw: (g: CanvasRenderingContext2D, n: number) => void) => {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const once = <A>(make: () => A) => {
  let v: A | undefined;
  return () => (v ??= make());
};

export const softDot = once(() =>
  canvasTexture(64, (g, n) => {
    const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,0.55)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, n, n);
  }),
);

/** A billow of fog: overlapping soft blobs, so edges never look like circles. */
export const puff = once(() =>
  canvasTexture(256, (g, n) => {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const d = (i / 26) * n * 0.27;
      const x = n / 2 + Math.cos(a) * d;
      const y = n / 2 + Math.sin(a) * d;
      const s = n * (0.2 - (i / 26) * 0.07);
      const r = g.createRadialGradient(x, y, 0, x, y, s);
      r.addColorStop(0, "rgba(255,255,255,0.2)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, n, n);
    }
  }),
);

/** A slanting beam, bright at the top and gone by the floor. */
export const beam = once(() =>
  canvasTexture(128, (g, n) => {
    const v = g.createLinearGradient(0, 0, 0, n);
    v.addColorStop(0, "rgba(255,255,255,0.9)");
    v.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = v;
    g.fillRect(0, 0, n, n);
    g.globalCompositeOperation = "destination-in";
    const h = g.createLinearGradient(0, 0, n, 0);
    h.addColorStop(0, "rgba(0,0,0,0)");
    h.addColorStop(0.5, "rgba(0,0,0,1)");
    h.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = h;
    g.fillRect(0, 0, n, n);
  }),
);

/** Uneven ground for the dark beyond the walls. */
export const roughGround = once(() => {
  const t = canvasTexture(256, (g, n) => {
    g.fillStyle = "#777";
    g.fillRect(0, 0, n, n);
    let s = 7;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 420; i++) {
      const x = rnd() * n;
      const y = rnd() * n;
      const w = 6 + rnd() * 34;
      const l = Math.round(60 + rnd() * 120);
      g.fillStyle = `rgba(${l},${l},${l},0.16)`;
      // Drawn at every wrap so the tiles meet
      for (const dx of [-n, 0, n])
        for (const dy of [-n, 0, n]) {
          g.beginPath();
          g.ellipse(x + dx, y + dy, w, w * (0.4 + (i % 5) * 0.12), i, 0, 7);
          g.fill();
        }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
});

/** Water with moving ripples and threads of light, still lit by the torches. */
export function waterMaterial(
  color: number,
  shimmer: number,
  hot: boolean,
  /** Where the water lies, for a shoreline that ignores the squares. */
  shore?: { mask: THREE.Texture; width: number; height: number },
) {
  const time = { value: 0 };
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: hot ? 0.7 : 0.12,
    metalness: 0.1,
    transparent: true,
    opacity: hot ? 1 : 0.86,
  });
  if (shore) m.defines = { ...m.defines, SHORE: "" };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    if (shore) {
      s.uniforms.uMask = { value: shore.mask };
      s.uniforms.uSize = { value: new THREE.Vector2(shore.width, shore.height) };
    }
    s.uniforms.uShimmer = { value: new THREE.Color(shimmer) };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vW;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
         #else
           vW = (modelMatrix * vec4(position, 1.0)).xz;
         #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec2 vW;
         uniform float uTime;
         uniform vec3 uShimmer;
         #ifdef SHORE
           uniform sampler2D uMask;
           uniform vec2 uSize;
         #endif
         float ripple(vec2 p) {
           float n = 0.0;
           for (int i = 0; i < 3; i++) {
             float f = float(i);
             p += vec2(sin(p.y * 1.3 + uTime * 0.7 + f), cos(p.x * 1.1 - uTime * 0.55 + f * 2.0)) * 0.55;
             n += 1.0 / (0.12 + abs(sin(p.x * 1.2 + p.y * 0.9 + f * 1.7)));
           }
           return n / 3.0;
         }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         #ifdef SHORE
           vec2 wob = vec2(sin(vW.y * 1.7) + sin(vW.y * 4.1 + 1.0) * 0.4, sin(vW.x * 1.9 + 2.0) + sin(vW.x * 3.7) * 0.4) * 0.16;
           vec2 depth = texture2D(uMask, (vW + wob) / uSize).rg;
           float bank = smoothstep(0.56, 0.68, depth.r);
           diffuseColor.rgb *= mix(1.0, 0.4, smoothstep(0.25, 0.85, depth.g));
           diffuseColor.rgb += uShimmer * 0.22 * (1.0 - smoothstep(0.66, 0.84, depth.r + 0.04 * sin(uTime * 1.2 + vW.x)));
           diffuseColor.a *= bank;
         #endif`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
         normal = normalize(normal + 0.16 * vec3(sin(vW.x * 2.1 + uTime * 1.3) + sin(vW.y * 3.1 - uTime), cos(vW.y * 2.3 + uTime * 1.1), 0.0));`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         float rp = pow(clamp(ripple(vW * 0.75) / 7.0, 0.0, 1.0), 2.2);
         totalEmissiveRadiance += uShimmer * rp * ${hot ? "0.95" : "0.32"} * diffuseColor.rgb / max(0.05, max(diffuse.r, max(diffuse.g, diffuse.b)));`,
      );
  };
  return { material: m, time };
}

interface Drift {
  fall: number;
  sway: number;
  size: number;
  opacity: number;
  count: number;
  glow: boolean;
}
const AIR: Record<Weather, Drift> = {
  snow: { fall: -1.7, sway: 0.9, size: 0.17, opacity: 0.9, count: 420, glow: false },
  rain: { fall: -17, sway: 0.1, size: 0.1, opacity: 0.55, count: 420, glow: false },
  ember: { fall: 1.5, sway: 1.1, size: 0.14, opacity: 0.95, count: 200, glow: true },
  spore: { fall: 0.22, sway: 0.5, size: 0.15, opacity: 0.75, count: 170, glow: true },
  mote: { fall: 0.07, sway: 0.3, size: 0.085, opacity: 0.55, count: 220, glow: true },
  leaf: { fall: -0.7, sway: 1.7, size: 0.16, opacity: 0.8, count: 70, glow: false },
};
const BOX = { x: 40, y: 13, z: 40 };

/** Snow, rain, embers and motes, in a box of air that follows the view. */
export class Air {
  readonly points: THREE.Points;
  private kind: Weather = "mote";
  private pos: Float32Array;
  private seed: Float32Array;
  constructor(private share = 1) {
    const n = 420;
    this.pos = new Float32Array(n * 3);
    this.seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.pos[i * 3] = Math.random() * BOX.x;
      this.pos[i * 3 + 1] = Math.random() * BOX.y;
      this.pos[i * 3 + 2] = Math.random() * BOX.z;
      this.seed[i] = Math.random() * 6.28;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({ map: softDot(), transparent: true, depthWrite: false }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  set(kind: Weather, color: number) {
    this.kind = kind;
    const a = AIR[kind];
    const m = this.points.material as THREE.PointsMaterial;
    m.color.set(color);
    m.size = a.size;
    m.opacity = a.opacity;
    m.blending = a.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.needsUpdate = true;
    this.points.geometry.setDrawRange(0, Math.round(a.count * this.share));
  }
  update(dt: number, t: number, at: THREE.Vector3) {
    const a = AIR[this.kind];
    const out = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const n = this.points.geometry.drawRange.count;
    const wrap = (v: number, size: number) => ((v % size) + size) % size;
    for (let i = 0; i < n; i++) {
      const s = this.seed[i]!;
      this.pos[i * 3 + 1] = wrap(this.pos[i * 3 + 1]! + a.fall * dt * (0.7 + 0.1 * s), BOX.y);
      // The air belongs to the place, not the camera: it slides past as you look around
      const x = this.pos[i * 3]! + Math.sin(t * 0.6 + s) * a.sway;
      const z = this.pos[i * 3 + 2]! + Math.cos(t * 0.45 + s * 2) * a.sway;
      out.setXYZ(
        i,
        at.x + wrap(x - at.x, BOX.x) - BOX.x / 2,
        this.pos[i * 3 + 1]!,
        at.z + wrap(z - at.z, BOX.z) - BOX.z / 2,
      );
    }
    out.needsUpdate = true;
  }
}

/** A shower of sparks, gone in under a second. */
export class Burst {
  readonly points: THREE.Points;
  private vel: THREE.Vector3[] = [];
  private age = 0;
  constructor(
    at: THREE.Vector3,
    color: number,
    n = 34,
    private speed = 5,
    private rise = false,
  ) {
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * 6.28;
      const up = rise ? 0.6 + Math.random() : Math.random() * 1.1;
      const out = (rise ? 0.35 : 1) * (0.3 + Math.random() * 0.7);
      this.vel.push(new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        map: softDot(),
        color,
        size: rise ? 0.3 : 0.36,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }
  /** False once it has burnt out. */
  update(dt: number) {
    this.age += dt;
    const life = this.rise ? 1.3 : 0.75;
    const p = this.points.geometry.attributes.position as THREE.BufferAttribute;
    this.vel.forEach((v, i) => {
      if (!this.rise) v.y -= dt * 3.2;
      p.setXYZ(
        i,
        p.getX(i) + v.x * dt * this.speed,
        Math.max(0.1, p.getY(i) + v.y * dt * this.speed * 0.6),
        p.getZ(i) + v.z * dt * this.speed,
      );
    });
    p.needsUpdate = true;
    (this.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - this.age / life);
    return this.age < life;
  }
  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/**
 * Living ground: patches of colour that run on across the squares, so the
 * land reads as land and not as a chequerboard.
 */
export function terrainMaterial(patch: number, amount: number) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPatch = { value: new THREE.Color(patch) };
    s.uniforms.uAmount = { value: amount };
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vW;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vW = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
         #else
           vW = (modelMatrix * vec4(position, 1.0)).xz;
         #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec2 vW;
         uniform vec3 uPatch;
         uniform float uAmount;
         float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
         float vn(vec2 p) {
           vec2 i = floor(p), f = fract(p);
           f = f * f * (3.0 - 2.0 * f);
           return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
         }
         float fbm(vec2 p) { return vn(p) * 0.5 + vn(p * 2.3 + 7.0) * 0.3 + vn(p * 5.9 + 3.0) * 0.2; }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         float g0 = fbm(vW * 0.42);
         float g1 = fbm(vW * 2.6 + 11.0);
         float lum = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
         diffuseColor.rgb = mix(diffuseColor.rgb, uPatch * lum, smoothstep(0.44, 0.62, g0) * uAmount);
         diffuseColor.rgb *= 0.62 + 0.5 * g1 + 0.3 * (g0 - 0.5);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
         normal = normalize(normal + 0.9 * vec3(vn(vW * 4.0) - 0.5, 0.0, vn(vW * 4.0 + 40.0) - 0.5));`,
      );
  };
  return m;
}

/** A ragged-edged blot, for paths, banks and shores that ignore the squares. */
export const blot = once(() =>
  canvasTexture(256, (g, n) => {
    for (let i = 0; i < 70; i++) {
      const a = i * 2.399;
      const d = Math.sqrt(i / 70) * n * 0.33;
      const s = n * (0.1 + ((i * 37) % 11) / 160);
      const x = n / 2 + Math.cos(a) * d;
      const y = n / 2 + Math.sin(a) * d;
      const r = g.createRadialGradient(x, y, s * 0.35, x, y, s);
      r.addColorStop(0, "rgba(255,255,255,0.75)");
      r.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, n, n);
    }
  }),
);

/** A place you can step to: a small glowing footing, not a painted square. */
export const stepTile = once(() =>
  canvasTexture(128, (g, n) => {
    const c = n / 2;
    const r = g.createRadialGradient(c, c, 0, c, c, c);
    r.addColorStop(0, "rgba(255,255,255,0.95)");
    r.addColorStop(0.13, "rgba(255,255,255,0.9)");
    r.addColorStop(0.2, "rgba(255,255,255,0.3)");
    r.addColorStop(0.55, "rgba(255,255,255,0.14)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, n, n);
  }),
);

/** Roofing in rows of uneven shingles (or drifts of snow, by colour). */
export function shingleMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vR;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         #ifdef USE_INSTANCING
           vR = vec3(position.x * length(instanceMatrix[0].xyz), position.y * 7.0, position.z);
         #else
           vR = position;
         #endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vR;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         float row = floor(vR.y);
         float col = vR.x * 1.6 + mod(row, 2.0) * 0.5;
         float id = fract(sin(dot(vec2(row, floor(col)), vec2(12.99, 78.23))) * 43758.5);
         float lip = smoothstep(0.0, 0.22, fract(vR.y));
         float gap = smoothstep(0.0, 0.07, fract(col)) * smoothstep(1.0, 0.93, fract(col));
         diffuseColor.rgb *= (0.78 + 0.34 * id) * mix(0.55, 1.0, lip) * mix(0.72, 1.0, gap);`,
      );
  };
  return m;
}
