/**
 * Reads an adventure you own (PDF, Markdown or text) on this device and turns
 * it into a book pack: chapters from its headings, scenes from sub-headings,
 * and a map plan for each scene from its words. Nothing is uploaded.
 */
import {
  bookFromHeadings,
  bookTitle,
  personalPack,
  slugify,
  type ContentPackInput,
} from "@dnd/content";

export const BOOK_FILE_TYPES = [".pdf", ".md", ".markdown", ".txt"];

export const isBookFile = (name: string) =>
  BOOK_FILE_TYPES.some((ext) => name.toLowerCase().endsWith(ext));

async function pdfText(file: File, onPage?: (n: number, of: number) => void): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    onPage?.(n, pdf.numPages);
    const content = await (await pdf.getPage(n)).getTextContent();
    const lines: string[] = [];
    let line = "";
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

export async function readBookFile(
  file: File,
  onProgress?: (note: string) => void,
): Promise<{ pack: ContentPackInput; chapters: number; scenes: number; title: string }> {
  const text = file.name.toLowerCase().endsWith(".pdf")
    ? await pdfText(file, (n, of) => onProgress?.(`Reading page ${n} of ${of}…`))
    : await file.text();
  if (text.trim().length < 200)
    throw new Error(
      "Found almost no text. If this is a scanned PDF, it needs OCR first (most PDF readers can do this).",
    );
  const title = bookTitle(text) ?? file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
  const book = bookFromHeadings(title, text, slugify(title));
  return {
    pack: personalPack(book),
    title: book.title,
    chapters: book.chapters.length,
    scenes: book.chapters.reduce((n, c) => n + c.scenes.length, 0),
  };
}
