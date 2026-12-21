import { describe, expect, it } from "vitest";
import type { DmAction, DmInput } from "../src/index.js";
import { sceneMap } from "../src/apply.js";

type SetScene = Extract<DmAction, { type: "set_scene" }>;

const book = {
  id: "drowned",
  title: "The Drowned Chapel",
  summary: "",
  chapters: [
    {
      title: "Below",
      summary: "",
      scenes: [
        {
          title: "The Flooded Crypt",
          description: "Black water between the tombs.",
          map: "dungeon",
          layout: { light: "dark", features: ["altar"] },
        },
      ],
    },
  ],
} as unknown as NonNullable<DmInput["book"]>;

const scene = (over: Partial<SetScene> = {}): SetScene => ({
  type: "set_scene",
  title: "The Flooded Crypt",
  description: "",
  map: "dungeon",
  ambience: "dungeon",
  ...over,
});
const input = (withBook: boolean) => ({ ...(withBook ? { book } : {}) }) as DmInput;

describe("scene maps", () => {
  it("gives a book's scene the same map every time, with the book's plan", () => {
    const a = sceneMap(scene(), input(true), Math.random);
    const b = sceneMap(scene({ title: "the flooded crypt!" }), input(true), Math.random);
    expect(a.seed).toBe(b.seed);
    expect(a.plan).toMatchObject({ light: "dark", features: ["altar"], water: "lots" });
  });

  it("reads a plan from the words when nothing else says", () => {
    const m = sceneMap(
      scene({ title: "Throne room", description: "A vast hall, pillars and a throne." }),
      input(false),
      () => 0.5,
    );
    expect(m.seed).toBe(Math.floor(0.5 * 2 ** 31));
    expect(m.plan?.features).toEqual(expect.arrayContaining(["throne", "pillar"]));
  });

  it("lets the DM's own layout win over the book's", () => {
    const m = sceneMap(scene({ layout: { light: "bright" } }), input(true), Math.random);
    expect(m.plan).toMatchObject({ light: "bright", features: ["altar"] });
  });

  it("leaves the plan out when there is nothing to plan", () => {
    const m = sceneMap(
      scene({ title: "Somewhere", description: "", map: "none" }),
      input(false),
      () => 0,
    );
    expect(m.plan).toBeUndefined();
  });
});
