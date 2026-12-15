# D&D Digital

## The Bell Under the Chapel

A solo mystery for a guest rogue or one of your own heroes. Follow the ferryman’s instructions, or find another way into the chapel. Your discoveries change which of five endings you can reach.

**[Download Chapel-Play.zip](https://github.com/Zayne96/Dungeon-Master/raw/refs/heads/codex/bell-under-the-chapel/Chapel-Play.zip)** · [Phone view](docs/chapel-phone.jpg) · [Undercroft](docs/undercroft.jpg)

![The causeway in the playable chapter](docs/chapel.jpg)

Extract the ZIP and open **Chapel.html** in a desktop browser. No installation is needed. Select the gold markers or the written choices. Open the token to switch heroes, the satchel to inspect discoveries, or the journal to save your chronicle as text. Character sheets now have a **Play chapter** button.

A custom action can be handed to a human DM on the same screen. The DM can narrate or request a check with distinct outcomes. Browser speech services are optional and dictation may use an online service. The optional AI mode needs the local host below. The ZIP works independently for written play and human rulings.

Saves are per hero in the current browser. Use a single tab. Opening the game at another origin, clearing storage, moving the local file or changing browser profiles can separate you from your save. For a consistent origin use the local host. The text journal is a readable record, not an importable backup.

## Run from source

Use Node 22.9+ and the pnpm version pinned in package.json.

```sh
pnpm install --frozen-lockfile
pnpm play
```

Open [the local table](http://127.0.0.1:4173/) after the build. To enable optional custom AI actions, copy `.env.example` to `.env`, set `DM_MODEL` to an installed local chat model and set `DM_URL` to its loopback chat completions endpoint. The default is `http://127.0.0.1:8080/v1/chat/completions`. Restart the host and check **Table settings**. The model must return structured JSON. On a failed request the draft stays editable. Pass it to a human or retry. Keep secrets out of browser assets.

Developer commands include `pnpm dev` for the static client, `pnpm test`, `pnpm typecheck` and `pnpm build`. Run `python scripts/portable.py` after the production build to regenerate the archive.

This branch is a playable chapter in progress. Remote seats, private shared saves, TV pairing, a procedural 3D board and a dedicated narrator voice pack remain future work.

## Repository layout

| Path                     | What it is                                                                                                      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `packages/rules-engine`  | Pure TypeScript 5e rules: dice, abilities, checks, attacks, HP, sheet derivation, event log. No UI, no content. |
| `packages/content`       | Content-pack format (zod schema), the built-in SRD 5.1 pack and original backgrounds, pack merging.             |
| `apps/web`               | React + Vite web app (installable PWA later): hero creation, character sheet, dice tray, library.               |
| `docs/`                  | Vision, architecture, roadmap, decisions, handoff notes, and the master prompt for AI contributors.             |
| `examples/content-packs` | A sample homebrew pack to copy.                                                                                 |

## For AI contributors

Read the [personal project brief](MASTER_PROMPT.md) and [earlier engineering instructions](docs/MASTER_PROMPT.md) first, then `docs/HANDOFF.md` for where the last session stopped.

## Legal

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast LLC, available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

The project contains no official artwork, logos or non-SRD book text. All UI art is original. Dungeons & Dragons is a trademark of Wizards of the Coast; this is a personal, unofficial project.
