import { describe, expect, it } from "vitest";
import type { GameEvent } from "@dnd/rules-engine";
import { owedTo } from "./Controller";

const log = (...e: object[]) => e.map((x, i) => ({ id: `e${i}`, ...x })) as unknown as GameEvent[];

describe("waiting for the DM", () => {
  it("holds the buttons until the DM answers a word or a roll", () => {
    const said = { type: "player.said", text: "I look around." };
    expect(owedTo(log(said))).toBe("e0");
    expect(owedTo(log(said, { type: "check.requested" }))).toBeNull();
    expect(owedTo(log(said, { type: "check.requested" }, { type: "roll", answers: "c" }))).toBe(
      "e2",
    );
    expect(owedTo(log(said, { type: "narration", text: "Dust." }))).toBeNull();
    expect(owedTo([])).toBeNull();
  });
});
