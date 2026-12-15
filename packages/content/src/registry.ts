import type { CampaignBook } from "./campaign.js";
import type { Ruleset, SourceRef } from "@dnd/rules-engine";
import { packSchema, type ContentPack } from "./schema.js";

export interface PackIssue {
  pack: string;
  severity: "error" | "warning";
  message: string;
}

export type ParseResult =
  { ok: true; pack: ContentPack; issues: PackIssue[] } | { ok: false; issues: PackIssue[] };

/** Validates untrusted JSON (e.g. a file the player imported) as a content pack. */
export function parsePack(input: unknown): ParseResult {
  const res = packSchema.safeParse(input);
  const packId =
    typeof input === "object" && input && "id" in input
      ? String((input as { id: unknown }).id)
      : "?";
  if (!res.success) {
    return {
      ok: false,
      issues: res.error.issues.map((i) => ({
        pack: packId,
        severity: "error" as const,
        message: `${i.path.join(".") || "(root)"}: ${i.message}`,
      })),
    };
  }
  const pack = res.data;
  const issues: PackIssue[] = [];
  for (const [kind, list] of Object.entries({
    races: pack.races,
    classes: pack.classes,
    backgrounds: pack.backgrounds,
    items: pack.items,
    spells: pack.spells,
    monsters: pack.monsters,
  })) {
    const ids = new Set<string>();
    for (const e of list) {
      if (ids.has(e.id))
        issues.push({
          pack: pack.id,
          severity: "error",
          message: `duplicate ${kind} id "${e.id}"`,
        });
      ids.add(e.id);
    }
  }
  if (issues.some((i) => i.severity === "error")) return { ok: false, issues };
  return { ok: true, pack, issues };
}

export interface BuiltRuleset {
  ruleset: Ruleset;
  issues: PackIssue[];
  packs: Pick<ContentPack, "id" | "name" | "version" | "attribution" | "license">[];
  /** Adventure books from every pack, by id. */
  campaigns: Record<string, CampaignBook & { pack: string }>;
}

/**
 * Merges packs in order. Later packs override earlier entries with the same id,
 * so a personal pack can replace an SRD entry with a fuller version.
 * Dangling item references are reported as warnings.
 */
export function buildRuleset(packs: ContentPack[]): BuiltRuleset {
  const ruleset: Ruleset = {
    races: {},
    classes: {},
    backgrounds: {},
    items: {},
    spells: {},
    monsters: {},
    conditions: {},
  };
  const issues: PackIssue[] = [];
  const campaigns: BuiltRuleset["campaigns"] = {};
  for (const pack of packs) {
    for (const c of pack.campaigns ?? []) campaigns[c.id] = { ...c, pack: pack.id };
    const source: SourceRef = {
      pack: pack.id,
      ...(pack.attribution ? { attribution: pack.attribution } : {}),
    };
    const put = <T extends { id: string }>(
      map: Record<string, T & { source: SourceRef }>,
      e: T,
      kind: string,
    ) => {
      const prev = map[e.id];
      if (prev)
        issues.push({
          pack: pack.id,
          severity: "warning",
          message: `${kind} "${e.id}" overrides ${prev.source.pack}`,
        });
      map[e.id] = { ...e, source };
    };
    pack.races.forEach((r) => put(ruleset.races, r, "race"));
    pack.classes.forEach((c) => put(ruleset.classes, c, "class"));
    pack.backgrounds.forEach((b) => put(ruleset.backgrounds, b, "background"));
    pack.items.forEach((i) => put(ruleset.items as Record<string, never>, i as never, "item"));
    pack.spells.forEach((sp) => put(ruleset.spells as Record<string, never>, sp as never, "spell"));
    pack.monsters.forEach((m) =>
      put(ruleset.monsters as Record<string, never>, m as never, "monster"),
    );
    Object.assign(ruleset.conditions, pack.conditions);
  }
  const missing = (ref: string, where: string) => {
    if (!ruleset.items[ref])
      issues.push({ pack: where, severity: "warning", message: `missing item "${ref}"` });
  };
  for (const c of Object.values(ruleset.classes))
    c.equipmentKits.forEach((k) =>
      k.items.forEach((i) => missing(i.item, `${c.source.pack}:${c.id}`)),
    );
  for (const sp of Object.values(ruleset.spells))
    for (const c of sp.classes)
      if (!ruleset.classes[c])
        issues.push({
          pack: sp.source?.pack ?? "?",
          severity: "warning",
          message: `spell "${sp.id}" lists unknown class "${c}"`,
        });
  for (const b of Object.values(ruleset.backgrounds))
    b.equipment.forEach((i) => missing(i.item, `${b.source.pack}:${b.id}`));
  for (const c of Object.values(campaigns))
    for (const ch of c.chapters)
      for (const sc of ch.scenes)
        for (const enc of sc.encounters)
          if (!ruleset.monsters[enc.monsterId])
            issues.push({
              pack: c.pack,
              severity: "warning",
              message: `${c.id}: "${sc.title}" uses a monster not in the bestiary ("${enc.monsterId}"); the DM will improvise`,
            });
  return {
    ruleset,
    issues,
    campaigns,
    packs: packs.map(({ id, name, version, attribution, license }) => ({
      id,
      name,
      version,
      attribution,
      license,
    })),
  };
}
