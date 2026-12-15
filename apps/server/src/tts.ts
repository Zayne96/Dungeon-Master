/**
 * The Dungeon Master's voice. A TTS provider turns narration into audio on
 * the server, so the API key never reaches a phone, and every line is cached
 * on disk: a replayed or rejoined scene costs nothing the second time.
 * Without a provider, devices fall back to their own browser voices.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface TtsProvider {
  name: string;
  /** Audio for one passage of narration; mood shapes the delivery. */
  synthesize(text: string, mood?: string): Promise<{ audio: Buffer; contentType: string }>;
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
  return {
    name: provider.name,
    async synthesize(text, mood) {
      await ready;
      const key = createHash("sha256")
        .update(`${provider.name}\n${mood ?? ""}\n${text}`)
        .digest("hex");
      const file = join(dir, `${key}.audio`);
      if (existsSync(file)) return { audio: await readFile(file), contentType: "audio/mpeg" };
      const out = await provider.synthesize(text, mood);
      await writeFile(file, out.audio);
      return out;
    },
  };
}

export function ttsFromEnv(): TtsProvider | null {
  const want =
    process.env.TTS_PROVIDER ?? (process.env.ELEVENLABS_API_KEY ? "elevenlabs" : "browser");
  if (want === "elevenlabs" && process.env.ELEVENLABS_API_KEY)
    return new ElevenLabsTts({
      apiKey: process.env.ELEVENLABS_API_KEY,
      ...(process.env.ELEVENLABS_VOICE_ID ? { voiceId: process.env.ELEVENLABS_VOICE_ID } : {}),
      ...(process.env.ELEVENLABS_MODEL ? { model: process.env.ELEVENLABS_MODEL } : {}),
    });
  return null;
}
