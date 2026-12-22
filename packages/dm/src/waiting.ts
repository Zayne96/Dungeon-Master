/**
 * Who the table is waiting on. Turns are asynchronous: players drift in and
 * out over days, so the server uses this to decide whom to nudge, and every
 * screen uses it to say whose move it is.
 */
import { currentTurn, type CampaignState } from "@dnd/rules-engine";

export interface Waiting {
  /** "roll": a roll was called for; "turn": a hero's combat turn; "anyone": free play; "dm": the DM is due;
   * "gather": players are still taking their seats; "vote": the party is asked to move on;
   * "react": somebody could step in front of a blow. */
  kind: "roll" | "turn" | "anyone" | "dm" | "gather" | "vote" | "react";
  /** Heroes whose move it is (empty for "dm"; every hero for "anyone"). */
  heroIds: string[];
  /** A short reason, written for a notification. */
  reason: string;
  /** Changes whenever the thing being waited for changes, so nudges are sent once. */
  key: string;
}

export function waitingOn(state: CampaignState, dmBusy = false): Waiting {
  const heroes = Object.keys(state.party);
  if (state.gathering) {
    const ids = heroes.filter((h) => !state.ready?.includes(h));
    return {
      kind: "gather",
      heroIds: ids,
      reason: "The table is ready when you are",
      key: `gather:${heroes.join(",")}`,
    };
  }
  if (state.reaction) {
    const { requestId, options } = state.reaction;
    return {
      kind: "react",
      heroIds: [...new Set(options.map((o) => o.characterId))],
      reason: "A blow is coming. Will you step in?",
      key: `react:${requestId}`,
    };
  }
  if (dmBusy || !state.scene) return { kind: "dm", heroIds: [], reason: "", key: "dm" };
  const pending = Object.entries(state.pendingChecks);
  if (pending.length) {
    const ids = [...new Set(pending.map(([, p]) => p.characterId))];
    const labels = pending.map(([, p]) => p.label);
    return {
      kind: "roll",
      heroIds: ids,
      reason: `The Dungeon Master calls for ${labels.join(", ")}`,
      key: `roll:${pending.map(([id]) => id).join(",")}`,
    };
  }
  if (state.combat) {
    const t = currentTurn(state);
    if (t?.kind === "monster") return { kind: "dm", heroIds: [], reason: "", key: "dm" };
    if (t)
      return {
        kind: "turn",
        heroIds: [t.id],
        reason: `Round ${state.combat.round}: it is ${t.name}'s turn`,
        key: `turn:${state.combat.round}:${state.combat.turn}`,
      };
  }
  if (state.departure) {
    const { by, agreed, at } = state.departure;
    return {
      kind: "vote",
      heroIds: heroes.filter((h) => !agreed.includes(h) && !state.party[h]!.hp.dead),
      reason: `${state.party[by]?.name ?? "Someone"} wants to move on. Are you ready?`,
      key: `vote:${at}`,
    };
  }
  return {
    kind: "anyone",
    heroIds: heroes,
    reason: "The story waits for someone to act",
    key: `anyone:${state.scene.title}`,
  };
}
