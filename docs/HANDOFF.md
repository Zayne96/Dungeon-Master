# Handoff

## 2026-12-15 · Miniature table

Branch `codex/miniature-table` starts at `780a37d` on `claude/project-thread-xuja7r`. No merge is required to test it. Download `docs/index.html` or run the original Windows launcher. See the README for controls and `docs/Glasswinter.md` for an original upload fixture.

- The renderer lives in `apps/web/src/mini`. Board supports WebGL 2 and software 3D rendering so old saves stay playable with their original maps. Use the same branch on all devices.
- The browser importer validates against the campaign schema and stores packs in the existing Library. Plain text recognizes headings, chooses an environment, and uses props from descriptions. Structured data controls encounters and NPC names. The CLI importer remains available.
- Verify a fresh session, reload after movement, preview Glasswinter, and advance in Science of Frost. Regenerate the standalone build with `pnpm --filter @dnd/web portable` after UI changes. The standard server still serves the normal multi-file build.
- Remaining work includes physical phone GPU checks and real TV pairing. Scenery is visual dressing over the existing movement rules. Unrecognized characters use shared models. The standalone browser may run PDF extraction on the main thread. Long source books can exceed storage capacity.

## 2026-12-15: Kokoro voice and adventure books (Claude)

- Storyteller voice is Kokoro (as in Lux Reader), on the server by default and optionally in the browser. The model download from Hugging Face could not be tested from the build sandbox; it is covered by tests with a fake model.
- Adventure books: lobby section "Or play an adventure book". Built in: Aid the Elderly and Science of Frost (CC BY-SA 4.0, see DECISIONS). `pnpm import-adventure <file>` turns a PDF, Markdown or text book into `apps/server/data/books/<id>.json`; the server lists it at `/api/books`.
- Tests: rules-engine 79, content 32, mapgen 7, dm 12, server 12, web 10. Typecheck clean. Checked in a headless browser: picking a book on this device and on the server, including an imported PDF.
- Next: try the importer on a real book with a key and tune the outline prompt; consider reading maps from the PDF.

## 2026-12-15: M2 to M6 delivered (Claude)

Everything is on PR 1 (`claude/project-thread-xuja7r`), which Lux asked to keep open.

**State**

- Tests: rules-engine 78, content 29, mapgen 7, dm 9, server 5, web 10. Typecheck clean.
- Verified in a headless browser: lobby, a full fight with the scripted DM, the map and 3D dice, the TV by room code, a phone joining by link, rolls spotlighted on the TV, phone layouts.

**How to play**

- One device: Play, "This device". Scripted DM, works offline.
- Home table: `pnpm serve` on a computer, open the printed network address on the TV, start a table, choose "Game server", open the TV view; phones scan the QR. Put `ANTHROPIC_API_KEY` in `.env` for Claude The storyteller voice (Kokoro) needs no key; its model downloads on first start.

**Next (M7 and gaps)**

1. HTTPS for the home server (Tailscale Serve recipe in README) so reminders and the mic work on phones.
2. Capacitor wrapper for phones.
3. Level-up flow, subclasses, casting spells from the table UI.
4. "Previously on…" recaps when a table is reopened.

**Open questions for Lux**

- Where should the server live long-term: a computer at home (now) or a small VPS for play away from home?
