# D&D Digital

A premium digital tabletop where an AI (or a human) runs your Dungeons & Dragons 5e campaigns. A TV shows the shared board, every player's phone is their own character sheet, dice tray and microphone, and the whole table feels like playing inside an illuminated tome.

> **Status: Milestones 1 to 6.** Hero creation, an AI Dungeon Master, procedural maps with fog of war, 3D dice, a TV board with phones as controllers, turn reminders, a narrated voice and scene ambience. See [docs/ROADMAP.md](docs/ROADMAP.md).

## The miniature table

[Download the standalone game](https://github.com/Zayne96/Dungeon-Master/raw/refs/heads/codex/miniature-table/docs/index.html) and open the downloaded HTML in a recent browser. Choose **Play with starter party** to meet the miller. Click a hero, then click a lit floor tile to move. Drag to orbit, scroll or pinch to zoom, and use the right mouse button to pan. **Cutaway** lowers obstructions and **Recenter** returns to the party. Saves live in that browser. Keep the same file and browser profile to return to them.

![The mill and its miniature party](docs/mini-table.jpg)

### Bring an adventure

1. Download [Glasswinter.md](https://github.com/Zayne96/Dungeon-Master/raw/refs/heads/codex/miniature-table/docs/Glasswinter.md) or use your own Markdown, TXT, text-based PDF, campaign JSON or content pack with campaigns.
2. Choose **Import a campaign** and then **Import campaign**. **Preview maps** opens a rotatable view of each generated location.
3. Choose **Use starter party** if you have no heroes, then **Take your seats**. With the scripted DM, choose **Move on** to explore the next scene.
4. For authored encounters, list monster IDs and counts under `encounters` and names under `npcs` in the [campaign format](packages/content/src/campaign.ts). For a ready example with a fight, select **Science of Frost** and advance to the forest.

Use one heading per location and a paragraph describing its surroundings. English location words guide the layout and props. A market gets stalls, a chapel gets an aisle and altar, and a watermill gets timber supports and a wheel. The generator interprets descriptions. It cannot read a scanned image or reproduce the exact plan of a printed map. Long PDFs may need to be split at chapter boundaries to fit browser storage. Only upload personal books into your own standalone copy or a trusted local game. Server tables send packs to the game host.

The standalone edition uses the scripted DM by default. For a shared room, phone controllers and server narration follow the instructions below. To regenerate the single-file edition after changing the app, run `pnpm --filter @dnd/web portable` from the workspace root. This writes `docs/index.html`.

## Quick start

**On Windows:** double-click **`Start DnD.bat`** in the project folder. The first time, it installs Node.js (with winget) and the app's packages, which takes a few minutes. Then it starts the game server and opens the game in your browser. Keep its window open while you play; close it to stop. If it says Node.js was just installed, close the window and double-click it again.

**By hand** (any system):

```bash
corepack enable          # once, provides pnpm (or: npm install -g pnpm)
pnpm install
pnpm dev                 # just the web app, http://localhost:5173 (offline scripted DM)
pnpm test && pnpm typecheck
```

Node 22+ required.

## Playing at home (TV + phones)

```bash
cp .env.example .env     # add ANTHROPIC_API_KEY for Claude as the DM (optional)
pnpm serve               # builds the app and starts the game server on port 8787
```

1. The server prints its network address, such as `http://192.168.1.20:8787`. Open it on the computer or TV.
2. On the big screen, choose **Host a table** on the home page, pick a tale or adventure book, and press **Open the board**.
3. Everyone else opens the app on their phone, chooses **Join a party** (or scans the QR code on the board), enters the room code, picks or forges a hero, and takes a seat.
4. Each player acts from their phone by typing or speaking, and rolls their own dice. The TV narrates and shows the board.
5. A phone that joins opens as a **controller**: just your hero, the latest line of the story, your actions and dice, and the map only when it is your move in a fight. Tap **Full table** to see everything on the phone, or **Controller** to go back.

**Optional settings** (`.env`, see `.env.example`):

| Variable                       | What it does                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`            | Claude runs the game (Claude Opus 5.5 by default). Without it, a scripted DM runs.                                                                                         |
| `KOKORO_VOICE`, `TTS_PROVIDER` | The storyteller voice. Kokoro (free and natural, the engine Lux Reader uses) runs on the server by default; its model downloads once. Players pick a voice in the Library. |
| `VAPID_*`, `PUSH=off`          | Turn-reminder keys (made automatically if empty).                                                                                                                          |
| `PORT`, `DATA_DIR`             | Where the server listens and keeps campaigns.                                                                                                                              |

**Reminders and the microphone on phones need HTTPS.** Browsers only allow notifications and (on most phones) speech input on secure pages. The easiest way at home is [Tailscale Serve](https://tailscale.com/kb/1312/serve): install Tailscale on the computer and the phones, run `tailscale serve 8787`, and open the `https://….ts.net` address it prints. Everything else works over plain `http://` on your network.

## Adventure books

Under **Play**, pick "Or play an adventure book" and the Dungeon Master runs it chapter by chapter, adapting to what you do.

- **Built in**: _Aid the Elderly_ by Tino Didriksen and _Science of Frost_ by oelburk, both shared under CC BY-SA 4.0.
- **Your own books**: turn a PDF, Markdown or text adventure you own into a book the DM can run:

  ```bash
  pnpm import-adventure ~/Books/my-adventure.pdf
  ```

  With `ANTHROPIC_API_KEY` set, Claude reads the book and writes chapters, scenes, people and foes (one call, roughly a dollar for a long book). Without a key, chapters come from the book's headings. The result is saved in `apps/server/data/books/`, which is never committed. No restart is needed: the server picks it up, and it shows in the lobby when you choose **Game server**. For one-device play, import the same file in the **Library**. Scanned PDFs need OCR first.

## Repository layout

| Path                     | What it is                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `packages/rules-engine`  | Pure TypeScript 5e rules: dice, abilities, checks, attacks, HP, sheet derivation, event log. No UI, no content. |
| `packages/content`       | Content-pack format (zod schema), the built-in SRD 5.1 pack and original backgrounds, pack merging.             |
| `packages/dm`            | The AI Dungeon Master: turn schema, validation, orchestrator, Claude and scripted providers.                    |
| `packages/mapgen`        | Seeded dungeon, cave, town and wilderness maps; line of sight and pathfinding.                                  |
| `apps/server`            | Game server: campaigns, WebSockets, room codes, turn reminders, narration voice, serves the app.                |
| `apps/web`               | Installable web app: creation, sheet, table, TV board, join flow, 3D dice, voice, ambience.                     |
| `docs/`                  | Vision, architecture, roadmap, decisions, handoff notes, and the master prompt for AI contributors.             |
| `examples/content-packs` | A sample homebrew pack to copy.                                                                                 |

## For AI contributors

Read [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md) first, then `docs/HANDOFF.md` for where the last session stopped.

## Legal

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

The project contains no official artwork, logos or non-SRD book text. All UI art is original. Dungeons & Dragons is a trademark of Wizards of the Coast; this is a personal, unofficial project.
