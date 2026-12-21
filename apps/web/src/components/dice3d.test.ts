import { describe, expect, it } from "vitest";
import { dieFaceCount } from "./dice3d";

describe("3D dice shapes", () => {
  it.each([
    [4, 4],
    [6, 6],
    [8, 8],
    [10, 10],
    [12, 12],
    [20, 20],
  ])("a d%i has %i faces", (sides, faces) => {
    expect(dieFaceCount(sides)).toBe(faces);
  });
});
