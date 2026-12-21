/**
 * Reading a scanned book on this device: each page is drawn, split into its
 * columns, and read with Tesseract. Phone scans often carry a hidden text layer
 * that is badly garbled; this reads the page images again instead. Nothing
 * leaves the device.
 */
import type { LayoutLine, LayoutPage } from "@dnd/content";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { findBoxes, findGutter, gutterAt, inBox, type Gutter } from "./columns";

/** Page width to read at: about 200 dots per inch on a letter page. */
const READ_WIDTH = 1700;

const asset = (name: string) => new URL(`ocr/${name}`, document.baseURI).href;

/** True when a page's text layer looks like OCR noise ("h e r", "lltd ln\c") or is missing. */
export function looksScanned(samples: string[]): boolean {
  const text = samples.join(" ");
  const words = text.match(/[A-Za-z]+/g) ?? [];
  if (words.length < samples.length * 40) return true;
  const stray = words.filter((w) => w.length === 1 && !/^[aAI]$/.test(w)).length;
  const odd = words.filter((w) => /[a-z][A-Z]|[A-Z]{2}[a-z]/.test(w)).length;
  return (stray + odd) / words.length > 0.035;
}

function grayOf(ctx: CanvasRenderingContext2D, w: number, h: number): Uint8Array {
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const g = new Uint8Array(w * h);
  for (let i = 0, j = 0; j < g.length; i += 4, j++)
    g[j] = (rgba[i]! * 77 + rgba[i + 1]! * 150 + rgba[i + 2]! * 29) >> 8;
  return g;
}

/** One column of the page on its own canvas, the other column whited out. */
function column(
  src: HTMLCanvasElement,
  gut: Gutter,
  left: boolean,
): { canvas: HTMLCanvasElement; x0: number } {
  const { width: w, height: h } = src;
  const x0 = left ? 0 : Math.floor(Math.min(gut.top, gut.bottom));
  const x1 = left ? Math.ceil(Math.max(gut.top, gut.bottom)) : w;
  const out = document.createElement("canvas");
  out.width = x1 - x0;
  out.height = h;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, out.width, h);
  ctx.save();
  ctx.beginPath();
  // The split can lean: clip to the column's side of the line.
  const at = (y: number) => gutterAt(gut, y, h) - x0;
  if (left) {
    ctx.moveTo(0, 0);
    ctx.lineTo(at(0), 0);
    ctx.lineTo(at(h), h);
    ctx.lineTo(0, h);
  } else {
    ctx.moveTo(at(0), 0);
    ctx.lineTo(out.width, 0);
    ctx.lineTo(out.width, h);
    ctx.lineTo(at(h), h);
  }
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(src, -x0, 0);
  ctx.restore();
  return { canvas: out, x0 };
}

interface OcrLine {
  text: string;
  confidence: number;
  bbox: { x0: number; x1: number; y0: number; y1: number };
  rowAttributes?: { row_height?: number };
}
interface OcrBlock {
  paragraphs: { lines: OcrLine[] }[];
}

/** Reads every page of a scanned PDF. Takes a few seconds a page. */
export async function ocrPages(
  pdf: PDFDocumentProxy,
  onPage?: (done: number, of: number, secondsLeft: number | null) => void,
): Promise<LayoutPage[]> {
  const { createWorker } = await import("tesseract.js");
  const count = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  const workers = await Promise.all(
    Array.from({ length: count }, () =>
      createWorker("eng", 1, {
        workerPath: asset("worker.min.js"),
        corePath: asset("").replace(/\/$/, ""),
        langPath: asset("").replace(/\/$/, ""),
        workerBlobURL: false,
      }),
    ),
  );
  for (const w of workers) await w.setParameters({ tessedit_pageseg_mode: "4" as never });
  const pages: LayoutPage[] = [];
  const started = Date.now();
  let next = 1;
  let done = 0;
  try {
    await Promise.all(
      workers.map(async (worker) => {
        while (next <= pdf.numPages) {
          const n = next++;
          const page = await pdf.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: READ_WIDTH / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          await page.render({ canvasContext: ctx, viewport, canvas } as never).promise;
          page.cleanup();
          const gray = grayOf(ctx, canvas.width, canvas.height);
          const gut = findGutter(gray, canvas.width, canvas.height);
          const boxes = findBoxes(gray, canvas.width, canvas.height);
          const parts = gut
            ? [column(canvas, gut, true), column(canvas, gut, false)]
            : [{ canvas, x0: 0 }];
          const lines: LayoutLine[] = [];
          for (const part of parts) {
            const { data } = await worker.recognize(part.canvas, {}, {
              blocks: true,
              text: false,
            } as never);
            for (const block of (data as unknown as { blocks?: OcrBlock[] }).blocks ?? [])
              for (const para of block.paragraphs)
                para.lines.forEach((l, i) => {
                  if (l.confidence < 40 || !l.text.trim()) return;
                  lines.push({
                    text: l.text.trim(),
                    size: l.rowAttributes?.row_height ?? l.bbox.y1 - l.bbox.y0,
                    para: i === 0,
                    boxed: inBox(
                      boxes,
                      part.x0 + (l.bbox.x0 + l.bbox.x1) / 2,
                      (l.bbox.y0 + l.bbox.y1) / 2,
                    ),
                  });
                });
          }
          pages.push({ page: n, lines });
          done++;
          const perPage = (Date.now() - started) / done;
          onPage?.(
            done,
            pdf.numPages,
            done >= 3 ? Math.round((perPage * (pdf.numPages - done)) / 1000) : null,
          );
        }
      }),
    );
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return pages.sort((a, b) => a.page - b.page);
}
