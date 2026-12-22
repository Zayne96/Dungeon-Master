/**
 * Turns a DM turn into validated game events. Anything that names an unknown
 * hero, monster or rule is dropped and reported, so a model mistake can never
 * corrupt the campaign. Dice the DM "rolls" (monster attacks, HP, initiative)
 * are rolled here with the engine, never invented by the model.
 */
import {
  CONDITIONS,
  DAMAGE_TYPES,
  SKILLS,
  abilityModifier,
  attackRoll,
  critNotation,
  diceStats,
  freshHitPoints,
  parseDice,
  roll,
  rollD20,
  type CampaignState,
  type Condition,
  type DamageType,
  type DistributiveOmit,
  type GameEvent,
  type Rng,
  type Ruleset,
} from "@dnd/rules-engine";
import {
  generateMap,
  isEmptyPlan,
  normalizePlan,
  planScene,
  seedFrom,
  type GameMap,
} from "@dnd/mapgen";
import { spotsNear, cellKey } from "./board.js";
import type { DmInput } from "./context.js";
import { scenePoints } from "./explore.js";
import type { DmAction, DmTurn } from "./schema.js";

export type NewEvent = DistributiveOmit<GameEvent, "id" | "at">;

export interface AppliedTurn {
  events: NewEvent[];
  rejected: { action: DmAction; reason: string }[];
}

const isDamageType = (t: string): t is DamageType =>
  (DAMAGE_TYPES as readonly string[]).includes(t);
const isCondition = (c: string): c is Condition => (CONDITIONS as readonly string[]).includes(c);

export function applyDmTurn(turn: DmTurn, input: DmInput, rules: Ruleset, rng: Rng): AppliedTurn {
  const s: CampaignState = input.state;
  const events: NewEvent[] = [];
  const rejected: AppliedTurn["rejected"] = [];
  const monsters = { ...s.monsters };
  const exists = (id: string) => Boolean(s.party[id] || monsters[id]);
  let reqN = 0;
  let chapter = s.chapter ?? 0;
  let stirred = s.danger ?? 0;
  // The board foes arrive on: a scene set earlier in the same turn counts.
  let boardAt = s.scene?.map;
  let positions = s.positions;
  const partySize = Object.keys(s.party).length;
  const freeSpot = () => {
    if (!boardAt) return undefined;
    const map: GameMap = generateMap(boardAt.kind, boardAt.seed, boardAt.plan);
    const taken = new Set(Object.values(positions).map(cellKey));
    for (const p of map.start.slice(0, partySize)) taken.add(cellKey(p));
    return [...spotsNear(map, partySize), ...map.foes].find((p) => !taken.has(cellKey(p)));
  };
  const reqId = () => `req-${s.eventCount}-${++reqN}`;

  if (turn.narration.trim())
    events.push({
      type: "narration",
      actor: "dm",
      speaker: turn.speaker || "Narrator",
      text: turn.narration.trim(),
      mood: turn.mood,
      ...(turn.suggestions.length ? { suggestions: turn.suggestions.slice(0, 3) } : {}),
    });

  for (const a of turn.actions) {
    const reject = (reason: string) => rejected.push({ action: a, reason });
    switch (a.type) {
      case "request_check": {
        if (!s.party[a.characterId]) {
          reject("unknown hero");
          break;
        }
        const skill = a.skill && (SKILLS as string[]).includes(a.skill) ? a.skill : undefined;
        events.push({
          type: "check.requested",
          actor: "dm",
          requestId: reqId(),
          characterId: a.characterId,
          label: a.label,
          kind: a.kind,
          ability: a.ability,
          ...(skill ? { skill } : {}),
          dc: a.dc,
          mode: a.mode,
          ...(a.stakes?.trim() ? { stakes: a.stakes.trim().slice(0, 120) } : {}),
        });
        break;
      }
      case "request_roll": {
        if (!s.party[a.characterId]) {
          reject("unknown hero");
          break;
        }
        try {
          parseDice(a.dice);
        } catch {
          reject("bad dice");
          break;
        }
        events.push({
          type: "check.requested",
          actor: "dm",
          requestId: reqId(),
          characterId: a.characterId,
          label: a.label,
          kind: "roll",
          dice: a.dice,
        });
        break;
      }
      case "spawn_monsters": {
        const m = rules.monsters[a.monsterId];
        if (!m) {
          reject("unknown monster");
          break;
        }
        for (let i = 0; i < a.count; i++) {
          let n = 1;
          while (monsters[`${m.id}-${n}`]) n++;
          const instanceId = `${m.id}-${n}`;
          const might = a.might && a.might < 1 ? Math.max(0.2, a.might) : 1;
          const maxHp = Math.max(1, Math.round(roll(m.hp, rng).total * might));
          // A weakened foe is easier to hit, too
          const ac = m.ac - Math.round((1 - might) * 5);
          const defenses = {
            ...(m.resistances?.length ? { resistances: m.resistances } : {}),
            ...(m.immunities?.length ? { immunities: m.immunities } : {}),
            ...(m.vulnerabilities?.length ? { vulnerabilities: m.vulnerabilities } : {}),
          };
          monsters[instanceId] = {
            id: instanceId,
            kind: "monster",
            name: `${m.name} ${n}`,
            monsterId: m.id,
            hp: freshHitPoints(maxHp),
            ac,
            conditions: [],
          };
          events.push({
            type: "monster.spawned",
            actor: "dm",
            instanceId,
            monsterId: m.id,
            name: `${m.name} ${n}`,
            maxHp,
            ac,
            ...(Object.keys(defenses).length ? { defenses } : {}),
            ...(might < 1 ? { might } : {}),
          });
          const spot = freeSpot();
          if (spot) {
            positions = { ...positions, [instanceId]: { x: spot.x, y: spot.y } };
            events.push({
              type: "token.moved",
              actor: "dm",
              tokenId: instanceId,
              x: spot.x,
              y: spot.y,
            });
          }
        }
        break;
      }
      case "monster_attack": {
        const inst = monsters[a.instanceId];
        const m = inst?.monsterId ? rules.monsters[inst.monsterId] : undefined;
        const target = s.party[a.targetId] ?? monsters[a.targetId];
        if (!inst || !m) {
          reject("unknown monster instance");
          break;
        }
        if (!target) {
          reject("unknown target");
          break;
        }
        const act =
          m.actions.find((x) => x.name.toLowerCase() === a.action.toLowerCase()) ??
          m.actions.find((x) => x.attackBonus !== undefined);
        if (!act) {
          reject("monster has no such action");
          break;
        }
        if (act.save && s.party[a.targetId]) {
          events.push({
            type: "check.requested",
            actor: "dm",
            requestId: reqId(),
            characterId: a.targetId,
            label: `${act.save.ability.toUpperCase()} save vs ${inst.name}'s ${act.name}`,
            kind: "save",
            ability: act.save.ability,
            dc: act.save.dc,
            mode: "normal",
          });
          break;
        }
        if (act.attackBonus === undefined) {
          reject("action is not an attack");
          break;
        }
        const atk = attackRoll({ attackBonus: act.attackBonus, targetAc: target.ac }, rng);
        events.push({
          type: "roll",
          actor: inst.id,
          label: `${act.name} vs ${target.name}`,
          result: { kind: "d20", roll: atk, dc: target.ac, success: atk.hit },
        });
        if (atk.hit && act.damage) {
          const dmg = roll(atk.isCritical ? critNotation(act.damage) : act.damage, rng);
          events.push({
            type: "roll",
            actor: inst.id,
            label: `${act.name} damage${atk.isCritical ? " (critical)" : ""}`,
            result: { kind: "dice", roll: dmg },
          });
          events.push({
            type: "damage.applied",
            actor: "dm",
            targetId: target.id,
            amount: Math.max(0, dmg.total),
            ...(act.damageType ? { damageType: act.damageType } : {}),
            critical: atk.isCritical,
            source: `${inst.name}'s ${act.name}`,
          });
        }
        break;
      }
      case "apply_damage": {
        if (!exists(a.targetId)) {
          reject("unknown target");
          break;
        }
        events.push({
          type: "damage.applied",
          actor: "dm",
          targetId: a.targetId,
          amount: a.amount,
          ...(isDamageType(a.damageType) ? { damageType: a.damageType } : {}),
          source: a.source,
        });
        break;
      }
      case "heal":
        if (!exists(a.targetId)) {
          reject("unknown target");
          break;
        }
        events.push({
          type: "healed",
          actor: "dm",
          targetId: a.targetId,
          amount: a.amount,
          source: a.source,
        });
        break;
      case "condition": {
        if (!exists(a.targetId)) {
          reject("unknown target");
          break;
        }
        const c = a.condition.toLowerCase();
        if (!isCondition(c)) {
          reject("unknown condition");
          break;
        }
        events.push({
          type: a.op === "add" ? "condition.added" : "condition.removed",
          actor: "dm",
          targetId: a.targetId,
          condition: c,
        });
        break;
      }
      case "start_combat": {
        if (s.combat) {
          reject("combat already running");
          break;
        }
        const order: { id: string; initiative: number; tie: number }[] = [];
        for (const h of input.heroes) {
          if (!s.party[h.id]) continue;
          const r = rollD20({ modifier: h.initiative }, rng);
          order.push({ id: h.id, initiative: r.total, tie: h.initiative });
        }
        for (const inst of Object.values(monsters)) {
          const m = inst.monsterId ? rules.monsters[inst.monsterId] : undefined;
          const mod = m ? abilityModifier(m.scores.dex) : 0;
          order.push({ id: inst.id, initiative: rollD20({ modifier: mod }, rng).total, tie: mod });
        }
        order.sort((x, y) => y.initiative - x.initiative || y.tie - x.tie);
        events.push({
          type: "combat.started",
          actor: "dm",
          order: order.map(({ id, initiative }) => ({ id, initiative })),
        });
        break;
      }
      case "end_combat":
        if (!s.combat) {
          reject("no combat running");
          break;
        }
        events.push({ type: "combat.ended", actor: "dm" });
        break;
      case "next_turn":
        if (!s.combat) {
          reject("no combat running");
          break;
        }
        events.push({ type: "turn.advanced", actor: "dm" });
        break;
      case "remove_monster":
        if (!monsters[a.instanceId]) {
          reject("unknown monster instance");
          break;
        }
        delete monsters[a.instanceId];
        events.push({ type: "monster.removed", actor: "dm", instanceId: a.instanceId });
        break;
      case "award_xp": {
        const ids = Object.keys(s.party);
        if (!ids.length) {
          reject("no heroes");
          break;
        }
        events.push({
          type: "xp.awarded",
          actor: "dm",
          amount: a.amount,
          characterIds: ids,
          reason: a.reason,
        });
        break;
      }
      case "give_item":
        if (!s.party[a.characterId]) {
          reject("unknown hero");
          break;
        }
        events.push({
          type: "item.gained",
          actor: "dm",
          characterId: a.characterId,
          item: a.item,
          qty: a.qty,
        });
        break;
      case "gold":
        if (!s.party[a.characterId]) {
          reject("unknown hero");
          break;
        }
        events.push({
          type: "gold.changed",
          actor: "dm",
          characterId: a.characterId,
          amount: a.amount,
        });
        break;
      case "quest":
        events.push({
          type: "quest.updated",
          actor: "dm",
          questId: a.questId,
          title: a.title,
          status: a.status,
          ...(a.note ? { note: a.note } : {}),
        });
        break;
      case "set_scene": {
        const map = a.map === "none" ? undefined : sceneMap(a, input, rng);
        if (map && JSON.stringify(map) !== JSON.stringify(boardAt)) positions = {};
        boardAt = map;
        const board = map ? generateMap(map.kind, map.seed, map.plan) : null;
        const points = [
          ...(a.points ?? []).slice(0, 8).map((p, i) => ({
            id: `dm:${i}`,
            kind: p.kind,
            label: p.label.slice(0, 60),
            ...(p.sub ? { sub: p.sub.slice(0, 80) } : {}),
          })),
          ...scenePoints(a.title, input.book, s, board, chapter),
        ];
        events.push({
          type: "scene.set",
          actor: "dm",
          title: a.title,
          description: a.description,
          ...(map ? { map } : {}),
          ambience: a.ambience,
          ...(points.length ? { points } : {}),
        });
        break;
      }
      case "journal":
        events.push({ type: "journal.entry", actor: "dm", text: a.text });
        break;
      case "chapter": {
        const book = input.book;
        if (!book) {
          reject("no adventure book at this table");
          break;
        }
        const ch = book.chapters[a.chapter];
        if (!ch) {
          reject(`the book has chapters 0 to ${book.chapters.length - 1}`);
          break;
        }
        chapter = a.chapter;
        events.push({ type: "chapter.reached", actor: "dm", chapter: a.chapter, title: ch.title });
        break;
      }
      case "rest":
        if (s.combat) {
          reject("no resting in a fight");
          break;
        }
        events.push({
          type: "rest.taken",
          actor: "dm",
          kind: a.kind,
          characterIds: Object.keys(s.party),
        });
        break;
      case "whisper":
        if (!s.party[a.characterId] || !a.text.trim()) {
          reject("unknown hero");
          break;
        }
        events.push({
          type: "whisper",
          actor: "dm",
          characterId: a.characterId,
          text: a.text.trim(),
          ...(a.secret?.trim() ? { secret: a.secret.trim() } : {}),
        });
        break;
      case "danger":
        stirred = Math.max(0, Math.min(3, stirred + a.by));
        events.push({
          type: "danger.changed",
          actor: "dm",
          level: stirred,
          ...(a.reason ? { reason: a.reason } : {}),
        });
        break;
      case "visited":
        events.push({ type: "point.visited", actor: "dm", pointId: a.pointId });
        break;
      case "grant_advantage":
      case "spend":
        if (!s.party[a.characterId] || !s.combat) {
          reject(s.combat ? "unknown hero" : "no combat running");
          break;
        }
        events.push(
          a.type === "spend"
            ? {
                type: "action.used",
                actor: a.characterId,
                characterId: a.characterId,
                cost: a.cost,
                name: a.reason,
              }
            : {
                type: "stance.changed",
                actor: "dm",
                targetId: a.characterId,
                stance: "helped",
                on: true,
              },
        );
        break;
    }
  }
  return { events, rejected };
}

/** Average of a dice expression, for UIs that preview damage. */
export const averageOf = (dice: string) => diceStats(dice).average;

/**
 * The board for a new scene. A scene from the adventure book brings the
 * book's layout and a seed from its name, so the same place looks the same
 * whenever the party returns; otherwise the layout is read from the words.
 */
export function sceneMap(
  a: Extract<DmAction, { type: "set_scene" }>,
  input: DmInput,
  rng: () => number,
): { kind: string; seed: number; plan?: Record<string, unknown> } {
  const norm = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const book = input.book;
  const fromBook = book?.chapters
    .flatMap((c) => c.scenes)
    .find((sc) => norm(sc.title) === norm(a.title));
  const read = planScene(`${a.title}. ${a.description}. ${fromBook?.description ?? ""}`);
  const plan = {
    ...read.plan,
    ...normalizePlan(fromBook?.layout),
    ...normalizePlan(a.layout),
  };
  const seed =
    fromBook && book ? seedFrom(`${book.id}:${norm(fromBook.title)}`) : Math.floor(rng() * 2 ** 31);
  return { kind: a.map, seed, ...(isEmptyPlan(plan) ? {} : { plan: { ...plan } }) };
}
