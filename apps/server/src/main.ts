import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MockDm, type DmProvider } from "@dnd/dm";
import { createGameServer } from "./app.js";

const here = fileURLToPath(new URL(".", import.meta.url));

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
const { server } = createGameServer({
  dataDir: resolve(process.env.DATA_DIR ?? resolve(here, "../data")),
  provider,
  webDir: resolve(process.env.WEB_DIR ?? resolve(here, "../../web/dist")),
});
server.listen(port, "0.0.0.0", () => {
  console.log(`D&D Digital server on http://localhost:${port} (DM: ${provider.name})`);
});
