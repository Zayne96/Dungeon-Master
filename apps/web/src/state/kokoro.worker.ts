/**
 * Kokoro on its own thread, so the board and the dice never stutter while it
 * thinks. The library comes from a CDN and the model from Hugging Face; the
 * browser keeps both after the first time.
 */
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
interface KokoroLibrary {
  KokoroTTS: { from_pretrained: (id: string, o: object) => Promise<KokoroModel> };
}

export type ToWorker =
  { t: "load" } | { t: "speak"; id: number; text: string; voice: string; speed: number };
export type FromWorker =
  | { t: "progress"; progress: number }
  | { t: "ready" }
  | { t: "failed"; error: string }
  | { t: "audio"; id: number; audio: Float32Array; rate: number }
  | { t: "error"; id: number; error: string };

const post = (m: FromWorker, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(m, transfer);

let loading: Promise<KokoroModel> | null = null;

async function hasGpu(): Promise<boolean> {
  const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  return Boolean(await gpu?.requestAdapter().catch(() => null));
}

function load(): Promise<KokoroModel> {
  loading ??= (async () => {
    let lib: KokoroLibrary | null = null;
    for (const url of SOURCES) {
      try {
        lib = (await import(/* @vite-ignore */ url)) as KokoroLibrary;
        break;
      } catch {
        /* try the next mirror */
      }
    }
    if (!lib) throw new Error("the voice library could not be reached");
    let shown = -1;
    const progress_callback = (p: { progress?: number; file?: string }) => {
      // Many small files load first; only the model itself is worth a progress bar
      if (typeof p.progress !== "number" || !/onnx/.test(p.file ?? "")) return;
      const progress = Math.round(p.progress);
      if (progress !== shown) post({ t: "progress", progress: (shown = progress) });
    };
    const open = (dtype: string, device: string) =>
      lib.KokoroTTS.from_pretrained(MODEL, { dtype, device, progress_callback });
    if (await hasGpu())
      try {
        return await open("fp32", "webgpu");
      } catch {
        /* this graphics card can't: use the processor */
      }
    return open("q8", "wasm");
  })();
  return loading;
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.t === "load") {
    try {
      await load();
      post({ t: "ready" });
    } catch (err) {
      loading = null;
      post({ t: "failed", error: (err as Error).message });
    }
    return;
  }
  try {
    const out = await (await load()).generate(m.text, { voice: m.voice, speed: m.speed });
    post({ t: "audio", id: m.id, audio: out.audio, rate: out.sampling_rate });
  } catch (err) {
    post({ t: "error", id: m.id, error: (err as Error).message });
  }
};
