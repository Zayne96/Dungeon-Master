# Handoff

## 2026-12-15: M1 delivered (Claude)

**Done**

- Monorepo, CI, rules engine (58 tests), content packs (23 tests), web app with creation flow, sheet, dice tray and library (3 tests). See ROADMAP.md M1.
- Verified the full creation flow end to end in a headless browser (desktop and phone widths), no console errors.

**Next (M2)**

1. Fill the M1 gaps that the AI DM needs: conditions, SRD monsters, spells and slots, subclass choice and level-up.
2. Create `apps/server` and `packages/providers` (LLM interface + Claude adapter + mock).
3. Build the DM loop: structured state in, narration + validated tool calls out, all as events.

**Open questions for Lux**

- Which narrator voice/TTS provider to target first (ElevenLabs-style hosted voices vs. open models run locally)?
- Hosting for the server: a small VPS, or a managed platform? Needed by M4 for async play and notifications.
- Preferred LLM provider and budget for the AI DM (Claude is the default assumption).
