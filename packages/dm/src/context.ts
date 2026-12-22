/**
 * What the Dungeon Master sees each turn: a compact, structured snapshot of the
 * campaign, the heroes' key numbers and what happened since it last spoke.
 */
import type { CampaignState, CharacterSheet, GameEvent, Monster, Ruleset } from "@dnd/rules-engine";
import { currentTurn } from "@dnd/rules-engine";

export interface HeroBrief {
  id: string;
  name: string;
  summary: string;
  ac: number;
  maxHp: number;
  initiative: number;
  passivePerception: number;
  saves: Record<string, number>;
  skills: Record<string, number>;
  attacks: { name: string; bonus: number; damage: string; damageType: string }[];
  spellcasting?: { saveDc: number; attackBonus: number };
}

export function heroBrief(sheet: CharacterSheet): HeroBrief {
  const c = sheet.character;
  return {
    id: c.id,
    name: c.name,
    summary: `level ${sheet.level} ${sheet.race.name} ${sheet.class.name} (${sheet.background.name})`,
    ac: sheet.armorClass.value,
    maxHp: sheet.maxHp,
    initiative: sheet.initiative,
    passivePerception: sheet.passivePerception,
    saves: Object.fromEntries(Object.entries(sheet.savingThrows).map(([k, v]) => [k, v.modifier])),
    skills: Object.fromEntries(Object.entries(sheet.skills).map(([k, v]) => [k, v.modifier])),
    attacks: sheet.attacks.map((a) => ({
      name: a.name,
      bonus: a.attackBonus,
      damage: a.damage,
      damageType: a.damageType,
    })),
    ...(sheet.spellcasting
      ? {
          spellcasting: {
            saveDc: sheet.spellcasting.saveDc,
            attackBonus: sheet.spellcasting.attackBonus,
          },
        }
      : {}),
  };
}

/** The adventure book the DM follows (the shape content packs use for campaigns). */
export interface BookBrief {
  id: string;
  title: string;
  summary: string;
  levels?: string;
  tone?: string;
  hooks: string[];
  npcs: { name: string; role: string; description: string; wants?: string }[];
  chapters: {
    title: string;
    summary: string;
    goal?: string;
    text?: string;
    scenes: {
      title: string;
      description: string;
      /** The book's read-aloud text for this scene. */
      readAloud?: string[];
      map?: string;
      /** How the place is laid out (size, water, light, features), for the board. */
      layout?: Record<string, unknown>;
      ambience?: string;
      npcs: string[];
      encounters: { monsterId: string; count: number; note?: string }[];
      secrets: string[];
      treasure: string[];
    }[];
  }[];
}

export interface DmInput {
  state: CampaignState;
  /** Events since the DM last narrated (player speech, rolls, ...). */
  recent: GameEvent[];
  heroes: HeroBrief[];
  /** Monsters the DM may spawn (id, name, CR, AC, HP dice, attack names). */
  bestiary: { id: string; name: string; cr: string; ac: number; hp: string; actions: string[] }[];
  /** The adventure book, when the table plays one. */
  book?: BookBrief;
}

export function bestiaryBrief(rules: Ruleset): DmInput["bestiary"] {
  return Object.values(rules.monsters).map((m: Monster) => ({
    id: m.id,
    name: m.name,
    cr: m.cr,
    ac: m.ac,
    hp: m.hp,
    actions: m.actions.map((a) => a.name),
  }));
}

/** Events after the DM last spoke (blow-by-blow asides don't count): what it must respond to. */
export function eventsSinceDm(events: GameEvent[]): GameEvent[] {
  const live = liveEvents(events);
  let i = live.length - 1;
  const spoke = (e: GameEvent) => e.type === "narration" && e.actor === "dm" && !e.aside;
  while (i >= 0 && !spoke(live[i]!)) i--;
  return live.slice(i + 1);
}

/** Drops undone events and the undo markers themselves. */
export function liveEvents(events: GameEvent[]): GameEvent[] {
  const undone = new Set(events.flatMap((e) => (e.type === "event.undone" ? [e.eventId] : [])));
  return events.filter((e) => e.type !== "event.undone" && !undone.has(e.id));
}

export function buildDmInput(
  state: CampaignState,
  events: GameEvent[],
  sheets: CharacterSheet[],
  rules: Ruleset,
  book?: BookBrief,
): DmInput {
  return {
    state,
    recent: eventsSinceDm(events),
    heroes: sheets.map(heroBrief),
    bestiary: bestiaryBrief(rules),
    ...(book ? { book } : {}),
  };
}

/** The book as the DM reads it: the whole outline, the current chapter in full. */
export function renderBook(book: BookBrief, chapter: number): string {
  const i = Math.min(Math.max(0, chapter), book.chapters.length - 1);
  const ch = book.chapters[i]!;
  const lines: string[] = [
    `\n## The adventure book: ${book.title}${book.levels ? ` (levels ${book.levels})` : ""}`,
    book.summary,
    ...(book.tone ? [`Tone: ${book.tone}`] : []),
    ...(book.hooks.length ? [`Hooks: ${book.hooks.join(" / ")}`] : []),
    "Chapters:",
    ...book.chapters.map(
      (c, n) => `${n === i ? "▶" : " "} ${n}. ${c.title}${n === i ? " (the party is here)" : ""}`,
    ),
    `\n### Current chapter ${i}: ${ch.title}`,
    ch.summary,
    ...(ch.goal ? [`Goal: ${ch.goal}`] : []),
  ];
  for (const sc of ch.scenes) {
    lines.push(`\n#### ${sc.title}${sc.map ? ` [map: ${sc.map}]` : ""}`);
    if (sc.readAloud?.length)
      lines.push(
        `Read-aloud (the book's words for the players; paraphrase freely): ${sc.readAloud.join(" / ")}`,
      );
    lines.push(
      `DM notes (never read these out; reveal only what the heroes discover): ${sc.description}`,
    );
    if (sc.npcs.length) lines.push(`NPCs: ${sc.npcs.join(", ")}`);
    if (sc.encounters.length)
      lines.push(
        `Encounters: ${sc.encounters.map((e) => `${e.count} × ${e.monsterId}${e.note ? ` (${e.note})` : ""}`).join("; ")}`,
      );
    if (sc.secrets.length) lines.push(`Secrets: ${sc.secrets.join(" | ")}`);
    if (sc.treasure.length) lines.push(`Treasure: ${sc.treasure.join(", ")}`);
  }
  if (ch.text) lines.push("\n#### From the book", ch.text.slice(0, 60_000));
  const named = new Set(ch.scenes.flatMap((s) => s.npcs.map((n) => n.toLowerCase())));
  const npcs = book.npcs.filter((n) => named.has(n.name.toLowerCase()) || !ch.scenes.length);
  const rest = book.npcs.filter((n) => !npcs.includes(n));
  if (npcs.length || rest.length) {
    lines.push("\n### People");
    for (const n of npcs)
      lines.push(`- ${n.name}, ${n.role}: ${n.description}${n.wants ? ` Wants: ${n.wants}` : ""}`);
    for (const n of rest.slice(0, 40)) lines.push(`- ${n.name}, ${n.role}`);
  }
  const next = book.chapters[i + 1];
  if (next) lines.push(`\nNext chapter (${i + 1}): ${next.title}. ${next.summary.slice(0, 400)}`);
  return lines.join("\n");
}

function describeEvent(e: GameEvent, state: CampaignState): string | null {
  const name = (id: string) => state.party[id]?.name ?? state.monsters[id]?.name ?? id;
  switch (e.type) {
    case "player.said":
      return `${name(e.characterId)} (${e.via}): "${e.text}"`;
    case "roll":
      if (e.result.kind === "d20") {
        const r = e.result;
        const outcome = r.success === undefined ? "" : r.success ? " SUCCESS" : " FAILURE";
        return `${name(e.actor)} rolled ${e.label}: ${r.roll.total} (natural ${r.roll.natural})${r.dc !== undefined ? ` vs ${r.dc}` : ""}${outcome}${r.roll.isCritical ? " CRITICAL" : ""}${e.helpedBy?.length ? ` (helped by ${e.helpedBy.map(name).join(", ")})` : ""}${e.answers ? ` [answers ${e.answers}]` : ""}`;
      }
      return `${name(e.actor)} rolled ${e.label}: ${e.result.roll.total}${e.answers ? ` [answers ${e.answers}]` : ""}`;
    case "check.requested":
      return e.stakes
        ? `You asked ${name(e.characterId)} for ${e.label}. At stake: ${e.stakes}`
        : null;
    case "whisper.shared": {
      const w = state.whispers?.[e.whisperId];
      return w ? `${name(w.characterId)} told the others what you whispered: ${w.text}` : null;
    }
    case "damage.applied":
      return `${name(e.targetId)} took ${e.amount}${e.damageType ? ` ${e.damageType}` : ""} damage${e.source ? ` from ${e.source}` : ""}`;
    case "healed":
      return `${name(e.targetId)} healed ${e.amount}`;
    case "note":
      return `${name(e.actor)}: ${e.text}`;
    case "death-save":
      return `${name(e.targetId)} death save natural ${e.natural}`;
    default:
      return null;
  }
}

/** Renders the input as the user message the model reads. Plain text, stable order. */
export function renderDmInput(input: DmInput, opts: { book?: boolean } = {}): string {
  const s = input.state;
  const turn = currentTurn(s);
  const lines: string[] = [];
  lines.push(`# Campaign: ${s.name || "Untitled"}`);
  if (s.premise) lines.push(`Premise: ${s.premise}`);
  if (s.tone) lines.push(`Tone: ${s.tone}`);
  if (input.book && opts.book !== false) lines.push(renderBook(input.book, s.chapter ?? 0));
  lines.push(
    s.scene
      ? `\n## Scene: ${s.scene.title}\n${s.scene.description}`
      : "\n## Scene: (none yet: open the adventure)",
  );
  if (s.scene?.points?.length)
    lines.push(
      `Players can tap: ${s.scene.points.map((p) => `${p.label} (${p.kind}${s.scene!.visited?.includes(p.id) ? ", dealt with" : ""})`).join(", ")}`,
    );
  if (s.danger) lines.push(`Danger: ${s.danger} of 3`);
  const told = Object.values(s.whispers ?? {})
    .filter((w) => !w.shared)
    .slice(-5);
  if (told.length)
    lines.push(
      `Whispered, and not shared: ${told.map((w) => `to ${s.party[w.characterId]?.name ?? w.characterId}: ${w.text}`).join(" | ")}`,
    );
  lines.push("\n## Heroes");
  for (const h of input.heroes) {
    const live = s.party[h.id];
    const hp = live
      ? `${live.hp.current}/${live.hp.max}${live.hp.temp ? ` +${live.hp.temp} temp` : ""}`
      : `${h.maxHp}/${h.maxHp}`;
    const conds = live?.conditions.length ? ` conditions: ${live.conditions.join(", ")}` : "";
    lines.push(
      `- ${h.id}: ${h.name}, ${h.summary}. AC ${h.ac}, HP ${hp}, initiative ${h.initiative >= 0 ? "+" : ""}${h.initiative}, passive Perception ${h.passivePerception}.${conds}`,
      `  attacks: ${h.attacks.map((a) => `${a.name} +${a.bonus} (${a.damage} ${a.damageType})`).join("; ") || "none"}`,
      `  skills: ${Object.entries(h.skills)
        .map(([k, v]) => `${k} ${v >= 0 ? "+" : ""}${v}`)
        .join(", ")}`,
      `  saves: ${Object.entries(h.saves)
        .map(([k, v]) => `${k} ${v >= 0 ? "+" : ""}${v}`)
        .join(
          ", ",
        )}${h.spellcasting ? `; spell save DC ${h.spellcasting.saveDc}, spell attack +${h.spellcasting.attackBonus}` : ""}`,
    );
  }
  const foes = Object.values(s.monsters);
  if (foes.length) {
    lines.push("\n## Monsters on the field");
    for (const m of foes)
      lines.push(
        `- ${m.id}: ${m.name} (${m.monsterId}), AC ${m.ac}, HP ${m.hp.current}/${m.hp.max}${m.conditions.length ? `, ${m.conditions.join(", ")}` : ""}`,
      );
  }
  if (s.combat) {
    lines.push(
      `\n## Combat: round ${s.combat.round}. Order: ${s.combat.order.map((o) => `${o.id} (${o.initiative})`).join(", ")}. Current turn: ${turn ? `${turn.id} (${turn.kind})` : "?"}. Spent this turn: ${[s.combat.budget?.action && "action", s.combat.budget?.bonus && "bonus action"].filter(Boolean).join(", ") || "nothing"}`,
    );
  }
  const pending = Object.entries(s.pendingChecks);
  if (pending.length) {
    lines.push("\n## Rolls still awaited");
    for (const [id, p] of pending) lines.push(`- ${id}: ${p.characterId} ${p.label}`);
  }
  const quests = Object.entries(s.quests);
  if (quests.length) {
    lines.push("\n## Quests");
    for (const [id, q] of quests) lines.push(`- ${id}: ${q.title} (${q.status})`);
  }
  const story = s.story.filter((e) => e.kind !== "system").slice(-14);
  if (story.length) {
    lines.push("\n## Story so far (latest last)");
    for (const e of story) lines.push(`- ${e.speaker}: ${e.text}`);
  }
  lines.push("\n## New since you last spoke");
  const fresh = input.recent.map((e) => describeEvent(e, s)).filter(Boolean);
  lines.push(
    fresh.length
      ? fresh.map((l) => `- ${l}`).join("\n")
      : "- (nothing: continue or open the scene)",
  );
  lines.push(
    "\n## Monsters you may spawn (id: name, CR, AC, HP, attacks)\n" +
      input.bestiary
        .map(
          (m) => `${m.id}: ${m.name}, CR ${m.cr}, AC ${m.ac}, HP ${m.hp}, ${m.actions.join("/")}`,
        )
        .join("\n"),
  );
  return lines.join("\n");
}
