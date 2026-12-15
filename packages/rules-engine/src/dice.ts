import { defaultRng, type Rng } from "./rng.js";

/**
 * Dice notation supported:
 *   2d6+3, d20, 1d8-1, 4d6kh3 (keep highest 3), 2d20kl1 (keep lowest 1),
 *   4d6dl1 (drop lowest 1), 3d6dh1, d% / d100, 1d4+1d6+2, flat numbers.
 */
export interface DiceTerm {
  kind: "dice";
  sign: 1 | -1;
  count: number;
  sides: number;
  keep?: { mode: "kh" | "kl"; n: number };
}
export interface ConstTerm {
  kind: "const";
  sign: 1 | -1;
  value: number;
}
export type Term = DiceTerm | ConstTerm;

export interface DiceExpression {
  notation: string;
  terms: Term[];
}

const TERM_RE = /^(\d*)d(\d+|%)(?:(kh|kl|dh|dl)(\d+))?$/i;

export class DiceNotationError extends Error {}

export function parseDice(notation: string): DiceExpression {
  const src = notation.replace(/\s+/g, "").toLowerCase();
  if (!src) throw new DiceNotationError("empty dice notation");
  const terms: Term[] = [];
  const parts = src.match(/[+-]?[^+-]+/g);
  if (!parts || parts.join("") !== src) throw new DiceNotationError(`bad notation: ${notation}`);
  for (const raw of parts) {
    const sign: 1 | -1 = raw.startsWith("-") ? -1 : 1;
    const body = raw.replace(/^[+-]/, "");
    if (/^\d+$/.test(body)) {
      terms.push({ kind: "const", sign, value: Number(body) });
      continue;
    }
    const m = TERM_RE.exec(body);
    if (!m) throw new DiceNotationError(`bad term "${raw}" in ${notation}`);
    const count = m[1] ? Number(m[1]) : 1;
    const sides = m[2] === "%" ? 100 : Number(m[2]);
    if (count < 1 || count > 1000) throw new DiceNotationError(`dice count out of range: ${count}`);
    if (sides < 1 || sides > 1000) throw new DiceNotationError(`die size out of range: d${sides}`);
    const term: DiceTerm = { kind: "dice", sign, count, sides };
    if (m[3]) {
      const n = Number(m[4]);
      const mode = m[3];
      const keepN = mode === "kh" || mode === "kl" ? n : count - n;
      if (keepN < 0 || keepN > count)
        throw new DiceNotationError(`cannot ${mode}${n} from ${count} dice`);
      term.keep = { mode: mode === "kh" || mode === "dl" ? "kh" : "kl", n: keepN };
    }
    terms.push(term);
  }
  return { notation, terms };
}

export interface DieResult {
  sides: number;
  value: number;
  kept: boolean;
}
export interface TermResult {
  term: Term;
  dice: DieResult[];
  subtotal: number;
}
export interface RollResult {
  notation: string;
  terms: TermResult[];
  total: number;
}

export type FaceSource = (sides: number) => number;

function faceSourceFrom(rng: Rng | FaceSource): FaceSource {
  // An Rng takes no args; a FaceSource takes sides. Both are functions, so wrap by arity.
  return rng.length >= 1
    ? (rng as FaceSource)
    : (sides: number) => Math.floor((rng as Rng)() * sides) + 1;
}

export function rollExpression(
  expr: DiceExpression,
  rng: Rng | FaceSource = defaultRng,
): RollResult {
  const face = faceSourceFrom(rng);
  const terms: TermResult[] = expr.terms.map((term) => {
    if (term.kind === "const") return { term, dice: [], subtotal: term.sign * term.value };
    const values = Array.from({ length: term.count }, () => face(term.sides));
    const kept = new Array<boolean>(values.length).fill(true);
    if (term.keep) {
      const order = values
        .map((v, i) => ({ v, i }))
        .sort((a, b) => (term.keep!.mode === "kh" ? b.v - a.v : a.v - b.v) || a.i - b.i);
      kept.fill(false);
      order.slice(0, term.keep.n).forEach(({ i }) => (kept[i] = true));
    }
    const dice = values.map((value, i) => ({ sides: term.sides, value, kept: kept[i]! }));
    const sum = dice.filter((d) => d.kept).reduce((s, d) => s + d.value, 0);
    return { term, dice, subtotal: term.sign * sum };
  });
  return { notation: expr.notation, terms, total: terms.reduce((s, t) => s + t.subtotal, 0) };
}

export function roll(notation: string, rng: Rng | FaceSource = defaultRng): RollResult {
  return rollExpression(parseDice(notation), rng);
}

/** Minimum, maximum and mean of an expression (exact for keep-less expressions). */
export function diceStats(notation: string): { min: number; max: number; average: number } {
  const { terms } = parseDice(notation);
  let min = 0;
  let max = 0;
  let average = 0;
  for (const t of terms) {
    if (t.kind === "const") {
      min += t.sign * t.value;
      max += t.sign * t.value;
      average += t.sign * t.value;
      continue;
    }
    const n = t.keep ? t.keep.n : t.count;
    const lo = n;
    const hi = n * t.sides;
    if (t.sign === 1) {
      min += lo;
      max += hi;
    } else {
      min -= hi;
      max -= lo;
    }
    average += t.sign * (t.keep ? keepAverage(t) : (n * (t.sides + 1)) / 2);
  }
  return { min, max, average };
}

function keepAverage(t: DiceTerm): number {
  // Exact enumeration is cheap for small pools; fall back to n * mean for big ones.
  const total = t.sides ** t.count;
  if (total > 200_000) return ((t.keep?.n ?? t.count) * (t.sides + 1)) / 2;
  let sum = 0;
  const vals = new Array<number>(t.count).fill(1);
  for (let k = 0; k < total; k++) {
    const sorted = [...vals].sort((a, b) => (t.keep!.mode === "kh" ? b - a : a - b));
    sum += sorted.slice(0, t.keep!.n).reduce((s, v) => s + v, 0);
    for (let j = 0; j < vals.length; j++) {
      if (vals[j]! < t.sides) {
        vals[j]!++;
        break;
      }
      vals[j] = 1;
    }
  }
  return sum / total;
}

/** Doubles the number of dice in every dice term (5e critical hit rule). */
export function critNotation(notation: string): string {
  return parseDice(notation)
    .terms.map((t, i) => {
      const sign = t.sign === -1 ? "-" : i === 0 ? "" : "+";
      if (t.kind === "const") return `${sign}${t.value}`;
      return `${sign}${t.count * 2}d${t.sides}`;
    })
    .join("");
}

export function formatRoll(r: RollResult): string {
  const parts = r.terms.map((t) => {
    if (t.term.kind === "const") return `${t.term.sign < 0 ? "-" : "+"}${t.term.value}`;
    const faces = t.dice.map((d) => (d.kept ? `${d.value}` : `~${d.value}~`)).join(", ");
    return `${t.term.sign < 0 ? "-" : "+"}[${faces}]`;
  });
  return `${parts.join(" ").replace(/^\+/, "")} = ${r.total}`;
}
