/**
 * Finds where a scanned two-column page splits, so each column can be read on
 * its own. Phone scans are often a little tilted and pictures can cross the
 * middle, so the split may lean, and rows that are mostly picture are ignored.
 */

/** A dividing line from (top, y0) to (bottom, y1); x is in pixels. */
export interface Gutter {
  top: number;
  bottom: number;
}

const INK = 110;

/** The gutter of a greyscale page (one byte per pixel), or null for a one-column page. */
export function findGutter(
  gray: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
): Gutter | null {
  const y0 = Math.floor(h * 0.05);
  const y1 = Math.floor(h * 0.95);
  const step = Math.max(1, Math.round(h / 700));
  // Rows that are mostly ink are pictures: a column split can't be seen there.
  const rows: number[] = [];
  for (let y = y0; y < y1; y += step) {
    let ink = 0;
    for (let x = 0; x < w; x += 4) if (gray[y * w + x]! < INK) ink++;
    if (ink / (w / 4) < 0.35) rows.push(y);
  }
  if (rows.length < 50) return null;
  const maxLean = Math.round(w * 0.035);
  const leanStep = Math.max(1, Math.round(maxLean / 10));
  let best = Infinity;
  let found: Gutter | null = null;
  for (let x = Math.floor(w * 0.38); x < w * 0.62; x += 2)
    for (let lean = -maxLean; lean <= maxLean; lean += leanStep) {
      let ink = 0;
      for (const y of rows) {
        const xx = x + Math.round((lean * (y - y0)) / (y1 - y0));
        // A gutter is a few pixels wide: all three must be clear.
        if (gray[y * w + xx]! < INK || gray[y * w + xx - 2]! < INK || gray[y * w + xx + 2]! < INK)
          ink++;
        if (ink >= best) break;
      }
      if (ink < best) {
        best = ink;
        const top = x - Math.round((lean * y0) / (y1 - y0));
        found = { top, bottom: top + lean * ((h - 0) / (y1 - y0)) };
      }
    }
  // Text runs through the middle on a one-column page: no clear line exists.
  if (!found || best > rows.length * 0.04) return null;
  // Both sides must hold text, not just margin.
  const side = (from: number, to: number) => {
    let ink = 0;
    for (const y of rows) for (let x = from; x < to; x += 6) if (gray[y * w + x]! < INK) ink++;
    return ink;
  };
  const mid = Math.round((found.top + found.bottom) / 2);
  if (
    side(Math.round(w * 0.1), mid - 10) < rows.length ||
    side(mid + 10, Math.round(w * 0.9)) < rows.length
  )
    return null;
  return { top: Math.round(found.top), bottom: Math.round(found.bottom) };
}

/** The x of the gutter at row y. */
export const gutterAt = (g: Gutter, y: number, h: number) => g.top + ((g.bottom - g.top) * y) / h;

/** A ruled box on the page: in adventure books, text to read aloud. */
export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Long thin vertical rules, as {x, y0, y1}. A rule may lean and fade a little, as scans do. */
function verticalRules(gray: Uint8Array | Uint8ClampedArray, w: number, h: number) {
  const DARK = INK + 30;
  const pieces: { x: number; y0: number; y1: number }[] = [];
  for (let x = 3; x < w - 3; x++) {
    let start = -1;
    let gap = 0;
    for (let y = 0; y <= h; y++) {
      const row = y * w + x;
      const dark =
        y < h &&
        (gray[row]! < DARK ||
          gray[row - 1]! < DARK ||
          gray[row + 1]! < DARK ||
          gray[row - 2]! < DARK ||
          gray[row + 2]! < DARK);
      if (dark) {
        if (start < 0) start = y;
        gap = 0;
      } else if (start >= 0 && gap < 10) gap++;
      else {
        if (start >= 0 && y - gap - start >= 40) pieces.push({ x, y0: start, y1: y - gap });
        start = -1;
        gap = 0;
      }
    }
  }
  // Pieces in neighbouring pixel columns, end to end or side by side, are one rule.
  pieces.sort((a, b) => a.y0 - b.y0);
  const rules: { x: number; y0: number; y1: number }[] = [];
  for (const p of pieces) {
    const r = rules.find((q) => Math.abs(q.x - p.x) <= 6 && p.y0 <= q.y1 + 40 && p.y1 >= q.y0 - 40);
    if (r) {
      r.y0 = Math.min(r.y0, p.y0);
      r.y1 = Math.max(r.y1, p.y1);
      r.x = p.x;
    } else rules.push({ ...p });
  }
  return rules.filter((r) => r.y1 - r.y0 >= h * 0.05);
}
export const _verticalRules = verticalRules;

/**
 * Boxes made of two matching vertical rules with light paper between them,
 * the way adventure books set off text to read aloud.
 */
export function findBoxes(gray: Uint8Array | Uint8ClampedArray, w: number, h: number): Box[] {
  const rules = verticalRules(gray, w, h);
  const boxes: Box[] = [];
  const near = h * 0.03;
  for (let i = 0; i < rules.length; i++)
    for (let j = i + 1; j < rules.length; j++) {
      const [a, b] = rules[i]!.x < rules[j]!.x ? [rules[i]!, rules[j]!] : [rules[j]!, rules[i]!];
      const width = b.x - a.x;
      // A box is a column wide: wider ones are tables and picture frames.
      if (width < w * 0.25 || width > w * 0.62) continue;
      // The two sides must run alongside each other for most of their length.
      const y0 = Math.max(a.y0, b.y0);
      const y1 = Math.min(a.y1, b.y1);
      if (y1 - y0 < 0.75 * Math.min(a.y1 - a.y0, b.y1 - b.y0) || y1 - y0 < near) continue;
      const box = { x0: a.x, x1: b.x, y0, y1 };
      // A picture is dark inside; a read-aloud box is mostly paper.
      let light = 0;
      let all = 0;
      for (let y = box.y0; y < box.y1; y += 7)
        for (let x = box.x0 + 8; x < box.x1 - 8; x += 7) {
          all++;
          if (gray[y * w + x]! > INK + 30) light++;
        }
      if (
        all &&
        light / all > 0.7 &&
        !boxes.some((o) => o.y0 < box.y1 && box.y0 < o.y1 && o.x0 < box.x1 && box.x0 < o.x1)
      )
        boxes.push(box);
    }
  // Many boxes on one page are a table's grid, not read-aloud text.
  return boxes.length > 4 ? [] : boxes;
}

export const inBox = (boxes: Box[], x: number, y: number) =>
  boxes.some((b) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
