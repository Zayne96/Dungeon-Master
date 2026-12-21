import { describe, expect, it } from "vitest";
import { sentences } from "./voice";

describe("sentences", () => {
  it("splits narration for captions and keeps quotes together", () => {
    expect(
      sentences('The door creaks. "Who goes there?" she whispers. Nothing answers… The end'),
    ).toEqual([
      "The door creaks.",
      '"Who goes there?"',
      "she whispers.",
      "Nothing answers…",
      "The end",
    ]);
  });
});
