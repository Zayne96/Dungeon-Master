# Handoff

## 2026-12-15: M2 to M6 delivered (Claude)

Everything is on PR 1 (`claude/project-thread-xuja7r`), which Lux asked to keep open.

**State**

- Tests: rules-engine 78, content 29, mapgen 7, dm 9, server 5, web 10. Typecheck clean.
- Verified in a headless browser: lobby, a full fight with the scripted DM, the map and 3D dice, the TV by room code, a phone joining by link, rolls spotlighted on the TV, phone layouts.

**How to play**

- One device: Play, "This device". Scripted DM, works offline.
- Home table: `pnpm serve` on a computer, open the printed network address on the TV, start a table, choose "Game server", open the TV view; phones scan the QR. Put `ANTHROPIC_API_KEY` in `.env` for Claude, `ELEVENLABS_API_KEY` for the storyteller voice.

**Next (M7 and gaps)**

1. HTTPS for the home server (Tailscale Serve recipe in README) so reminders and the mic work on phones.
2. Capacitor wrapper for phones.
3. Level-up flow, subclasses, casting spells from the table UI.
4. "Previously on…" recaps when a table is reopened.

**Open questions for Lux**

- Happy with ElevenLabs for the narrator? It needs an API key; without one, devices use their own voices.
- Where should the server live long-term: a computer at home (now) or a small VPS for play away from home?
