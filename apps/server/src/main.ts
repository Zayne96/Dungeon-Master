import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MockDm, type DmProvider } from "@dnd/dm";
import { createGameServer } from "./app.js";
import type { Outliner } from "./book-upload.js";
import { lanAddresses } from "./lan.js";
import { loadVapid, webPushSender } from "./push.js";
import { cachedTts, ttsFromEnv } from "./tts.js";

const here = fileURLToPath(new URL(".", import.meta.url));

// Settings from the repository's .env, when there is one (see .env.example).
const envFile = resolve(here, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function pickProvider(): Promise<DmProvider> {
  const want = process.env.DM_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? "claude" : "mock");
  if (want === "claude") {
    const { ClaudeDm } = await import("@dnd/dm/anthropic");
    return new ClaudeDm({
      ...(process.env.DM_MODEL ? { model: process.env.DM_MODEL } : {}),
      ...(process.env.DM_EFFORT ? { effort: process.env.DM_EFFORT as "medium" } : {}),
    });
  }
  return new MockDm();
}

const provider = await pickProvider();
const port = Number(process.env.PORT ?? 8787);
const dataDir = resolve(process.env.DATA_DIR ?? resolve(here, "../data"));
await mkdir(dataDir, { recursive: true });
const tts = ttsFromEnv();
// Load the voice model now, so the first line is not slow.
tts?.warm?.();
const vapid = process.env.PUSH === "off" ? null : await loadVapid(dataDir);
// With an API key, uploaded campaigns are outlined by Claude.
let outliner: Outliner | undefined;
if (process.env.ANTHROPIC_API_KEY) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { outlineWithClaude } = await import("./import.js");
  const client = new Anthropic();
  outliner = (text, onProgress) =>
    outlineWithClaude(client, text, {
      ...(process.env.DM_MODEL ? { model: process.env.DM_MODEL } : {}),
      onProgress,
    });
}
const { server } = createGameServer({
  dataDir,
  provider,
  ...(outliner ? { outliner } : {}),
  ...(tts ? { tts: cachedTts(tts, resolve(dataDir, "tts")) } : {}),
  ...(vapid ? { push: { publicKey: vapid.publicKey, send: webPushSender(vapid) } } : {}),
  webDir: resolve(process.env.WEB_DIR ?? resolve(here, "../../web/dist")),
});
server.listen(port, "0.0.0.0", () => {
  console.log(
    `D&D Digital is running (Dungeon Master: ${provider.name}; voice: ${tts?.name ?? "each device's own"}).`,
  );
  console.log(`  This computer:  http://localhost:${port}`);
  // Phones and the TV use the computer's address on the home network.
  const [best, ...others] = lanAddresses();
  if (best) console.log(`  Phones and the TV open: http://${best}:${port}`);
  for (const ip of others) console.log(`  (also: http://${ip}:${port})`);
});
