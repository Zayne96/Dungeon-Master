/**
 * pnpm import-adventure <book.pdf|.md|.txt> [--title "Name"] [--id my-book] [--no-ai]
 *
 * Writes data/books/<id>.json next to the server's other data (or DATA_DIR).
 * That folder is git-ignored: your books never leave this computer.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  bookFromHeadings,
  bookFromOutline,
  bookTitle,
  extractText,
  outlineWithClaude,
  personalPack,
  slugify,
} from "./import.js";

const here = dirname(fileURLToPath(import.meta.url));
const envFile = resolve(here, "../../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: "string" },
    id: { type: "string" },
    "no-ai": { type: "boolean", default: false },
    out: { type: "string" },
  },
});

const file = positionals[0];
if (!file) {
  console.log(
    'Usage: pnpm import-adventure <book.pdf|.md|.txt> [--title "Name"] [--id my-book] [--no-ai]',
  );
  process.exit(1);
}

const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
console.log(`Reading ${basename(path)}…`);
const text = await extractText(path);
if (text.trim().length < 200) {
  console.error(
    "Found almost no text. If this is a scanned PDF, it needs OCR first (most PDF readers can do this).",
  );
  process.exit(1);
}
console.log(`  ${text.length.toLocaleString()} characters of text.`);

const fallbackTitle =
  values.title ?? bookTitle(text) ?? basename(path, extname(path)).replace(/[-_]+/g, " ");
let book;
if (!values["no-ai"] && process.env.ANTHROPIC_API_KEY) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  console.log(
    "Claude is reading the book and writing the outline (a few minutes for a long book)…",
  );
  const outline = await outlineWithClaude(new Anthropic(), text, {
    ...(process.env.DM_MODEL ? { model: process.env.DM_MODEL } : {}),
    onProgress: (n) => process.stdout.write(`\r  outline: ${n.toLocaleString()} characters`),
  });
  process.stdout.write("\n");
  if (values.title) outline.title = values.title;
  book = bookFromOutline(outline, text, values.id);
} else {
  console.log(
    values["no-ai"]
      ? "Splitting by headings (--no-ai)."
      : "No ANTHROPIC_API_KEY, so splitting by headings. Add a key for a richer outline.",
  );
  book = bookFromHeadings(fallbackTitle, text, values.id ?? slugify(fallbackTitle));
}

const dataDir = resolve(process.env.DATA_DIR ?? resolve(here, "../data"));
const outFile = values.out
  ? resolve(process.env.INIT_CWD ?? process.cwd(), values.out)
  : resolve(dataDir, "books", `${book.id}.json`);
await mkdir(dirname(outFile), { recursive: true });
await writeFile(outFile, JSON.stringify(personalPack(book), null, 2));

console.log(`\n${book.title}: ${book.chapters.length} chapters.`);
for (const [i, c] of book.chapters.entries())
  console.log(`  ${i + 1}. ${c.title}${c.text ? "" : "  (text not found for this chapter)"}`);
console.log(`\nSaved to ${outFile}`);
console.log(
  "Start the server (pnpm serve) and pick it under 'Or play an adventure book'. To play on one device, import the file in the Library.",
);
