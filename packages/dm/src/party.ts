/**
 * What the players settle among themselves, before the Dungeon Master is
 * asked: that everyone is here, whether the party moves on, who lends a hand
 * with a roll and who steps in front of a blow.
 */
import type { CampaignState } from "@dnd/rules-engine";
import { z } from "zod";
import type { NewEvent } from "./apply.js";
import { NotAllowed, resolveReaction, type TacticsInput } from "./combat.js";
import type { Rng } from "@dnd/rules-engine";

const id = z.string().min(1).max(120);
const ids = z.array(id).min(1).max(8);

export const partyMoveSchema = z.discriminatedUnion("type", [
  /** Ready (or not) for the story to open. */
  z.object({ type: z.literal("ready"), characterIds: ids, on: z.boolean() }),
  /** Open the story with whoever is here. */
  z.object({ type: z.literal("begin") }),
  /** Yes, let's go. */
  z.object({ type: z.literal("agree"), characterIds: ids }),
  /** Not yet. */
  z.object({ type: z.literal("stay"), characterId: id }),
  /** Go without waiting for the rest, once they have had a fair chance to answer. */
  z.object({ type: z.literal("go") }),
  z.object({ type: z.literal("help"), requestId: id, characterId: id }),
  z.object({
    type: z.literal("react"),
    requestId: id,
    characterId: id,
    kind: z.enum(["shield", "uncanny-dodge", "guard"]).nullable(),
  }),
]);
export type PartyMove = z.infer<typeof partyMoveSchema>;

export const parsePartyMove = (raw: unknown): PartyMove => {
  const r = partyMoveSchema.safeParse(raw);
  if (!r.success) throw new NotAllowed("The table doesn't know that move.");
  return r.data;
};

/** How long the others have to answer before the party may leave without them, in ms. */
export const LEAVE_WAIT = 12_000;

/** Everyone whose word counts when the party decides. */
export const voters = (s: CampaignState): string[] =>
  Object.values(s.party)
    .filter((p) => !p.hp.dead)
    .map((p) => p.id);

/** Would these words take the whole party somewhere else? */
export function leavesPlace(s: CampaignState, text: string, pointId?: string): boolean {
  if (!s.scene || s.combat) return false;
  if (pointId) return s.scene.points?.find((p) => p.id === pointId)?.kind === "way";
  return /^\s*(?:ok(?:ay)?,?\s+)?(?:let'?s\s+|we\s+|i\s+)?(?:head (?:on|back|to|for|out)|move on|press on|set off|travel|continue|onwards?|go (?:back|on|to)|turn back|return to|leave(?: here| this place)?\s*[.!]?\s*$|bring the tale)/i.test(
    text,
  );
}

const depart = (s: CampaignState): NewEvent[] => {
  const d = s.departure!;
  return [
    { type: "departure.closed", actor: d.by, left: true },
    {
      type: "player.said",
      actor: d.by,
      characterId: d.by,
      text: d.text,
      via: d.via,
      ...(d.pointId ? { pointId: d.pointId } : {}),
    },
  ];
};

/** One hero asks to move on. They leave at once when nobody else has a say. */
export function proposeLeaving(
  s: CampaignState,
  by: string,
  text: string,
  via: "voice" | "text",
  pointId: string | undefined,
  agreed: string[],
): NewEvent[] | null {
  const yes = new Set([by, ...agreed]);
  if (s.departure && s.departure.text === text) for (const x of s.departure.agreed) yes.add(x);
  if (voters(s).every((x) => yes.has(x))) return null;
  return [
    {
      type: "departure.proposed",
      actor: by,
      characterId: by,
      text,
      via,
      ...(pointId ? { pointId } : {}),
      agreed: [...yes],
    },
  ];
}

/** Settles a party move. Throws `NotAllowed` with a reason a player can act on. */
export function resolvePartyMove(
  input: TacticsInput,
  move: PartyMove,
  now: number,
  rng: Rng = Math.random,
): NewEvent[] {
  const s = input.state;
  const known = (list: string[]) => {
    const here = list.filter((x) => s.party[x]);
    if (!here.length) throw new NotAllowed("That hero is not at this table.");
    return here;
  };
  switch (move.type) {
    case "ready": {
      if (!s.gathering) return [];
      const mine = known(move.characterIds);
      const events: NewEvent[] = mine.map((x) => ({
        type: "ready.changed",
        actor: x,
        characterId: x,
        on: move.on,
      }));
      const ready = new Set([...(s.ready ?? []), ...mine]);
      if (move.on && voters(s).every((x) => ready.has(x)))
        events.push({ type: "story.begun", actor: "system" });
      return events;
    }
    case "begin":
      if (!s.gathering) return [];
      if (!voters(s).length) throw new NotAllowed("Nobody has taken a seat yet.");
      return [{ type: "story.begun", actor: "system" }];
    case "agree": {
      if (!s.departure) return [];
      const mine = known(move.characterIds);
      const yes = new Set([...s.departure.agreed, ...mine]);
      return [
        { type: "departure.agreed", actor: mine[0]!, characterIds: mine },
        ...(voters(s).every((x) => yes.has(x)) ? depart(s) : []),
      ];
    }
    case "stay": {
      if (!s.departure) return [];
      const [who] = known([move.characterId]);
      return [
        { type: "departure.closed", actor: who!, left: false },
        {
          type: "narration",
          actor: "dm",
          speaker: "Narrator",
          text:
            who === s.departure.by
              ? `${s.party[who!]!.name} thinks better of it. You stay a while.`
              : `${s.party[who!]!.name} is not done here yet.`,
          aside: true,
        },
      ];
    }
    case "go":
      if (!s.departure) return [];
      if (now - Date.parse(s.departure.at) < LEAVE_WAIT)
        throw new NotAllowed("Give the others a moment to answer.");
      return depart(s);
    case "help": {
      const p = s.pendingChecks[move.requestId];
      if (!p) throw new NotAllowed("That roll is already made.");
      const [who] = known([move.characterId]);
      const why = cannotHelp(s, move.requestId, who!);
      if (why) throw new NotAllowed(why);
      return [
        { type: "check.helped", actor: who!, requestId: move.requestId, characterId: who! },
        {
          type: "narration",
          actor: "dm",
          speaker: "Narrator",
          text: `${s.party[who!]!.name} lends ${s.party[p.characterId]?.name ?? "a friend"} a hand.`,
          aside: true,
        },
      ];
    }
    case "react":
      return resolveReaction(input, move, rng);
  }
}

/** Why a hero can't help with a waiting roll, or null when they can. */
export function cannotHelp(s: CampaignState, requestId: string, heroId: string): string | null {
  const p = s.pendingChecks[requestId];
  const me = s.party[heroId];
  if (!p || !me) return "That roll is already made.";
  if (p.characterId === heroId) return "You can't help yourself.";
  if (p.kind !== "check" || s.combat) return "This one they have to do alone.";
  if (p.helpedBy?.length) return "Somebody is already helping.";
  if (me.hp.current <= 0) return "You are in no state to help.";
  return null;
}
