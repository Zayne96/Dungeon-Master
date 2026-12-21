/**
 * Who the table is waiting on. Turns are asynchronous: players drift in and
 * out over days, so the server uses this to decide whom to nudge, and every
 * screen uses it to say whose move it is.
 */
import { currentTurn, type CampaignState } from "@dnd/rules-engine";

export interface Waiting {
  /** "roll": a roll was called for; "turn": a hero's combat turn; "anyone": free play; "dm": the DM is due. */
  kind: "roll" | "turn" | "anyone" | "dm";
  /** Heroes whose move it is (empty for "dm"; every hero for "anyone"). */
  heroIds: string[];
  /** A short reason, written for a notification. */
  reason: string;
  /** Changes whenever the thing being waited for changes, so nudges are sent once. */
  key: string;
}

export function waitingOn(state: CampaignState, dmBusy = false): Waiting {
  const heroes = Object.keys(state.party);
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
  return {
    kind: "anyone",
    heroIds: heroes,
    reason: "The story waits for someone to act",
    key: `anyone:${state.scene.title}`,
  };
}
