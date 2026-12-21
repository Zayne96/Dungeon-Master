/**
 * Turns an adventure you own (PDF, Markdown or text) into an adventure book
 * the Dungeon Master can run. The result is written on this computer only.
 *
 * With an Anthropic API key, Claude reads the whole book and writes the
 * outline: chapters, scenes, people, foes. The book's own words are then cut
 * into those chapters so the DM reads the original text as it plays.
 * Without a key, chapters are found from the book's headings.
 */
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { campaignBookSchema, type CampaignBook, type ContentPackInput } from "@dnd/content";
import { FEATURE_TYPES, planScene } from "@dnd/mapgen";

const CHAPTER_TEXT_MAX = 120_000;

/** Plain text from a PDF, Markdown or text file. */
export async function extractText(file: string): Promise<string> {
  const ext = extname(file).toLowerCase();
  if (ext !== ".pdf") return readFile(file, "utf8");
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(await readFile(file));
  const pdf = await getDocument({ data, useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    let line = "";
    const lines: string[] = [];
    for (const item of content.items) {
      if (!("str" in item)) continue;
      line += item.str;
      if (item.hasEOL) {
        lines.push(line);
        line = "";
      }
    }
    if (line) lines.push(line);
    pages.push(lines.join("\n"));
  }
  await pdf.destroy();
  return pages.join("\n\n");
}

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

/** Chapters from headings: Markdown `#`/`##`, or lines like "Chapter 3: The Crypt". */
export function splitByHeadings(text: string): { title: string; text: string }[] {
  const lines = text.split(/\r?\n/);
  const marks: { at: number; title: string }[] = [];
  lines.forEach((l, i) => {
    const m = HEADING.exec(l.trim());
    if (m) marks.push({ at: i, title: (m[1] ?? `${l.trim()}`).trim() || l.trim() });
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
  if (intro.length > 400) out.unshift({ title: "Introduction", text: intro });
  return out.filter((c) => c.text.length > 0).slice(0, 40);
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

/** The outline Claude writes. The book's text is added afterwards. */
const outlineSchema = z.object({
  title: z.string(),
  summary: z.string().describe("A spoiler-light pitch of two to four sentences."),
  levels: z.string().describe('Character levels, e.g. "1-5", or "" if unknown.'),
  tone: z.string(),
  hooks: z.array(z.string()),
  npcs: z.array(
    z.object({
      name: z.string(),
      role: z.string(),
      description: z.string(),
      wants: z.string(),
    }),
  ),
  chapters: z.array(
    z.object({
      title: z.string(),
      firstLine: z
        .string()
        .describe("The exact heading or first line in the text where this chapter begins."),
      summary: z.string(),
      goal: z.string(),
      scenes: z.array(
        z.object({
          title: z.string(),
          description: z.string(),
          map: z.enum(["dungeon", "cave", "town", "wilderness", "none"]),
          layout: z
            .object({
              size: z.enum(["small", "medium", "large"]),
              water: z.enum(["none", "some", "lots"]),
              density: z.enum(["sparse", "normal", "dense"]),
              light: z.enum(["dark", "dim", "bright"]),
              features: z.array(z.enum(FEATURE_TYPES)),
            })
            .describe("How the battle map for this place should look."),
          ambience: z.enum(["tavern", "dungeon", "forest", "storm", "town", "battle", "silence"]),
          npcs: z.array(z.string()),
          encounters: z.array(
            z.object({ monsterId: z.string(), count: z.number().int(), note: z.string() }),
          ),
          secrets: z.array(z.string()),
          treasure: z.array(z.string()),
        }),
      ),
    }),
  ),
});
export type Outline = z.infer<typeof outlineSchema>;

const OUTLINER = `You turn a tabletop adventure into an outline an AI Dungeon Master will run from.
Read the whole adventure. Write chapters in play order (usually 3 to 12), each with its scenes
(locations or set-pieces), the people met there, the foes fought, secrets the players can uncover,
and treasure. For foes, use a lowercase hyphenated SRD 5.1 monster id where one fits
(goblin, skeleton, wolf, bandit-captain, owlbear, ...); otherwise make a lowercase id from the name.
For each scene, pick the map (dungeon for buildings, crypts and ruins; cave for caverns and mines;
town for streets and villages; wilderness for roads, woods and camps; none for talk-only scenes) and
a layout read from the text: its size, how much water, how cluttered or overgrown, how well lit, and
up to 6 features that the text puts there (an altar in a shrine, a throne in a hall, a campfire in a camp).
For each chapter give firstLine: the heading or first line in the text where it begins, copied exactly.
Summaries are for the DM and may contain spoilers, except the book's summary, which players see.
Write in plain English. Do not copy long passages; the DM receives the original text separately.`;

/** Asks Claude for the outline. Streams, since books are long. */
export async function outlineWithClaude(
  client: Anthropic,
  text: string,
  opts: { model?: string; onProgress?: (chars: number) => void } = {},
): Promise<Outline> {
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const stream = client.beta.messages.stream({
    model: opts.model ?? "claude-opus-5-5",
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: OUTLINER,
    messages: [{ role: "user", content: `<adventure>\n${text}\n</adventure>` }],
    output_config: { effort: "medium", format: betaZodOutputFormat(outlineSchema) },
  });
  let chars = 0;
  stream.on("text", (t) => {
    chars += t.length;
    opts.onProgress?.(chars);
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal")
    throw new Error(`Claude declined to outline this book: ${msg.stop_details?.explanation ?? ""}`);
  if (msg.stop_reason === "max_tokens")
    throw new Error("The outline was too long. Try a shorter part of the book.");
  const json = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return outlineSchema.parse(JSON.parse(json));
}

/** A book from Claude's outline plus the original text, cut into its chapters. */
export function bookFromOutline(outline: Outline, text: string, id?: string): CampaignBook {
  const pieces = sliceByMarkers(
    text,
    outline.chapters.map((c) => c.firstLine || c.title),
  );
  return campaignBookSchema.parse({
    id: id ?? slugify(outline.title),
    title: outline.title,
    summary: outline.summary,
    ...(outline.levels ? { levels: outline.levels } : {}),
    ...(outline.tone ? { tone: outline.tone } : {}),
    personal: true,
    hooks: outline.hooks.slice(0, 12),
    npcs: outline.npcs.slice(0, 120).map((n) => ({ ...n, wants: n.wants || undefined })),
    chapters: outline.chapters.slice(0, 40).map((c, i) => ({
      title: c.title,
      summary: c.summary,
      ...(c.goal ? { goal: c.goal } : {}),
      scenes: c.scenes.slice(0, 60).map((s) => ({
        ...s,
        layout: { ...s.layout, features: s.layout.features.slice(0, 8) },
        encounters: s.encounters.map((e) => ({
          monsterId: e.monsterId,
          count: Math.min(30, Math.max(1, e.count)),
          ...(e.note ? { note: e.note } : {}),
        })),
      })),
      ...(pieces[i] ? { text: pieces[i]!.slice(0, CHAPTER_TEXT_MAX) } : {}),
    })),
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
      .find((p) => p.length > 60)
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
      return { heading, body };
    })
    .filter((p) => p.heading && p.heading.length <= 80 && p.body.length > 80)
    .slice(0, 20);
  const raw = subs.length >= 2 ? subs : [{ heading: title, body: summary || text.slice(0, 600) }];
  return raw.map((p) => {
    const { kind, plan } = planScene(`${p.heading}. ${p.body.slice(0, 3000)}`);
    return {
      title: p.heading.slice(0, 200),
      description: p.body.slice(0, 1200),
      map: kind,
      ...(Object.keys(plan).length ? { layout: plan } : {}),
      npcs: [],
      encounters: [],
      secrets: [],
      treasure: [],
    };
  });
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
