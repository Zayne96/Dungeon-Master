import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { MockDm } from "@dnd/dm";
import { createGameServer } from "../src/app.js";
import { ElevenLabsTts, cachedTts, type TtsProvider } from "../src/tts.js";

describe("narration voice", () => {
  it("caches each line and serves it as audio", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dnd-tts-"));
    let calls = 0;
    const fake: TtsProvider = {
      name: "fake",
      async synthesize(text) {
        calls++;
        return { audio: Buffer.from(`voice:${text}`), contentType: "audio/mpeg" };
      },
    };
    const { server } = createGameServer({
      dataDir: dir,
      provider: new MockDm(),
      tts: cachedTts(fake, join(dir, "tts")),
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const say = () =>
      fetch(`${base}/api/tts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "The door creaks.", mood: "eerie" }),
      });
    const first = await say();
    expect(first.headers.get("content-type")).toBe("audio/mpeg");
    expect(await first.text()).toBe("voice:The door creaks.");
    await (await say()).text();
    expect(calls).toBe(1);
    expect(((await (await fetch(`${base}/api/health`)).json()) as { tts: string }).tts).toBe(
      "fake",
    );
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("asks ElevenLabs with the key, voice and mood", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const tts = new ElevenLabsTts({
      apiKey: "k",
      voiceId: "v1",
      fetch: (async (url: string, init: RequestInit) => {
        seen = { url, init };
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }) as unknown as typeof fetch,
    });
    const out = await tts.synthesize("Charge!", "combat");
    expect(out.audio.length).toBe(3);
    expect(seen!.url).toContain("/v1/text-to-speech/v1");
    expect((seen!.init.headers as Record<string, string>)["xi-api-key"]).toBe("k");
    expect(JSON.parse(String(seen!.init.body)).voice_settings.speed).toBeGreaterThan(1);
  });
});

describe("Kokoro voice", () => {
  it("reads long narration in sentence chunks into one WAV, in the chosen voice and pace", async () => {
    const { KokoroTts, chunkText } = await import("../src/tts.js");
    const calls: { text: string; voice: string; speed: number }[] = [];
    const tts = new KokoroTts({
      load: async () => ({
        async generate(text: string, o: { voice: string; speed: number }) {
          calls.push({ text, ...o });
          return { audio: new Float32Array(100).fill(0.5), sampling_rate: 24000 };
        },
      }),
    });
    const long = "The rain will not stop. ".repeat(30);
    expect(chunkText(long).every((c) => c.length <= 300)).toBe(true);
    const out = await tts.synthesize(long, "eerie", "bf_emma");
    expect(out.contentType).toBe("audio/wav");
    expect(out.audio.toString("ascii", 0, 4)).toBe("RIFF");
    expect(out.audio.readUInt32LE(24)).toBe(24000);
    expect(calls.length).toBe(chunkText(long).length);
    expect(calls[0]).toMatchObject({ voice: "bf_emma" });
    expect(calls[0]!.speed).toBeLessThan(1);
    // Unknown voices fall back to the default storyteller.
    await tts.synthesize("Hello.", undefined, "nobody");
    expect(calls.at(-1)!.voice).toBe("bm_george");
  });
});

describe("voice setup", () => {
  it("uses Kokoro unless told otherwise", async () => {
    const { ttsFromEnv } = await import("../src/tts.js");
    const before = { ...process.env };
    delete process.env.TTS_PROVIDER;
    expect(ttsFromEnv()?.name).toBe("kokoro");
    process.env.TTS_PROVIDER = "browser";
    expect(ttsFromEnv()).toBeNull();
    process.env = before;
  });

  it("caches per voice and keeps the audio type and warm-up", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dnd-tts2-"));
    const seen: (string | undefined)[] = [];
    let warmed = false;
    const fake: TtsProvider = {
      name: "fake",
      async synthesize(_t, _m, voice) {
        seen.push(voice);
        return { audio: Buffer.from(voice ?? "-"), contentType: "audio/wav" };
      },
      warm() {
        warmed = true;
      },
    };
    const c = cachedTts(fake, dir);
    c.warm?.();
    expect(warmed).toBe(true);
    await c.synthesize("Hi", "calm", "bm_george");
    await c.synthesize("Hi", "calm", "af_heart");
    const again = await c.synthesize("Hi", "calm", "af_heart");
    expect(seen).toEqual(["bm_george", "af_heart"]);
    expect(again.contentType).toBe("audio/wav");
    expect(again.audio.toString()).toBe("af_heart");
    rmSync(dir, { recursive: true, force: true });
  });
});
