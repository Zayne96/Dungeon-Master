/**
 * What there is to do in a scene: who is here, what can be looked into and
 * where the ways on lead. The host works it out when a scene is set, so every
 * phone can show it as things to tap, whichever Dungeon Master is running.
 */
import type { CampaignState, ScenePoint } from "@dnd/rules-engine";
import { isPassable, tileAt, type GameMap, type Pt } from "@dnd/mapgen";
import { cellKey, spotsNear } from "./board.js";
import type { BookBrief } from "./context.js";

export type BookScene = BookBrief["chapters"][number]["scenes"][number];
export type BookNpc = BookBrief["npcs"][number];
export interface Place {
  chapter: number;
  scene: number;
}

/** The short adventure the scripted DM plays when the table has no book. */
export const MILL: BookBrief = {
  id: "tallow-mill",
  title: "The Singing Below the Mill",
  summary: "A miller's daughter followed a song with no words into the cellars below the mill.",
  hooks: [],
  npcs: [
    {
      name: "The Miller",
      role: "pale and shaking",
      description: "She has not slept since her daughter went below.",
      wants: "the girl brought home, and the singing stopped",
    },
    {
      name: "The Miller's Daughter",
      role: "barefoot, humming under her breath",
      description: "She remembers a voice in the water, and then nothing at all.",
      wants: "to go home",
    },
  ],
  chapters: [
    {
      title: "The Tallow Mill",
      summary: "The miller's daughter went down after the singing. That was last night.",
      goal: "Find the miller's daughter.",
      scenes: [
        {
          title: "The Tallow Mill",
          description: "A rain-lashed watermill with a trapdoor to the flooded cellars.",
          readAloud: [
            'Rain hammers the roof of the old Tallow Mill. The miller, pale and shaking, points at a trapdoor slick with river water. "My daughter went down after the singing," she whispers. "That was last night." Faintly, from below, a voice hums a tune with no words.',
          ],
          map: "dungeon",
          layout: { size: "small", features: ["barrel", "crates", "table"] },
          ambience: "storm",
          npcs: ["The Miller"],
          encounters: [],
          secrets: [
            "Small bare footprints lead across the flour dust to the trapdoor. She went down alone, and she wasn't running.",
            'Behind a loose stone is a tin box with a note inside. "Don\'t follow the song," it reads.',
          ],
          treasure: ["3 gp in an old tin box"],
        },
        {
          title: "The Flooded Cellar",
          description: "Barrels float in black water; a stair spirals further down.",
          readAloud: [
            "The ladder drops you into knee-deep water. Barrels knock together in the dark, and a stair spirals further down. The singing is louder here.",
          ],
          map: "dungeon",
          layout: { water: "lots", light: "dark", features: ["barrel", "chest"] },
          ambience: "dungeon",
          npcs: [],
          encounters: [],
          secrets: [
            "Scratched into the wall is a child's drawing of a smiling fish. Under it, two tall figures made of sticks.",
            "Behind the wine racks is a lever. Gears groan, and the water begins to drain.",
          ],
          treasure: ["Potion of healing"],
        },
        {
          title: "The Drowned Shrine",
          description: "A flooded chapel beneath the mill, lit by green fungus.",
          readAloud: [
            "The stair ends in a drowned shrine. Two shapes rise from the black water: old bones lashed together with river weed, eyes lit a cold green. Their jaws click in time with the tune, and they lurch towards you!",
          ],
          map: "cave",
          layout: { water: "some", light: "dark", features: ["altar", "pillar"] },
          ambience: "battle",
          npcs: [],
          encounters: [{ monsterId: "skeleton", count: 2 }],
          secrets: [
            "The song comes from behind a door of green copper, and it is a child's voice.",
          ],
          treasure: ["Potion of healing"],
        },
        {
          title: "The Copper Door",
          description: "A dry little room behind the shrine, with a girl asleep on the step.",
          readAloud: [
            'The copper door swings open and the singing stops. The miller\'s daughter sits on a dry stone step, blinking at your light. "Is it morning?" she asks.',
          ],
          map: "cave",
          layout: { size: "small", light: "dim", features: ["statue"] },
          ambience: "silence",
          npcs: ["The Miller's Daughter"],
          encounters: [],
          secrets: ["The statue's stone lips are wet, as if it had only just stopped singing."],
          treasure: ["10 gp left as an offering"],
        },
      ],
    },
  ],
};

/** Words in a DM's notes that give the game away: rules, page references, plans. */
const DM_ONLY =
  /\b(the characters?|the party|the players?|DC \d+|checks?|saving throws?|hit points|appendix|chapter \d|page \d+|initiative|NPC|stat block|XP|secret\w*|actually|in truth|unbeknownst|if the|hides?|hidden|disguised?|fake|false|really|pass(?:es)? off|pretends?|knows exactly|(?:don't|doesn't|do not) (?:understand|know))\b/i;

const sentences = (text: string) => text.match(/[^.!?]+(?:[.!?]+["”’]*\s*|$)/g) ?? [];

export const firstSentences = (text: string, n: number) =>
  sentences(text).slice(0, n).join("").trim();

/** The first sentences of a DM note that are safe to say to the players. */
export const playerSafe = (text: string, n: number) =>
  sentences(text)
    .filter((p) => p.trim() && !DM_ONLY.test(p))
    .slice(0, n)
    .join("")
    .trim();

/** "C1. Nave" is how the book files it; players just hear "Nave". */
export const plainTitle = (t: string) => t.replace(/^[A-Z]{1,2}\d{1,2}[a-z]?[.:]\s*/, "").trim();

/** An NPC's role with asides like "(secretly a dragon)" taken out. */
export function safeRole(n: BookNpc): string {
  const role = n.role
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,;]$/, "");
  if (DM_ONLY.test(role)) return "";
  // "The old lady" reads better mid-sentence in lower case; "Haston's father" keeps its name.
  const plain = /^[A-Z][a-z]*( |$)/.test(role);
  return (plain ? role.charAt(0).toLowerCase() + role.slice(1) : role).slice(0, 80);
}

/** Where the party is in the book, by the scene's title. */
export function placeOf(book: BookBrief, s: Pick<CampaignState, "chapter" | "scene">): Place {
  const chapter = Math.min(s.chapter ?? 0, book.chapters.length - 1);
  const at = (c: number) =>
    book.chapters[c]?.scenes.findIndex((sc) => sc.title === s.scene?.title) ?? -1;
  return { chapter, scene: Math.max(0, at(chapter)) };
}

export function nextPlace(book: BookBrief, at: Place, by = 1): Place | null {
  const n = book.chapters[at.chapter]?.scenes.length ?? 0;
  if (at.scene + by < n) return { chapter: at.chapter, scene: at.scene + by };
  if (by === 1 && at.chapter + 1 < book.chapters.length)
    return { chapter: at.chapter + 1, scene: 0 };
  return null;
}

export const placeTitle = (book: BookBrief, p: Place) => {
  const ch = book.chapters[p.chapter];
  return plainTitle(ch?.scenes[p.scene]?.title ?? ch?.title ?? "");
};

/** People of the scene the book describes, in the book's order. */
export const npcsIn = (book: BookBrief, sc: BookScene | undefined): BookNpc[] =>
  (sc?.npcs ?? [])
    .map((n) => book.npcs.find((p) => p.name === n))
    .filter((p): p is BookNpc => Boolean(p));

export interface Discovery {
  text: string;
  /** Plain sight: no roll needed. */
  free: boolean;
  gold?: number;
  item?: string;
}

/** Everything a scene has to find, in the order it comes to light. */
export function discoveriesOf(sc: BookScene | undefined): Discovery[] {
  if (!sc) return [];
  const tidy = (t: string) =>
    t
      .replace(/\s*\([^)]*(DC|check|page|if )[^)]*\)/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  const found: Discovery[] = [];
  for (const t of (sc.readAloud ?? []).slice(1))
    found.push({ text: firstSentences(t, 5), free: true });
  for (const t of sc.secrets) {
    const text = tidy(t);
    if (text) found.push({ text: /[.!?"”]$/.test(text) ? text : `${text}.`, free: false });
  }
  for (const t of sc.treasure) {
    const text = tidy(t);
    if (!text) continue;
    const gold = /([\d,]+)\s*(gp|gold)/i.exec(text);
    found.push({
      text: `You find ${/^(?:An?|The|One|Some) /.test(text) || !/^[A-Z][a-z]+ [a-z]/.test(text) ? "" : "a "}${text.charAt(0).toLowerCase()}${text.slice(1).replace(/[.]$/, "")}.`,
      free: false,
      ...(gold
        ? { gold: Math.min(5000, Number(gold[1]!.replace(/,/g, ""))) }
        : /potions? of healing/i.test(text)
          ? { item: "potion-of-healing" }
          : {
              item: text
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "")
                .slice(0, 60),
            }),
    });
  }
  return found;
}

/** What the party has not found here yet. The journal remembers what they have. */
export function undiscovered(s: CampaignState, sc: BookScene | undefined): Discovery[] {
  const known = new Set(s.journal);
  return discoveriesOf(sc).filter((d) => !known.has(d.text));
}

const THING: Partial<Record<GameMap["features"][number]["type"], string>> = {
  altar: "The altar",
  chest: "A chest",
  statue: "A statue",
  well: "A well",
  campfire: "A campfire",
  barrel: "The barrels",
  table: "A table",
  bookshelf: "The bookshelves",
  bed: "A bed",
  crates: "The crates",
  throne: "The throne",
};

/** The people, things and ways on in a scene, placed on its board. */
export function scenePoints(
  title: string,
  book: BookBrief | undefined,
  s: Pick<CampaignState, "chapter" | "party">,
  map: GameMap | null,
  chapter = s.chapter ?? 0,
): ScenePoint[] {
  const out: ScenePoint[] = [];
  const taken = new Set<string>(map?.start.slice(0, Object.keys(s.party).length).map(cellKey));
  for (const f of map?.features ?? []) taken.add(cellKey(f));
  const spots = map ? spotsNear(map, Object.keys(s.party).length, 2, 6) : [];
  const stand = (): Partial<Pt> => {
    const p = spots.find((q) => !taken.has(cellKey(q)));
    if (!p) return {};
    // Nobody stands shoulder to shoulder
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) taken.add(`${p.x + dx},${p.y + dy}`);
    return { x: p.x, y: p.y };
  };

  const scenes = book?.chapters[chapter]?.scenes ?? [];
  const i = scenes.findIndex((x) => x.title === title);
  const sc = scenes[i];
  if (book && sc)
    for (const n of npcsIn(book, sc).slice(0, 5)) {
      const role = safeRole(n);
      out.push({
        id: `npc:${n.name}`,
        kind: "person",
        label: n.name,
        ...(role ? { sub: role } : {}),
        ...stand(),
      });
    }

  if (map) {
    const from = map.start[0] ?? { x: 0, y: 0 };
    const far = (p: Pt) => Math.hypot(p.x - from.x, p.y - from.y);
    const kinds = new Set<string>();
    for (const f of [...map.features].sort((a, b) => far(a) - far(b))) {
      const label = THING[f.type];
      if (!label || kinds.has(f.type) || kinds.size >= 3) continue;
      kinds.add(f.type);
      out.push({ id: `thing:${f.type}`, kind: "thing", label, x: f.x, y: f.y });
    }
  }

  if (book && (sc || !scenes.length)) {
    const at = { chapter, scene: Math.max(0, i) };
    const far = map ? farSpots(map, taken) : [];
    const way = (p: Place | null, back = false) => {
      if (!p) return;
      const spot = back ? undefined : far.shift();
      out.push({
        id: `way:${p.chapter}:${p.scene}`,
        kind: "way",
        label: placeTitle(book, p),
        sub: back ? "Go back" : p.chapter > at.chapter ? "Next chapter" : "Onwards",
        ...(spot ? { x: spot.x, y: spot.y } : {}),
      });
    };
    way(nextPlace(book, at));
    way(nextPlace(book, at, 2));
    if (at.scene > 0) way({ chapter, scene: at.scene - 1 }, true);
  }
  return out;
}

/** Walkable squares far from the way in, apart from each other: where the ways on are. */
function farSpots(map: GameMap, taken: Set<string>): Pt[] {
  const from = map.start[0];
  if (!from) return [];
  const all: Pt[] = [];
  for (const r of [...map.rooms, ...map.foes.map((f) => ({ ...f, w: 1, h: 1 }))]) {
    const p = { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) };
    if (isPassable(tileAt(map, p.x, p.y)) && !taken.has(cellKey(p))) all.push(p);
  }
  const out: Pt[] = [];
  const gap = (p: Pt) => Math.min(...[from, ...out].map((q) => Math.hypot(p.x - q.x, p.y - q.y)));
  while (out.length < 2 && all.length) {
    all.sort((a, b) => gap(b) - gap(a));
    const best = all.shift()!;
    if (gap(best) < 4) break;
    out.push(best);
  }
  return out;
}

/** Quick answers about the rules, for a player who asks the DM how something works. */
const RULES: [RegExp, string][] = [
  [
    /advantage/,
    "With advantage you roll two d20s and keep the higher. With disadvantage you keep the lower.",
  ],
  [
    /spell ?slots?/,
    "Each spell above a cantrip uses a slot. Cantrips are free, as often as you like. A long rest brings every slot back.",
  ],
  [
    /bonus action/,
    "A bonus action is a small extra on your turn, such as Second Wind or drinking a potion. You get one, on top of your action.",
  ],
  [
    /death sav|dying|unconscious/,
    "At 0 hit points you fall and roll a d20 each turn. Three rolls of 10 or more and you are stable; three lower and you are gone. Any healing, or a friend using Help, gets you up at once.",
  ],
  [
    /\b(ac|armou?r class)\b/,
    "Armour Class is the number an attack has to reach to hit you. Higher is safer.",
  ],
  [
    /\bdodge\b/,
    "Dodge uses your action. Until your next turn, attacks against you have disadvantage.",
  ],
  [
    /disengage/,
    "Disengage uses your action. You can then walk away from foes without them getting a free swing.",
  ],
  [
    /opportunity|free swing/,
    "If you walk away from a foe right next to you, it gets a free swing. Disengage first to avoid that.",
  ],
  [/\bdash\b/, "Dash uses your action and lets you walk your full speed again this turn."],
  [
    /\brest(ing|s)?\b|\bheal(ing)?\b/,
    'Say "we take a short rest" to patch yourselves up, or "we make camp" for a long rest that restores hit points and spells. Not while something is trying to eat you.',
  ],
  [
    /\b(move|walk|movement)\b/,
    "Tap a lit square on the board to walk there. In a fight you can walk your speed once each turn, before or after your action.",
  ],
  [
    /\battack\b|\bfight\b|\bcombat\b/,
    "On your turn, tap a foe on the board to see your attacks and your chance to hit. You can walk, use one action, and use one bonus action.",
  ],
];
export const ruleAnswer = (text: string): string | null =>
  RULES.find(([re]) => re.test(text.toLowerCase()))?.[1] ?? null;

/** Is the player asking the DM for help, rather than having their hero do something? */
export const asksForHelp = (text: string): boolean =>
  /^(dm|dungeon master)\b|\b(help me|i need help|i'?m stuck|we'?re stuck|give (me|us) a hint|a hint|what (can|should|do|could) (i|we) (do|try)|what now|where (am i|are we)|what'?s going on|what is going on|recap|remind (me|us)|how (do|does|can) (i|we|my|the|a)|what (does|is|are) (a |an |the )?(advantage|disadvantage|spell slots?|bonus action|ac|armou?r class|death sav\w*|dodge|dash|disengage))\b/i.test(
    text.trim(),
  ) || /^(help|hint)[.!?]*$/i.test(text.trim());

/** Where things stand and what is worth trying, in a few spoken sentences. */
export function recap(s: CampaignState, book?: BookBrief): string {
  const goal = Object.values(s.quests)
    .filter((q) => q.status === "active")
    .at(-1);
  const pts = (s.scene?.points ?? []).filter((p) => !s.scene?.visited?.includes(p.id));
  const list = (kind: ScenePoint["kind"], n: number) =>
    pts
      .filter((p) => p.kind === kind)
      .slice(0, n)
      .map((p) => p.label);
  const or = (xs: string[]) =>
    xs.length > 1 ? `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}` : (xs[0] ?? "");
  const people = (s.scene?.points ?? [])
    .filter((p) => p.kind === "person" && !s.scene?.visited?.includes(`${p.id}:know`))
    .slice(0, 3)
    .map((p) => p.label);
  const things = list("thing", 2).map((x) => x.charAt(0).toLowerCase() + x.slice(1));
  const way = (s.scene?.points ?? []).find((p) => p.kind === "way" && p.sub !== "Go back");
  const sc =
    book && s.scene
      ? book.chapters[placeOf(book, s).chapter]?.scenes[placeOf(book, s).scene]
      : undefined;
  const more = undiscovered(s, sc).length;
  return [
    `You are at ${plainTitle(s.scene?.title ?? "the start")}.`,
    goal ? `Your goal: ${goal.title.replace(/[.]$/, "")}.` : "",
    people.length ? `You could talk to ${or(people)}.` : "",
    things.length ? `You could take a closer look at ${or(things)}.` : "",
    more
      ? "There is still something to find here."
      : "I think you have seen what there is to see here.",
    way
      ? `When you are ready, head for ${way.label}.`
      : more
        ? ""
        : "When you are ready, bring the tale to its end.",
  ]
    .filter(Boolean)
    .join(" ");
}
