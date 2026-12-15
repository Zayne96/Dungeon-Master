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

### 2026-12-15 | A playable authored fallback

This branch opens on a solo chapter with a prebuilt guest. The original hero hall stays at `#/`. The controller derives options from the existing campaign log and freezes the bonus when a check is requested. Human and model narration can add a skill check and local narrative consequences. The model may select only a currently available authored transition. This bounds its authority and keeps offline play complete.

### 2026-12-15 | Personal hosting and presentation

The host listens on loopback and forwards explicitly submitted custom actions to an optional local provider. No remote service, credentials or infrastructure are required for authored play. The two illustrated scene plates were generated for this chapter with OpenAI image generation and encoded as WebP. Hand-drawn interface glyphs, CSS motion and synthesised cues accompany the existing fonts and tokens. The illustrations serve as a point-and-click map while 3D terrain is pending.
