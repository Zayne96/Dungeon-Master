import { describe, expect, it } from "vitest";
import { findBoxes, findGutter, inBox } from "./columns";

/** A fake scanned page: grey paper, rows of "words" in two columns, optionally a ruled box. */
function page(opts: { twoColumns: boolean; box?: boolean; lean?: number }) {
  const w = 800;
  const h = 1100;
  const g = new Uint8Array(w * h).fill(190);
  const lean = opts.lean ?? 0;
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let y = 80; y < h - 80; y += 30) {
    const spans = opts.twoColumns
      ? [
          [60, 370],
          [430, 740],
        ]
      : [[60, 740]];
    // Words of random length with spaces between, a few thin strokes each.
    const ink: number[] = [];
    for (const [a, b] of spans) {
      let x = a!;
      while (x < b!) {
        const word = 20 + Math.floor(rand() * 50);
        for (let i = x; i < Math.min(b!, x + word); i += 4) ink.push(i);
        x += word + 8;
      }
    }
    for (let dy = 0; dy < 12; dy++) {
      const yy = y + dy;
      const shift = Math.round((lean * yy) / h);
      for (const x of ink) g[yy * w + x + shift] = 40;
    }
  }
  if (opts.box)
    for (let y = 300; y < 520; y++) {
      g[y * w + 55] = 30;
      g[y * w + 56] = 30;
      g[y * w + 375] = 30;
      g[y * w + 376] = 30;
    }
  return { g, w, h };
}

describe("findGutter", () => {
  it("finds the split between two columns, even on a tilted scan", () => {
    const { g, w, h } = page({ twoColumns: true, lean: 20 });
    const gut = findGutter(g, w, h)!;
    expect(gut).not.toBeNull();
    expect((gut.top + gut.bottom) / 2).toBeGreaterThan(370);
    expect((gut.top + gut.bottom) / 2).toBeLessThan(440);
  });

  it("says a one-column page has no gutter", () => {
    const { g, w, h } = page({ twoColumns: false });
    expect(findGutter(g, w, h)).toBeNull();
  });
});

describe("findBoxes", () => {
  it("finds a ruled read-aloud box and nothing on a plain page", () => {
    const boxed = page({ twoColumns: true, box: true });
    const boxes = findBoxes(boxed.g, boxed.w, boxed.h);
    expect(boxes).toHaveLength(1);
    expect(inBox(boxes, 200, 400)).toBe(true);
    expect(inBox(boxes, 200, 700)).toBe(false);
    const plain = page({ twoColumns: true });
    expect(findBoxes(plain.g, plain.w, plain.h)).toEqual([]);
  });
});
