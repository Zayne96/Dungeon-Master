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

### 2026-12-15: Adventure books: bundled open adventures plus an importer for books you own

Lux asked for about five complete campaigns, then said not to write new ones. Freely licensed full 5e campaigns barely exist, and copies of official books online are pirated, so (with Lux's choice on a decision card) the app ships the openly licensed one-shots we could verify and an importer for books Lux owns.

- **Format**: a campaign book is chapters of scenes (people, foes by bestiary id, secrets, treasure) plus the source text per chapter. The DM sees the whole outline and the current chapter in full, and moves on with a `chapter` action (`chapter.reached` event).
- **Bundled** (`packages/content/src/packs/open-adventures.ts`, sources in `packages/content/open-adventures/`): _Aid the Elderly_ © 2024 Tino Didriksen and _Science of Frost_ by oelburk, both CC BY-SA 4.0. Original text kept, adapted into chapters and scenes, credited in the lobby and Library. Share-alike applies to that pack only. Their maps and images are not included because their art credits are unclear. Rejected: the "Black Sails of Selûne" drafts in the same repo (Forgotten Realms names), and Root of the Rot (CC BY-NC-SA) because its PDF could not be fetched from here; it can be imported by hand.
- **Importer** (`pnpm import-adventure book.pdf`): extracts text (pdfjs-dist), asks Claude Opus 5.5 for the outline (one streamed call with structured output; roughly a dollar for a long book), then cuts the book's own text into the chapters. Without a key it splits on headings. Output goes to `apps/server/data/books/` (git-ignored, as are `*.pdf` files) as a pack, so the same file also imports in the Library for one-device play. Imported books are marked `personal` and never leave the computer.

### 2026-12-21: A real 3D tabletop and a no-scroll phone controller

Lux called the flat board and the long phone page "garbage" and asked for 3D models. Decisions:

- **three.js** (already used for the dice) renders the board from the same seeded map, so every screen still shows the identical table. Pieces are **KayKit** by Kay Lousberg, **CC0** (Dungeon Remastered, Adventurers, Skeletons), trimmed to the animations we use and meshopt-compressed (about 23 MB in `apps/web/public/models`, credited in `CREDITS.md`). Instanced meshes keep it to a few dozen draw calls.
- **Fog of war** hides unexplored stone underground and darkens it outdoors; remembered squares are dimmed. Only the directional "moon" casts shadows; torches share a pool of eight point lights given to the torches nearest the view, and the party carries a lantern.
- **No monster pack yet**: the skeleton family plays every foe, tinted and scaled by type (goblins green, beasts brown, big creatures larger). Better foes are a later asset pass.
- **Fallback**: without WebGL the old 2D board appears.
- **Phone controller** (`Controller.tsx`): one screen (hero, whose move, the DM's latest line, context buttons, speak or type) with tabs for the map, sheet, kit and story, so nothing scrolls the page. Buttons send plain sentences ("I take the Dodge action.") through the same path as typed actions, so the DM stays the referee.
- **TV**: the board fills the screen and the overlays float on it; the camera frames the part of the screen they leave free.

### 2026-12-21: Campaign upload and scenes generated from the book

Lux asked for scenes to be generated procedurally from an uploaded campaign. Decisions:

- **Scene plans** (`packages/mapgen/src/plan.ts`): a small, safe vocabulary the generator understands: size, water, density, light and up to eight required features (altar, chest, pillar, statue, well, campfire, barrel, table, bookshelf, bed, crates, throne). Unknown values are dropped. An empty plan gives exactly the old maps (checked by hashes in `test/plan.test.ts`).
- **Where plans come from**, later ones winning: words in the scene (`planScene`, a keyword reading, always available), the book's `layout` for that scene (Claude writes it during import; without a key the importer reads each sub-heading as a scene with `planScene`), and the DM's own `layout` on `set_scene`.
- **Same map every time**: a book scene's seed comes from the book id and the scene title, and the plan is stored in the `scene.set` event, so every screen regenerates the identical map and a reopened table looks the same.
- **Placement**: grand pieces (altar, throne, statue) go where the foes wait; other features and the first pool of water go near where the party arrives, so the place matches its description in the first view.
- **Upload** (`POST /api/books/import`, raw file body, up to 80 MB): runs as a job the app polls (`GET /api/books/import/:id`), because Claude's outline of a long book takes minutes. The file is read in a temp folder and deleted; only the book JSON is kept in `data/books/` (git-ignored). Only the game server takes uploads; one-device play still imports a pack in the Library.

### 2026-12-21: One link: the TV's computer hosts, phones connect directly

Lux wants everything on the GitHub Pages link, with phones switching to the phone layout, and chose (decision card) "TV hosts, phones connect directly" over a paid hosted server.

- The computer on the TV runs the table in its browser (`HostClient` in `apps/web/src/state/tables.ts`: the local game plus guests who joined). Phones connect over WebRTC data channels (`state/p2p.ts`, PeerJS). The host answers the same requests as the game server (info, heroes, say, roll, move, undo, dm) and pushes the same messages as its WebSocket, so phones reuse `RemoteClient` with `server: "peer"`.
- Room codes name the host on the broker (`dnd-digital-table-CODE`). The public PeerJS broker only does the introduction; a private broker can be set with `localStorage["dd.peerServer"]`. No TURN server, so a phone on a strict mobile network may fail to connect; the same Wi-Fi works.
- Limits: the host page must stay open (no async turns while it is closed), no push reminders, scripted DM only on the link. The self-hosted game server keeps all of those.
- Books are read in the browser (`@dnd/content` `book-text.ts`, shared with the server importer; `pdfjs-dist` lazy-loaded).

### 2026-12-21: Saves in IndexedDB, a shared character closet, an app-like phone

- **Heroes vanished** because localStorage (about 5 MB) filled with imported books and game logs, and saves failed quietly. Stores and table logs now live in IndexedDB (`state/idb.ts`, `persist.ts` hydrates before the first render; old localStorage saves move across), and the app asks the browser to keep its data (`navigator.storage.persist`).
- **Character closet** (Lux: "like Baldur's Gate"): a hosted table's computer keeps every hero that sits at it or that a joining phone brings (`closet` request). The Join screen lists the whole closet, so any phone can play any hero; a picked hero is copied to that phone for its sheet. The Heroes page is now "Character closet".
- **Phones**: under 760 px the app is a fixed screen (compact header, bottom tab bar, one inner panel that scrolls), with pinch and double-tap zoom blocked and inputs at 16 px so iOS does not zoom.

### 2026-12-21: Scanned books, and books read into a playable structure

Lux's book was a phone scan (Adobe Scan) whose hidden text layer is badly garbled ("h e r", "lltd ln\c"), and the importer split it at every "Chapter 1 | ..." page footer and read pages out.

- **Scans are read again** in the browser (`apps/web/src/state/ocr.ts`): when the text layer looks like OCR noise (`looksScanned`: stray single letters and broken casing), each page is drawn with PDF.js, split at its column gutter (`columns.ts` `findGutter`, which allows for tilt and ignores picture rows), and each column read with Tesseract.js (PSM 4). On Lux's book this gives near-perfect text. Tesseract, its English data (Apache-2.0) and PDF.js's JPEG 2000/JBIG2 decoders are served from the app under `ocr/` (Vite plugin in `vite.config.ts`), so nothing comes from a CDN. It takes a few seconds a page; the Library shows progress and time left.
- **Read-aloud boxes** are found on the page image (`findBoxes`: two matching vertical rules with paper between them; more than four on a page is a table and ignored). Lines inside are marked `boxed`.
- **Structure** (`packages/content/src/book-layout.ts` `structureBook`, no AI): running headers/footers ("CHAPTER 2 | TROLLSKULL ALLEY") give each page its chapter and are removed; headings are short capitalised lines; scene headings are at least body size, smaller small-caps headings stay inside the scene; keyed areas ("Z1. Main Room", read through OCR noise) are scenes; NPC entries (name, then "N male Illuskan human innkeeper") and people introduced in passing ("Sora Cuttle (LG female ... commoner)") become the book's NPCs; foes with a count in a passage with a fight cue become encounters, with SRD stand-ins where the bestiary lacks the creature (`book-words.ts`). Only "Chapter/Part" sections are played; the introduction and appendices only lend their NPCs.
- **Scenes now have `readAloud`** (schema) apart from `description`, which is DM notes. The scripted DM narrates the read-aloud text, or the scene name, safe sentences and who is there; it never reads notes with rules, secrets or page references. Claude's context labels the two.
- Text PDFs use the same structurer from PDF.js lines; Markdown/text books keep `bookFromHeadings`, with `> quotes` and second-person paragraphs as read-aloud.
- The book and anything read from it stay on the device; tests use an original mini-adventure.

### 2026-12-22: Interaction audit: one phone screen, fights run by the rules, a DM that helps

Lux: moving on the phone hid the controls, the map was hard to follow, the DM did not help, the voice was robotic and slow. What we found and chose:

- **The board and the controls are never on separate screens.** `Controller.tsx` always shows hero, whose turn, the DM's last words, a top-down board (`TopBoard.tsx`) and the buttons that make sense now. Walking in a fight is preview, then confirm. Hero and Story open over it with a "Back to play" button.
- **Fights are settled in code for every DM** (`packages/dm/src/combat.ts`): attack, cast, item, dodge, dash, disengage, hide, help, class features and foes' turns. The DM only narrates story and judges inventive ideas. The phone works an action out first to know which dice to throw, and the host replays those same faces, so the host stays the referee.
- **The scripted DM knows the adventure** (`explore.ts`, `mock.ts`): people, things and ways on are tappable points, "Ask the DM" gives a recap, a hint or a rule, and following the first suggestion always reaches the end of the book (tested on every bundled book).
- **House rules** for pace: a healing potion on yourself is a bonus action; burst spells spare friends; a second failed search succeeds anyway; a bold idea costs the bonus action and gives advantage if it works; each person knows one thing worth telling.
- **Encounters scale** to the party with `might` on `monster.spawned` (fewer or weaker foes), instead of killing two level 3 heroes with a book's fight for five.
- **Voice**: the browser's robotic voices are off unless chosen in the Library. Kokoro runs in a worker on the computer at the TV and stays silent until it has loaded. It reads the opening of a passage only, and stops when a player acts. Phones never speak.
- **Claude on the link** is optional: a key typed in the Library is kept on that computer and sent only to Anthropic, straight from the browser. Without it, or if a call fails, the scripted DM carries on.
- **One host per table**: screens on the same computer share one client (`sharedClient` in `tables.ts`). Two used to claim the same room code, so the TV did not see the heroes who joined.

### 2026-12-22: The phone board is a diorama, and pieces move like pieces

Lux on the first top-down board: "boring", "chess", "a cheap miniclip game". It must look and feel like a real D&D table, themed to the place and to how the story is going, with pieces that hop and wobble and a speed setting.

- **One 3D engine, two cameras.** The phone shows the TV's world from nearly overhead (`Diorama.tsx`, `BoardEngine` view `"above"`), full-bleed behind the controls. It runs at 30 fps with smaller shadows. `TopBoard.tsx` stays as the fallback without WebGL.
- **Places have themes** (`theme.ts`): read from the scene's title, then its text, then (outside dungeons) the adventure's name, then the map kind. A theme sets light, ground, water, weather, growth and the accent of the controls. `gradeFor` bends the light with mood, fighting, wounds and story progress.
- **Nothing reads as a chequerboard.** Ground is a noise material in world space, paths are soft blots, shorelines wander (a water mask in the shader), houses are whole buildings. Grid lines show only in a fight, and reachable squares are small lights.
- **Pieces are playing pieces** (`piece.ts`): they hop square by square, land with a wobble, lunge, get knocked and topple. Pure and tested; the engine only draws them.
- **Game speed** (Relaxed, Normal, Quick, Instant) is per screen, in the phone's menu, on the TV and in the Library. It scales pieces, dice, ink, title cards and, on the hosting computer, the pause between foes' turns (1.7 s at Normal).
- **Board sounds** are synthesised (no files) and made only by a screen that has no TV beside it, or by the TV.
- **The buttons wait for the DM's answer** (`owedTo` in `Controller.tsx`), so an eager second tap can't repeat an action. After 8 seconds they open again.
- **Saved stores live in `stores.ts`.** `tables.ts` loads with its screens, after the saves are read, so the list of tables started empty on every visit and a refresh lost the game. `createPersistedStore` now throws if a store is created too late.

### 2026-12-22: A minute to the table

Six ready heroes (`packages/content/src/packs/ready-heroes.ts`, level 3, original names and SRD rules) can be taken straight from the join page. Making your own still works and returns to the table it was started from (`#/create/CODE`). A hosted or server table opens gathering (`campaign.created.gather`): the TV shows a title scene by a campfire, and the DM is silent until every player is ready or somebody opens the story without the rest. A table on one device skips this. The campfire is drawn by the client only and is never part of the story's events.

### 2026-12-22: The party decides together

Leaving a place asks the other players. One "not yet" ends the question, and after 12 seconds without an answer the party may go on without the silent ones, so an absent player can't hold the table. A player who runs several heroes is asked once. On somebody else's turn the action buttons make a plan; it is kept on that phone and still needs a tap, because the board may have changed.

### 2026-12-22: Reactions hold the blow for nine seconds

When a hero could answer a hit that matters (it would drop them or take a good share of their hit points), the blow waits: Shield (wizards and sorcerers with a spell slot left), Uncanny Dodge (rogues of level 5 and up), and Guard. Lighter hits just land, so fights keep moving. **Guard is a house rule**: a friend within 5 feet takes the damage instead, so that every class has something to do on a foe's turn. No answer lets the blow land.

### 2026-12-22: Failure costs something, and says so first

Checks carry `stakes`, shown with the target number and the odds before the roll. A failure makes noise (danger, 0 to 3, which makes the next fight harder and then resets), hurts, or puts a foe on guard. A near miss (3 or less) or a second try succeeds at that price, so the story never stops on a die. One friend can lend a hand for advantage.

### 2026-12-22: Whispers are private by courtesy

A whisper goes to one hero, and only that player's phone shows it. The event itself reaches every phone, which hides it, because the table shares one log. That is fine among friends; real secrecy would need per-player event streams.

### 2026-12-28: Joining has to survive a real evening

Players could not join on the live link. PeerJS silently refuses JSON messages of 16,300 bytes or more, and the host's answer to a joining phone holds the whole character closet, as the first snapshot holds the whole story. Messages above 5,000 characters now travel in parts (`split` and `Joiner` in `p2p.ts`); small ones are unchanged.

The rest of the link was made to recover by itself: every attempt has a time limit, a phone pings the host and starts over after 14 seconds of silence or on waking up, one connection is reused for all the steps of joining, a broker outage no longer cuts off phones that are already playing, and a reloaded TV page reclaims its room code with a token kept for that tab. Requests that are safe to repeat are sent again after a drop; things said or rolled are not, so nothing plays twice.

Every screen also built its own rule set, and a table's client belongs to its rule set, so opening the board started a host, closed it and started another. If the first one's line closed last, the broker forgot the table while the TV still showed its code. The rule set is now shared (`rulesFor`), and a host that hears nothing from the broker for 8 seconds starts over.

Phones on another network depend on PeerJS's free TURN relay, which comes with no promise. When a direct path can't be found, the phone says to use the same Wi-Fi. A relay of our own would need an account or a small server, which is Lux's choice.
