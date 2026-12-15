# Decisions

Append new entries at the bottom. Format: date, decision, why.

### 2026-12-15: TypeScript monorepo with pnpm workspaces

Packages are consumed as TypeScript source (no build step) for speed. Apps bundle them. If we publish packages later, add a `tsc` build.

### 2026-12-15: React + Vite for the web app

Largest ecosystem, works with Capacitor/Tauri for native builds (M7), and React Three Fiber is the obvious path for the 3D board and dice in M3.

### 2026-12-15: Engine owns types; content packs own data

`@dnd/rules-engine` defines `Race`, `ClassDef`, etc. and contains no game text. `@dnd/content` validates packs with zod and asserts at compile time that schemas match engine types. Keeps a commercial reskin cheap.

### 2026-12-15: SRD 5.1 plus original writing only

Even though the app is personal use, the repo only contains SRD 5.1 mechanics (CC-BY-4.0, attributed in README, the pack and the Library page) and text written for this project. Material the owner owns is loaded via pack import into their own instance and is never committed. Trait and feature descriptions are fresh summaries, not SRD prose.

### 2026-12-15: The SRD has one background, so we wrote five

Acolyte is the only SRD 5.1 background. Five original backgrounds live in a separate `dd-originals` pack.

### 2026-12-15: Subraces flattened into races

The SRD has one subrace per race; flattening (e.g. "Hill Dwarf") keeps the model simple. A pack can still add more.

### 2026-12-15: Deterministic dice via injectable RNG

Every roll function takes an `Rng` or `FaceSource`. Enables server-side replay from a seed, exact tests, and DM roll overrides.

### 2026-12-15: Level 1 HP is max; later levels use the fixed average unless rolls are stored

Matches the common 5e table default. `Character.hpRolls` holds rolled values once the level-up flow exists.

### 2026-12-15: localStorage persistence and hash routing in M1

No server yet. The store hooks are designed to be swapped for server sync in M4.

### 2026-12-15: All visuals are CSS/SVG made for this project

Parchment, leather, gilt, tokens, sigils and dice are drawn in code. No downloaded art, so nothing to license and nothing to replace if commercialised. Fonts are OFL (Cinzel, EB Garamond, IM Fell English).

### 2026-12-15: 2D animated dice now, 3D physics in M3

The M1 dice tray shows every die with a tumble animation. Physically simulated 3D dice belong with the board work.

### 2026-12-15: Brand reworked to feel bespoke

Lux found the first logo and font generic. The wordmark is now vector art: letter outlines from Cormorant SC Bold with a Cinzel Decorative ampersand (both OFL), turned into SVG paths by `apps/web/scripts/build-wordmark.mjs`, plus a gilt crest mark. Cormorant SC is the display face.

### 2026-12-15: Claude Opus 5.5 is the default Dungeon Master

`claude-opus-5-5` at effort `medium`, structured outputs against the DM turn schema, cached system prompt, and server-side refusal fallback. Set `ANTHROPIC_API_KEY` on the server; `DM_MODEL` and `DM_EFFORT` override. Without a key, the scripted DM runs so everything works offline. The key never leaves the server.

### 2026-12-15: The DM proposes, the engine decides

The model returns narration plus typed actions. Each action is validated (known ids, legal targets) and resolved with engine dice before it becomes an event; rejected actions are reported, not applied.

### 2026-12-15: Self-hosted Node server on the home network

One process (`pnpm serve`) serves the built app, the API and WebSockets. Campaigns are JSONL event logs on disk. Cheapest, private, and fast on a LAN. A VPS works the same way later. No database until we need accounts.

### 2026-12-15: Phones roll their own dice; the server replays the faces

The player sees physical dice land, and the server applies the same faces through the engine, so results are visible and still validated.

### 2026-12-15: Web Push for turn reminders

Standard Web Push with VAPID keys generated once into the data folder (or from env). Browsers only allow it on HTTPS or localhost, so phones need the server behind HTTPS (Tailscale Serve or Caddy). Open tabs also nudge with vibration and the tab title.

### 2026-12-15: ElevenLabs as the premium narration voice, browser voices as fallback

Best storytelling quality for the money, simple REST API, key stays on the server, every line cached on disk. Behind a `TtsProvider` interface so another service or a local model can replace it. Without a key, each device uses its own speech synthesis.

### 2026-12-15: Ambience is synthesised, not recorded

Filtered noise and oscillators in Web Audio give rain, drips, wind, crowds and drums with no files to license or download. Plays on the TV (and single-device tables) so phones do not all play at once.

### 2026-12-15: Native builds deferred to M7

The PWA covers phones and TV browsers today. Capacitor is the plan for app-store phones (OS-level push, mic), and a TV browser or Tauri for the board.

### 2026-12-15: Kokoro replaces ElevenLabs as the storyteller voice

Lux asked for the same free, natural voice engine as Lux Reader: Kokoro-82M through `kokoro-js` (Apache-2.0). It runs on the game server (`KokoroTts`, model downloaded once from Hugging Face, lines cached as WAV), so phones and the TV download nothing. Single-device tables can run it in the browser, loaded from the jsDelivr CDN as Lux Reader does. Default voice `bm_george`; mood sets the pace. ElevenLabs stays as an opt-in (`TTS_PROVIDER=elevenlabs`).
