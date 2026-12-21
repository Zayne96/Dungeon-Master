/**
 * Scene ambience, synthesised in the browser: no recordings to license or
 * download. Each scene's soundscape is built from filtered noise and simple
 * oscillators, and scenes crossfade into one another.
 */
import { useEffect } from "react";

export type Ambience = "tavern" | "dungeon" | "forest" | "storm" | "town" | "battle" | "silence";

interface Layer {
  stop(fade: number): void;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let current: { kind: string; layer: Layer } | null = null;
let wanted: string | null = null;
let volume = 0.5;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  // Browsers start audio only after a tap or key press.
  const resume = () => void ctx?.resume();
  window.addEventListener("pointerdown", resume, { passive: true });
  window.addEventListener("keydown", resume);
  return ctx;
}

const noiseCache = new Map<string, AudioBuffer>();
function noise(ac: AudioContext, colour: "white" | "pink" | "brown"): AudioBuffer {
  const hit = noiseCache.get(colour);
  if (hit) return hit;
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (colour === "white") d[i] = w;
    else if (colour === "pink") {
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    } else {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  }
  noiseCache.set(colour, buf);
  return buf;
}

/** A looping noise bed through a filter, at a level. */
function bed(
  ac: AudioContext,
  out: AudioNode,
  colour: "white" | "pink" | "brown",
  filter: BiquadFilterType,
  freq: number,
  level: number,
  q = 0.7,
) {
  const src = ac.createBufferSource();
  src.buffer = noise(ac, colour);
  src.loop = true;
  src.loopStart = Math.random();
  const f = ac.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  g.gain.value = level;
  src.connect(f).connect(g).connect(out);
  src.start();
  return { src, filter: f, gain: g };
}

/** Slowly wanders a parameter, for wind gusts and swells. */
function wander(ac: AudioContext, param: AudioParam, base: number, depth: number, rate: number) {
  const lfo = ac.createOscillator();
  lfo.frequency.value = rate;
  const amt = ac.createGain();
  amt.gain.value = depth;
  param.value = base;
  lfo.connect(amt).connect(param);
  lfo.start();
  return lfo;
}

/** A short pitched blip: water drips, bird calls, bells, clinks. */
function ping(
  ac: AudioContext,
  out: AudioNode,
  from: number,
  to: number,
  dur: number,
  level: number,
  type: OscillatorType = "sine",
) {
  const t = ac.currentTime;
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A burst of filtered noise: thunder, drums, crackles. */
function burst(ac: AudioContext, out: AudioNode, freq: number, dur: number, level: number) {
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noise(ac, "brown");
  const f = ac.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = freq;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.3, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 2);
  src.stop(t + dur + 0.1);
}

/** Calls `fn` at random intervals between `min` and `max` seconds. */
function every(min: number, max: number, fn: () => void) {
  let timer = 0;
  const tick = () => {
    fn();
    timer = window.setTimeout(tick, (min + Math.random() * (max - min)) * 1000);
  };
  timer = window.setTimeout(tick, Math.random() * max * 1000);
  return () => clearTimeout(timer);
}

function build(ac: AudioContext, kind: string): Layer | null {
  const out = ac.createGain();
  out.gain.value = 0;
  out.connect(master!);
  const stops: (() => void)[] = [];
  const sources: { stop(): void }[] = [];
  const keep = (n: { src: AudioBufferSourceNode }) => sources.push(n.src);

  switch (kind) {
    case "storm": {
      const rain = bed(ac, out, "white", "highpass", 1400, 0.16);
      keep(rain);
      sources.push(wander(ac, rain.gain.gain, 0.16, 0.05, 0.13));
      keep(bed(ac, out, "brown", "lowpass", 180, 0.5));
      stops.push(every(9, 22, () => burst(ac, out, 220, 4 + Math.random() * 3, 0.9)));
      break;
    }
    case "dungeon": {
      keep(bed(ac, out, "brown", "lowpass", 140, 0.45));
      const air = bed(ac, out, "pink", "bandpass", 500, 0.05, 0.6);
      keep(air);
      sources.push(wander(ac, air.filter.frequency, 500, 200, 0.05));
      stops.push(
        every(1.5, 5, () => {
          const f = 900 + Math.random() * 1200;
          ping(ac, out, f, f * 0.55, 0.18, 0.12);
        }),
      );
      break;
    }
    case "forest": {
      const wind = bed(ac, out, "pink", "bandpass", 700, 0.12, 0.5);
      keep(wind);
      sources.push(wander(ac, wind.filter.frequency, 700, 350, 0.07));
      sources.push(wander(ac, wind.gain.gain, 0.12, 0.06, 0.11));
      stops.push(
        every(2, 7, () => {
          const f = 2200 + Math.random() * 1800;
          const n = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++)
            setTimeout(() => ping(ac, out, f, f * 1.25, 0.09, 0.05), i * 140);
        }),
      );
      break;
    }
    case "tavern": {
      const murmur = bed(ac, out, "pink", "bandpass", 420, 0.16, 1.2);
      keep(murmur);
      sources.push(wander(ac, murmur.gain.gain, 0.16, 0.05, 0.3));
      stops.push(every(0.15, 0.9, () => burst(ac, out, 2500, 0.04, 0.05))); // the fire
      stops.push(
        every(4, 11, () => ping(ac, out, 2600 + Math.random() * 800, 2500, 0.35, 0.05, "triangle")),
      );
      break;
    }
    case "town": {
      const street = bed(ac, out, "pink", "bandpass", 380, 0.09, 0.9);
      keep(street);
      sources.push(wander(ac, street.gain.gain, 0.09, 0.03, 0.2));
      keep(bed(ac, out, "brown", "lowpass", 250, 0.15));
      stops.push(
        every(18, 40, () =>
          [0, 1.1, 2.2].forEach((d) =>
            setTimeout(() => ping(ac, out, 392, 388, 2.6, 0.06, "triangle"), d * 1000),
          ),
        ),
      );
      break;
    }
    case "battle": {
      // A low drone under war drums.
      for (const f of [55, 55.6]) {
        const o = ac.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = f;
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 260;
        const g = ac.createGain();
        g.gain.value = 0.05;
        o.connect(lp).connect(g).connect(out);
        o.start();
        sources.push(o);
      }
      let step = 0;
      const pattern = [1, 0, 0.6, 0, 1, 0.5, 0.6, 0];
      const timer = window.setInterval(() => {
        const hit = pattern[step++ % pattern.length]!;
        if (hit) ping(ac, out, 110, 42, 0.45, 0.5 * hit);
      }, 300);
      stops.push(() => clearInterval(timer));
      break;
    }
    default:
      out.disconnect();
      return null;
  }

  out.gain.linearRampToValueAtTime(1, ac.currentTime + 2.5);
  return {
    stop(fade) {
      stops.forEach((s) => s());
      const t = ac.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setValueAtTime(out.gain.value, t);
      out.gain.linearRampToValueAtTime(0, t + fade);
      setTimeout(
        () => {
          sources.forEach((s) => {
            try {
              s.stop();
            } catch {
              /* already stopped */
            }
          });
          out.disconnect();
        },
        fade * 1000 + 100,
      );
    },
  };
}

function apply() {
  const kind = wanted;
  if (current?.kind === kind) return;
  current?.layer.stop(2.5);
  current = null;
  if (!kind || kind === "silence") return;
  const ac = audio();
  if (!ac) return;
  const layer = build(ac, kind);
  if (layer) current = { kind, layer };
}

export const ambience = {
  set(kind: string | null) {
    wanted = kind;
    apply();
  },
  volume(v: number) {
    volume = v;
    if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.2);
  },
};

/** Plays the scene's ambience while mounted and enabled. */
export function useAmbience(kind: string | undefined, enabled: boolean, level: number) {
  useEffect(() => {
    ambience.volume(level);
  }, [level]);
  useEffect(() => {
    ambience.set(enabled ? (kind ?? null) : null);
  }, [kind, enabled]);
  useEffect(() => () => ambience.set(null), []);
}
