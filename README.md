# D&D Digital

A premium digital tabletop where an AI (or a human) runs your Dungeons & Dragons 5e campaigns. A TV shows the shared board, every player's phone is their own character sheet, dice tray and microphone, and the whole table feels like playing inside an illuminated tome.

> **Status: Milestone 1.** Rules engine, content packs, hero creation and an interactive character sheet. See [docs/ROADMAP.md](docs/ROADMAP.md).

## Quick start

```bash
corepack enable          # once, provides pnpm
pnpm install
pnpm dev                 # http://localhost:5173
pnpm test                # all unit tests
pnpm typecheck && pnpm build
```

Node 22+ required.

## Repository layout

| Path                     | What it is                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `packages/rules-engine`  | Pure TypeScript 5e rules: dice, abilities, checks, attacks, HP, sheet derivation, event log. No UI, no content. |
| `packages/content`       | Content-pack format (zod schema), the built-in SRD 5.1 pack and original backgrounds, pack merging.             |
| `apps/web`               | React + Vite web app (installable PWA later): hero creation, character sheet, dice tray, library.               |
| `docs/`                  | Vision, architecture, roadmap, decisions, handoff notes, and the master prompt for AI contributors.             |
| `examples/content-packs` | A sample homebrew pack to copy.                                                                                 |

## For AI contributors

Read [docs/MASTER_PROMPT.md](docs/MASTER_PROMPT.md) first, then `docs/HANDOFF.md` for where the last session stopped.

## Legal

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

The project contains no official artwork, logos or non-SRD book text. All UI art is original. Dungeons & Dragons is a trademark of Wizards of the Coast; this is a personal, unofficial project.
