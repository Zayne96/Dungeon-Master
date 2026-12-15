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
