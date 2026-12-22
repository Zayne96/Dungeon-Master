export * from "./schema.js";
export * from "./registry.js";
export * from "./campaign.js";
export * from "./book-text.js";
export * from "./book-layout.js";
export { srdPack, SRD_ATTRIBUTION } from "./packs/srd.js";
export { originalsPack } from "./packs/originals.js";
export { READY_HEROES, takeReadyHero, type ReadyHero } from "./packs/ready-heroes.js";
export { openAdventuresPack } from "./packs/open-adventures.js";

import { parsePack, buildRuleset, type BuiltRuleset } from "./registry.js";
import type { ContentPack } from "./schema.js";
import { srdPack } from "./packs/srd.js";
import { originalsPack } from "./packs/originals.js";
import { openAdventuresPack } from "./packs/open-adventures.js";

/** Packs shipped with the app, validated once at load. */
export const BUILT_IN_PACKS: ContentPack[] = [srdPack, originalsPack, openAdventuresPack].map(
  (p) => {
    const r = parsePack(p);
    if (!r.ok)
      throw new Error(
        `built-in pack ${p.id} is invalid: ${r.issues.map((i) => i.message).join("; ")}`,
      );
    return r.pack;
  },
);

export function defaultRuleset(extra: ContentPack[] = []): BuiltRuleset {
  return buildRuleset([...BUILT_IN_PACKS, ...extra]);
}
