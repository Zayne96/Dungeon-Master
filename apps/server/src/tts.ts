/**
 * The Dungeon Master's voice. A TTS provider turns narration into audio on
 * the server, so phones and the TV need no model of their own, and every
 * line is cached on disk: a replayed or rejoined scene is instant the second
 * time. Without a provider, devices fall back to their own voices.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface TtsProvider {
  name: string;
  /** Audio for one passage of narration; mood shapes the delivery; voice picks a speaker. */
  synthesize(
    text: string,
    mood?: string,
    voice?: string,
  ): Promise<{ audio: Buffer; contentType: string }>;
  /** Start loading ahead of the first line, where loading is slow. */
  warm?(): void;
}

/** The natural, free voices of the Kokoro model, as offered in the app. */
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

/** Kokoro's pace for each mood: unhurried for dread, brisk for battle. */
const KOKORO_SPEED: Record<string, number> = {
  calm: 0.95,
  tense: 1.0,
  eerie: 0.88,
  triumphant: 1.0,
  sombre: 0.88,
  playful: 1.05,
  combat: 1.08,
};

interface KokoroLike {
  generate(
    text: string,
    opts: { voice: string; speed: number },
  ): Promise<{ audio: Float32Array; sampling_rate: number }>;
}

/** 16-bit mono WAV from float samples. */
export function encodeWav(samples: Float32Array, rate: number): Buffer {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++)
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767), 44 + i * 2);
  return buf;
}

/** Splits narration into pieces the model reads well: whole sentences, a few hundred characters each. */
export function chunkText(text: string, max = 300): string[] {
  const sentences = text.match(/[^.!?\u2026]+(?:[.!?\u2026]+["\u201d\u2019')]*|$)\s*/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && (cur + s).length > max) {
      out.push(cur.trim());
      cur = "";
    }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * Kokoro: an open, natural-sounding voice model (the one Lux Reader uses),
 * run on the server's own processor. Free, private, no key. The model
 * (about 90 MB) downloads from Hugging Face the first time and is cached.
 */
export class KokoroTts implements TtsProvider {
  name = "kokoro";
  private model: Promise<KokoroLike> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(
    private opts: {
      voice?: string;
      dtype?: "fp32" | "fp16" | "q8" | "q4";
      /** Swappable for tests. */
      load?: () => Promise<KokoroLike>;
    } = {},
  ) {}
  private load(): Promise<KokoroLike> {
    this.model ??= (
      this.opts.load ??
      (async () => {
        const { KokoroTTS } = await import("kokoro-js");
        console.log("Loading the Kokoro voice (the first time downloads about 90 MB)…");
        const m = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
          dtype: this.opts.dtype ?? "q8",
          device: "cpu",
        });
        console.log("Kokoro voice ready.");
        return m as unknown as KokoroLike;
      })
    )().catch((err: unknown) => {
      this.model = null; // try again on the next line
      throw err;
    });
    return this.model;
  }
  warm() {
    this.load().catch((err: unknown) =>
      console.warn(`Kokoro voice could not load yet: ${(err as Error).message}`),
    );
  }
  synthesize(text: string, mood?: string, voice?: string) {
    // One line at a time: the model runs on the processor, and lines play in order anyway.
    const job = this.queue.then(async () => {
      const tts = await this.load();
      const speaker = voice && voice in KOKORO_VOICES ? voice : (this.opts.voice ?? "bm_george");
      const speed = KOKORO_SPEED[mood ?? "calm"] ?? 0.95;
      const parts: Float32Array[] = [];
      let rate = 24000;
      for (const chunk of chunkText(text)) {
        const a = await tts.generate(chunk, { voice: speaker, speed });
        rate = a.sampling_rate;
        parts.push(a.audio, new Float32Array(Math.round(rate * 0.25)));
      }
      const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) {
        all.set(p, at);
        at += p.length;
      }
      return { audio: encodeWav(all, rate), contentType: "audio/wav" };
    });
    this.queue = job.catch(() => {});
    return job;
  }
}

/** How each mood leans the voice: steadier for calm, looser and brighter for battle. */
const MOOD_SETTINGS: Record<string, { stability: number; style: number; speed: number }> = {
  calm: { stability: 0.55, style: 0.25, speed: 0.95 },
  tense: { stability: 0.4, style: 0.45, speed: 1.0 },
  eerie: { stability: 0.6, style: 0.4, speed: 0.9 },
  triumphant: { stability: 0.35, style: 0.6, speed: 1.0 },
  sombre: { stability: 0.65, style: 0.3, speed: 0.9 },
  playful: { stability: 0.35, style: 0.55, speed: 1.05 },
  combat: { stability: 0.3, style: 0.6, speed: 1.08 },
};

/** An optional paid alternative (TTS_PROVIDER=elevenlabs). */
export class ElevenLabsTts implements TtsProvider {
  name = "elevenlabs";
  constructor(
    private opts: {
      apiKey: string;
      /** A deep British storyteller by default; any voice id from the account works. */
      voiceId?: string;
      model?: string;
      fetch?: typeof fetch;
    },
  ) {}
  async synthesize(text: string, mood?: string) {
    const m = MOOD_SETTINGS[mood ?? "calm"] ?? MOOD_SETTINGS.calm!;
    const voice = this.opts.voiceId ?? "JBFqnCBsd6RMkjVDRZzb";
    const res = await (this.opts.fetch ?? fetch)(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": this.opts.apiKey,
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: this.opts.model ?? "eleven_multilingual_v2",
          voice_settings: {
            stability: m.stability,
            similarity_boost: 0.75,
            style: m.style,
            speed: m.speed,
            use_speaker_boost: true,
          },
        }),
      },
    );
    if (!res.ok)
      throw new Error(`Voice service said ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return { audio: Buffer.from(await res.arrayBuffer()), contentType: "audio/mpeg" };
  }
}

/** Wraps a provider with an on-disk cache keyed by provider, mood and text. */
export function cachedTts(provider: TtsProvider, dir: string): TtsProvider {
  const ready = mkdir(dir, { recursive: true });
  const cached: TtsProvider = {
    name: provider.name,
    async synthesize(text, mood, voice) {
      await ready;
      const key = createHash("sha256")
        .update(`${provider.name}\n${voice ?? ""}\n${mood ?? ""}\n${text}`)
        .digest("hex");
      const file = join(dir, `${key}.audio`);
      const typeFile = join(dir, `${key}.type`);
      if (existsSync(file)) {
        const contentType = existsSync(typeFile)
          ? (await readFile(typeFile, "utf8")).trim()
          : "audio/mpeg";
        return { audio: await readFile(file), contentType };
      }
      const out = await provider.synthesize(text, mood, voice);
      await writeFile(typeFile, out.contentType);
      await writeFile(file, out.audio);
      return out;
    },
  };
  if (provider.warm) cached.warm = () => provider.warm!();
  return cached;
}

/**
 * The server's storyteller voice. Kokoro by default (free, runs here);
 * ElevenLabs if chosen with a key; "browser" or "off" leaves it to each device.
 */
export function ttsFromEnv(): TtsProvider | null {
  const want = (process.env.TTS_PROVIDER ?? "kokoro").toLowerCase();
  if (want === "elevenlabs" && process.env.ELEVENLABS_API_KEY)
    return new ElevenLabsTts({
      apiKey: process.env.ELEVENLABS_API_KEY,
      ...(process.env.ELEVENLABS_VOICE_ID ? { voiceId: process.env.ELEVENLABS_VOICE_ID } : {}),
      ...(process.env.ELEVENLABS_MODEL ? { model: process.env.ELEVENLABS_MODEL } : {}),
    });
  if (want === "browser" || want === "off" || want === "none") return null;
  const dtype = process.env.KOKORO_DTYPE;
  return new KokoroTts({
    ...(process.env.KOKORO_VOICE ? { voice: process.env.KOKORO_VOICE } : {}),
    ...(dtype === "fp32" || dtype === "fp16" || dtype === "q8" || dtype === "q4" ? { dtype } : {}),
  });
}
