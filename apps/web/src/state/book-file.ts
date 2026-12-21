/**
 * Reads an adventure you own (PDF, Markdown or text) on this device and turns
 * it into a book pack: chapters, scenes, people, fights, and the text meant to
 * be read aloud kept apart from the DM's notes. Scanned books are read from
 * their page images. Nothing is uploaded.
 */
import {
  bookFromHeadings,
  bookTitle,
  personalPack,
  slugify,
  structureBook,
  type CampaignBook,
  type ContentPackInput,
  type LayoutLine,
  type LayoutPage,
} from "@dnd/content";
import type { PDFDocumentProxy } from "pdfjs-dist";

export const BOOK_FILE_TYPES = [".pdf", ".md", ".markdown", ".txt"];

export const isBookFile = (name: string) =>
  BOOK_FILE_TYPES.some((ext) => name.toLowerCase().endsWith(ext));

interface TextItem {
  str: string;
  hasEOL: boolean;
  height: number;
  transform: number[];
}

/** The PDF's own text layer as lines, with a new paragraph where the gap widens. */
async function textLayer(pdf: PDFDocumentProxy, n: number): Promise<LayoutPage> {
  const content = await (await pdf.getPage(n)).getTextContent();
  const lines: LayoutLine[] = [];
  let text = "";
  let size = 0;
  let y: number | null = null;
  let lastY: number | null = null;
  let lastSize = 0;
  const end = () => {
    if (text.trim()) {
      const gap = lastY !== null && y !== null ? Math.abs(lastY - y) : Infinity;
      lines.push({ text: text.trim(), size, para: gap > Math.max(size, lastSize) * 1.6 });
      lastY = y;
      lastSize = size;
    }
    text = "";
    size = 0;
    y = null;
  };
  for (const raw of content.items) {
    if (!("str" in raw)) continue;
    const item = raw as TextItem;
    if (item.str.trim()) {
      size = Math.max(size, item.height || Math.abs(item.transform[3] ?? 0));
      y ??= item.transform[5] ?? 0;
    }
    text += item.str;
    if (item.hasEOL) end();
  }
  end();
  return { page: n, lines };
}

async function readPdf(
  file: File,
  onProgress?: (note: string) => void,
): Promise<{ pages: LayoutPage[]; scanned: boolean }> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // Decoders for the JPEG 2000 and JBIG2 images that scanned books are made of.
    wasmUrl: new URL("ocr/pdfjs/", document.baseURI).href,
  }).promise;
  try {
    const pages: LayoutPage[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      onProgress?.(`Reading page ${n} of ${pdf.numPages}…`);
      pages.push(await textLayer(pdf, n));
    }
    const { looksScanned, ocrPages } = await import("./ocr");
    // Sample the middle of the book: covers and contents are not typical.
    const sample = pages
      .slice(Math.floor(pages.length * 0.2), Math.floor(pages.length * 0.2) + 8)
      .map((p) => p.lines.map((l) => l.text).join(" "));
    if (
      !looksScanned(sample.length ? sample : pages.map((p) => p.lines.map((l) => l.text).join(" ")))
    )
      return { pages, scanned: false };
    onProgress?.("This is a scanned book. Reading the page images, which takes a few minutes…");
    const read = await ocrPages(pdf, (done, of, left) =>
      onProgress?.(
        `Reading scanned page ${done} of ${of}${left !== null ? `, about ${Math.max(1, Math.round(left / 60))} min left` : ""}. Keep this page open.`,
      ),
    );
    return { pages: read, scanned: true };
  } finally {
    await pdf.destroy();
  }
}

export async function readBookFile(
  file: File,
  onProgress?: (note: string) => void,
): Promise<{ pack: ContentPackInput; chapters: number; scenes: number; title: string }> {
  const fileTitle = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+compress(ed)?$/i, "");
  let book: CampaignBook;
  if (file.name.toLowerCase().endsWith(".pdf")) {
    const { pages } = await readPdf(file, onProgress);
    const words = pages.reduce(
      (n, p) => n + p.lines.reduce((m, l) => m + l.text.split(/\s+/).length, 0),
      0,
    );
    if (words < 100)
      throw new Error("Found almost no text in this PDF, even reading its page images.");
    onProgress?.("Finding the chapters, scenes and people…");
    book = structureBook(fileTitle, pages, slugify(fileTitle));
  } else {
    const text = await file.text();
    if (text.trim().length < 200) throw new Error("This file has almost no text.");
    const title = bookTitle(text) ?? fileTitle;
    book = bookFromHeadings(title, text, slugify(title));
  }
  return {
    pack: personalPack(book),
    title: book.title,
    chapters: book.chapters.length,
    scenes: book.chapters.reduce((n, c) => n + c.scenes.length, 0),
  };
}
