# Notes for AI agents

- Start with `docs/MASTER_PROMPT.md`, then `docs/HANDOFF.md`.
- Run `pnpm install && pnpm test && pnpm typecheck` before and after changes.
- Rules logic goes in `packages/rules-engine` with tests. The engine must stay free of game text and UI.
- Game content goes in content packs (`packages/content/src/packs`) and must be SRD 5.1 or original writing.
- Record assumptions in `docs/DECISIONS.md` and update `docs/ROADMAP.md` and `docs/HANDOFF.md` at the end of a session.
