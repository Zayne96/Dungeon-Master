# Handoff

## 2026-12-15 | Chapel branch

This iteration lives on `codex/bell-under-the-chapel`, based on `68f6a74`. Check newer remote work before continuing. The root [master brief](../MASTER_PROMPT.md) captures the owner's personal-use direction. The earlier [engineering brief](MASTER_PROMPT.md) remains available for context.

**Try it** with the portable archive or `pnpm play` as described in the [README](../README.md). Start with the belfry, investigate the brass and reload while the roll is pending. Return to the causeway and take a different route. Open the journal and export the chronicle. Each hero has a separate local playthrough.

**Implementation** uses the existing typed log, check calculations, sheet and content workspace. The adventure pack is in `packages/content/src/packs/chapel.ts`. The solo controller and UI live in `apps/web/src/chapel`. The optional loopback host is in `apps/server/solo.mjs`. The pre-existing branch already included conditions, spell and monster data and the campaign reducer.

**Verified** with a frozen install, 115 tests, TypeScript checks and a production build. Headless Chromium exercised the portable archive, item trade, reload before and after rolling, human DM checks, hero hall, dice, journal and two endings. The story tests walk the graph to all five endings. Screen checks covered widths 390, 1024, 1280, 1440 and 1920. The server round trip used a local model fixture. Live model quality, mic permissions, voice quality and physical devices remain unverified. Vite warns that the main bundle exceeds 500 kB before compression.

**Next** run a real local model through an unexpected action and a follow-up that depends on the previous reply. Test a provider outage and hand the unresolved turn to a human. Move solo saves to a versioned backup/import format before expanding to shared seats, host authority and hidden information. Keep browser-only play working. The current guest and per-hero saves assume one active tab. The script for the portable edition expects one JS and CSS entry. Update it before code splitting.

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
