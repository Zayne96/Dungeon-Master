# Architecture

## Overview

```
 apps/web (React, Vite, PWA)                     apps/server (Node, ws)
  ├─ creator / sheet / library                    ├─ campaigns: meta.json + JSONL event log
  ├─ table (phone or laptop)  ── REST actions ──► ├─ GameTable per campaign (from @dnd/dm)
  ├─ TV board                 ◄── WebSocket ───── ├─ AI DM: Claude or scripted
  ├─ join by QR / room code                       ├─ Web Push turn reminders
  └─ service worker (push, offline)               └─ TTS proxy + cache, serves the built app
              │                                                 │
              └───────────── both use ─────────────────────────┘
   packages/dm        DM turn schema, validation, orchestrator, waitingOn, providers
   packages/mapgen    seeded maps, line of sight, pathfinding
   packages/rules-engine  pure 5e rules, campaign reducer (state = fold(events))
   packages/content   zod pack schema, SRD 5.1 + original packs
```

## Principles

- **Events are the truth.** Every change at a table is a `GameEvent`. State is `foldCampaign(events)`; undo is an `event.undone` event. The same reducer runs on the server, on phones, and offline.
- **Pure, deterministic rules.** Every roll takes an `Rng` or a `FaceSource`. Phones roll visible dice and send the faces; the server replays them through the engine.
- **The DM proposes, the engine decides.** `dmTurnSchema` (zod) defines narration, mood, suggestions and typed actions. `applyDmTurn` validates each action and rolls with the engine; anything invalid is rejected with a reason.
- **No game text in the engine.** Content lives in packs; the engine defines shapes only.

## The DM loop (`packages/dm`)

- `GameTable` holds the log, appends events, and runs the DM when `dmShouldAct` says so (no scene yet, a player spoke, a roll answered a request, or it is a monster's turn), chaining up to six DM turns.
- `buildDmInput` / `renderDmInput` give the model a compact brief: scene, party sheets, combat, pending rolls, quests, recent events, bestiary.
- Providers: `ClaudeDm` (structured outputs, prompt caching, refusal fallback) and `MockDm` (a scripted adventure for offline play and tests).
- `waitingOn(state)` says whose move it is: a roll, a hero's combat turn, anyone, or the DM.

## Server (`apps/server`)

- `node:http` routes under `/api`, a WebSocket per campaign at `/ws?campaign=`, static files for the built app.
- Room codes are four letters. `/api/join/:code` resolves a code; `/api/campaigns/:id/heroes` seats a hero.
- After each DM run, `nudge` sends Web Push to subscribers whose heroes the table now waits on (not the player who just acted). Dead subscriptions are pruned.
- `/api/tts` turns narration into audio with the configured `TtsProvider`, cached on disk.

## Web app (`apps/web`)

- Hash routes: `#/`, `#/create`, `#/sheet/:id`, `#/library`, `#/tables`, `#/table/:id`, `#/join/:code`, `#/tv/:id-or-code`. Screens are lazy-loaded.
- `state/tables.ts`: `LocalClient` (the scripted DM in the browser, log in localStorage) and `RemoteClient` (WebSocket + REST) behind one `TableClient` interface.
- `Board` draws maps on canvas with soft fog; in `fit` mode (TV) the camera frames what the party has explored.
- `dice3d.ts` simulates dice with cannon-es, then relabels faces so the top face shows the engine's result.
- `state/voice.ts`: speech input, and one narration queue (server voice, else browser voices) that publishes captions.
- `state/ambience.ts`: Web Audio soundscapes per scene.
- `public/sw.js`: push notifications, notification taps, offline caching.
