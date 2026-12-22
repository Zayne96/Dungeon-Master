import { describe, expect, it } from "vitest";
import { sentences, spokenPart } from "./voice";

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

describe("spokenPart", () => {
  it("reads a short line whole and only the opening of a long one", () => {
    expect(spokenPart("The door creaks. Nobody is there.")).toBe(
      "The door creaks. Nobody is there.",
    );
    const long = Array.from({ length: 9 }, (_, i) => `Sentence number ${i} goes on a little.`);
    expect(spokenPart(long.join(" "))).toBe(long.slice(0, 3).join(" "));
  });
  it("always says at least one sentence", () => {
    const one = `${"word ".repeat(100).trim()}.`;
    expect(spokenPart(`${one} More.`)).toBe(one);
  });
});
