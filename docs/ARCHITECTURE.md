# Architecture

## Overview

```
                ┌──────────────────────────── apps ────────────────────────────┐
                │  apps/web (React, Vite, PWA)       apps/server (M2+, Node)    │
                │   ├─ TV board view (M3)             ├─ authoritative game     │
                │   ├─ phone controller (M4)          │  state + event log      │
                │   └─ creator / sheet / library      ├─ WebSocket sync (M4)    │
                │                                     ├─ AI DM orchestrator (M2)│
                │                                     └─ push notifications (M4)│
                └───────────────┬─────────────────────────────┬─────────────────┘
                                │ uses                        │ uses
                ┌───────────────▼─────────────┐   ┌───────────▼────────────────┐
                │ packages/rules-engine       │◄──│ packages/content           │
                │ pure TS, no deps, no text   │   │ zod pack schema, SRD pack, │
                │ dice, checks, HP, sheets,   │   │ originals, pack merging    │
                │ event log                   │   └────────────────────────────┘
                └─────────────────────────────┘
```

Planned packages: `packages/ui` (shared tome components once a second app needs them), `packages/providers` (LLM / TTS / STT interfaces and adapters).

## Rules engine (`packages/rules-engine`)

- **Pure and deterministic.** Every random function takes an `Rng` (`() => number`) or a `FaceSource` (`(sides) => face`). `seededRng(seed)` lets the server replay a campaign exactly; `fixedFaces(...)` lets tests and DMs force results.
- **Dice notation:** `2d6+3`, `4d6kh3`, `2d20kl1`, `4d6dl1`, `d%`, multiple terms. Results keep every die (and which were dropped) so the UI can animate all of them.
- **d20 tests:** `rollD20`, `check`, `attackRoll` (nat 20/1 rules, expanded crit range), `contest`, `resolveRollMode` (advantage and disadvantage cancel).
- **Hit points:** damage with resistance, vulnerability and immunity, temp HP, massive damage, death saves, healing.
- **Characters:** `Character` is the persisted, player-chosen data. `deriveSheet(character, ruleset)` computes everything else (scores with racial bonuses, saves, skills, AC including unarmored defense, attacks with finesse, HP with per-level bonuses, spellcasting DC). `validateCharacter` checks choices are legal.
- **Content model** (`model.ts`): the engine defines what a Race, ClassDef, Background and Item look like, but ships no instances.
- **Events** (`events.ts`): `EventLog` with typed `GameEvent`s. M1 logs rolls; later milestones add movement, damage, narration, etc. State = fold(events).

## Content (`packages/content`)

- `schema.ts`: zod schemas for packs. Compile-time assertions guarantee schema output matches the engine types.
- `registry.ts`: `parsePack` (validate untrusted JSON with readable errors), `buildRuleset` (merge packs in order; later packs override by id and the override is reported).
- `packs/`: SRD 5.1 (CC-BY-4.0, with attribution) and D&D Digital Originals.
- See [CONTENT_PACKS.md](CONTENT_PACKS.md) for the format.

## Web app (`apps/web`)

- React 19 + Vite. `motion` for animation, self-hosted fonts via `@fontsource` (works offline).
- Hash router (`#/`, `#/create`, `#/sheet/:id`, `#/library`) to avoid server config while static.
- State: small persisted stores over `localStorage` (`state/persist.ts`). M4 swaps these for the server without changing the hooks.
- Theme: `styles/tome.css` holds every colour, font and texture token on `:root`. All textures are CSS gradients and inline SVG noise, so there are no image assets to license.
- Dice: `DiceProvider` wraps an `EventLog` and the engine's roll functions; `DiceTray` shows the latest roll with animated dice plus a log.

## Planned server design (M2 to M4)

- Node + TypeScript, WebSockets for live sync, HTTP for auth and assets. Postgres for campaigns and event logs (SQLite in dev).
- **Authoritative:** clients send intents ("attack goblin with rapier"); the server validates with the engine, appends events and broadcasts.
- **AI DM loop:** the LLM gets a compact structured state (scene, party, initiative, recent events) and replies with narration plus proposed tool calls (`requestCheck`, `applyDamage`, `moveToken`, `spawnMonster`). The engine validates every call. Provider-agnostic interface; Claude is the default.
- **Rooms:** a campaign has one board client (TV) and many controller clients (phones), joined by a short code or QR.
- **Notifications:** Web Push for async turns.
