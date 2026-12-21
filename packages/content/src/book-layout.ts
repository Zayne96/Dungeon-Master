/**
 * Turning the pages of a book (lines of text, with their size and page) into
 * an adventure the DM can run: chapters, scenes, the people in them, the
 * fights, and the text meant to be read aloud kept apart from the DM's notes.
 * No AI is used. It works from what most adventure books share: running page
 * headers ("Chapter 2 | The Crypt"), headings, boxed read-aloud text, NPC
 * entries ("Durnan / N male human innkeeper") and keyed areas ("T3. Kitchen").
 */
import { planScene } from "@dnd/mapgen";
import { CHAPTER_TEXT_MAX, isFrontMatter, slugify } from "./book-text.js";
import { campaignBookSchema, type CampaignBook } from "./campaign.js";
import { encountersIn, escape, isReadAloud } from "./book-words.js";

/** One line of a page, in reading order. */
export interface LayoutLine {
  text: string;
  /** Line height (any unit, compared within the book). */
  size: number;
  /** True when a gap or indent starts a new paragraph here. */
  para?: boolean;
  /** Known to be read-aloud text (a Markdown quote, a shaded box). */
  boxed?: boolean;
}

export interface LayoutPage {
  page: number;
  lines: LayoutLine[];
}

type Block =
  | { kind: "heading"; text: string; size: number; page: number }
  | { kind: "para"; text: string; boxed: boolean; page: number; first: string };

/** Lines that are only noise: page numbers, picture fragments, scanning dirt. */
function isNoise(text: string): boolean {
  const t = text.trim();
  if (!t || /^\d{1,3}$/.test(t)) return true;
  const letters = (t.match(/[A-Za-z]/g) ?? []).length;
  if (letters < 3) return true;
  if (letters / t.length < 0.55) return true;
  // Mostly one- and two-letter fragments: OCR of a picture.
  const words = t.split(/\s+/);
  const tiny = words.filter(
    (w) =>
      w.replace(/[^A-Za-z]/g, "").length <= 2 &&
      !/^(a|I|an|as|at|be|by|do|go|he|if|in|is|it|me|my|no|of|on|or|so|to|up|us|we)$/i.test(w),
  );
  return words.length >= 3 && tiny.length / words.length > 0.5;
}

/** A key that stays the same for a running header whatever the page and OCR noise. */
function headerKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .replace(/^\d+/, "")
    .replace(
      /^(chapter|appendix|part)([0-9li]{1,2}|[a-z])/,
      (_, w: string, n: string) => `${w}${n.replace(/[li]/g, "1")}`,
    )
    .slice(0, 16);
}

/** "CHAPTER 2 | TROLLSKULL ALLEY" → { key: "chapter 2", title: "Trollskull Alley" }. */
function sectionOf(text: string): { key: string; title: string } | null {
  const m = /^(chapter|appendix|part)\s*([0-9lI]{1,2}|[A-H])\b\s*[|/\\:I1J.\-—–]*\s*(.*)$/i.exec(
    text.trim(),
  );
  if (m) {
    const n = m[2]!.replace(/[lI]/g, "1").toUpperCase();
    const title = titleCase(
      m[3]!
        .replace(/[^A-Za-z'’ ,-]/g, " ")
        .replace(/\s+/g, " ")
        .replace(/[\s,-]+$/, "")
        .trim(),
    );
    return {
      key: `${m[1]!.toLowerCase()} ${n}`,
      title: title ? `${titleCase(m[1]!)} ${n}: ${title}` : `${titleCase(m[1]!)} ${n}`,
    };
  }
  const t = text
    .replace(/[^A-Za-z' ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/^[A-Za-z' ]{4,40}$/.test(t)) return { key: t.toLowerCase(), title: titleCase(t) };
  return null;
}

const SMALL = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "with",
]);
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Running headers and footers: short lines at the top or bottom of a page that
 * repeat on many pages. They name the page's chapter, then are removed.
 */
function runningHeaders(pages: LayoutPage[]): Map<number, { key: string; title: string }> {
  const counts = new Map<string, number>();
  const edges = (p: LayoutPage) => {
    const lines = p.lines.filter((l) => !isNoise(l.text));
    return [...lines.slice(0, 2), ...lines.slice(-2)].filter(
      (l) => l.text.split(/\s+/).length <= 8,
    );
  };
  for (const p of pages) {
    const seen = new Set<string>();
    for (const l of edges(p)) seen.add(headerKey(l.text));
    for (const k of seen) if (k.length >= 5) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const minPages = Math.max(3, Math.round(pages.length * 0.02));
  // "Chapter 3 | ..." lines repeat on fewer pages in a short chapter.
  const isRunning = (k: string) =>
    (counts.get(k) ?? 0) >= (/^(chapter|appendix|part)\d/.test(k) ? 2 : minPages);
  runningKeys = new Set([...counts.keys()].filter(isRunning));
  const out = new Map<number, { key: string; title: string }>();
  const titles = new Map<string, Map<string, number>>();
  for (const p of pages) {
    for (const l of edges(p)) {
      const k = headerKey(l.text);
      if (!isRunning(k)) continue;
      l.text = "";
      const s = sectionOf(lines(l));
      if (!s) continue;
      out.set(p.page, s);
      const t = titles.get(s.key) ?? new Map<string, number>();
      t.set(s.title, (t.get(s.title) ?? 0) + 1);
      titles.set(s.key, t);
    }
  }
  // Each section keeps its most common spelling: OCR varies from page to page.
  for (const [page, s] of out) {
    const best = [...(titles.get(s.key) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0];
    out.set(page, { key: s.key, title: best ? best[0] : s.title });
  }
  return out;
  function lines(l: LayoutLine & { orig?: string }) {
    return l.orig ?? "";
  }
}

/** Lines into paragraphs and headings, with hyphenated words joined again. */
function blocks(pages: LayoutPage[], median: number): Block[] {
  const out: Block[] = [];
  let para: { text: string; boxed: boolean; page: number; first: string } | null = null;
  const flush = () => {
    if (para && para.text.trim())
      out.push({
        kind: "para",
        text: para.text.replace(/\s+/g, " ").trim(),
        boxed: para.boxed,
        page: para.page,
        first: para.first,
      });
    para = null;
  };
  for (const p of pages)
    p.lines.forEach((l, i) => {
      if (runningKeys.has(headerKey(l.text)) || RUNNING.test(l.text)) return;
      const text = l.text.replace(/[|]/g, "I").replace(/\s+/g, " ").trim();
      if (!text || isNoise(text)) return;
      // A heading stands alone: the line after it starts something new.
      const alone = !!l.para && (p.lines[i + 1]?.para ?? true);
      if (isHeading(text, l.size, median, alone)) {
        flush();
        out.push({ kind: "heading", text: cleanHeading(text), size: l.size, page: p.page });
        return;
      }
      // A paragraph cut mid-sentence (a column or page break) carries on.
      const carriesOn = !!para && !/[.!?:"”)]$/.test(para.text) && /^[a-z]/.test(text);
      if (para && ((l.para && !carriesOn) || para.boxed !== !!l.boxed)) flush();
      if (!para) para = { text: "", boxed: !!l.boxed, page: p.page, first: text };
      if (/[a-z]-$/.test(para.text) && /^[a-z]/.test(text))
        para.text = para.text.slice(0, -1) + text;
      else para.text += (para.text ? " " : "") + text;
    });
  flush();
  return out;
}

/** Running header keys of the book being read, so stray copies mid-page are dropped too. */
let runningKeys = new Set<string>();
/** "4 CHAPTER 1 | A FRIEND IN NEED": a page header wherever it turns up. */
const RUNNING = /^\W*\d*\s*(c?hapter|appendix)\s*[0-9lI]{1,2}\s*[|/\\I]\s/i;

/** "Zl. Main Room", "T4, Corellon's Crown": an area key, read through OCR noise. */
const KEYED =
  /^(?:[^A-Za-z0-9]{0,3}[A-Za-z]{0,2}\s)?([A-Z]{1,2})([0-9lI]{1,2}[a-z]?)[.,]\s+(\S.*)$/;
function keyedArea(text: string): string | null {
  // "12. THE VAULT": a numbered area, written in capitals so a numbered list doesn't count.
  const n = /^(\d{1,3}[a-z]?)[.,]\s+([A-Z][A-Z'’ -]{3,})$/.exec(text.trim());
  if (n) return `${n[1]}. ${n[2]}`;
  const m = KEYED.exec(text.trim());
  if (!m || !/[0-9]/.test(m[2]!.replace(/[lI]/g, "1"))) return null;
  return `${m[1]}${m[2]!.replace(/[lI]/g, "1")}. ${m[3]}`;
}

const TRAILING_SMALL = /\b(a|an|and|but|for|in|of|on|or|the|to|with|by|as|at|is|are|was|has)$/i;

function isHeading(text: string, size: number, median: number, alone: boolean): boolean {
  const words = text.split(/\s+/);
  if (words.length > 9 || text.length > 64 || /[.,;:!?"”]$/.test(text)) return false;
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;
  if (keyedArea(text) && !TRAILING_SMALL.test(text)) return true; // "T3. Kitchen"
  const upper = letters.replace(/[^A-Z]/g, "").length / letters.length;
  if (upper >= 0.6 && letters.length >= 4) return true;
  // Large type, standing alone, in title case: a heading set in mixed case.
  const capped = words.filter((w) => /^[A-Z]/.test(w)).length / words.length;
  return alone && size >= median * 1.3 && capped >= 0.6 && !TRAILING_SMALL.test(text);
}

/** A heading without the OCR crumbs around it ("I Joining Factions", "sa sO, ..."). */
function cleanHeading(t: string): string {
  const keyed = keyedArea(t);
  if (keyed) return keyed;
  return t
    .replace(/^(?:[^A-Za-z0-9]*[A-Za-z]{1,2}[^A-Za-z0-9]+(?=[A-Z][A-Za-z]{2,}))+/, "")
    .replace(/(?:\s+[^\s]{1,2})+$/, "")
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9)'’]+$/g, "")
    .replace(/\s+/g, " ");
}

/** "T3. KITCHEN" stays as written; "TROLL AND FRIENDS" becomes "Troll and Friends". */
function headingTitle(t: string): string {
  const keyed = /^([A-Z]{1,2}\d{1,2}[a-z]?)\.\s*(.*)$/.exec(t);
  // Small capitals come out of OCR as "WarcHeD HALL": tidy those into title case.
  const odd = (s: string) => /[a-z][A-Z]|\b[A-Z]{2,}\b/.test(s) || !/[a-z]/.test(s);
  if (keyed) return `${keyed[1]}. ${odd(keyed[2]!) ? titleCase(keyed[2]!) : keyed[2]}`;
  return odd(t) ? titleCase(t) : t;
}

/** "N male Illuskan human innkeeper", "CE doppelganger disguised as ...": an NPC entry's role line. */
const ROLE_LINE =
  /^(?:\S{1,3}\s+)?(?:(?:LG|NG|CG|LN|N|CN|LE|NE|CE|lawful \w+|chaotic \w+|neutral( \w+)?)\s+)?(?:male|female|nonbinary)\s+[A-Za-z-]+|^(?:LG|NG|CG|LN|N|CN|LE|NE|CE)\s+[a-z-]{3,}\b/;
const isRoleLine = (line: string) => line.split(/\s+/).length <= 12 && ROLE_LINE.test(line.trim());

/** "N male Illuskan human innkeeper" → "innkeeper, male Illuskan human" kind of role line. */
const npcRole = (line: string) =>
  line
    .trim()
    .replace(/^(?:\S{1,3}\s+)?(?=(?:male|female|nonbinary)\b)/, "")
    .replace(/^(LG|NG|CG|LN|N|CN|LE|NE|CE)\s+/, "")
    .slice(0, 200);

interface Section {
  title: string;
  blocks: Block[];
}

/** Splits the book into chapters by its running headers, or by its biggest headings. */
function sections(pages: LayoutPage[], median: number): Section[] {
  // Keep the original text so header detection can read it after blanking.
  for (const p of pages)
    for (const l of p.lines) (l as LayoutLine & { orig?: string }).orig = l.text;
  const heads = runningHeaders(pages);
  const labelled = pages.filter((p) => heads.has(p.page)).length;
  if (labelled >= pages.length * 0.3) {
    const out: (Section & { key: string })[] = [];
    let current: (Section & { key: string }) | null = null;
    pages.forEach((p, i) => {
      // A page with no header belongs with the next labelled page when it opens that chapter.
      let s = heads.get(p.page);
      const firstLabelled = pages.findIndex((q) => heads.has(q.page));
      // Pages before any header are the front of the book: title, credits, introduction.
      if (!s && i < firstLabelled - 2) s = { key: "front", title: "Introduction" };
      if (!s) {
        const next = pages
          .slice(i + 1, i + 3)
          .map((q) => heads.get(q.page))
          .find(Boolean);
        const opens = next && p.lines.some((l) => sectionOf(l.text)?.key === next.key);
        s = opens
          ? next
          : ((current ? { key: current.key, title: current.title } : next) ?? {
              key: "intro",
              title: "Introduction",
            });
      }
      if (!current || current.key !== s.key) {
        const again = out.find((o) => o.key === s!.key);
        current = again ?? { key: s.key, title: s.title, blocks: [] };
        if (!again) out.push(current);
      }
      current.blocks.push(...blocks([p], median));
    });
    // "Chapter Winter Wizardry" (its number lost to OCR) joins "Chapter 8: Winter Wizardry".
    const bare = (t: string) =>
      t
        .toLowerCase()
        .replace(/^(chapter|appendix|part)\s*[0-9a-z]?\s*:?\s*/, "")
        .replace(/[^a-z]/g, "");
    return out.filter((o) => {
      const twin = out.find(
        (x) =>
          x !== o && bare(x.title) === bare(o.title) && /\d/.test(x.title) && !/\d/.test(o.title),
      );
      if (twin) twin.blocks.push(...o.blocks);
      return !twin;
    });
  }
  // No running headers: chapters at the largest headings.
  const all = blocks(pages, median);
  const sizes = all.filter((b) => b.kind === "heading").map((b) => (b as { size: number }).size);
  const big = Math.max(...sizes, 0);
  const chapterish = (b: Block) =>
    b.kind === "heading" && (/^(chapter|part|act)\b/i.test(b.text) || b.size >= big * 0.95);
  const out: Section[] = [];
  for (const b of all) {
    if (chapterish(b) || !out.length)
      out.push({ title: b.kind === "heading" ? headingTitle(b.text) : "Introduction", blocks: [] });
    if (!(chapterish(b) && out.at(-1)!.blocks.length === 0 && b.kind === "heading"))
      out.at(-1)!.blocks.push(b);
  }
  return out;
}

type Scene = CampaignBook["chapters"][number]["scenes"][number];
type Npc = CampaignBook["npcs"][number];

/** A chapter's blocks into scenes, NPC entries and its text. */
function chapterFrom(sec: Section, npcs: Npc[], median: number) {
  const scenes: { title: string; blocks: Block[] }[] = [];
  const b = sec.blocks;
  inlineNpcs(b, npcs);
  // Scene headings are set at least as large as the body text; smaller ones (small capitals) are sub-headings.
  const sizes = b.filter((x) => x.kind === "heading").map((x) => (x as { size: number }).size);
  const sceneSize =
    sizes.some((x) => x >= median * 0.98) && sizes.some((x) => x < median * 0.98)
      ? median * 0.98
      : 0;
  for (let i = 0; i < b.length; i++) {
    const x = b[i]!;
    const next = b[i + 1];
    if (x.kind === "heading" && next?.kind === "para" && isRoleLine(next.first)) {
      // An NPC entry: name, then "N male human innkeeper", then who they are.
      const role = next.first;
      const rest = next.text.slice(role.length).trim();
      const body = rest || (b[i + 2]?.kind === "para" ? b[i + 2]!.text : "");
      const name = titleCase(x.text.replace(/["“”]/g, "").replace(/\s+/g, " "));
      if (/^(introduction|contents|credits|appendix|chapter)\b/i.test(name)) continue;
      if (!npcs.some((n) => n.name.toLowerCase() === name.toLowerCase()))
        npcs.push({
          name: name.slice(0, 120),
          role: npcRole(role ?? ""),
          description: body.slice(0, 1500),
        });
      scenes.at(-1)?.blocks.push(x, next);
      i++;
      continue;
    }
    const keyed = x.kind === "heading" && /^[A-Z]{1,2}\d{1,2}[a-z]?\.\s/.test(x.text);
    if (x.kind === "heading" && (x.size >= sceneSize || keyed || !scenes.length)) {
      // A title set over two lines ("The Yawning" / "Portal") is one heading.
      const last = scenes.at(-1);
      if (last && !last.blocks.length && !keyed && !keyedArea(last.title))
        last.title = `${last.title} ${headingTitle(x.text)}`;
      else scenes.push({ title: headingTitle(x.text), blocks: [] });
      continue;
    }
    if (!scenes.length) scenes.push({ title: sec.title, blocks: [] });
    scenes.at(-1)!.blocks.push(x);
  }
  return scenes.filter((s) => s.blocks.some((x) => x.kind === "para" && x.text.length > 60));
}

const prevText = (b: Block | undefined) => (b?.kind === "para" ? b.text : undefined);

/** "Sora Cuttle (LG female Illuskan human commoner)": people the text introduces in passing. */
const INLINE_NPC =
  /\b([A-Z][a-z'’-]{2,}(?:\s+[A-Z][a-z'’-]{2,}){0,2})\s*\((?:LG|NG|CG|LN|N|CN|LE|NE|CE)\s+((?:male|female|nonbinary)\s+[^)]{3,80})\)/g;
const NOT_NAMES =
  /^(The|A|An|If|When|Each|Two|Three|Four|Five|Their|His|Her|This|That|One|Most|Some)$/;

function inlineNpcs(blocks: Block[], npcs: Npc[]) {
  for (const b of blocks) {
    if (b.kind !== "para") continue;
    for (const m of b.text.matchAll(INLINE_NPC)) {
      const name = m[1]!
        .split(/\s+/)
        .filter((w, i) => !(i === 0 && NOT_NAMES.test(w)))
        .join(" ");
      if (name.length < 3 || npcs.some((n) => n.name.toLowerCase() === name.toLowerCase()))
        continue;
      // "the Xanathar Guild (CE male human bandits)" is a group, not a person.
      if (
        /\b(guild|order|house|gang|band|crew|members?|followers)\b/i.test(name) ||
        /\b[a-z]+[^s]s\b\W*$/.test(m[2]!)
      )
        continue;
      const sentence = b.text.slice(
        Math.max(0, b.text.lastIndexOf(".", m.index) + 1),
        b.text.indexOf(".", m.index + m[0].length) + 1 || undefined,
      );
      npcs.push({
        name: name.slice(0, 120),
        role: m[2]!.replace(/;.*$/, "").replace(/\s+/g, " ").trim().slice(0, 200),
        description: sentence.trim().slice(0, 1500),
      });
    }
  }
}

function sceneFrom(s: { title: string; blocks: Block[] }, npcs: Npc[]): Scene {
  const readAloud: string[] = [];
  const notes: string[] = [];
  s.blocks.forEach((x, i) => {
    const prev = s.blocks[i - 1];
    if (x.kind === "heading") notes.push(`${headingTitle(x.text)}.`);
    // Paragraphs of one box read as one passage.
    else if (x.boxed && prev?.kind === "para" && prev.boxed && readAloud.length)
      readAloud[readAloud.length - 1] += ` ${x.text}`;
    else if (x.boxed || isReadAloud(x.text, prevText(prev))) readAloud.push(x.text);
    else notes.push(x.text);
  });
  const description = notes.join("\n").slice(0, 6000);
  const all = `${readAloud.join(" ")} ${description}`;
  const planned = planScene(`${s.title}. ${all.slice(0, 3000)}`);
  const { plan } = planned;
  // A keyed area ("C1. Nave") is a room on a map, even when its words don't say what kind.
  const kind = planned.kind === "none" && keyedArea(s.title) ? "dungeon" : planned.kind;
  const named = npcs
    .filter((n) => new RegExp(`\\b${escape(n.name.split(" ")[0]!)}\\b`, "i").test(all))
    .map((n) => n.name);
  return {
    title: s.title.slice(0, 200),
    description,
    readAloud: readAloud.map((t) => t.slice(0, 3000)).slice(0, 12),
    map: kind,
    ...(Object.keys(plan).length ? { layout: plan } : {}),
    npcs: named.slice(0, 30),
    encounters: encountersIn(description),
    secrets: [],
    treasure: [],
  };
}

/** The median line height of the book's body text. */
function medianSize(pages: LayoutPage[]): number {
  const sizes = pages
    .flatMap((p) => p.lines.map((l) => l.size))
    .filter((s) => s > 0)
    .sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)] ?? 1;
}

/** The whole book, from its pages. */
export function structureBook(title: string, pages: LayoutPage[], id?: string): CampaignBook {
  const median = medianSize(pages);
  const secs = sections(pages, median)
    .map((s) => ({
      ...s,
      blocks: s.blocks.filter((b) => b.kind === "heading" || !isFrontMatter(b.text)),
    }))
    .filter(
      (s) =>
        /^(chapter|part|act)\b/i.test(s.title) ||
        !isFrontMatter(s.blocks.map((b) => b.text).join("\n\n"), s.title),
    );
  const npcs: Npc[] = [];
  // Chapters are the playable part; an introduction or appendix only lends its people.
  const playable = secs.filter((s) => /^(chapter|part|act)\b/i.test(s.title));
  const story = playable.length >= 2 ? playable : secs;
  for (const s of secs) if (!story.includes(s)) chapterFrom(s, npcs, median);
  const chapters = story
    .map((sec) => {
      const scenes = chapterFrom(sec, npcs, median);
      const text = sec.blocks
        .map((b) => (b.kind === "heading" ? `## ${headingTitle(b.text)}` : b.text))
        .join("\n\n");
      return { sec, scenes, text };
    })
    .filter((c) => c.scenes.length && c.text.length > 150)
    .slice(0, 40);
  const built = chapters.map((c) => {
    const scenes = c.scenes.slice(0, 60).map((s) => sceneFrom(s, npcs));
    const firstNote = c.sec.blocks.find(
      (b) =>
        b.kind === "para" &&
        b.text.length > 80 &&
        /^["“A-Z]/.test(b.text) &&
        !isFrontMatter(b.text),
    );
    return {
      title: c.sec.title.slice(0, 200),
      summary: (firstNote?.text ?? scenes[0]?.description ?? "").slice(0, 600),
      scenes,
      text: c.text.slice(0, CHAPTER_TEXT_MAX),
    };
  });
  if (!built.length) throw new Error("Couldn't find the adventure's chapters in this book.");
  const opening = built.find((c) => /chapter 1|chapter i\b/i.test(c.title)) ?? built[0]!;
  return campaignBookSchema.parse({
    id: id ?? slugify(title),
    title,
    summary: opening.summary || `An adventure imported from ${title}.`,
    personal: true,
    npcs: npcs.slice(0, 120),
    chapters: built,
  });
}
