import { chapel as book } from "@dnd/content";
import {
  check,
  EventLog,
  foldCampaign,
  SKILL_NAMES,
  SKILLS,
  type CharacterSheet,
  type GameEvent,
  type Skill,
  type Rng,
} from "@dnd/rules-engine";

export type Ruling = { text: string; skill?: Skill; dc?: number; pass?: string; fail?: string };
export type Game = {
  version: 1;
  hero: string;
  events: GameEvent[];
  pending?: {
    id: string;
    skill: Skill;
    dc: number;
    bonus: number;
    pass: string;
    fail: string;
    improvised: boolean;
  };
};
export function start(sheet: CharacterSheet): Game {
  const log = new EventLog<GameEvent>();
  const id = sheet.character.id;
  log.append({ type: "campaign.created", name: book.name, seed: 1, actor: "dm" });
  log.append({
    type: "party.joined",
    characterId: id,
    name: sheet.character.name,
    maxHp: sheet.maxHp,
    ac: sheet.armorClass.value,
    level: sheet.level,
    actor: id,
  });
  log.append({ type: "item.gained", actor: "dm", characterId: id, item: book.receipt, qty: 1 });
  log.append({
    type: "quest.updated",
    actor: "dm",
    title: "Find the source of the bell",
    questId: "chapel",
    status: "active",
  });
  arrive(log, "road", id);
  return { version: 1, hero: id, events: [...log.all()] };
}
function arrive(log: EventLog<GameEvent>, target: string, id: string) {
  const room = book.rooms[target]!;
  log.append({
    type: "scene.set",
    actor: "dm",
    title: room.title,
    description: room.body,
    map: { kind: target, seed: 1 },
  });
  log.append({ type: "narration", speaker: "Dungeon Master", actor: "dm", text: room.body });
  if (room.clue && !log.all().some((e) => e.type === "journal.entry" && e.text === room.clue))
    log.append({ type: "journal.entry", actor: "dm", text: room.clue });
  for (const [item, qty] of [
    [room.item, 1],
    [room.spent, -1],
  ] as const)
    if (item) log.append({ type: "item.gained", actor: "dm", characterId: id, item, qty });
  if (room.finale)
    log.append({
      type: "quest.updated",
      actor: "dm",
      title: "Find the source of the bell",
      questId: "chapel",
      status: "completed",
      note: room.title,
    });
}
export function view(game: Game) {
  const state = foldCampaign(game.events);
  const here = state.scene!.map!.kind;
  const room = book.rooms[here]!;
  const visited = new Set(
    game.events.flatMap((e) => (e.type === "scene.set" ? [e.map!.kind] : [])),
  );
  const items = state.party[game.hero]!.items!.map((x) => x.item);
  const signal = items.includes(book.rubbing) || visited.has("boat");
  const choices = room.choices
    .filter((c) => {
      if (c.to === "gift") return items.includes(book.receipt);
      if (c.to === "unlocked") return items.includes(book.key);
      if (c.to === "cipher") return !visited.has("cipher") && !visited.has("smear");
      if (c.to === "ferry") return signal;
      if (c.to === "escape") return Boolean(c.check) !== items.includes(book.rubbing);
      if (c.to === "stair") return visited.has("promise");
      return true;
    })
    .map((c) => {
      let to = c.to;
      if (to === "road") to = "return";
      if (to === "widow" && visited.has("gift")) to = "welcome";
      if (to === "landing" && visited.has("unlocked")) to = "unlocked";
      return { ...c, to };
    });
  // Revisiting a solved tower keeps the ladder and its original discovery.
  if (here === "tower" && visited.has("cipher"))
    choices.unshift({ label: "Take the service ladder", icon: "lantern", to: "vault" });
  return { state, room, items, choices, visited, here };
}

export function ruling(raw: unknown): Ruling {
  const x = raw as Ruling;
  const valid = (s: unknown) => typeof s === "string" && s.trim().length > 0 && s.length <= 950;
  if (!x || !valid(x.text)) throw Error("Expected a short narration.");
  if (!x.skill) return { text: x.text };
  if (
    !SKILLS.includes(x.skill) ||
    !Number.isInteger(x.dc) ||
    x.dc! < 5 ||
    x.dc! > 25 ||
    !valid(x.pass) ||
    !valid(x.fail)
  )
    throw Error("Invalid DM check.");
  return { text: x.text, skill: x.skill, dc: x.dc, pass: x.pass, fail: x.fail };
}
export function act(
  game: Game,
  sheet: CharacterSheet,
  action: number | { input: string; reply: Ruling | number },
): Game {
  const { room, choices } = view(game);
  if (game.pending || room.finale || sheet.character.id !== game.hero) return game;
  const log = new EventLog(game.events);
  const selection = typeof action === "number" ? action : action.reply;
  const choice = typeof selection === "number" ? choices[selection] : undefined;
  const reply = typeof selection === "object" ? ruling(selection) : undefined;
  if (!choice && !reply) return game;
  log.append({
    type: "player.said",
    text: typeof action === "number" ? choice!.label : action.input,
    characterId: game.hero,
    actor: game.hero,
    via: "text",
  });
  if (reply)
    log.append({ type: "narration", speaker: "Dungeon Master", actor: "dm", text: reply.text });
  const trial =
    choice?.check ??
    (reply?.skill
      ? { skill: reply.skill, dc: reply.dc!, pass: reply.pass!, fail: reply.fail! }
      : undefined);
  let pending;
  if (trial) {
    const id = "check-" + game.events.length;
    const { skill, dc } = trial;
    pending = { ...trial, id, bonus: sheet.skills[skill].modifier, improvised: !!reply };
    log.append({
      type: "check.requested",
      actor: "dm",
      requestId: id,
      characterId: game.hero,
      label: SKILL_NAMES[skill],
      skill,
      dc,
    });
  } else if (choice) arrive(log, choice.to, game.hero);
  return { ...game, events: [...log.all()], pending };
}

export function answer(game: Game, id: string, rng?: Rng): Game {
  const p = game.pending;
  if (!p || id !== p.id || !view(game).state.pendingChecks[id]) return game;
  const log = new EventLog(game.events);
  const roll = check({ modifier: p.bonus, dc: p.dc }, rng);
  log.append({
    type: "roll",
    answers: id,
    actor: game.hero,
    label: SKILL_NAMES[p.skill],
    result: { kind: "d20", roll, dc: p.dc, success: roll.success },
  });
  const outcome = roll.success ? p.pass : p.fail;
  if (p.improvised)
    log.append({ type: "narration", actor: "dm", speaker: "Dungeon Master", text: outcome });
  else arrive(log, outcome, game.hero);
  return { ...game, events: [...log.all()], pending: undefined };
}
export function parseReply(raw: unknown, count: number) {
  const index = (raw as { choice?: number })?.choice;
  if (index === undefined || index === null) return ruling(raw);
  if (!Number.isInteger(index) || index < 0 || index >= count) throw Error("Unknown action.");
  return index;
}
