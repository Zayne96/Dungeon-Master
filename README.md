# D&D Digital

A premium digital tabletop where an AI (or a human) runs your Dungeons & Dragons 5e campaigns. A TV shows the shared board, every player's phone is their own character sheet, dice tray and microphone, and the whole table feels like playing inside an illuminated tome.

> **Status: Milestones 1 to 6.** Hero creation, an AI Dungeon Master, procedural maps with fog of war, 3D dice, a TV board with phones as controllers, turn reminders, a narrated voice and scene ambience. See [docs/ROADMAP.md](docs/ROADMAP.md).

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

## Online link

Everything runs from **https://zayne96.github.io/Dungeon-Master/** (rebuilt on every push to `main`):

- **Play with the TV and phones**: on the computer connected to the TV, open the link, go to **Play**, choose **This device, phones join** and open the board. Phones scan the code on the screen (or open the link and type the room code); they get the phone controller automatically. The computer runs the game, so keep that page open while you play. Phones connect to it directly; a free public broker (PeerJS) only introduces them.
- **Your own campaigns**: under **Play** or in the **Library**, pick a PDF, Markdown or text adventure. It is read on that device and never uploaded.
- The scripted Dungeon Master runs the bundled and imported adventures for free. To have Claude improvise instead, add your own Anthropic API key in the **Library** on the computer that hosts; it stays on that computer.
- The storyteller voice (Kokoro) downloads once on the hosting computer, 90 to 330 MB. Turn reminders and async play while the host is closed need the game server below.

## Playing at home (TV + phones)

```bash
cp .env.example .env     # add ANTHROPIC_API_KEY for Claude as the DM (optional)
pnpm serve               # builds the app and starts the game server on port 8787
```

1. The server prints its network address, such as `http://192.168.1.20:8787`. Open it on the computer or TV.
2. On the big screen, choose **Board & DM screen** on the home page, pick a tale or adventure book, and press **Open the board**.
3. Everyone else opens the app on their phone, chooses **Player controller** (or scans the QR code on the board), enters the room code, takes a ready-made hero (or picks or forges their own), and takes a seat. The story opens when everyone taps **I'm ready**.
4. Each player acts from their phone by typing or speaking, and rolls their own dice. The TV narrates and shows the board.
5. A phone that joins opens as a **controller**: your hero, the latest line of the story, a 3D board seen from above and the buttons that make sense right now, all on one screen. The menu has a game speed (Relaxed to Instant).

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
- **Upload from the app**: with **Game server** chosen, press **Upload a campaign** under the books and pick a PDF, Markdown or text adventure you own. The server reads it into chapters and scenes and saves it on that computer.
- **Scenes build their own maps**: each scene in a book carries a plan (dungeon, cave, town or wilderness; size; water; light; and things that must be there, like an altar, a throne, a campfire or a well), read by Claude from the book or, without a key, from the scene's own words. When the story reaches a scene, its 3D map is generated from that plan, and the same scene always gets the same map.
- **Or from the command line**: the same import, for big files or scripting:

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

3D models: KayKit by Kay Lousberg, CC0 (see `apps/web/public/models/CREDITS.md`).

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

The project contains no official artwork, logos or non-SRD book text. All UI art is original. Dungeons & Dragons is a trademark of Wizards of the Coast; this is a personal, unofficial project.
