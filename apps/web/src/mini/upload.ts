import {
  campaignBookSchema,
  packSchema,
  PACK_FORMAT,
  type CampaignBook,
  type ContentPack,
} from "@dnd/content";
import { planScene, sceneSeed } from "@dnd/mapgen";
async function pdfText(file: File) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url")
  ).default;
  const task = pdf.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  try {
    const doc = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const lines = (await page.getTextContent()).items.flatMap((i) =>
        "str" in i ? [i.str + (i.hasEOL ? "\n" : " ")] : [],
      );
      pages.push(lines.join(""));
      page.cleanup();
    }
    return pages.join("\n");
  } finally {
    await task.destroy();
  }
}
const heading =
  /^(?:#{1,5}\s+|(?:chapter|scene|part|act|room|location)\s+(?:\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten)\b[:.\s-]*|[A-Z]?\d{1,3}\.\s+[A-Z])/i;
export function readAdventure(title: string, source: string): CampaignBook {
  const text = source.replace(/\r/g, "").trim();
  if (!text) throw Error("No readable text. Scanned pages need text recognition first.");
  const sections: { title: string; body: string[] }[] = [];
  const pre: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.length < 180 && (heading.test(line) || /^[A-Z][A-Z '’,-]{4,60}$/.test(line)))
      sections.push({ title: line.replace(/^#+\s*/, ""), body: [] });
    else (sections.at(-1)?.body ?? pre).push(raw);
  }
  if (!sections.length) sections.push({ title, body: pre.splice(0) });
  const used = new Set<string>();
  const scenes = sections.flatMap((s) => {
    let name = s.title.slice(0, 180);
    for (let n = 2; used.has(name.toLowerCase()); n++)
      name = s.title.slice(0, 180) + " (" + n + ")";
    used.add(name.toLowerCase());
    const content = s.body.join("\n").trim();
    if (!content && sections.length > 1) return [];
    const plan = planScene(s.title, content);
    const description = (content || s.title).slice(0, 6000);
    return [
      {
        title: name,
        description,
        map: plan.kind,
        ambience: plan.kind === "wilderness" ? "forest" : plan.kind === "town" ? "town" : "dungeon",
        source: content,
      },
    ];
  });
  if (scenes.length === 0 || scenes.length > 2400)
    throw Error("Choose a book with 1 to 2,400 readable locations.");
  const chapters = [];
  for (let i = 0; i < scenes.length; i += 60) {
    const part = scenes.slice(i, i + 60);
    chapters.push({
      title: part[0]!.title,
      summary: part[0]!.description.slice(0, 550),
      scenes: part,
      text: part
        .map((s) => s.title + "\n" + s.source)
        .join("\n\n")
        .slice(0, 120000),
    });
  }
  return campaignBookSchema.parse({
    id: "book-" + sceneSeed(title, 0, text).toString(36),
    title: title.slice(0, 160),
    personal: true,
    summary: (pre.join(" ").trim() || scenes[0]!.description).slice(0, 440),
    chapters,
  });
}
export async function importBook(file: File): Promise<ContentPack> {
  if (file.size > 50 * 1024 * 1024) throw Error("Choose a file below 50 MB.");
  if (/\.json$/i.test(file.name)) {
    const value = JSON.parse(await file.text());
    if (value.format === PACK_FORMAT) {
      const pack = packSchema.parse(value);
      if (!pack.campaigns.length)
        throw Error("This pack contains no adventures. Add other packs in Library.");
      return pack;
    }
    const book = campaignBookSchema.parse(value);
    return wrap(book);
  }
  const text = /\.pdf$/i.test(file.name) ? await pdfText(file) : await file.text();
  return wrap(readAdventure(file.name.replace(/\.[^.]+$/, "").replace(/[_-]/g, " "), text));
}
function wrap(book: CampaignBook) {
  return packSchema.parse({
    format: PACK_FORMAT,
    formatVersion: 1,
    id: "local-" + book.id,
    name: book.title,
    campaigns: [book],
  });
}
