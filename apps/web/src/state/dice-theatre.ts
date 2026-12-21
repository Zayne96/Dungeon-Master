/**
 * A tiny bridge between game code and the 3D dice stage. Game code asks for a
 * throw that must land on known faces; the stage (when mounted and allowed)
 * plays it, and the promise resolves when the dice settle. With no stage, it
 * resolves at once, so rules never wait on graphics.
 */
export interface ThrownDie {
  sides: number;
  value: number;
}

type Player = (dice: ThrownDie[]) => Promise<void>;
let player: Player | null = null;

export function registerDiceStage(p: Player | null) {
  player = p;
}

export async function playDice(dice: ThrownDie[]): Promise<void> {
  if (!player || !dice.length) return;
  try {
    await player(dice);
  } catch {
    /* a failed animation must never block a roll */
  }
}

/** A face source that records every die it rolls, for replaying on screen and on the server. */
export function recordingFaces(): {
  source: (sides: number) => number;
  dice: ThrownDie[];
  faces: number[];
} {
  const dice: ThrownDie[] = [];
  const source = (sides: number) => {
    const value = Math.floor(Math.random() * sides) + 1;
    dice.push({ sides, value });
    return value;
  };
  return {
    source,
    dice,
    get faces() {
      return dice.map((d) => d.value);
    },
  };
}
