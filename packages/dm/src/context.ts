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

export interface DmInput {
  state: CampaignState;
  /** Events since the DM last narrated (player speech, rolls, ...). */
  recent: GameEvent[];
  heroes: HeroBrief[];
  /** Monsters the DM may spawn (id, name, CR, AC, HP dice, attack names). */
  bestiary: { id: string; name: string; cr: string; ac: number; hp: string; actions: string[] }[];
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

/** Events after the last DM narration: what the DM must respond to. */
export function eventsSinceDm(events: GameEvent[]): GameEvent[] {
  const live = liveEvents(events);
  let i = live.length - 1;
  while (i >= 0 && !(live[i]!.type === "narration" && live[i]!.actor === "dm")) i--;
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
): DmInput {
  return {
    state,
    recent: eventsSinceDm(events),
    heroes: sheets.map(heroBrief),
    bestiary: bestiaryBrief(rules),
  };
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
        return `${name(e.actor)} rolled ${e.label}: ${r.roll.total} (natural ${r.roll.natural})${r.dc !== undefined ? ` vs ${r.dc}` : ""}${outcome}${r.roll.isCritical ? " CRITICAL" : ""}${e.answers ? ` [answers ${e.answers}]` : ""}`;
      }
      return `${name(e.actor)} rolled ${e.label}: ${e.result.roll.total}${e.answers ? ` [answers ${e.answers}]` : ""}`;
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
export function renderDmInput(input: DmInput): string {
  const s = input.state;
  const turn = currentTurn(s);
  const lines: string[] = [];
  lines.push(`# Campaign: ${s.name || "Untitled"}`);
  if (s.premise) lines.push(`Premise: ${s.premise}`);
  if (s.tone) lines.push(`Tone: ${s.tone}`);
  lines.push(
    s.scene
      ? `\n## Scene: ${s.scene.title}\n${s.scene.description}`
      : "\n## Scene: (none yet: open the adventure)",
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
      `\n## Combat: round ${s.combat.round}. Order: ${s.combat.order.map((o) => `${o.id} (${o.initiative})`).join(", ")}. Current turn: ${turn ? `${turn.id} (${turn.kind})` : "?"}`,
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
