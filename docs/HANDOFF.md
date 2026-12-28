# Handoff

## 2026-12-28: Players could not join (Claude)

- See DECISIONS. Rewritten: `apps/web/src/state/p2p.ts`. The join form is now always on the Play page, and phones say what is wrong and offer "Try again".
- Reproduced first: with 60 heroes in the TV's closet no phone could join. After the fix, eight phones join one by one or all at once, and phones survive a TV reload, a long story (140 KB), a broker outage and a replaced TV tab, in headless Chromium with a local broker.
- Not checked: the public PeerJS broker and relay, iOS Safari, and phones on another network than the TV. The sandbox can't reach any of them.
- To test: make the closet big. An empty one hides size bugs.

## 2026-12-22: Fast start, playing together, rolls with stakes (Claude)

- See DECISIONS (five entries). New: `packages/dm/src/party.ts`, `ready-heroes.ts`, `PartyPrompts.tsx`, `ReadyHeroes.tsx`, `state/camp.ts`, the `party` move on every client and `POST /api/campaigns/:id/party`.
- Checked in headless Chromium with a local PeerJS broker: two phones and a TV played the mill to its end with votes, whispers, help, plans and Shield. Most of that run used the flat fallback board for speed; the title scene and the first fight were also seen in 3D.
- Not checked: Guard and Uncanny Dodge in the browser (covered by tests), Claude using `whisper`, `stakes` and `danger` with a real key, and real phones.
- Next, from the second audit: real monsters instead of skeletons, rewards and level-up, richer battlefields, music. The first and last need Lux's yes to free CC0 packs.

## 2026-12-22: Diorama, themes and piece motion (Claude)

- See DECISIONS. New: `apps/web/src/components/board3d/{Diorama.tsx,theme,fx,piece,sounds,stage}`, `Moments.tsx`, `SpeedPicker.tsx`, `gameSpeed` in `state/stores.ts`.
- Checked in headless Chromium with software rendering, so frame rate on a real phone is untested. If it is slow, lower the pixel ratio, shadows and torch lights of the `"above"` view first.
- Next: more foe models, doors and props per theme, a camera move on arrival.

## 2026-12-22: Playability overhaul (Claude)

- See DECISIONS for the audit. New: `packages/dm/src/{board,combat,explore}.ts`, `TopBoard.tsx`, a rewritten `Controller.tsx`, `kokoro.worker.ts`, `act` on `GameTable`, the server and the peer host.
- Checked in headless Chromium with a local PeerJS broker: the mill played to its end from a phone with the TV open, a book adventure into its first fight on a small phone, and two phones at one table.
- Not checked: the real Kokoro model (the sandbox can't reach its CDN; the wiring was tested with a stand-in library) and Claude in the browser with a real key.
- Next: Claude refining imported books, level-up, sounds for hits and misses, more foe models.

## 2026-12-21: Scanned books and playable structure (Claude)

- Lux's campaign PDF was a phone scan with a garbled text layer. The Library now re-reads scans on the device (Tesseract.js, column by column, read-aloud boxes detected) and `structureBook` builds chapters, scenes, keyed areas, NPCs, encounters and read-aloud text. See DECISIONS.
- Tested on Lux's book outside the repo (219 pages: 8 chapters plus Volo's handout, about 50 NPCs, keyed areas, boxed text). A scanned book takes several minutes in the browser.
- Next ideas: cache OCR results per file, let Claude refine the structure when a key is set, read stat blocks.

## 2026-12-21: One link (Claude)

- GitHub Pages publishes `apps/web` from `main` (`.github/workflows/pages.yml`). PR 1 and PR 2 are merged.
- Host tables (`mode: "host"`) and peer joins: see DECISIONS. Tested in headless Chromium with a local PeerJS broker (`npm i peer`, `PeerServer({port: 9000})`, `localStorage dd.peerServer=http://127.0.0.1:9000/`): the PC opens the board, a phone joins by code, gets the controller, acts, and the DM's roll request reaches the phone.
- Next: TURN for mobile data, a "previously on" recap when the host reopens, optional Claude DM in the browser with the user's own key.

## 2026-12-21: Campaign upload and scene maps from the book (Claude)

- Lobby (Game server): **Upload a campaign** sends a PDF, Markdown or text file to `POST /api/books/import` (`apps/server/src/book-upload.ts`); the app polls the job and selects the new book.
- Each book scene now has an optional `layout` (content schema). Claude's outline fills it; the no-key importer splits chapters by sub-headings and reads each with `planScene`.
- `sceneMap` in `packages/dm/src/apply.ts` merges the plans and picks the seed; `generateMap(kind, seed, plan)` builds the map. The 3D board has pieces for tables, shelves, beds, crates and thrones, and honours the plan's light.
- Checked end to end on a fixture server: uploaded a Markdown adventure, opened a table in it, and looked at the flooded crypt (water and altar), the abbot's hall (table, shelves, throne), the market square and the camp on the TV.
- Tests: rules-engine 79, mapgen 12, content 32, dm 16, server 19, web 12. Typecheck and Prettier clean.
- Next: try a real book through Claude's outline and tune the layout prompt; a few more furniture models.

## 2026-12-21: 3D board, phone controller, TV overlay (Claude)

- `apps/web/src/components/board3d/`: `engine.ts` (three.js scene from a `GameMap`: instanced KayKit pieces, walls on floor/rock edges, torches, fog, miniatures with animations, camera framing with overlay insets), `Board3D.tsx` (React wrapper, same props as the 2D `Board`, which stays as the no-WebGL fallback), `logic.ts` (who plays whom, reachable squares; tested).
- `screens/Controller.tsx` replaces the phone layout when the controller mode is on. `screens/Tv.tsx` is the full-bleed board with floating overlays. Portraits in `public/portraits` are renders of the same models.
- Checked in headless Chromium (SwiftShader) at 1920x1080, 1280x720 and iPhone 13 size, including a tap-to-move on the phone. Real GPUs will be much faster than the software renderer used here.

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
