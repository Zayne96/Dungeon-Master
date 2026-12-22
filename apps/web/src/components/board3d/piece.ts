/**
 * How a playing piece moves: as if a hand were moving it. It hops from square
 * to square, leans into the jump, squashes and wobbles when it lands, lunges
 * at a foe, rocks when it is hit and topples when it falls. Pure numbers, so
 * the board only has to copy them onto the miniature.
 */
export interface Spot {
  x: number;
  z: number;
}
export type PieceSound = "tap" | "thud" | "topple";

/** Seconds for one hop at normal speed; a long walk trips along faster. */
export const hopTime = (left: number) => Math.max(0.17, 0.34 - left * 0.018);

export class PieceMotion {
  /** Where the foot of the piece is, height included. */
  x: number;
  z: number;
  y = 0;
  /** Lean, in radians: `tiltX` pitches toward +z, `tiltZ` toward +x. */
  tiltX = 0;
  tiltZ = 0;
  /** Height scale: under 1 squashed, over 1 stretched. */
  squash = 1;
  private vx = 0;
  private vz = 0;
  private vs = 0;
  private path: Spot[] = [];
  private hop: { from: Spot; to: Spot; t: number; time: number; high: number } | null = null;
  private lunge: { dx: number; dz: number; t: number; hit: () => void; done: boolean } | null =
    null;
  private fall: { y: number; v: number; wait: number } | null = null;
  private down: { angle: number; v: number; ux: number; uz: number } | null = null;
  private then: (() => void)[] = [];

  constructor(
    at: Spot,
    private hear: (s: PieceSound) => void = () => {},
  ) {
    this.x = at.x;
    this.z = at.z;
  }

  get moving() {
    return Boolean(this.hop || this.path.length || this.lunge || this.fall);
  }
  /** Where it is headed on this hop, to turn to face it. */
  get heading(): Spot | null {
    return this.hop ? this.hop.to : null;
  }

  walk(path: Spot[]) {
    this.path = path.slice();
  }
  /** Put it somewhere with no fuss. */
  place(at: Spot) {
    this.path = [];
    this.hop = null;
    this.x = at.x;
    this.z = at.z;
    this.y = 0;
  }
  /** Do this once it has stopped walking. */
  after(fn: () => void) {
    if (this.moving) this.then.push(fn);
    else fn();
  }
  /** Set down from above, as if placed by the Dungeon Master. */
  drop(wait = 0, height = 7) {
    this.fall = { y: height, v: 0, wait };
    this.y = height;
  }
  /** A hop on the spot: your turn, or a cheer. */
  bounce(high = 0.7) {
    if (this.moving || this.down) return;
    const at = { x: this.x, z: this.z };
    this.hop = { from: at, to: at, t: 0, time: 0.36, high };
  }
  /** Rock back, leap at the target, and be back in place. */
  strike(to: Spot, hit: () => void) {
    const d = Math.hypot(to.x - this.x, to.z - this.z) || 1;
    // Far enough to knock rims with the other piece, not to stand on it
    const reach = Math.max(0.3, Math.min(1.3, d - 1.1));
    this.lunge = {
      dx: ((to.x - this.x) / d) * reach,
      dz: ((to.z - this.z) / d) * reach,
      t: 0,
      hit,
      done: false,
    };
  }
  /** Knocked, from somewhere. */
  knock(from: Spot | null, force = 1) {
    const dx = from ? this.x - from.x : 0.4;
    const dz = from ? this.z - from.z : 1;
    const d = Math.hypot(dx, dz) || 1;
    this.vz += (dx / d) * 9 * force;
    this.vx += (dz / d) * 9 * force;
    this.vs -= 3 * force;
  }
  topple(from: Spot | null, already = false) {
    const dx = from ? this.x - from.x : 0.7;
    const dz = from ? this.z - from.z : 0.7;
    const d = Math.hypot(dx, dz) || 1;
    this.path = [];
    this.down = { angle: already ? LYING : 0.12, v: already ? 0 : 1.2, ux: dx / d, uz: dz / d };
  }
  rise() {
    if (!this.down) return;
    const { angle, ux, uz } = this.down;
    this.down = null;
    this.tiltX = uz * angle * 0.6;
    this.tiltZ = ux * angle * 0.6;
    this.bounce(0.9);
  }

  update(dt: number) {
    // Small steps keep the springs steady on a slow phone or at high speed
    for (let left = Math.min(dt, 4); left > 0; left -= 1 / 90) this.step(Math.min(left, 1 / 90));
  }

  private step(dt: number) {
    if (this.fall) {
      const f = this.fall;
      if ((f.wait -= dt) > 0) return;
      f.v += 46 * dt;
      f.y -= f.v * dt;
      this.squash = 1.08;
      if (f.y <= 0) {
        this.fall = null;
        this.y = 0;
        this.land(1.5, 0.35, 0.8);
        this.hear("thud");
        this.settle();
      } else this.y = f.y;
      return;
    }
    if (this.down) {
      const d = this.down;
      d.v += 11 * Math.sin(Math.max(0.15, d.angle)) * dt;
      d.angle += d.v * dt;
      if (d.angle >= LYING) {
        d.angle = LYING;
        if (d.v > 1.1) this.hear("topple");
        d.v = d.v > 1.1 ? -d.v * 0.32 : 0;
      }
      this.tiltX = d.uz * d.angle;
      this.tiltZ = d.ux * d.angle;
      this.y = 0;
      this.squash = 1;
      return;
    }
    if (!this.hop && this.path.length) {
      const to = this.path.shift()!;
      this.hop = {
        from: { x: this.x, z: this.z },
        to,
        t: 0,
        time: hopTime(this.path.length),
        high: 0.78,
      };
    }
    let leanX = 0;
    let leanZ = 0;
    if (this.hop) {
      const h = this.hop;
      h.t = Math.min(1, h.t + dt / h.time);
      const e = h.t < 0.5 ? 2 * h.t * h.t : 1 - (2 - 2 * h.t) ** 2 / 2;
      const go = h.t * 0.6 + e * 0.4;
      this.x = h.from.x + (h.to.x - h.from.x) * go;
      this.z = h.from.z + (h.to.z - h.from.z) * go;
      this.y = 4 * h.high * h.t * (1 - h.t);
      const dx = h.to.x - h.from.x;
      const dz = h.to.z - h.from.z;
      const d = Math.hypot(dx, dz);
      if (d > 0) {
        // Leans into the leap, and back to meet the landing
        const lean = 0.3 * Math.cos(h.t * Math.PI);
        leanX = (dz / d) * lean;
        leanZ = (dx / d) * lean;
      }
      if (h.t >= 1) {
        this.x = h.to.x;
        this.z = h.to.z;
        this.y = 0;
        this.hop = null;
        const last = !this.path.length;
        this.land(last ? 1 : 0.5, d ? dx / d : 0.3, d ? dz / d : 0.2);
        this.hear("tap");
        if (last) this.settle();
      }
    } else if (this.lunge) {
      const l = this.lunge;
      l.t += dt / 0.62;
      const t = Math.min(1, l.t);
      // Wind up, crash forward, slide home
      const out =
        t < 0.34
          ? -0.22 * Math.sin((t / 0.34) * (Math.PI / 2))
          : t < 0.5
            ? -0.22 + 1.22 * ((t - 0.34) / 0.16)
            : 1 - ease((t - 0.5) / 0.5);
      const was = this.gone;
      this.x += l.dx * (out - was);
      this.z += l.dz * (out - was);
      this.gone = out;
      this.y = t > 0.34 && t < 0.5 ? 0.35 * Math.sin(((t - 0.34) / 0.16) * Math.PI) : 0;
      const len = Math.hypot(l.dx, l.dz) || 1;
      const lean = t < 0.34 ? -0.3 * (t / 0.34) : t < 0.5 ? 0.45 : 0.45 * (1 - (t - 0.5) * 2);
      leanX = (l.dz / len) * lean;
      leanZ = (l.dx / len) * lean;
      if (!l.done && t >= 0.5) {
        l.done = true;
        l.hit();
      }
      if (t >= 1) {
        this.lunge = null;
        this.gone = 0;
        this.land(0.5, -l.dx / len, -l.dz / len);
        this.hear("tap");
        this.settle();
      }
    }
    // The wobble: a weighted base on a spring, always coming back upright
    const K = 170;
    const C = 6.5;
    this.vx += (-(this.tiltX - leanX) * K - this.vx * C) * dt;
    this.vz += (-(this.tiltZ - leanZ) * K - this.vz * C) * dt;
    this.tiltX += this.vx * dt;
    this.tiltZ += this.vz * dt;
    this.vs += (-(this.squash - 1) * 420 - this.vs * 15) * dt;
    this.squash = Math.max(0.6, Math.min(1.3, this.squash + this.vs * dt));
  }
  private gone = 0;

  private land(force: number, dx: number, dz: number) {
    this.vs -= 4.2 * force;
    this.vx += dz * 2.6 * force;
    this.vz += dx * 2.6 * force;
  }
  private settle() {
    const todo = this.then;
    this.then = [];
    for (const f of todo) f();
  }
}
const LYING = 1.42;
const ease = (t: number) => t * t * (3 - 2 * t);
