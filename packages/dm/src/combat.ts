/**
 * The tactical half of the table: what a hero does with their turn and what
 * the foes do with theirs, settled by the rules at once. No Dungeon Master is
 * asked, so a fight never waits on one; the DM keeps the story, the odd ideas
 * and everything outside the exchange of blows.
 *
 * Everything here is a pure function of the state and the dice. A phone runs
 * `resolveHeroAction` on its own copy to find out which dice to throw, then
 * the host replays the same faces and records the result.
 */
import {
  applyCampaignEvent,
  attackRollMode,
  critNotation,
  currentTurn,
  isIncapacitated,
  maxSpellLevel,
  roll,
  rollD20,
  savingThrowEffect,
  speedMultiplier,
  spellDice,
  spellSlots,
  xpForCr,
  type CampaignState,
  type CharacterSheet,
  type Combatant,
  type D20Roll,
  type FaceSource,
  type GameEvent,
  type HeldBlow,
  type Monster,
  type MonsterAction,
  type Rng,
  type ReactionKind,
  type ReactionOption,
  type RollMode,
  type Ruleset,
  type SheetAttack,
  type Spell,
  type Stance,
  diceStats,
} from "@dnd/rules-engine";
import { visibleFrom, lineOfSight, type GameMap, type Pt } from "@dnd/mapgen";
import { z } from "zod";
import type { NewEvent } from "./apply.js";
import {
  SIGHT,
  boardPositions,
  cellKey,
  feetBetween,
  feetLeft,
  mapOf,
  reachFrom,
  type Reach,
} from "./board.js";

export type HeroAction =
  | { type: "attack"; targetId: string; weapon?: string }
  | { type: "cast"; spellId: string; targetId?: string; slot?: number }
  | { type: "item"; item: string; targetId?: string }
  | { type: "help"; targetId: string }
  | { type: "dodge" }
  | { type: "dash" }
  | { type: "disengage" }
  | { type: "hide" }
  | { type: "second-wind" }
  | { type: "action-surge" }
  | { type: "rage" }
  | { type: "lay-on-hands"; targetId: string }
  | { type: "end-turn" };

const id = z.string().min(1).max(120);
const plain = z.enum([
  "dodge",
  "dash",
  "disengage",
  "hide",
  "second-wind",
  "action-surge",
  "rage",
  "end-turn",
]);
/** Checks an action that came over the wire before it reaches the rules. */
export const heroActionSchema = z.union([
  z.object({ type: z.literal("attack"), targetId: id, weapon: id.optional() }),
  z.object({
    type: z.literal("cast"),
    spellId: id,
    targetId: id.optional(),
    slot: z.number().int().min(0).max(9).optional(),
  }),
  z.object({ type: z.literal("item"), item: id, targetId: id.optional() }),
  z.object({ type: z.enum(["help", "lay-on-hands"]), targetId: id }),
  z.object({ type: plain }),
]);
export const parseAction = (raw: unknown): HeroAction => {
  const r = heroActionSchema.safeParse(raw);
  if (!r.success) throw new NotAllowed("That is not something a hero can do.");
  return r.data as HeroAction;
};

export interface TacticsInput {
  state: CampaignState;
  sheets: CharacterSheet[];
  rules: Ruleset;
  /** Hold blows that heroes could answer until they do (see `resolveReaction`). */
  reactions?: boolean;
}

/** A refusal the player can act on ("Too far away"), never a crash. */
export class NotAllowed extends Error {}

type Dice = Rng | FaceSource;

/** Events in the making, with the state they lead to kept up to date. */
class Draft {
  events: NewEvent[] = [];
  constructor(public state: CampaignState) {}
  push(...list: NewEvent[]) {
    for (const e of list) {
      this.events.push(e);
      this.state = applyCampaignEvent(this.state, { ...e, id: "draft", at: "" } as GameEvent);
    }
  }
  who(id: string): Combatant {
    const c = this.state.party[id] ?? this.state.monsters[id];
    if (!c) throw new NotAllowed("They are no longer here.");
    return c;
  }
  say(text: string, suggestions: string[] = []) {
    this.push({
      type: "narration",
      actor: "dm",
      speaker: "Narrator",
      text,
      mood: "combat",
      aside: true,
      ...(suggestions.length ? { suggestions } : {}),
    });
  }
}

const has = (s: CampaignState, id: string, stance: Stance) =>
  Boolean(s.combat?.stances?.[id]?.includes(stance));
const livingFoes = (s: CampaignState) =>
  Object.values(s.monsters).filter((m) => m.hp.current > 0 && !m.hp.dead);
const standing = (s: CampaignState) => Object.values(s.party).filter((p) => p.hp.current > 0);
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const pick = <T>(xs: readonly T[], n: number): T => xs[Math.abs(n) % xs.length]!;

/* ---------- What a hero has to work with ---------- */

/** [normal, long] range in feet for shooting or throwing, and arm's reach if it strikes up close. */
export function weaponRange(a: Pick<SheetAttack, "range" | "properties">): {
  melee: number | null;
  ranged: [number, number] | null;
} {
  const far = /^(\d+)\/(\d+)/.exec(a.range);
  if (far)
    return {
      melee: a.properties.includes("ammunition") ? null : 5,
      ranged: [Number(far[1]), Number(far[2])],
    };
  return { melee: Number(/^(\d+)/.exec(a.range)?.[1] ?? 5), ranged: null };
}

/** Bare hands, for a hero who carries nothing to swing. */
export function attacksOf(sheet: CharacterSheet): SheetAttack[] {
  if (sheet.attacks.length) return sheet.attacks;
  const str = sheet.modifiers.str;
  return [
    {
      name: "Fists",
      itemId: "unarmed",
      attackBonus: str + sheet.proficiencyBonus,
      damage: `${Math.max(1, 1 + str)}`,
      damageType: "bludgeoning",
      ability: "str",
      proficient: true,
      range: "5 ft",
      properties: [],
    },
  ];
}

export function slotsOf(
  sheet: CharacterSheet,
  c: Combatant | undefined,
): { max: number[]; left: number[] } {
  const prog = sheet.class.spellcasting?.progression;
  const max = prog ? spellSlots(prog, sheet.level) : [];
  return { max, left: max.map((n, i) => Math.max(0, n - (c?.slotsUsed?.[i] ?? 0))) };
}

/** Lowest slot that can carry the spell, or 0 for a cantrip, or null when none is left. */
export function slotFor(spell: Spell, left: number[]): number | null {
  if (spell.level === 0) return 0;
  for (let l = spell.level; l <= left.length; l++) if ((left[l - 1] ?? 0) > 0) return l;
  return null;
}

/** Spells the rules settle by themselves; anything else is for the DM to narrate. */
export function castable(sheet: CharacterSheet, rules: Ruleset): Spell[] {
  const prog = sheet.class.spellcasting?.progression;
  if (!prog) return [];
  const top = maxSpellLevel(prog, sheet.level);
  return Object.values(rules.spells)
    .filter(
      (sp) =>
        sp.classes.includes(sheet.class.id) &&
        sp.level <= top &&
        /^1 (bonus )?action$/.test(sp.castingTime) &&
        ((sp.effect && sp.effect.kind !== "utility") ||
          sp.id === "bless" ||
          sp.effect?.conditions?.includes("invisible")),
    )
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

export const isBonusSpell = (sp: Spell) => /bonus/.test(sp.castingTime);
/** Does it go on a friend rather than a foe? */
export const isFriendly = (sp: Spell) =>
  sp.effect?.kind === "heal" || sp.effect?.kind === "utility" || !sp.effect;

function spellRange(sp: Pick<Spell, "range" | "effect">): { feet: number; burst: number } {
  const shape = /Self \((\d+)/.exec(sp.range);
  if (shape) return { feet: Math.min(30, Number(shape[1])), burst: 5 };
  if (/touch/i.test(sp.range)) return { feet: 5, burst: 0 };
  const n = Number(/(\d+)/.exec(sp.range)?.[1] ?? 30);
  return { feet: n, burst: sp.effect?.area ?? 0 };
}

export function healingItem(id: string): string | null {
  return /potion/.test(id) && /heal/.test(id)
    ? /superior/.test(id)
      ? "8d4+8"
      : /greater/.test(id)
        ? "4d4+4"
        : "2d4+2"
    : null;
}

/** How many of an item a hero still has: their own kit less what is used, plus what was found. */
export function itemsLeft(
  sheet: CharacterSheet,
  c: Combatant | undefined,
): { item: string; qty: number }[] {
  const out = new Map<string, number>();
  for (const e of sheet.character.equipment) out.set(e.item, (out.get(e.item) ?? 0) + e.qty);
  for (const [item, n] of Object.entries(c?.itemsUsed ?? {}))
    out.set(item, (out.get(item) ?? 0) - n);
  for (const e of c?.items ?? []) out.set(e.item, (out.get(e.item) ?? 0) + e.qty);
  return [...out].filter(([, qty]) => qty > 0).map(([item, qty]) => ({ item, qty }));
}

/* ---------- Attack odds, shared by the rules and the target cards ---------- */

interface AttackPlan {
  ok: boolean;
  why?: string;
  ranged: boolean;
  /** Walk here first (melee, when the foe is within this turn's movement). */
  approach?: { to: Pt; feet: number };
  mode: RollMode;
  autoCrit: boolean;
}

interface Field {
  map: GameMap | null;
  pos: Record<string, Pt>;
}
function fieldOf(s: CampaignState): Field {
  const map = mapOf(s);
  return { map, pos: map ? boardPositions(map, s) : {} };
}

/** Squares foes of `side` stand on, and squares anyone stands on. */
function crowd(s: CampaignState, f: Field, side: "pc" | "monster", self: string) {
  const foes = new Set<string>();
  const all = new Set<string>();
  for (const c of [...Object.values(s.party), ...Object.values(s.monsters)]) {
    const p = f.pos[c.id];
    if (!p || c.id === self) continue;
    all.add(cellKey(p));
    if (c.kind !== side && c.hp.current > 0) foes.add(cellKey(p));
  }
  return { foes, all };
}

/** Where a hero can walk with the movement they have left. */
export function heroReach(
  s: CampaignState,
  id: string,
  speed: number,
): { reach: Reach; stops: Set<string> } | null {
  const f = fieldOf(s);
  const from = f.pos[id];
  if (!f.map || !from) return null;
  const { foes, all } = crowd(s, f, "pc", id);
  const c = s.party[id];
  const left = feetLeft(s, id, speed) * (c ? speedMultiplier(c.conditions) : 1);
  const reach = reachFrom(f.map, from, Number.isNaN(left) ? 0 : left, (p) => foes.has(cellKey(p)));
  return {
    reach,
    stops: new Set([...reach.cost.keys()].filter((k) => !all.has(k) && k !== cellKey(from))),
  };
}

function nearestStop(
  f: Field,
  reach: Reach,
  stops: (k: string) => boolean,
  target: Pt,
  within: number,
): { to: Pt; feet: number } | null {
  let best: { to: Pt; feet: number } | null = null;
  for (const [k, feet] of reach.cost) {
    if (!stops(k)) continue;
    const [x, y] = k.split(",").map(Number) as [number, number];
    const p = { x, y };
    if (feetBetween(p, target) > within || (f.map && !lineOfSight(f.map, p, target))) continue;
    if (!best || feet < best.feet) best = { to: p, feet };
  }
  return best;
}

export function planAttack(
  s: CampaignState,
  heroId: string,
  targetId: string,
  weapon: Pick<SheetAttack, "range" | "properties">,
  speed: number,
): AttackPlan {
  const no = (why: string): AttackPlan => ({
    ok: false,
    why,
    ranged: false,
    mode: "normal",
    autoCrit: false,
  });
  const hero = s.party[heroId];
  const foe = s.monsters[targetId];
  if (!hero || !foe) return no("Gone");
  const f = fieldOf(s);
  const a = f.pos[heroId];
  const b = f.pos[targetId];
  const w = weaponRange(weapon);
  const adv = has(s, heroId, "helped") || has(s, heroId, "hidden");
  const finish = (
    ranged: boolean,
    at: Pt | undefined,
    long: boolean,
    approach?: AttackPlan["approach"],
  ) => {
    const crowded =
      ranged && at && livingFoes(s).some((m) => f.pos[m.id] && feetBetween(at, f.pos[m.id]!) <= 5);
    const m = attackRollMode(hero.conditions, foe.conditions, {
      ranged,
      withinFive: !ranged,
      extraAdvantage: adv,
      extraDisadvantage: Boolean(crowded) || long,
    });
    return {
      ok: true,
      ranged,
      mode: m.mode,
      autoCrit: m.autoCritOnHit,
      ...(approach ? { approach } : {}),
    };
  };
  if (!f.map || !a || !b) return finish(w.melee === null, undefined, false);
  const d = feetBetween(a, b);
  const clear = lineOfSight(f.map, a, b);
  if (w.melee !== null && d <= w.melee && clear) return finish(false, a, false);
  if (w.melee !== null) {
    const r = heroReach(s, heroId, speed);
    const stop = r && nearestStop(f, r.reach, (k) => r.stops.has(k), b, w.melee);
    if (stop) return finish(false, stop.to, false, stop);
  }
  if (w.ranged) {
    if (!clear) return no("No clear shot");
    if (d > w.ranged[1]) return no("Out of range");
    return finish(true, a, d > w.ranged[0]);
  }
  return no("Too far to reach");
}

/** Chance to hit, 0 to 100. */
export function hitChance(bonus: number, ac: number, mode: RollMode): number {
  const p = Math.min(0.95, Math.max(0.05, (21 + bonus - ac) / 20));
  return Math.round(
    100 * (mode === "advantage" ? 1 - (1 - p) ** 2 : mode === "disadvantage" ? p * p : p),
  );
}

/** How a spell's attack is rolled from here, so the odds shown are the odds used. */
export function spellMode(
  s: CampaignState,
  heroId: string,
  targetId: string,
  sp: Pick<Spell, "range" | "effect">,
): RollMode {
  const { feet } = spellRange(sp);
  const plan = planAttack(
    s,
    heroId,
    targetId,
    feet <= 5
      ? { range: "5 ft", properties: [] }
      : { range: `${feet}/${feet}`, properties: ["ammunition"] },
    0,
  );
  return plan.ok ? plan.mode : "normal";
}

/** Can this spell reach the target from here? Null if so, else why not. */
export function spellBlocked(
  s: CampaignState,
  heroId: string,
  targetId: string,
  sp: Spell,
): string | null {
  const f = fieldOf(s);
  const a = f.pos[heroId];
  const b = f.pos[targetId];
  if (!f.map || !a || !b || heroId === targetId) return null;
  if (feetBetween(a, b) > spellRange(sp).feet) return `Too far (${sp.range.toLowerCase()})`;
  return lineOfSight(f.map, a, b) ? null : "No clear line";
}

/* ---------- Walking ---------- */

/** Feet of the walk that end a foe's hold on you, and so earn it a free swing. */
export function provokes(s: CampaignState, id: string, to: Pt): string[] {
  if (!s.combat || has(s, id, "disengaged")) return [];
  const f = fieldOf(s);
  const from = f.pos[id];
  if (!from) return [];
  return livingFoes(s)
    .filter((m) => {
      const p = f.pos[m.id];
      return (
        p &&
        feetBetween(from, p) <= 5 &&
        feetBetween(to, p) > 5 &&
        !isIncapacitated(m.conditions) &&
        !has(s, m.id, "reacted")
      );
    })
    .map((m) => m.id);
}

/** Adds a hero's walk (fog, movement spent, free swings) to the draft. */
function walk(d: Draft, input: TacticsInput, id: string, to: Pt, speed: number, dmRng: Rng) {
  const map = mapOf(d.state);
  if (!map) throw new NotAllowed("There is no board here.");
  const r = heroReach(d.state, id, speed);
  const feet = r?.reach.cost.get(cellKey(to));
  if (!r || feet === undefined || !r.stops.has(cellKey(to)))
    throw new NotAllowed(d.state.combat ? "Too far to walk this turn." : "There is no way there.");
  const angry = provokes(d.state, id, to);
  for (const m of angry) {
    const foe = d.who(m);
    const stat = input.rules.monsters[foe.monsterId ?? ""];
    const act = stat && meleeOf(stat);
    if (!act) continue;
    d.push({ type: "stance.changed", actor: m, targetId: m, stance: "reacted", on: true });
    const hit = monsterStrike(d, input, foe, act, id, dmRng, false);
    d.say(
      hit
        ? `${foe.name} catches ${d.who(id).name} turning away, for ${hit}!`
        : `${foe.name} swipes at ${d.who(id).name}'s back and misses.`,
    );
    if (d.who(id).hp.current <= 0) return;
  }
  const known = d.state.fog;
  // Everything seen along the way, not only from where the walk ends.
  const cells = new Map<string, [number, number]>();
  for (const step of r.reach.path(to) ?? [to])
    for (const c of visibleFrom(map, step, SIGHT[map.kind]))
      if (!known[cellKey(c)]) cells.set(cellKey(c), [c.x, c.y]);
  d.push({
    type: "token.moved",
    actor: id,
    tokenId: id,
    x: to.x,
    y: to.y,
    ...(d.state.combat ? { feet } : {}),
  });
  if (cells.size) d.push({ type: "fog.revealed", actor: id, cells: [...cells.values()] });
}

/** A hero walks to a square. Throws `NotAllowed` when they can't. */
export function resolveMove(
  input: TacticsInput,
  id: string,
  to: Pt,
  dmRng: Rng = Math.random,
): NewEvent[] {
  const sheet = sheetOf(input, id);
  if (input.state.combat && currentTurn(input.state)?.id !== id)
    throw new NotAllowed("Wait for your turn to move.");
  const d = new Draft(input.state);
  walk(d, input, id, to, sheet.speed, dmRng);
  return d.events;
}

/** The square to walk to in order to stand by a spot, or null if already there. */
export function besideSpot(s: CampaignState, id: string, spot: Pt): Pt | null {
  const f = fieldOf(s);
  const here = f.pos[id];
  if (!f.map || !here || feetBetween(here, spot) <= 5) return null;
  const r = heroReach(s, id, 30);
  return (r && nearestStop(f, r.reach, (k) => r.stops.has(k), spot, 5)?.to) ?? null;
}

/* ---------- Harm and healing ---------- */

function sheetOf(input: TacticsInput, id: string): CharacterSheet {
  const s = input.sheets.find((x) => x.character.id === id);
  if (!s || !input.state.party[id]) throw new NotAllowed("That hero is not at this table.");
  return s;
}

const mood = (c: Combatant) => {
  const p = c.hp.current / Math.max(1, c.hp.max);
  return p <= 0.25 ? "barely stands" : p <= 0.5 ? "is bloodied" : "";
};

/** Applies damage to a foe; says whether it fell. Sleepers wake. */
function hurtFoe(
  d: Draft,
  id: string,
  amount: number,
  type: NonNullable<Extract<NewEvent, { type: "damage.applied" }>["damageType"]> | undefined,
  source: string,
  critical = false,
): boolean {
  d.push({
    type: "damage.applied",
    actor: "dm",
    targetId: id,
    amount: Math.max(0, amount),
    ...(type ? { damageType: type } : {}),
    ...(critical ? { critical } : {}),
    source,
  });
  const foe = d.who(id);
  if (foe.hp.current <= 0) {
    d.push({ type: "monster.removed", actor: "dm", instanceId: id });
    return true;
  }
  if (foe.conditions.includes("unconscious"))
    d.push({ type: "condition.removed", actor: "dm", targetId: id, condition: "unconscious" });
  return false;
}

/** When the last foe is gone: close the fight and share out the experience. */
function wrapUp(d: Draft, input: TacticsInput, before: CampaignState) {
  if (!d.state.combat || livingFoes(d.state).length) return;
  d.push({ type: "combat.ended", actor: "system" });
  // Everything that has fallen since the fight began, this blow included.
  const xp = Object.values(before.monsters).reduce((n, m) => n + xpOf(input.rules, m), 0);
  const heroes = Object.keys(d.state.party);
  if (xp > 0)
    d.push({
      type: "xp.awarded",
      actor: "dm",
      amount: xp,
      characterIds: heroes,
      reason: "Victory",
    });
}
function xpOf(rules: Ruleset, m: Combatant): number {
  const cr = rules.monsters[m.monsterId ?? ""]?.cr;
  try {
    return cr ? Math.max(10, Math.round(xpForCr(cr) * (m.might ?? 1))) : 10;
  } catch {
    return 10;
  }
}

/* ---------- A hero's action ---------- */

const HIT = ["bites deep into", "crashes into", "catches", "finds a gap in", "lands hard on"];
const MISS = ["goes wide of", "glances off", "is turned aside by", "cuts only air near"];

/**
 * Settles one hero action. `dice` are the hero's own (thrown on the phone);
 * `dmRng` rolls for the foes. Throws `NotAllowed` with a reason to show.
 */
export function resolveHeroAction(
  input: TacticsInput,
  heroId: string,
  action: HeroAction,
  dice: Dice,
  dmRng: Rng = Math.random,
): NewEvent[] {
  const sheet = sheetOf(input, heroId);
  const d = new Draft(input.state);
  const hero = d.who(heroId);
  const name = hero.name;
  const fight = d.state.combat;
  if (fight && currentTurn(d.state)?.id !== heroId)
    throw new NotAllowed(`It is ${currentTurn(d.state)?.name ?? "someone else"}'s turn.`);
  if (hero.hp.current <= 0) throw new NotAllowed(`${name} is down.`);
  if (action.type !== "end-turn" && isIncapacitated(hero.conditions))
    throw new NotAllowed(`${name} can't act right now.`);

  const spend = (
    cost: "action" | "bonus" | "free",
    label: string,
    extra: { feature?: string; dash?: number; refresh?: boolean } = {},
  ) => {
    if (cost === "action" && d.state.combat?.budget?.action)
      throw new NotAllowed("You have used your action. Move, or end your turn.");
    if (cost === "bonus" && d.state.combat?.budget?.bonus)
      throw new NotAllowed("You have used your bonus action.");
    if (extra.feature && hero.featuresUsed?.includes(extra.feature))
      throw new NotAllowed(`${label} is spent until you rest.`);
    d.push({
      type: "action.used",
      actor: heroId,
      characterId: heroId,
      cost,
      name: label,
      ...extra,
    });
  };
  const stance = (targetId: string, x: Stance, on = true) =>
    d.push({ type: "stance.changed", actor: heroId, targetId, stance: x, on });
  const needFight = () => {
    if (!fight) throw new NotAllowed("There is no fight going on.");
  };
  const friend = (id: string | undefined) => {
    const t = d.state.party[id ?? heroId];
    if (!t) throw new NotAllowed("Choose someone in the party.");
    if (t.hp.dead) throw new NotAllowed(`${t.name} is beyond help.`);
    return t;
  };
  const near = (id: string, feet: number) => {
    if (id === heroId || !fight) return;
    const f = fieldOf(d.state);
    const a = f.pos[heroId];
    const b = f.pos[id];
    if (!a || !b || feetBetween(a, b) <= feet) return;
    const r = heroReach(d.state, heroId, sheet.speed);
    const stop = r && nearestStop(f, r.reach, (k) => r.stops.has(k), b, feet);
    if (!stop) throw new NotAllowed(`${d.who(id).name} is too far away.`);
    walk(d, input, heroId, stop.to, sheet.speed, dmRng);
  };
  const free = (label: string, dc: number | undefined, r: D20Roll, success?: boolean) =>
    d.push({
      type: "roll",
      actor: heroId,
      label,
      result: {
        kind: "d20",
        roll: r,
        ...(dc !== undefined ? { dc } : {}),
        ...(success !== undefined ? { success } : {}),
      },
    });
  const rollDice = (label: string, notation: string) => {
    const r = roll(notation, dice);
    d.push({ type: "roll", actor: heroId, label, result: { kind: "dice", roll: r } });
    return Math.max(0, r.total);
  };
  const healUp = (t: Combatant, amount: number, source: string) => {
    const was = t.hp.current;
    d.push({ type: "healed", actor: heroId, targetId: t.id, amount, source });
    const now = d.who(t.id).hp.current;
    return was <= 0
      ? ` and ${t.name === name ? "is" : t.name + " is"} back on their feet`
      : now >= t.hp.max
        ? " and is whole again"
        : "";
  };

  switch (action.type) {
    case "end-turn":
      needFight();
      d.push({ type: "turn.advanced", actor: heroId });
      return d.events;

    case "dodge":
      needFight();
      spend("action", "Dodge");
      stance(heroId, "dodging");
      d.say(`${name} sets their feet and watches every blade.`);
      return d.events;

    case "dash":
      needFight();
      spend("action", "Dash", { dash: sheet.speed });
      d.say(`${name} breaks into a run.`);
      return d.events;

    case "disengage":
      needFight();
      spend("action", "Disengage");
      stance(heroId, "disengaged");
      d.say(`${name} backs off with their guard up.`);
      return d.events;

    case "action-surge":
      needFight();
      if (sheet.class.id !== "fighter" || sheet.level < 2)
        throw new NotAllowed("Only a fighter of level 2 can do that.");
      spend("free", "Action Surge", { feature: "action-surge", refresh: true });
      d.say(`${name} digs deep and presses on. One more action!`);
      return d.events;

    case "rage":
      needFight();
      if (sheet.class.id !== "barbarian") throw new NotAllowed("Only a barbarian can rage.");
      spend("bonus", "Rage");
      stance(heroId, "raging");
      d.say(`${name} lets the fury in.`);
      return d.events;

    case "second-wind": {
      if (sheet.class.id !== "fighter") throw new NotAllowed("Only a fighter can do that.");
      if (hero.hp.current >= hero.hp.max) throw new NotAllowed(`${name} is not hurt.`);
      spend("bonus", "Second Wind", { feature: "second-wind" });
      const n = rollDice("Second Wind", `1d10+${sheet.level}`);
      d.say(`${name} catches their breath and recovers ${n}${healUp(hero, n, "Second Wind")}.`);
      return d.events;
    }

    case "lay-on-hands": {
      if (sheet.class.id !== "paladin") throw new NotAllowed("Only a paladin can do that.");
      const t = friend(action.targetId);
      if (t.hp.current >= t.hp.max) throw new NotAllowed(`${t.name} is not hurt.`);
      near(t.id, 5);
      spend("action", "Lay on Hands", { feature: "lay-on-hands" });
      const n = sheet.level * 5;
      d.say(`${name}'s hands glow. ${t.name} recovers ${n}${healUp(t, n, "Lay on Hands")}.`);
      return d.events;
    }

    case "help": {
      const t = friend(action.targetId);
      if (t.id === heroId) throw new NotAllowed("Choose someone else to help.");
      near(t.id, 5);
      spend("action", "Help");
      if (t.hp.current <= 0) {
        healUp(t, 1, "a helping hand");
        d.say(`${name} hauls ${t.name} back onto their feet.`);
      } else {
        needFight();
        stance(t.id, "helped");
        d.say(`${name} draws the enemy's eye. ${t.name} has advantage on their next attack.`);
      }
      return d.events;
    }

    case "hide": {
      needFight();
      spend("action", "Hide");
      const watch = Math.max(
        8,
        ...livingFoes(d.state).map((m) => {
          const st = input.rules.monsters[m.monsterId ?? ""];
          return st ? 10 + Math.floor((st.scores.wis - 10) / 2) : 10;
        }),
      );
      const r = rollD20({ modifier: sheet.skills.stealth.modifier }, dice);
      const ok = r.total >= watch;
      free("Stealth", watch, r, ok);
      if (ok) stance(heroId, "hidden");
      d.say(
        ok
          ? `${name} slips out of sight. The next attack has advantage.`
          : `${name} looks for cover, but they are still watching.`,
      );
      return d.events;
    }

    case "item": {
      const heals = healingItem(action.item);
      if (!heals) throw new NotAllowed("Tell the Dungeon Master how you use it.");
      if (!itemsLeft(sheet, hero).some((x) => x.item === action.item))
        throw new NotAllowed("You have none left.");
      const t = friend(action.targetId);
      if (t.hp.current >= t.hp.max) throw new NotAllowed(`${t.name} is not hurt.`);
      near(t.id, 5);
      spend(t.id === heroId ? "bonus" : "action", "Potion");
      d.push({ type: "item.used", actor: heroId, characterId: heroId, item: action.item });
      const n = rollDice("Potion of healing", heals);
      d.say(
        t.id === heroId
          ? `${name} drains the vial and recovers ${n}${healUp(t, n, "a potion")}.`
          : `${name} tips the vial to ${t.name}'s lips. ${t.name} recovers ${n}${healUp(t, n, "a potion")}.`,
      );
      return d.events;
    }

    case "attack": {
      needFight();
      const list = attacksOf(sheet);
      const w =
        list.find((a) => a.itemId === action.weapon) ??
        list.find((a) => planAttack(d.state, heroId, action.targetId, a, sheet.speed).ok) ??
        list[0]!;
      if (d.state.combat?.budget?.action) spend("action", w.name); // refuses, before any walking
      const plan = planAttack(d.state, heroId, action.targetId, w, sheet.speed);
      if (!plan.ok) throw new NotAllowed(`${plan.why}. Move closer, or pick another weapon.`);
      if (plan.approach) {
        walk(d, input, heroId, plan.approach.to, sheet.speed, dmRng);
        if (d.who(heroId).hp.current <= 0) {
          wrapUp(d, input, input.state);
          return d.events;
        }
      }
      spend("action", w.name);
      const foe = d.who(action.targetId);
      const r = rollD20({ modifier: w.attackBonus, mode: plan.mode }, dice);
      const hit = !r.isFumble && (r.isCritical || r.total >= foe.ac);
      const crit = hit && (r.isCritical || plan.autoCrit);
      free(`Attack: ${w.name} vs ${foe.name}`, foe.ac, r, hit);
      const sneaky =
        sheet.class.id === "rogue" &&
        (plan.ranged || w.properties.includes("finesse")) &&
        !has(d.state, heroId, "sneaked") &&
        (plan.mode === "advantage" ||
          (plan.mode === "normal" && allyBeside(d.state, heroId, foe.id)));
      if (has(d.state, heroId, "helped")) stance(heroId, "helped", false);
      if (has(d.state, heroId, "hidden")) stance(heroId, "hidden", false);
      if (!hit) {
        d.say(
          r.isFumble
            ? `${name} overreaches and the ${lower(w.name)} flies wide of ${foe.name}.`
            : `${name}'s ${lower(w.name)} ${pick(MISS, r.total)} ${foe.name}.`,
        );
        return d.events;
      }
      let notation = w.damage;
      if (sneaky) {
        notation += `+${Math.ceil(sheet.level / 2)}d6`;
        stance(heroId, "sneaked");
      }
      if (!plan.ranged && has(d.state, heroId, "raging")) notation += "+2";
      const n = rollDice(
        `${w.name} damage${sneaky ? " with Sneak Attack" : ""}${crit ? " (critical)" : ""}`,
        crit ? critNotation(notation) : notation,
      );
      const fell = hurtFoe(d, foe.id, n, w.damageType, `${name}'s ${w.name}`, crit);
      const left = fell ? "" : mood(d.who(foe.id));
      d.say(
        `${crit ? "A perfect strike! " : ""}${name}'s ${lower(w.name)} ${pick(HIT, n)} ${foe.name} for ${n}${
          fell ? ", and it falls" : left ? `. It ${left}` : ""
        }.`,
      );
      wrapUp(d, input, input.state);
      return d.events;
    }

    case "cast":
      return cast(d, input, sheet, hero, action, dice, dmRng, {
        spend,
        rollDice,
        free,
        healUp,
        near,
        stance,
      });
  }
}

function allyBeside(s: CampaignState, heroId: string, foeId: string): boolean {
  const f = fieldOf(s);
  const at = f.pos[foeId];
  return standing(s).some(
    (p) => p.id !== heroId && at && f.pos[p.id] && feetBetween(at, f.pos[p.id]!) <= 5,
  );
}

function cast(
  d: Draft,
  input: TacticsInput,
  sheet: CharacterSheet,
  hero: Combatant,
  action: Extract<HeroAction, { type: "cast" }>,
  dice: Dice,
  dmRng: Rng,
  x: {
    spend: (cost: "action" | "bonus", label: string) => void;
    rollDice: (label: string, notation: string) => number;
    free: (label: string, dc: number | undefined, r: D20Roll, ok?: boolean) => void;
    healUp: (t: Combatant, n: number, source: string) => string;
    near: (id: string, feet: number) => void;
    stance: (id: string, s: Stance, on?: boolean) => void;
  },
): NewEvent[] {
  const name = hero.name;
  const sp = castable(sheet, input.rules).find((s) => s.id === action.spellId);
  const sc = sheet.spellcasting;
  if (!sp || !sc)
    throw new NotAllowed("You can't cast that here. Tell the Dungeon Master instead.");
  const friendly = isFriendly(sp);
  if (!friendly && !d.state.combat) throw new NotAllowed("There is no foe to cast it at.");
  const { left } = slotsOf(sheet, hero);
  const slot =
    sp.level === 0
      ? 0
      : action.slot && action.slot >= sp.level && (left[action.slot - 1] ?? 0) > 0
        ? action.slot
        : slotFor(sp, left);
  if (slot === null)
    throw new NotAllowed("You have no spell slots left for that. Rest to regain them.");
  const targetId = action.targetId ?? (friendly ? hero.id : nearestFoe(d.state, hero.id)?.id) ?? "";
  if (friendly ? !d.state.party[targetId] : !d.state.monsters[targetId])
    throw new NotAllowed(friendly ? "Choose someone in the party." : "Choose a foe.");
  const range = spellRange(sp);
  if (range.feet <= 5) {
    if (friendly) x.near(targetId, 5);
    else {
      const plan = planAttack(
        d.state,
        hero.id,
        targetId,
        { range: "5 ft", properties: [] },
        sheet.speed,
      );
      if (!plan.ok) throw new NotAllowed(`${plan.why}. Move closer first.`);
      if (d.state.combat?.budget?.action) x.spend("action", sp.name);
      if (plan.approach) walk(d, input, hero.id, plan.approach.to, sheet.speed, dmRng);
      if (d.who(hero.id).hp.current <= 0) return d.events;
    }
  } else {
    const why = spellBlocked(d.state, hero.id, targetId, sp);
    if (why) throw new NotAllowed(`${why}. Move first.`);
  }
  x.spend(isBonusSpell(sp) ? "bonus" : "action", sp.name);
  if (slot > 0) d.push({ type: "slot.spent", actor: hero.id, characterId: hero.id, level: slot });

  const mod = sheet.modifiers[sc.ability];
  const amount = spellDice(sp, {
    casterLevel: sheet.level,
    ...(slot ? { slotLevel: slot } : {}),
    modifier: mod,
  });
  const e = sp.effect;

  if (!e || e.kind === "utility") {
    if (sp.id === "bless") {
      for (const p of standing(d.state).slice(0, 3)) x.stance(p.id, "helped");
      d.say(`${name} speaks a blessing. The party's next attacks have advantage.`);
    } else {
      x.stance(targetId, "hidden");
      d.say(`${d.who(targetId).name} fades from sight. Their next attack has advantage.`);
    }
    return d.events;
  }

  if (e.kind === "heal") {
    const many = /mass|prayer/.test(sp.id);
    const list = many
      ? Object.values(d.state.party)
          .filter((p) => !p.hp.dead)
          .slice(0, 6)
      : [d.who(targetId)];
    if (!many && list[0]!.hp.dead) throw new NotAllowed(`${list[0]!.name} is beyond help.`);
    const n = x.rollDice(sp.name, amount!.dice);
    const notes = list.map((t) => x.healUp(t, n, sp.name));
    d.say(
      many
        ? `Warm light washes over the party. Everyone recovers ${n}.`
        : `${name} casts ${sp.name}. ${list[0]!.name} recovers ${n}${notes[0]}.`,
    );
    return d.events;
  }

  // Everyone the spell can catch, the chosen one first
  const f = fieldOf(d.state);
  const centre = f.pos[targetId];
  const burst =
    e.kind === "save" && range.burst && centre
      ? livingFoes(d.state).filter(
          (m) =>
            m.id !== targetId && f.pos[m.id] && feetBetween(centre, f.pos[m.id]!) <= range.burst,
        )
      : [];
  const first = d.who(targetId);

  if (e.kind === "auto" && e.conditions?.includes("unconscious")) {
    let pool = x.rollDice(sp.name, amount!.dice);
    const slept: string[] = [];
    for (const m of livingFoes(d.state).sort((a, b) => a.hp.current - b.hp.current)) {
      if (m.hp.current > pool) break;
      pool -= m.hp.current;
      d.push({ type: "condition.added", actor: hero.id, targetId: m.id, condition: "unconscious" });
      slept.push(m.name);
    }
    d.say(
      slept.length
        ? `${name} murmurs, and ${slept.join(" and ")} ${slept.length > 1 ? "sink" : "sinks"} into sleep. A blow will wake them.`
        : `${name} murmurs, but the foes shake off the drowsiness.`,
    );
    return d.events;
  }

  if (e.kind === "auto") {
    const n = x.rollDice(
      sp.name,
      Array.from({ length: amount!.count }, () => amount!.dice).join("+"),
    );
    const fell = hurtFoe(d, first.id, n, e.damageType, `${name}'s ${sp.name}`);
    d.say(
      `${name}'s ${sp.name} strikes ${first.name} without fail, for ${n}${fell ? ", and it falls" : ""}.`,
    );
    wrapUp(d, input, input.state);
    return d.events;
  }

  if (e.kind === "attack") {
    const mode = spellMode(d.state, hero.id, targetId, sp);
    let total = 0;
    let hits = 0;
    let fell = false;
    for (let i = 0; i < amount!.count && !fell; i++) {
      const r = rollD20({ modifier: sc.attackBonus, mode: i ? "normal" : mode }, dice);
      const hit = !r.isFumble && (r.isCritical || r.total >= first.ac);
      x.free(`Attack: ${sp.name} vs ${first.name}`, first.ac, r, hit);
      if (!hit) continue;
      hits++;
      const n = x.rollDice(
        `${sp.name} damage${r.isCritical ? " (critical)" : ""}`,
        r.isCritical ? critNotation(amount!.dice) : amount!.dice,
      );
      total += n;
      fell = hurtFoe(d, first.id, n, e.damageType, `${name}'s ${sp.name}`, r.isCritical);
    }
    if (has(d.state, hero.id, "helped")) x.stance(hero.id, "helped", false);
    if (has(d.state, hero.id, "hidden")) x.stance(hero.id, "hidden", false);
    d.say(
      hits
        ? `${name}'s ${sp.name} hits ${first.name}${hits > 1 ? ` ${hits} times` : ""} for ${total}${fell ? ", and it falls" : ""}.`
        : `${name}'s ${sp.name} streaks past ${first.name}.`,
    );
    wrapUp(d, input, input.state);
    return d.events;
  }

  // Saving throw: damage first (the hero's dice), then each foe saves (the DM's dice)
  const n = amount ? x.rollDice(sp.name, amount.dice) : 0;
  const lines: string[] = [];
  for (const m of [first, ...burst]) {
    const saved = monsterSaves(d, input, m, e.save!, sc.saveDc, dmRng, sp.name);
    if (n && (!saved || e.onSave === "half")) {
      const dealt = saved ? Math.floor(n / 2) : n;
      const fell = hurtFoe(d, m.id, dealt, e.damageType, `${name}'s ${sp.name}`);
      lines.push(`${m.name} takes ${dealt}${fell ? " and falls" : ""}`);
    } else if (!saved && !n) {
      for (const c of e.conditions ?? ["restrained" as const])
        d.push({ type: "condition.added", actor: hero.id, targetId: m.id, condition: c });
      lines.push(`${m.name} is ${(e.conditions ?? ["restrained"]).join(" and ")}`);
    } else lines.push(`${m.name} resists`);
  }
  d.say(`${name} casts ${sp.name}. ${lines.join(", ")}.`);
  wrapUp(d, input, input.state);
  return d.events;
}

function monsterSaves(
  d: Draft,
  input: TacticsInput,
  m: Combatant,
  ability: "str" | "dex" | "con" | "int" | "wis" | "cha",
  dc: number,
  rng: Rng,
  label: string,
): boolean {
  const st = input.rules.monsters[m.monsterId ?? ""];
  const mod = st?.savingThrows?.[ability] ?? (st ? Math.floor((st.scores[ability] - 10) / 2) : 0);
  const eff = savingThrowEffect(m.conditions, ability);
  if (eff.autoFail) return false;
  const r = rollD20({ modifier: mod, mode: eff.mode }, rng);
  const ok = r.total >= dc;
  d.push({
    type: "roll",
    actor: m.id,
    label: `${ability.toUpperCase()} save vs ${label}`,
    result: { kind: "d20", roll: r, dc, success: ok },
  });
  return ok;
}

export function nearestFoe(s: CampaignState, heroId: string): Combatant | undefined {
  const f = fieldOf(s);
  const a = f.pos[heroId];
  const far = (id: string) => (a && f.pos[id] ? feetBetween(a, f.pos[id]!) : 0);
  return livingFoes(s).sort((x, y) => far(x.id) - far(y.id) || x.hp.current - y.hp.current)[0];
}

/* ---------- The foes ---------- */

const reachOf = (a: MonsterAction) => Number(/(\d+)/.exec(a.reach ?? "5")?.[1] ?? 5);
const isRanged = (a: MonsterAction) => /range|\//.test(a.reach ?? "");
const meleeOf = (m: Monster) => m.actions.find((a) => a.attackBonus !== undefined && !isRanged(a));

interface Blow {
  amount: number;
  damageType?: MonsterAction["damageType"];
  critical: boolean;
  /** What the attack roll came to. */
  reached: number;
}

/** Rage and blood both take the edge off a blow. */
function soak(d: Draft, input: TacticsInput, heroId: string, n: number, damageType?: string) {
  const race = input.sheets.find((x) => x.character.id === heroId)?.race;
  const weapon = /slashing|piercing|bludgeoning/.test(damageType ?? "");
  const halved =
    (has(d.state, heroId, "raging") && weapon) ||
    (damageType && race?.resistances?.some((r) => r === damageType));
  return halved ? Math.floor(n / 2) : n;
}

/** Rolls one monster attack against a hero. Null for a miss. Nothing is hurt yet. */
function monsterSwing(
  d: Draft,
  input: TacticsInput,
  foe: Combatant,
  act: MonsterAction,
  targetId: string,
  rng: Rng,
  ranged: boolean,
): Blow | null {
  const target = d.who(targetId);
  const ac = target.ac + (has(d.state, targetId, "shielded") ? 5 : 0);
  const might = foe.might ?? 1;
  const m = attackRollMode(foe.conditions, target.conditions, {
    ranged,
    withinFive: !ranged,
    extraDisadvantage: has(d.state, targetId, "dodging") || has(d.state, targetId, "hidden"),
  });
  const bonus = (act.attackBonus ?? 0) - Math.round((1 - might) * 4);
  const r = rollD20({ modifier: bonus, mode: m.mode }, rng);
  const hit = !r.isFumble && (r.isCritical || r.total >= ac);
  d.push({
    type: "roll",
    actor: foe.id,
    label: `Attack: ${act.name} vs ${target.name}`,
    result: { kind: "d20", roll: r, dc: ac, success: hit },
  });
  if (!hit || !act.damage) return null;
  const raw = roll(r.isCritical ? critNotation(act.damage) : act.damage, rng);
  d.push({
    type: "roll",
    actor: foe.id,
    label: `${act.name} damage${r.isCritical ? " (critical)" : ""}`,
    result: { kind: "dice", roll: raw },
  });
  const n = Math.max(1, Math.round(raw.total * might));
  return {
    amount: soak(d, input, targetId, n, act.damageType),
    ...(act.damageType ? { damageType: act.damageType } : {}),
    critical: r.isCritical,
    reached: r.total,
  };
}

/** A blow lands. Returns the damage dealt. */
function land(
  d: Draft,
  foe: Combatant,
  attack: string,
  targetId: string,
  b: Pick<Blow, "amount" | "damageType"> & { critical?: boolean },
): number {
  d.push({
    type: "damage.applied",
    actor: "dm",
    targetId,
    amount: b.amount,
    ...(b.damageType ? { damageType: b.damageType } : {}),
    ...(b.critical ? { critical: true } : {}),
    source: `${foe.name}'s ${attack}`,
  });
  return b.amount;
}

/** One monster attack nobody can answer. Returns the damage dealt (0 for a miss). */
function monsterStrike(
  d: Draft,
  input: TacticsInput,
  foe: Combatant,
  act: MonsterAction,
  targetId: string,
  rng: Rng,
  ranged: boolean,
): number {
  const blow = monsterSwing(d, input, foe, act, targetId, rng, ranged);
  return blow ? land(d, foe, act.name, targetId, blow) : 0;
}

/**
 * Who could answer a blow: a caster's Shield, a rogue's Uncanny Dodge, or a
 * friend beside the target who takes it for them. Only blows that matter are
 * worth stopping the fight for.
 */
function answersTo(d: Draft, input: TacticsInput, targetId: string, b: Blow): ReactionOption[] {
  const s = d.state;
  const target = d.who(targetId);
  const { pos } = fieldOf(s);
  const fells = b.amount >= target.hp.current + target.hp.temp;
  const able = (id: string) => {
    const c = s.party[id];
    return c && c.hp.current > 0 && !isIncapacitated(c.conditions) && !has(s, id, "reacted");
  };
  const out: ReactionOption[] = [];
  const own = input.sheets.find((x) => x.character.id === targetId);
  if (own && able(targetId) && (fells || b.amount >= target.hp.max / 5)) {
    const ac = target.ac + (has(s, targetId, "shielded") ? 5 : 0);
    if (
      /^(wizard|sorcerer)$/.test(own.class.id) &&
      !b.critical &&
      !has(s, targetId, "shielded") &&
      b.reached < ac + 5 &&
      slotsOf(own, target).left.some((n) => n > 0)
    )
      out.push({ characterId: targetId, kind: "shield" });
    if (own.class.id === "rogue" && own.level >= 5)
      out.push({ characterId: targetId, kind: "uncanny-dodge" });
  }
  if (fells || b.amount >= target.hp.max / 3)
    for (const p of standing(s)) {
      if (p.id === targetId || !able(p.id) || p.hp.current <= b.amount) continue;
      const a = pos[p.id];
      const t = pos[targetId];
      if (a && t && feetBetween(a, t) > 5) continue;
      out.push({ characterId: p.id, kind: "guard" });
    }
  return out;
}

type Run = HeldBlow["rest"] & { answered?: boolean };

/** Throws the strikes a foe has left, then ends its turn, unless a blow is held for an answer. */
function strikes(
  d: Draft,
  input: TacticsInput,
  foe: Combatant,
  act: MonsterAction,
  targetId: string,
  run: Run,
  rng: Rng,
): NewEvent[] {
  const target = d.who(targetId);
  while (run.left > 0 && d.who(targetId).hp.current > 0) {
    run.left--;
    const blow = monsterSwing(d, input, foe, act, targetId, rng, run.ranged);
    if (!blow) continue;
    const options = input.reactions ? answersTo(d, input, targetId, blow) : [];
    if (options.length) {
      const { answered: _, ...rest } = run;
      d.push({
        type: "reaction.offered",
        actor: foe.id,
        requestId: `react-${d.state.eventCount}`,
        foeId: foe.id,
        targetId,
        amount: blow.amount,
        ...(blow.damageType ? { damageType: blow.damageType } : {}),
        ...(blow.critical ? { critical: true } : {}),
        attack: act.name,
        options,
        rest,
      });
      return d.events;
    }
    run.total += land(d, foe, act.name, targetId, blow);
    run.landed++;
  }
  const down = d.who(targetId).hp.current <= 0;
  const what = lower(act.name);
  const { moved } = run;
  const lead = moved ? `${foe.name} closes on ${target.name}. ` : "";
  if (run.landed)
    d.say(
      `${lead}${moved ? "Its" : `${foe.name}'s`} ${what} hits ${moved ? "" : `${target.name} `}for ${run.total}${down ? `, and ${target.name} goes down!` : "."}`,
    );
  else if (!run.answered)
    d.say(
      `${lead}${moved ? "Its" : `${foe.name}'s`} ${what} misses${moved ? "" : ` ${target.name}`}.`,
    );
  d.push({ type: "turn.advanced", actor: foe.id });
  return d.events;
}

/** A hero steps in, or lets the blow land; then the foe finishes its turn. */
export function resolveReaction(
  input: TacticsInput,
  answer: { requestId: string; characterId: string; kind: ReactionKind | null },
  rng: Rng = Math.random,
): NewEvent[] {
  const held = input.state.reaction;
  if (!held || held.requestId !== answer.requestId)
    throw new NotAllowed("Too late, the moment has passed.");
  const mine = held.options.filter((o) => o.characterId === answer.characterId);
  if (!mine.length || (answer.kind && !mine.some((o) => o.kind === answer.kind)))
    throw new NotAllowed("You can't do that now.");
  const d = new Draft(input.state);
  const foe = d.who(held.foeId);
  const target = d.who(held.targetId);
  const hero = d.who(answer.characterId);
  d.push({
    type: "reaction.answered",
    actor: hero.id,
    requestId: held.requestId,
    characterId: hero.id,
    kind: answer.kind,
  });
  // Somebody else may still step in
  if (d.state.reaction) return d.events;
  const act = input.rules.monsters[foe.monsterId ?? ""]?.actions.find(
    (a) => a.name === held.attack,
  );
  const run: Run = { ...held.rest };
  const what = lower(held.attack);
  if (answer.kind) {
    run.answered = true;
    d.push({
      type: "stance.changed",
      actor: hero.id,
      targetId: hero.id,
      stance: "reacted",
      on: true,
    });
  }
  switch (answer.kind) {
    case "shield": {
      const sheet = input.sheets.find((x) => x.character.id === hero.id);
      const level = sheet ? slotsOf(sheet, hero).left.findIndex((n) => n > 0) + 1 : 1;
      d.push(
        { type: "slot.spent", actor: hero.id, characterId: hero.id, level: Math.max(1, level) },
        {
          type: "stance.changed",
          actor: hero.id,
          targetId: hero.id,
          stance: "shielded",
          on: true,
        },
      );
      d.say(`${hero.name} throws up a hand, and ${foe.name}'s ${what} breaks on a wall of light.`);
      break;
    }
    case "uncanny-dodge": {
      const n = land(d, foe, held.attack, hero.id, {
        ...held,
        amount: Math.floor(held.amount / 2),
      });
      d.say(`${hero.name} rolls with it. ${foe.name}'s ${what} does only ${n}.`);
      break;
    }
    case "guard": {
      const n = land(d, foe, held.attack, hero.id, {
        ...held,
        amount: soak(d, input, hero.id, held.amount, held.damageType),
      });
      d.say(
        `${hero.name} steps in front of ${target.name} and takes ${foe.name}'s ${what} for them: ${n}.`,
      );
      break;
    }
    default:
      run.total += land(d, foe, held.attack, target.id, held);
      run.landed++;
  }
  if (!act) {
    d.push({ type: "turn.advanced", actor: foe.id });
    return d.events;
  }
  return strikes(d, input, foe, act, target.id, run, rng);
}

/** Plays the current monster's whole turn: shake off, close in, strike, and pass on. */
export function monsterTurn(input: TacticsInput, rng: Rng = Math.random): NewEvent[] {
  const d = new Draft(input.state);
  const foe = currentTurn(d.state);
  if (!foe || foe.kind !== "monster") return [];
  const stat = input.rules.monsters[foe.monsterId ?? ""];
  const done = () => {
    d.push({ type: "turn.advanced", actor: foe.id });
    return d.events;
  };
  // Spells that hold a foe: it tries to break free at the start of its turn
  const held = foe.conditions.filter((c) => c !== "prone");
  if (held.length) {
    const r = rollD20({ modifier: stat ? Math.floor((stat.scores.con - 10) / 2) : 0 }, rng);
    const freed = r.total >= 13;
    if (freed)
      for (const c of held)
        d.push({ type: "condition.removed", actor: "dm", targetId: foe.id, condition: c });
    const stuck = !freed && (isIncapacitated(foe.conditions) || foe.conditions.includes("charmed"));
    if (stuck) {
      d.say(`${foe.name} is ${held.join(" and ")} and does nothing.`);
      return done();
    }
    if (freed) d.say(`${foe.name} shakes itself free.`);
  }
  if (foe.conditions.includes("prone"))
    d.push({ type: "condition.removed", actor: "dm", targetId: foe.id, condition: "prone" });

  const f = fieldOf(d.state);
  const here = f.pos[foe.id];
  const visible = standing(d.state).filter((p) => !has(d.state, p.id, "hidden"));
  const prey = visible.length ? visible : standing(d.state);
  if (!prey.length || !stat) return done();
  const attacks = stat.actions.filter((a) => a.attackBonus !== undefined);
  const melee = meleeOf(stat);
  const shot = attacks.find(isRanged);
  const times = (() => {
    const multi = stat.actions.find((a) => /multiattack/i.test(a.name))?.description ?? "";
    // A foe weakened for a small party gets a single attack
    if ((foe.might ?? 1) < 1) return 1;
    return /three/i.test(multi) ? 3 : /two|twice/i.test(multi) ? 2 : 1;
  })();

  let target = prey[0]!;
  let act: MonsterAction | undefined = attacks[0];
  let ranged = false;
  let moved = false;
  if (f.map && here) {
    const speed =
      Number(/(\d+)/.exec(stat.speed)?.[1] ?? 30) * speedMultiplier(d.who(foe.id).conditions);
    const { foes: heroesAt, all } = crowd(d.state, f, "monster", foe.id);
    const free = (k: string) => !all.has(k);
    const blocked = (p: Pt) => heroesAt.has(cellKey(p));
    const near = [...prey].sort(
      (a, b) =>
        feetBetween(here, f.pos[a.id]!) - feetBetween(here, f.pos[b.id]!) ||
        a.hp.current - b.hp.current,
    );
    const go = (to: Pt) => {
      moved = true;
      d.push({ type: "token.moved", actor: foe.id, tokenId: foe.id, x: to.x, y: to.y });
    };
    const reach = reachFrom(f.map, here, speed, blocked);
    act = undefined;
    if (melee)
      for (const t of near) {
        const stop = nearestStop(f, reach, free, f.pos[t.id]!, reachOf(melee));
        if (!stop) continue;
        target = t;
        act = melee;
        if (cellKey(stop.to) !== cellKey(here)) go(stop.to);
        break;
      }
    if (!act && shot)
      for (const t of near) {
        const at = f.pos[t.id]!;
        if (feetBetween(here, at) > reachOf(shot) || !lineOfSight(f.map, here, at)) continue;
        target = t;
        act = shot;
        ranged = true;
        break;
      }
    if (!act) {
      // Nobody in reach: run at the nearest hero for as far as the legs allow
      const goal = f.pos[near[0]!.id]!;
      const long = reachFrom(f.map, here, 300, blocked);
      const stop = nearestStop(f, long, free, goal, 5);
      const path = stop && long.path(stop.to);
      const to = path
        ?.filter((p) => (long.cost.get(cellKey(p)) ?? Infinity) <= speed * 2 && free(cellKey(p)))
        .at(-1);
      if (to && cellKey(to) !== cellKey(here)) {
        go(to);
        d.say(`${foe.name} runs at ${near[0]!.name}.`);
      } else d.say(`${foe.name} circles, looking for a way in.`);
      return done();
    }
  }
  if (!act) {
    d.say(`${foe.name} hisses and holds its ground.`);
    return done();
  }
  return strikes(
    d,
    input,
    foe,
    act,
    target.id,
    { left: times, ranged, moved, total: 0, landed: 0 },
    rng,
  );
}

/* ---------- Turns that need nobody's say-so ---------- */

/**
 * The next thing the rules can settle on their own: a foe's turn, a call for
 * a death save, passing over the fallen. Null when a player or the DM is up.
 */
export function autoStep(
  input: TacticsInput,
  recent: GameEvent[],
  rng: Rng = Math.random,
): NewEvent[] | null {
  const s = input.state;
  if (!s.combat || s.reaction || Object.keys(s.pendingChecks).length) return null;
  const d = new Draft(s);
  if (!livingFoes(s).length) {
    d.push({ type: "combat.ended", actor: "system" });
    return d.events;
  }
  // The whole party is down: that is a story moment, so it goes to the DM.
  if (Object.keys(s.party).length && !standing(s).length) return null;
  const now = currentTurn(s);
  if (!now) {
    d.push({ type: "turn.advanced", actor: "dm" });
    return d.events;
  }
  if (now.kind === "monster") return monsterTurn(input, rng);
  const at = recent.findIndex((e) => e.type === "death-save" && e.targetId === now.id);
  // Told once. A hero who woke is up again, and the turn is theirs.
  const told = at >= 0 && recent.slice(at).some((e) => e.type === "narration");
  if (told && now.hp.current > 0) return null;
  const save = recent[at];
  if (save?.type === "death-save") {
    if (now.hp.current > 0) d.say(`${now.name} gasps awake, clinging to life by a thread!`);
    else {
      const { successes, failures } = now.hp.deathSaves;
      d.say(
        now.hp.dead
          ? `${now.name} is still.`
          : now.hp.stable
            ? `${now.name}'s breathing steadies. They will live.`
            : save.natural >= 10
              ? `${now.name} holds on. ${successes} of 3 saves.`
              : `${now.name} slips further. ${failures} of 3 failures. Someone help them!`,
      );
      d.push({ type: "turn.advanced", actor: "dm" });
    }
    return d.events;
  }
  if (now.hp.current > 0) return null;
  if (now.hp.dead || now.hp.stable) {
    d.push({ type: "turn.advanced", actor: "dm" });
    return d.events;
  }
  d.push({
    type: "check.requested",
    actor: "dm",
    requestId: `death-${s.eventCount}`,
    characterId: now.id,
    label: "Death saving throw",
    kind: "death",
    ability: "con",
    dc: 10,
    mode: "normal",
  });
  return d.events;
}

/* ---------- Helping the player ---------- */

/** What a good friend at the table would say you could do now, in one line. */
export function tacticalTip(input: TacticsInput, heroId: string): string | null {
  const s = input.state;
  const sheet = input.sheets.find((x) => x.character.id === heroId);
  const me = s.party[heroId];
  if (!s.combat || !sheet || !me || currentTurn(s)?.id !== heroId || me.hp.current <= 0)
    return null;
  const b = s.combat.budget;
  const feet = feetLeft(s, heroId, sheet.speed);
  const down = Object.values(s.party).find(
    (p) => p.id !== heroId && p.hp.current <= 0 && !p.hp.dead,
  );
  const low = me.hp.current / me.hp.max <= 0.4;
  if (b?.action) {
    if (!b.bonus && low && canSecondWind(sheet, me))
      return "Second Wind is a bonus action. Use it before you end your turn.";
    return feet > 0
      ? `Your action is spent. You can still walk ${feet} ft, or end your turn.`
      : "You have done all you can. End your turn.";
  }
  if (down) return `${down.name} is down. Help gets them back on their feet.`;
  if (low) {
    if (!b?.bonus && canSecondWind(sheet, me))
      return "You are badly hurt. Second Wind heals you and leaves your action free.";
    if (!b?.bonus && itemsLeft(sheet, me).some((x) => healingItem(x.item)))
      return "You are badly hurt. Drink a potion, then attack.";
  }
  const best = livingFoes(s)
    .flatMap((foe) =>
      attacksOf(sheet).map((w) => {
        const plan = planAttack(s, heroId, foe.id, w, sheet.speed);
        return { foe, w, plan, odds: plan.ok ? hitChance(w.attackBonus, foe.ac, plan.mode) : 0 };
      }),
    )
    .filter((x) => x.plan.ok)
    .sort(
      (x, y) =>
        worth(y.odds, y.w.damage) - worth(x.odds, x.w.damage) ||
        x.foe.hp.current - y.foe.hp.current,
    )[0];
  const caster = sheet.spellcasting;
  const zap = caster
    ? castable(sheet, input.rules)
        .filter((sp) => sp.level === 0 && sp.effect?.kind === "attack")
        .flatMap((sp) =>
          livingFoes(s)
            .filter((foe) => !spellBlocked(s, heroId, foe.id, sp))
            .map((foe) => {
              const odds = hitChance(caster.attackBonus, foe.ac, spellMode(s, heroId, foe.id, sp));
              return { sp, foe, odds, worth: worth(odds, sp.effect!.dice ?? "0") };
            }),
        )
        .sort((x, y) => y.worth - x.worth || x.foe.hp.current - y.foe.hp.current)[0]
    : undefined;
  if (zap && (!best || zap.worth > worth(best.odds, best.w.damage)))
    return `${zap.sp.name} can reach ${zap.foe.name}: ${zap.odds}% to hit, and it costs no slot.`;
  if (!best) return "No foe in reach. Move closer, or Dash to cover more ground.";
  return `${best.foe.name} is your best target: ${best.odds}% to hit with your ${lower(best.w.name)}${best.plan.approach ? ", and you will walk up to it" : ""}.`;
}
export const canSecondWind = (sheet: CharacterSheet, c: Combatant) =>
  sheet.class.id === "fighter" &&
  !c.featuresUsed?.includes("second-wind") &&
  c.hp.current < c.hp.max;

/** Damage a cantrip or weapon does on an average try: how good an option it is. */
export const worth = (odds: number, dice: string) => (odds / 100) * diceStats(dice).average;

/**
 * Reads a spoken or typed line as one of the standard actions, so "I shoot
 * the second goblin" works like the button. Null for anything inventive,
 * which is the DM's to judge.
 */
export function parseHeroAction(
  text: string,
  input: TacticsInput,
  heroId: string,
): HeroAction | null {
  const s = input.state;
  const sheet = input.sheets.find((x) => x.character.id === heroId);
  if (!s.combat || !sheet) return null;
  const t = ` ${text
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;
  const foes = livingFoes(s);
  const foe =
    foes.find((m) => t.includes(` ${m.name.toLowerCase()} `)) ??
    foes.find((m) => t.includes(m.name.toLowerCase().replace(/ \d+$/, ""))) ??
    nearestFoe(s, heroId);
  const ally = Object.values(s.party).find(
    (p) => p.id !== heroId && t.includes(` ${p.name.toLowerCase()} `),
  );
  const spell = castable(sheet, input.rules).find((sp) => t.includes(` ${sp.name.toLowerCase()} `));
  if (spell) {
    const targetId = isFriendly(spell) ? (ally?.id ?? heroId) : foe?.id;
    return targetId ? { type: "cast", spellId: spell.id, targetId } : null;
  }
  if (/ (end|finish|pass)( my)? turn | i('m| am) done | i pass /.test(t))
    return { type: "end-turn" };
  if (/ second wind /.test(t)) return { type: "second-wind" };
  if (/ action surge /.test(t)) return { type: "action-surge" };
  if (/ (rage|raging) /.test(t) && sheet.class.id === "barbarian") return { type: "rage" };
  if (/ (drink|quaff|use|give) .*potion /.test(t)) {
    const item = itemsLeft(sheet, s.party[heroId]).find((x) => healingItem(x.item))?.item;
    if (item) return { type: "item", item, ...(ally ? { targetId: ally.id } : {}) };
  }
  if (/ dodge /.test(t)) return { type: "dodge" };
  if (/ dash | sprint /.test(t)) return { type: "dash" };
  if (/ disengage | back off /.test(t)) return { type: "disengage" };
  if (/^ (i )?(try to )?hide /.test(t)) return { type: "hide" };
  if (/ (help|aid) /.test(t) && ally) return { type: "help", targetId: ally.id };
  // "I swing from the chandelier and hit it" is a stunt, not a plain attack
  const plain = t.trim().split(" ").length <= 12;
  if (
    plain &&
    foe &&
    / (attack|strike|hit|swing at|shoot|stab|slash|fire at|smash|punch|kill) /.test(t)
  ) {
    const weapon =
      attacksOf(sheet).find((a) => t.includes(a.name.toLowerCase())) ??
      (/ (shoot|fire at) /.test(t)
        ? attacksOf(sheet).find((a) => weaponRange(a).ranged)
        : undefined);
    return { type: "attack", targetId: foe.id, ...(weapon ? { weapon: weapon.itemId } : {}) };
  }
  return null;
}

/** Plays known faces first (from the phone), then rolls fresh ones if the dice differ. */
export function replayFaces(faces: number[], rng: Rng = Math.random): FaceSource {
  let i = 0;
  return (sides) => {
    const f = faces[i++];
    return f !== undefined && Number.isInteger(f) && f >= 1 && f <= sides
      ? f
      : Math.floor(rng() * sides) + 1;
  };
}
