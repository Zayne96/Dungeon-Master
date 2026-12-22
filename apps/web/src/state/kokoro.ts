import type { FromWorker, ToWorker } from "./kokoro.worker";

/**
 * Kokoro in the browser, as in Lux Reader: the same free, natural voice,
 * run on this device. Used when there is no game server to speak for the
 * table. It runs in a worker (see kokoro.worker.ts); the model downloads once
 * (about 90 MB, or 330 MB for the faster version on a graphics card), then
 * the browser keeps it.
 */
export const KOKORO_VOICES: Record<string, string> = {
  bm_george: "George (British, male)",
  bm_lewis: "Lewis (British, male)",
  bm_fable: "Fable (British, male)",
  bf_emma: "Emma (British, female)",
  bf_isabella: "Isabella (British, female)",
  am_michael: "Michael (American, male)",
  am_fenrir: "Fenrir (American, male)",
  am_adam: "Adam (American, male)",
  af_heart: "Heart (American, female)",
  af_bella: "Bella (American, female)",
  af_nicole: "Nicole (American, female, soft)",
};

export type KokoroStatus = {
  state: "idle" | "loading" | "ready" | "failed";
  progress: number;
  error?: string;
};
let status: KokoroStatus = { state: "idle", progress: 0 };
const listeners = new Set<(s: KokoroStatus) => void>();
const set = (s: KokoroStatus) => {
  status = s;
  listeners.forEach((l) => l(s));
};
export const kokoroStatus = {
  get: () => status,
  subscribe(fn: (s: KokoroStatus) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

let worker: Worker | null = null;
let loading: Promise<void> | null = null;
let seq = 0;
const waiting = new Map<
  number,
  { ok: (a: { audio: Float32Array; rate: number }) => void; fail: (e: Error) => void }
>();

export function loadKokoro(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    set({ state: "loading", progress: 0 });
    const fail = (error: string) => {
      set({ state: "failed", progress: 0, error });
      for (const w of waiting.values()) w.fail(new Error(error));
      waiting.clear();
      worker?.terminate();
      worker = null;
      loading = null;
      reject(new Error(error));
    };
    worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = (e) => fail(e.message || "the voice could not start");
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.t === "progress") set({ state: "loading", progress: m.progress });
      else if (m.t === "ready") {
        set({ state: "ready", progress: 100 });
        resolve();
      } else if (m.t === "failed") fail(m.error);
      else {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        if (m.t === "audio") w?.ok(m);
        else w?.fail(new Error(m.error));
      }
    };
    worker.postMessage({ t: "load" } satisfies ToWorker);
  });
  return loading;
}

/** A WAV blob URL for one passage, read by Kokoro on this device. */
export async function kokoroSpeak(text: string, voice: string, speed: number): Promise<string> {
  await loadKokoro();
  const id = ++seq;
  const a = await new Promise<{ audio: Float32Array; rate: number }>((ok, fail) => {
    waiting.set(id, { ok, fail });
    worker!.postMessage({
      t: "speak",
      id,
      text,
      voice: voice in KOKORO_VOICES ? voice : "bm_george",
      speed,
    } satisfies ToWorker);
  });
  return URL.createObjectURL(new Blob([wav(a.audio, a.rate)], { type: "audio/wav" }));
}

function wav(f: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + f.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => [...s].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  w(0, "RIFF");
  v.setUint32(4, 36 + f.length * 2, true);
  w(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, f.length * 2, true);
  for (let i = 0; i < f.length; i++)
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f[i]!)) * 32767, true);
  return buf;
}
