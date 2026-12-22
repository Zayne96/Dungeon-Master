/** The knock of wood on a table, made in the browser like the rest of the ambience. */
let ctx: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

function audio() {
  if (ctx) return ctx;
  if (typeof AudioContext === "undefined") return null;
  ctx = new AudioContext();
  const wake = () => void ctx?.resume();
  window.addEventListener("pointerdown", wake, { passive: true });
  window.addEventListener("keydown", wake);
  hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = hiss.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

function tone(freq: number, to: number, time: number, vol: number, type: OscillatorType = "sine") {
  const ac = ctx!;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  o.connect(g).connect(ac.destination);
  o.start(t);
  o.stop(t + time);
}
function noise(freq: number, time: number, vol: number, q = 1) {
  const ac = ctx!;
  const s = ac.createBufferSource();
  s.buffer = hiss;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ac.createGain();
  const t = ac.currentTime;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + time);
  s.connect(f).connect(g).connect(ac.destination);
  s.start(t, Math.random() * 0.5, time);
}

export type BoardSound = "tap" | "thud" | "topple" | "hit" | "heal" | "cast";

export function playSound(name: BoardSound, volume: number) {
  const ac = audio();
  if (!ac || ac.state !== "running" || volume <= 0) return;
  const v = Math.min(1, volume);
  const off = 0.9 + Math.random() * 0.2;
  switch (name) {
    case "tap":
      tone(420 * off, 190, 0.07, 0.22 * v, "triangle");
      noise(2400 * off, 0.03, 0.16 * v);
      break;
    case "thud":
      tone(190 * off, 60, 0.17, 0.5 * v);
      noise(900, 0.06, 0.25 * v);
      break;
    case "topple":
      tone(300 * off, 90, 0.12, 0.35 * v, "triangle");
      noise(1500, 0.08, 0.28 * v);
      break;
    case "hit":
      tone(150 * off, 45, 0.22, 0.6 * v);
      noise(700, 0.14, 0.5 * v, 0.6);
      noise(4200, 0.05, 0.2 * v);
      break;
    case "heal":
      [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f * 1.01, 0.5, 0.1 * v), i * 80));
      break;
    case "cast":
      noise(1100, 0.35, 0.2 * v, 3);
      tone(300, 900, 0.3, 0.08 * v);
  }
}
