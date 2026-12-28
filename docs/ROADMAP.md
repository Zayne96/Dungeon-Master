# Roadmap

Status key: ✅ done · 🚧 in progress · ⏳ next · 💡 idea

## M1: Rules engine + character sheet ✅

- ✅ pnpm monorepo, TypeScript strict, Vitest, GitHub Actions CI
- ✅ Rules engine: dice notation and seeded RNG, abilities and point buy, proficiency and XP, checks/saves/attacks/contests, HP and death saves, sheet derivation, character validation, event log
- ✅ Content-pack schema, validation, merging and overrides
- ✅ SRD 5.1 pack (9 races, 12 classes at levels 1-3, Acolyte, weapons, armour, gear) and five original backgrounds
- ✅ Eight-step animated hero creation, token builder, wax-seal finish; interactive character sheet; dice tray; Library
- ✅ Bespoke brand: gilded vector wordmark, crest mark, Cormorant SC display type

## M2: AI Dungeon Master ✅

- ✅ Engine: conditions, spells and slots, SRD monsters and encounters, the campaign reducer (state = fold(events)) with undo
- ✅ `packages/dm`: structured DM turns (zod), validation of every action against the rules, Claude provider (structured outputs, prompt caching, refusal fallback), scripted offline DM
- ✅ `apps/server`: campaigns as JSONL event logs, REST for actions, a WebSocket per table, room codes
- ✅ The table in the browser: story feed, roll calls, suggestions, voice or typed actions, party/foes/initiative/quests

## M3: Board + dice ✅

- ✅ `packages/mapgen`: dungeon, cave, town and wilderness maps from a seed; line of sight, pathfinding, difficult terrain
- ✅ Inked board with soft fog of war, light, animated tokens, click-to-move with path preview and combat movement limits
- ✅ Physically simulated 3D dice (three + cannon-es) that land on the rolled values

## M4: TV and phones, async play ✅

- ✅ TV screen: framed map that follows the party, party and foe cards, initiative, whose move it is, narration and roll spotlights
- ✅ Phones join by QR code or room code; a seated device goes straight back to its table
- ✅ `waitingOn()`: whose move it is, used by every screen and by reminders
- ✅ Web Push turn reminders (keys generated once), service worker, offline shell

## M5: Voice ✅

- ✅ Push-to-talk speech input; typed actions written out in an animated hand
- ✅ Storyteller voice: Kokoro (free, natural, as in Lux Reader) on the server or in the browser, cached per line; device voices as the fallback; one queue so lines never overlap
- ✅ Sentence captions on the table and the TV

## M6: Atmosphere + polish ✅ (first pass)

- ✅ Scene ambience synthesised in the browser: storm, dungeon, forest, tavern, town, battle
- ✅ Screens load on demand; installable app icons and manifest

## M7: Native builds ⏳

- ⏳ Capacitor wrapper for phones (push through the OS, mic permissions) and a Tauri or TV-browser build for the board
- ⏳ HTTPS for the home server (needed for reminders and the mic on phones): Tailscale Serve or Caddy, documented in README

## Known gaps

- Class features past level 3, subclass choice, level-up flow and feats
- Utility spells outside combat are still told to the DM in words
- Counterspell and other reactions beyond opportunity attacks, Shield, Uncanny Dodge and Guard are not played
- Phones on another network than the TV rely on PeerJS's free relay; a relay of our own is not set up
- One shared table log; no accounts (anyone on the network with the code can play)

## Extras beyond the brief

- ✅ 3D tabletop (three.js, KayKit CC0 models): animated miniatures that walk, swing and fall; torchlight, shadows and fog of war
- ✅ Phone controller on one screen: a top-down board with the actions that make sense now under it, odds on every attack, spells, items and a tip each turn
- ✅ The phone board is a themed 3D diorama; pieces hop, wobble, lunge and topple; title cards for places and fights; a game speed setting
- ✅ Full fights in code: action, bonus action and movement per turn; foes move, choose targets and make opportunity attacks
- ✅ Ask the DM: recaps, hints and rules answers
- ✅ Fast start: six ready heroes, a title scene on the TV, the story opens when the party is ready
- ✅ Playing together: votes before leaving, planned turns, reactions, private whispers
- ✅ Rolls with stakes: the price of failure and the odds shown first, and a friend can help
- ✅ Claude as the DM on the link with your own key (optional)
- ✅ TV overlay: initiative portraits, party cards, narration bar, join card

- ✅ Adventure books: two Creative Commons one-shots built in, and `pnpm import-adventure` for books you own
- ✅ One link (GitHub Pages): the TV's computer hosts, phones join by room code over WebRTC, books are read in the browser
- ✅ Upload a campaign from the app; every scene of a book gets a procedurally generated map that follows its description (size, water, light, altar, throne, campfire, furniture)

- ✅ Roll spotlight on the TV; mood-shaped narration; scene ambience
- ✅ "Take the seat back" from a new phone; reminders skip the player who just acted
- 💡 "Previously on…" narrated recaps when a table is reopened
- 💡 Session zero: shared party creation and backstory hooks for the DM
- 💡 Director's cut: a human DM edits the AI's draft before it is spoken
- 💡 Auto-written in-character hero journals
- ✅ Scanned books are read from their page images (in the browser) and turned into chapters, scenes, keyed areas, NPCs, encounters and read-aloud text
- 💡 Importer: read maps and stat blocks from the book's pages, not just its text
