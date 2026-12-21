/**
 * Turning a book's plain text into an adventure book, without any AI: chapters
 * from headings, scenes from sub-headings, and each scene's map read from its
 * words. Used by the server's importer and by the browser, which reads books
 * on the device.
 */
import { planScene } from "@dnd/mapgen";
import { campaignBookSchema, type CampaignBook } from "./campaign.js";
import { encountersIn, isReadAloud } from "./book-words.js";
import type { ContentPackInput } from "./schema.js";

export const CHAPTER_TEXT_MAX = 120_000;

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "my-adventure";

const HEADING =
  /^(?:#{1,2}\s+(.+)|(?:chapter|part|act)\s+(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[:.\s-]*(.*))$/i;

/** The book's own name: a lone top-level Markdown heading. */
export function bookTitle(text: string): string | undefined {
  const tops = [...text.matchAll(/^#\s+(.+)$/gm)];
  return tops.length === 1 ? tops[0]![1]!.trim().slice(0, 200) : undefined;
}

/** Headings of pages that are about the book rather than part of the adventure. */
const FRONT_TITLE =
  /^(credits?|contents|table of contents|legal|licen[cs]e|copyright|acknowledge?ments?|dedication|about the authors?|open game licen[cs]e|ogl|special thanks|thanks|playtest(ers|ing)?|index|colophon|other books|also available)\b/i;

const CREDIT_WORDS =
  /\b(written by|designed by|game design|lead designer|developed by|edited by|editors?|editing|proofread\w*|art direction|art director|cover art(ist)?|art by|interior art|illustrat(ed by|ions? by|ors?)|cartograph(y|er|ers)|maps? by|layout|graphic design|producer|playtest\w*|copyright|all rights reserved|trademarks? of|wizards of the coast|open game licen[cs]e|creative commons|isbn|published by|printed in|special thanks|credits)\b|©/gi;

/** How much a stretch of text reads like credits, legal notices or a contents list. */
function frontMatterHits(text: string): number {
  const credit = (text.match(CREDIT_WORDS) ?? []).length;
  // Contents lines: "The Crypt ........ 12" or a title ending in a page number.
  const contents = (text.match(/(\.{3,}|\s{2,}|\t)\d{1,3}\s*$/gm) ?? []).length;
  return credit + contents;
}

/** True for a paragraph of credits, legal text or contents rather than story. */
export function isFrontMatter(text: string, title = ""): boolean {
  if (FRONT_TITLE.test(title.trim())) return true;
  const hits = frontMatterHits(text);
  if (hits === 0) return false;
  const perK = (hits * 1000) / Math.max(200, text.length);
  return hits >= 2 && perK >= 2.5;
}

/** The text with its credit, legal and contents paragraphs (and their headings) taken out. */
function withoutFrontMatter(text: string): string {
  const paras = text.split(/\n\s*\n/);
  const out: string[] = [];
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i]!;
    const head = p
      .trim()
      .split("\n")[0]!
      .replace(/^#+\s*/, "");
    // A short "Credits" heading takes the paragraph after it with it.
    if (p.trim().length < 60 && FRONT_TITLE.test(head)) {
      i++;
      continue;
    }
    if (!isFrontMatter(p)) out.push(p);
  }
  return out.join("\n\n").trim();
}

/** Chapters from headings: Markdown `#`/`##`, or lines like "Chapter 3: The Crypt". */
export function splitByHeadings(text: string): { title: string; text: string }[] {
  const lines = text.split(/\r?\n/);
  const marks: { at: number; title: string }[] = [];
  lines.forEach((l, i) => {
    const m = HEADING.exec(l.trim());
    // A contents entry ("Chapter 2: The Crypt ........ 9") is not where a chapter starts.
    if (m && !/(\.{3,}|…)\s*\d{1,4}\s*$/.test(l))
      marks.push({ at: i, title: (m[1] ?? `${l.trim()}`).trim() || l.trim() });
  });
  // Prefer "Chapter" lines when the book has them; a Markdown file uses its top headings.
  const bare = (at: number) => lines[at]!.trim().replace(/^#+\s*/, "");
  const chapterish = marks.filter((m) => /^(chapter|part|act)\b/i.test(bare(m.at)));
  // A lone "# Title" over "##" sections is the book's name, not a chapter.
  const level = (at: number) => /^(#+)/.exec(lines[at]!.trim())?.[1]?.length ?? 0;
  const tops = marks.filter((m) => level(m.at) === 1);
  const seconds = marks.filter((m) => level(m.at) === 2);
  const use =
    chapterish.length >= 2
      ? chapterish
      : tops.length === 1 && seconds.length >= 2
        ? seconds
        : marks;
  if (use.length < 2) return [{ title: "The adventure", text: text.trim() }];
  const out: { title: string; text: string }[] = [];
  const intro = lines.slice(0, use[0]!.at).join("\n").trim();
  use.forEach((m, i) => {
    const body = lines
      .slice(m.at, use[i + 1]?.at ?? lines.length)
      .join("\n")
      .trim();
    out.push({ title: m.title.replace(/^#+\s*/, "").slice(0, 200), text: body });
  });
  // Text before the first chapter is often credits and contents: keep only the story in it.
  const story = withoutFrontMatter(intro);
  if (story.length > 400) out.unshift({ title: "Introduction", text: story });
  // Drop credit, legal and contents pages, and cut such paragraphs out of the story's chapters.
  const kept = out
    .filter((c) => !FRONT_TITLE.test(c.title))
    .map((c) => ({ ...c, text: withoutFrontMatter(c.text) }))
    .filter((c) => c.text.replace(/^.*$/m, "").trim().length > 0);
  return (kept.length ? kept : [{ title: "The adventure", text: text.trim() }]).slice(0, 40);
}

/** Cuts the book's text at each chapter's first line, found by a loose match. */
export function sliceByMarkers(text: string, markers: string[]): string[] {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const lines = text.split(/\r?\n/);
  const normLines = lines.map(norm);
  const starts: number[] = [];
  let from = 0;
  for (const m of markers) {
    const want = norm(m);
    let at = -1;
    if (want)
      for (let i = from; i < normLines.length; i++)
        if (normLines[i] && (normLines[i] === want || normLines[i]!.startsWith(want))) {
          at = i;
          break;
        }
    starts.push(at);
    if (at >= 0) from = at + 1;
  }
  return starts.map((s, i) => {
    if (s < 0) return "";
    const next = starts.slice(i + 1).find((x) => x > s) ?? lines.length;
    return lines.slice(s, next).join("\n").trim();
  });
}

/** A book from headings alone, when no API key is set. */
export function bookFromHeadings(title: string, text: string, id?: string): CampaignBook {
  const chapters = splitByHeadings(text);
  const firstParagraph = (s: string) =>
    s
      .split(/\n\s*\n/)
      .map((p) =>
        p
          .replace(/^#+.*$/m, "")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .find((p) => p.length > 60 && !isFrontMatter(p))
      ?.slice(0, 600) ?? "";
  return campaignBookSchema.parse({
    id: id ?? slugify(title),
    title,
    summary:
      firstParagraph(
        text.slice(0, Math.max(0, text.indexOf(chapters[0]?.text.split("\n")[0] ?? ""))),
      ) ||
      firstParagraph(text) ||
      `An adventure imported from ${title}.`,
    personal: true,
    chapters: chapters.map((c) => ({
      title: c.title,
      summary: firstParagraph(c.text),
      scenes: scenesFromText(c.title, c.text, firstParagraph(c.text)),
      text: c.text.slice(0, CHAPTER_TEXT_MAX),
    })),
  });
}

/**
 * Without Claude, each chapter's sub-headings (or the chapter itself) become
 * scenes, and the map is read from their words.
 */
export function scenesFromText(
  title: string,
  text: string,
  summary: string,
): CampaignBook["chapters"][number]["scenes"] {
  const subs = text
    .split(/\n(?=#{2,4} |[A-Z0-9][A-Z0-9 ,'’:-]{3,60}\n)/)
    .map((part) => {
      const [head = "", ...rest] = part.split("\n");
      const heading = head.replace(/^#+\s*/, "").trim();
      const body = rest.join(" ").replace(/\s+/g, " ").trim();
      return { heading, body, paras: paragraphs(rest.join("\n")) };
    })
    .filter(
      (p) =>
        p.heading &&
        p.heading.length <= 80 &&
        p.body.length > 80 &&
        !isFrontMatter(p.body, p.heading),
    )
    .slice(0, 20);
  const raw =
    subs.length >= 2
      ? subs
      : [
          {
            heading: title,
            body: summary || text.slice(0, 600),
            paras: paragraphs(text.replace(/^#+.*$/gm, "")).slice(0, 12),
          },
        ];
  return raw.map((p) => {
    const { kind, plan } = planScene(`${p.heading}. ${p.body.slice(0, 3000)}`);
    // "> quoted" paragraphs, and ones written to "you", are for reading aloud.
    const readAloud: string[] = [];
    const notes: string[] = [];
    p.paras.forEach((t, i) => {
      if (t.quoted || isReadAloud(t.text, p.paras[i - 1]?.text)) readAloud.push(t.text);
      else notes.push(t.text);
    });
    const description = (notes.length || !readAloud.length ? notes.join(" ") : p.body).slice(
      0,
      1200,
    );
    return {
      title: p.heading.slice(0, 200),
      description,
      readAloud: readAloud.map((t) => t.slice(0, 3000)).slice(0, 12),
      map: kind,
      ...(Object.keys(plan).length ? { layout: plan } : {}),
      npcs: [],
      encounters: encountersIn(notes.join(" ")),
      secrets: [],
      treasure: [],
    };
  });
}

/** Paragraphs of a passage, with Markdown quotes ("> ...") marked. */
function paragraphs(text: string): { text: string; quoted: boolean }[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => {
      const quoted = /^\s*>/.test(p);
      return {
        text: p
          .replace(/^\s*>\s?/gm, "")
          .replace(/\s+/g, " ")
          .trim(),
        quoted,
      };
    })
    .filter((p) => p.text.length > 0);
}

/** Wraps a book as a pack, so the same file loads on the server or in the Library. */
export function personalPack(book: CampaignBook): ContentPackInput {
  return {
    format: "dnd-digital-pack",
    formatVersion: 1,
    id: `personal-${book.id}`.slice(0, 80),
    name: `${book.title} (your copy)`,
    version: "1.0.0",
    description: "Imported from a book you own. Keep it on your own devices.",
    license: "Personal copy",
    campaigns: [book],
  };
}
