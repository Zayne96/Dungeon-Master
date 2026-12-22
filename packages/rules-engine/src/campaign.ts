/**
 * Campaign state as a pure fold over events. The server is authoritative and
 * runs this reducer; clients run the same reducer to render. Undo = re-fold
 * without the undone event.
 */
import {
  applyDamage,
  deathSave,
  freshHitPoints,
  grantTempHp,
  heal,
  type Defenses,
  type HitPointState,
} from "./hitpoints.js";
import type { Condition } from "./conditions.js";
import type { GameEvent, HeldBlow, RollEvent, ScenePoint, Stance } from "./events.js";

export interface Combatant {
  id: string;
  kind: "pc" | "monster";
  name: string;
  hp: HitPointState;
  ac: number;
  conditions: Condition[];
  defenses?: Defenses;
  monsterId?: string;
  level?: number;
  slots?: number[];
  slotsUsed?: number[];
  xp?: number;
  gold?: number;
  items?: { item: string; qty: number }[];
  passivePerception?: number;
  /** Items from the hero's own kit that are used up, by id. */
  itemsUsed?: Record<string, number>;
  /** Once-per-rest features already spent. */
  featuresUsed?: string[];
  might?: number;
}

/** What the creature whose turn it is has already spent. */
export interface TurnBudget {
  /** Feet moved this turn. */
  moved: number;
  /** Extra feet from Dash. */
  dash: number;
  action: boolean;
  bonus: boolean;
}

const freshTurn = (): TurnBudget => ({ moved: 0, dash: 0, action: false, bonus: false });

export interface StoryEntry {
  id: string;
  at: string;
  kind: "narration" | "player" | "roll" | "system";
  speaker: string;
  text: string;
}

export interface CampaignState {
  id: string;
  name: string;
  seed: number;
  tone?: string;
  premise?: string;
  /** Adventure book in play, and the chapter the party is in. */
  bookId?: string;
  chapter: number;
  scene: {
    title: string;
    description: string;
    map?: { kind: string; seed: number; plan?: Record<string, unknown> };
    ambience?: string;
    points?: ScenePoint[];
    /** Points already dealt with. */
    visited?: string[];
  } | null;
  party: Record<string, Combatant>;
  monsters: Record<string, Combatant>;
  positions: Record<string, { x: number; y: number }>;
  fog: Record<string, true>;
  combat: {
    round: number;
    turn: number;
    order: { id: string; initiative: number }[];
    /** Missing in games saved before turns were tracked. */
    budget?: TurnBudget;
    stances?: Record<string, Stance[]>;
  } | null;
  pendingChecks: Record<
    string,
    {
      characterId: string;
      label: string;
      dc?: number;
      mode?: string;
      ability?: string;
      skill?: string;
      kind?: "check" | "save" | "attack" | "roll" | "death";
      dice?: string;
      stakes?: string;
      helpedBy?: string[];
    }
  >;
  /** The story has not opened yet: the table is waiting for its players. */
  gathering?: boolean;
  /** Heroes whose players are ready for the story to open. */
  ready?: string[];
  /** Somebody wants to move on, and who agrees so far. */
  departure?: {
    by: string;
    text: string;
    via: "voice" | "text";
    pointId?: string;
    agreed: string[];
    at: string;
  } | null;
  /** What heroes have been told in private, by event id. */
  whispers?: Record<string, { characterId: string; text: string; secret?: string; shared?: true }>;
  /** Trouble stirred up, 0 to 3. */
  danger?: number;
  /** A blow held while heroes decide whether to step in. */
  reaction?: HeldBlow | null;
  quests: Record<
    string,
    { title: string; status: "active" | "completed" | "failed"; notes: string[] }
  >;
  journal: string[];
  story: StoryEntry[];
  eventCount: number;
  lastEventAt?: string;
}

export function emptyCampaign(id = "campaign"): CampaignState {
  return {
    id,
    name: "",
    seed: 0,
    chapter: 0,
    scene: null,
    party: {},
    monsters: {},
    positions: {},
    fog: {},
    combat: null,
    pendingChecks: {},
    quests: {},
    journal: [],
    story: [],
    eventCount: 0,
  };
}

function who(s: CampaignState, id: string): Combatant | undefined {
  return s.party[id] ?? s.monsters[id];
}

function withCombatant(
  s: CampaignState,
  id: string,
  fn: (c: Combatant) => Combatant,
): CampaignState {
  if (s.party[id]) return { ...s, party: { ...s.party, [id]: fn(s.party[id]!) } };
  if (s.monsters[id]) return { ...s, monsters: { ...s.monsters, [id]: fn(s.monsters[id]!) } };
  return s;
}

function story(
  s: CampaignState,
  e: GameEvent,
  kind: StoryEntry["kind"],
  speaker: string,
  text: string,
): CampaignState {
  return { ...s, story: [...s.story, { id: e.id, at: e.at, kind, speaker, text }] };
}

function describeRoll(e: RollEvent): string {
  if (e.result.kind === "d20") {
    const r = e.result.roll;
    const outcome =
      e.result.success === undefined ? "" : e.result.success ? " (success)" : " (failure)";
    return `${e.label}: ${r.total} (d20 ${r.natural}${r.modifier ? (r.modifier > 0 ? ` + ${r.modifier}` : ` - ${-r.modifier}`) : ""})${outcome}`;
  }
  return `${e.label}: ${e.result.roll.total}`;
}

const conditionsCleared = (hp: HitPointState, c: Condition[]): Condition[] =>
  hp.current > 0
    ? c.filter((x) => x !== "unconscious")
    : c.includes("unconscious")
      ? c
      : [...c, "unconscious"];

export function applyCampaignEvent(state: CampaignState, e: GameEvent): CampaignState {
  let s: CampaignState = { ...state, eventCount: state.eventCount + 1, lastEventAt: e.at };
  switch (e.type) {
    case "note":
      return story(s, e, "system", e.actor, e.text);
    case "roll": {
      if (e.answers && s.pendingChecks[e.answers]) {
        const { [e.answers]: _, ...rest } = s.pendingChecks;
        s = { ...s, pendingChecks: rest };
      }
      return story(s, e, "roll", who(s, e.actor)?.name ?? e.actor, describeRoll(e));
    }
    case "campaign.created":
      return {
        ...s,
        name: e.name,
        seed: e.seed,
        ...(e.tone ? { tone: e.tone } : {}),
        ...(e.premise ? { premise: e.premise } : {}),
        ...(e.bookId ? { bookId: e.bookId } : {}),
        ...(e.gather ? { gathering: true } : {}),
      };
    case "ready.changed": {
      const others = (s.ready ?? []).filter((x) => x !== e.characterId);
      return { ...s, ready: e.on ? [...others, e.characterId] : others };
    }
    case "story.begun":
      return { ...s, gathering: false, ready: [] };
    case "departure.proposed":
      return {
        ...s,
        departure: {
          by: e.characterId,
          text: e.text,
          via: e.via,
          ...(e.pointId ? { pointId: e.pointId } : {}),
          agreed: [...new Set([e.characterId, ...e.agreed])],
          at: e.at,
        },
      };
    case "departure.agreed":
      return s.departure
        ? {
            ...s,
            departure: {
              ...s.departure,
              agreed: [...new Set([...s.departure.agreed, ...e.characterIds])],
            },
          }
        : s;
    case "departure.closed":
      return { ...s, departure: null };
    case "whisper":
      return {
        ...s,
        whispers: {
          ...s.whispers,
          [e.id]: {
            characterId: e.characterId,
            text: e.text,
            ...(e.secret ? { secret: e.secret } : {}),
          },
        },
      };
    case "whisper.shared": {
      const w = s.whispers?.[e.whisperId];
      return w ? { ...s, whispers: { ...s.whispers, [e.whisperId]: { ...w, shared: true } } } : s;
    }
    case "check.helped": {
      const p = s.pendingChecks[e.requestId];
      if (!p || p.helpedBy?.length || p.characterId === e.characterId) return s;
      return {
        ...s,
        pendingChecks: {
          ...s.pendingChecks,
          [e.requestId]: {
            ...p,
            helpedBy: [e.characterId],
            mode: p.mode === "disadvantage" ? "normal" : "advantage",
          },
        },
      };
    }
    case "danger.changed":
      return { ...s, danger: Math.max(0, Math.min(3, Math.round(e.level))) };
    case "reaction.offered": {
      const { type: _t, id: _i, at: _a, actor: _c, ...blow } = e;
      return { ...s, reaction: blow };
    }
    case "reaction.answered": {
      if (s.reaction?.requestId !== e.requestId) return s;
      const options = s.reaction.options.filter((o) => o.characterId !== e.characterId);
      return { ...s, reaction: e.kind || !options.length ? null : { ...s.reaction, options } };
    }
    case "chapter.reached":
      return { ...s, chapter: Math.max(0, Math.floor(e.chapter)) };
    case "party.joined":
      return {
        ...s,
        party: {
          ...s.party,
          [e.characterId]: {
            id: e.characterId,
            kind: "pc",
            name: e.name,
            hp: freshHitPoints(e.maxHp),
            ac: e.ac,
            conditions: [],
            level: e.level,
            slots: e.slots ?? [],
            slotsUsed: (e.slots ?? []).map(() => 0),
            xp: 0,
            gold: 0,
            items: [],
            ...(e.passivePerception ? { passivePerception: e.passivePerception } : {}),
          },
        },
      };
    case "party.left": {
      const { [e.characterId]: _, ...party } = s.party;
      return { ...s, party, ready: (s.ready ?? []).filter((x) => x !== e.characterId) };
    }
    case "narration":
      return story(s, e, "narration", e.speaker, e.text);
    case "player.said":
      return story(s, e, "player", s.party[e.characterId]?.name ?? e.characterId, e.text);
    case "scene.set": {
      const scene = {
        title: e.title,
        description: e.description,
        ...(e.map ? { map: e.map } : {}),
        ...(e.ambience ? { ambience: e.ambience } : {}),
        ...(e.points ? { points: e.points } : {}),
      };
      const mapChanged =
        e.map &&
        (e.map.seed !== s.scene?.map?.seed ||
          e.map.kind !== s.scene?.map?.kind ||
          JSON.stringify(e.map.plan ?? null) !== JSON.stringify(s.scene?.map?.plan ?? null));
      return { ...s, scene, departure: null, ...(mapChanged ? { fog: {}, positions: {} } : {}) };
    }
    case "check.requested":
      return {
        ...s,
        pendingChecks: {
          ...s.pendingChecks,
          [e.requestId]: {
            characterId: e.characterId,
            label: e.label,
            ...(e.dc !== undefined ? { dc: e.dc } : {}),
            ...(e.mode ? { mode: e.mode } : {}),
            ...(e.ability ? { ability: e.ability } : {}),
            ...(e.skill ? { skill: e.skill } : {}),
            ...(e.kind ? { kind: e.kind } : {}),
            ...(e.dice ? { dice: e.dice } : {}),
            ...(e.stakes ? { stakes: e.stakes } : {}),
          },
        },
      };
    case "monster.spawned":
      return {
        ...s,
        monsters: {
          ...s.monsters,
          [e.instanceId]: {
            id: e.instanceId,
            kind: "monster",
            name: e.name,
            monsterId: e.monsterId,
            hp: freshHitPoints(e.maxHp),
            ac: e.ac,
            conditions: [],
            ...(e.defenses ? { defenses: e.defenses } : {}),
            ...(e.might ? { might: e.might } : {}),
          },
        },
        positions: e.position ? { ...s.positions, [e.instanceId]: e.position } : s.positions,
      };
    case "monster.removed": {
      const { [e.instanceId]: _, ...monsters } = s.monsters;
      const order = s.combat?.order.filter((o) => o.id !== e.instanceId);
      // Removing someone earlier in the order must not skip whoever is up.
      const gone = s.combat?.order.findIndex((o) => o.id === e.instanceId) ?? -1;
      const turn = s.combat ? s.combat.turn - (gone >= 0 && gone < s.combat.turn ? 1 : 0) : 0;
      return {
        ...s,
        monsters,
        ...(s.combat && order
          ? {
              combat: {
                ...s.combat,
                order,
                turn: Math.min(turn, Math.max(0, order.length - 1)),
              },
            }
          : {}),
      };
    }
    case "combat.started": {
      const order = [...e.order].sort((a, b) => b.initiative - a.initiative);
      return {
        ...s,
        departure: null,
        combat: { round: 1, turn: 0, order, budget: freshTurn(), stances: {} },
      };
    }
    case "turn.advanced": {
      if (!s.combat || s.combat.order.length === 0) return s;
      const next = s.combat.turn + 1;
      const wrap = next >= s.combat.order.length;
      const turn = wrap ? 0 : next;
      const was = s.combat.order[s.combat.turn]?.id;
      const now = s.combat.order[turn]?.id;
      // Dodging lasts until your next turn; disengaging only until this one ends.
      const stances: Record<string, Stance[]> = {};
      for (const [id, list] of Object.entries(s.combat.stances ?? {})) {
        const keep = list.filter(
          (x) =>
            !(id === was && (x === "disengaged" || x === "sneaked")) &&
            !(id === now && (x === "dodging" || x === "reacted" || x === "shielded")),
        );
        if (keep.length) stances[id] = keep;
      }
      return {
        ...s,
        combat: {
          ...s.combat,
          turn,
          round: s.combat.round + (wrap ? 1 : 0),
          budget: freshTurn(),
          stances,
        },
      };
    }
    case "combat.ended":
      return { ...s, combat: null, reaction: null };
    case "damage.applied":
      return withCombatant(s, e.targetId, (c) => {
        const opts: Parameters<typeof applyDamage>[2] = { critical: Boolean(e.critical) };
        if (e.damageType) opts.type = e.damageType;
        if (c.defenses) opts.defenses = c.defenses;
        const hp = applyDamage(c.hp, e.amount, opts);
        return {
          ...c,
          hp,
          conditions: c.kind === "pc" ? conditionsCleared(hp, c.conditions) : c.conditions,
        };
      });
    case "healed":
      return withCombatant(s, e.targetId, (c) => {
        const hp = heal(c.hp, e.amount);
        return { ...c, hp, conditions: conditionsCleared(hp, c.conditions) };
      });
    case "temp-hp.granted":
      return withCombatant(s, e.targetId, (c) => ({ ...c, hp: grantTempHp(c.hp, e.amount) }));
    case "death-save":
      return withCombatant(s, e.targetId, (c) => {
        const hp = deathSave(c.hp, e.natural);
        return { ...c, hp, conditions: conditionsCleared(hp, c.conditions) };
      });
    case "condition.added":
      return withCombatant(s, e.targetId, (c) =>
        c.conditions.includes(e.condition)
          ? c
          : { ...c, conditions: [...c.conditions, e.condition] },
      );
    case "condition.removed":
      return withCombatant(s, e.targetId, (c) => ({
        ...c,
        conditions: c.conditions.filter((x) => x !== e.condition),
      }));
    case "token.moved": {
      const positions = { ...s.positions, [e.tokenId]: { x: e.x, y: e.y } };
      const up = s.combat?.order[s.combat.turn]?.id === e.tokenId;
      if (!s.combat || !up || !e.feet) return { ...s, positions };
      const budget = s.combat.budget ?? freshTurn();
      return {
        ...s,
        positions,
        combat: { ...s.combat, budget: { ...budget, moved: budget.moved + e.feet } },
      };
    }
    case "action.used": {
      if (e.feature)
        s = withCombatant(s, e.characterId, (c) => ({
          ...c,
          featuresUsed: [...new Set([...(c.featuresUsed ?? []), e.feature!])],
        }));
      if (!s.combat) return s;
      const budget = { ...(s.combat.budget ?? freshTurn()) };
      if (e.cost === "action") budget.action = true;
      if (e.cost === "bonus") budget.bonus = true;
      if (e.refresh) budget.action = false;
      budget.dash += e.dash ?? 0;
      return { ...s, combat: { ...s.combat, budget } };
    }
    case "stance.changed": {
      if (!s.combat) return s;
      const old = s.combat.stances?.[e.targetId] ?? [];
      const list = e.on ? [...new Set([...old, e.stance])] : old.filter((x) => x !== e.stance);
      return {
        ...s,
        combat: { ...s.combat, stances: { ...s.combat.stances, [e.targetId]: list } },
      };
    }
    case "point.visited":
      return s.scene
        ? {
            ...s,
            scene: {
              ...s.scene,
              visited: [...new Set([...(s.scene.visited ?? []), e.pointId])],
            },
          }
        : s;
    case "item.used":
      return withCombatant(s, e.characterId, (c) => {
        // Found items go first, then the kit the hero came with.
        const found = c.items?.find((x) => x.item === e.item && x.qty > 0);
        if (found)
          return {
            ...c,
            items: c
              .items!.map((x) => (x === found ? { ...x, qty: x.qty - 1 } : x))
              .filter((x) => x.qty > 0),
          };
        return {
          ...c,
          itemsUsed: { ...c.itemsUsed, [e.item]: (c.itemsUsed?.[e.item] ?? 0) + 1 },
        };
      });
    case "fog.revealed": {
      const fog = { ...s.fog };
      for (const [x, y] of e.cells) fog[`${x},${y}`] = true;
      return { ...s, fog };
    }
    case "slot.spent":
      return withCombatant(s, e.characterId, (c) => {
        const used = [...(c.slotsUsed ?? [])];
        const i = e.level - 1;
        // Tables that never recorded the hero's slots trust the caller, who has the sheet.
        if (!c.slots?.length || (c.slots[i] ?? 0) > (used[i] ?? 0)) used[i] = (used[i] ?? 0) + 1;
        return { ...c, slotsUsed: Array.from(used, (n) => n ?? 0) };
      });
    case "rest.taken": {
      let next = s;
      for (const id of e.characterIds) {
        next = withCombatant(next, id, (c) =>
          e.kind === "long"
            ? {
                ...c,
                hp: { ...freshHitPoints(c.hp.max) },
                conditions: c.conditions.filter((x) => x !== "unconscious"),
                slotsUsed: (c.slots ?? []).map(() => 0),
                featuresUsed: [],
              }
            : { ...c, featuresUsed: (c.featuresUsed ?? []).filter((f) => f === "lay-on-hands") },
        );
      }
      return next;
    }
    case "xp.awarded": {
      let next = s;
      const share = Math.floor(e.amount / Math.max(1, e.characterIds.length));
      for (const id of e.characterIds)
        next = withCombatant(next, id, (c) => ({ ...c, xp: (c.xp ?? 0) + share }));
      return next;
    }
    case "item.gained":
      return withCombatant(s, e.characterId, (c) => {
        const items = [...(c.items ?? [])];
        const i = items.findIndex((x) => x.item === e.item);
        if (i >= 0) items[i] = { item: e.item, qty: items[i]!.qty + e.qty };
        else items.push({ item: e.item, qty: e.qty });
        return { ...c, items: items.filter((x) => x.qty > 0) };
      });
    case "gold.changed":
      return withCombatant(s, e.characterId, (c) => ({
        ...c,
        gold: Math.max(0, (c.gold ?? 0) + e.amount),
      }));
    case "quest.updated": {
      const prev = s.quests[e.questId];
      return {
        ...s,
        quests: {
          ...s.quests,
          [e.questId]: {
            title: e.title,
            status: e.status,
            notes: [...(prev?.notes ?? []), ...(e.note ? [e.note] : [])],
          },
        },
      };
    }
    case "journal.entry":
      return { ...s, journal: [...s.journal, e.text] };
    case "event.undone":
      return s; // handled by foldCampaign, which drops undone events before folding
  }
}

/** Folds a full log, honouring undo markers (an undone event is skipped, as is the marker). */
export function foldCampaign(events: readonly GameEvent[], id?: string): CampaignState {
  const undone = new Set(
    events.filter((e) => e.type === "event.undone").map((e) => (e as { eventId: string }).eventId),
  );
  return events
    .filter((e) => e.type !== "event.undone" && !undone.has(e.id))
    .reduce(applyCampaignEvent, emptyCampaign(id));
}

/** The combatant whose turn it is, if in combat. */
export function currentTurn(s: CampaignState): Combatant | undefined {
  if (!s.combat) return undefined;
  const entry = s.combat.order[s.combat.turn];
  return entry ? who(s, entry.id) : undefined;
}

export function combatant(s: CampaignState, id: string): Combatant | undefined {
  return who(s, id);
}
