# Roadmap

## Chapel branch progress

- [x] Solo chapter with an illustrated, interactive island and undercroft, hero selection, persistent checks, five endings and journal export.
- [x] In-person DM rulings for custom actions, browser narration and optional dictation. Speech support depends on the device.
- [x] Local chat-completion adapter and offline archive. Transport exercised with a fixture.
- [ ] M2 remains in progress. Verify genuine model improvisation, long-term recall and a recoverable host save. The later 3D, multiplayer and bespoke voice milestones remain open.

The original planning notes below predate this iteration and the rules changes in `68f6a74`.

Status key: ✅ done · 🚧 in progress · ⏳ next · 💡 idea

## M1: Rules engine + character sheet ✅

- ✅ pnpm monorepo, TypeScript strict, Vitest, GitHub Actions CI
- ✅ Rules engine: dice notation and seeded RNG, abilities and point buy, proficiency and XP, checks/saves/attacks/contests, HP and death saves, sheet derivation, character validation, event log
- ✅ Content-pack schema, validation, merging and overrides
- ✅ SRD 5.1 pack: 9 races, 12 classes (levels 1-3 features and one subclass each), Acolyte, full weapons and armour tables, gear
- ✅ Five original backgrounds (Lamplighter, Wandering Cartographer, Grave Warden, Disgraced Heir, Beastwarden)
- ✅ Web: eight-step animated hero creation (standard array, point buy, 4d6 with visible dice), token builder, wax-seal finish
- ✅ Web: interactive character sheet (click to roll anything, advantage/disadvantage, crit damage, HP/temp HP tracking, equipment toggles, level selector, JSON export)
- ✅ Web: dice tray with animated dice and roll log; Library with pack import, comfort settings and credits
- ✅ Reduced-motion and text-size settings

### M1 known gaps (pick up in M2)

- Spells: SRD spell list, slots, prepared/known spells, spellbook UI
- Class features beyond level 3; subclass choice in the creator; Expertise and Jack of All Trades in skill maths
- Fighting styles, feats, ASIs on level-up; level-up flow with rolled HP
- Dragonborn ancestry and other per-race choices; extra language picks; tool choices
- Conditions (poisoned, prone, etc.) in the engine
- Monsters / stat blocks (SRD)

## M2: Single-player AI DM text loop ⏳

- `apps/server` with campaign storage and the event log
- `packages/providers`: LLM interface + Claude adapter (model configurable), mock provider for tests
- DM orchestrator: structured state in, narration + validated tool calls out
- Scene/journal UI in the tome style; "the story so far" recap
- SRD monsters, conditions, spells (see gaps above)

## M3: Board + dice ⏳

- Procedural maps (dungeon first), grid, fog of war, dynamic lighting, token movement
- Physically simulated 3D dice (flick to roll), results streamed to the board

## M4: TV/phone pairing, multiplayer, persistence ⏳

- Room codes / QR, board vs controller clients, WebSocket sync
- Accounts, async turns, Web Push notifications

## M5: Voice ⏳

- Push-to-talk STT, narrated TTS with a fantasy narrator voice, captions
- Typed input rendered as animated handwriting (quill font, stroke animation)

## M6: Procedural generation + polish ⏳

- Towns and wilderness, campaign seeding, ambient music/SFX, final animation pass

## M7: Native builds ⏳

- Tauri (desktop/TV) and Capacitor (mobile) wrappers

## Extras beyond the brief 💡

- "Previously on…" narrated recaps
- Session zero: shared party creation and backstory hooks for the AI DM
- Human-DM "director's cut" (AI drafts, DM edits before it's spoken)
- Auto-written in-character hero journals
- Spectator mode
