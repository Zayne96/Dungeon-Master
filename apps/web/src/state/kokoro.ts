/**
 * Kokoro in the browser, as in Lux Reader: the same free, natural voice,
 * run on this device. Used when there is no game server to speak for the
 * table. The library loads from a CDN and the model (about 90 MB) downloads
 * once, then the browser keeps it.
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

const MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const SOURCES = [
  "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js",
  "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm",
];

interface KokoroModel {
  generate(
    text: string,
    o: { voice: string; speed: number },
  ): Promise<{ audio: Float32Array; sampling_rate: number }>;
}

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

let loading: Promise<KokoroModel> | null = null;

export function loadKokoro(): Promise<KokoroModel> {
  loading ??= (async () => {
    set({ state: "loading", progress: 0 });
    let mod: {
      KokoroTTS: { from_pretrained: (id: string, o: object) => Promise<KokoroModel> };
    } | null = null;
    for (const url of SOURCES) {
      try {
        mod = await import(/* @vite-ignore */ url);
        break;
      } catch {
        /* try the next mirror */
      }
    }
    if (!mod) throw new Error("Could not load the voice library.");
    const progress_callback = (p: { progress?: number }) => {
      if (typeof p.progress === "number")
        set({ state: "loading", progress: Math.round(p.progress) });
    };
    const gpu = "gpu" in navigator && !/iPhone|iPad|Android/i.test(navigator.userAgent);
    let model: KokoroModel;
    try {
      model = await mod.KokoroTTS.from_pretrained(MODEL, {
        dtype: gpu ? "fp32" : "q8",
        device: gpu ? "webgpu" : "wasm",
        progress_callback,
      });
    } catch {
      model = await mod.KokoroTTS.from_pretrained(MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback,
      });
    }
    set({ state: "ready", progress: 100 });
    return model;
  })().catch((e: unknown) => {
    loading = null;
    set({ state: "failed", progress: 0, error: (e as Error).message });
    throw e;
  });
  return loading;
}

/** A WAV blob URL for one passage, read by Kokoro on this device. */
export async function kokoroSpeak(text: string, voice: string, speed: number): Promise<string> {
  const model = await loadKokoro();
  const a = await model.generate(text, {
    voice: voice in KOKORO_VOICES ? voice : "bm_george",
    speed,
  });
  return URL.createObjectURL(new Blob([wav(a.audio, a.sampling_rate)], { type: "audio/wav" }));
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
