/**
 * A scripted Dungeon Master that runs anywhere with no network or API key.
 * It plays a short original adventure (a flooded shrine under a mill) well
 * enough to exercise every part of the table: scenes, checks, rolls, combat,
 * loot, XP and quests. Used for the offline preview, tests and demos.
 */
import type { GameEvent, RollEvent } from "@dnd/rules-engine";
import { currentTurn } from "@dnd/rules-engine";
import type { DmInput, HeroBrief } from "./context.js";
import type { DmProvider } from "./provider.js";
import type { DmAction, DmTurn } from "./schema.js";

const pick = <T>(xs: readonly T[], n: number): T => xs[Math.abs(n) % xs.length]!;

const AMBIENT = [
  "Water drips somewhere in the dark, slow as a heartbeat. The air smells of wet stone and old candle wax.",
  "A draught stirs the dust, carrying the faint creak of the mill wheel far above.",
  "Your torchlight catches carvings on the wall: fish with human eyes, swimming in rings.",
  "Somewhere below, something heavy shifts in the water, then goes still.",
];

const turn = (
  narration: string,
  actions: DmAction[] = [],
  suggestions: string[] = [],
  mood: DmTurn["mood"] = "calm",
  speaker = "Narrator",
): DmTurn => ({ narration, speaker, mood, actions, suggestions });

function lastPlayer(recent: GameEvent[]) {
  for (let i = recent.length - 1; i >= 0; i--) {
    const e = recent[i]!;
    if (e.type === "player.said") return e;
  }
  return undefined;
}

const answered = (recent: GameEvent[]) =>
  recent.filter((e): e is RollEvent => e.type === "roll" && Boolean(e.answers));

function heroFor(input: DmInput, id?: string): HeroBrief | undefined {
  return input.heroes.find((h) => h.id === id) ?? input.heroes[0];
}

export class MockDm implements DmProvider {
  readonly name = "mock";

  async takeTurn(input: DmInput): Promise<DmTurn> {
    return this.decide(input);
  }

  decide(input: DmInput): DmTurn {
    const s = input.state;
    const n = s.eventCount;
    const names = input.heroes.map((h) => h.name);
    const party =
      names.length > 1
        ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
        : (names[0] ?? "traveller");

    // 1. Opening: from the adventure book when there is one.
    if (!s.scene && input.book) return this.bookScene(input, 0, 0);
    if (!s.scene) {
      return turn(
        `Rain hammers the roof of the old Tallow Mill as ${party} ${names.length > 1 ? "shelter" : "shelters"} beneath its beams. The miller, pale and shaking, points at a trapdoor slick with river water. "My daughter went down after the singing," she whispers. "That was last night. The singing hasn't stopped." Faintly, from below, a voice hums a tune with no words.`,
        [
          {
            type: "set_scene",
            title: "The Tallow Mill",
            description: "A rain-lashed watermill with a trapdoor to the flooded cellars.",
            map: "dungeon",
            ambience: "storm",
          },
          {
            type: "quest",
            questId: "millers-daughter",
            title: "Find the miller's daughter",
            status: "active",
            note: "She followed a wordless song into the cellars below the mill.",
          },
        ],
        ["Open the trapdoor", "Question the miller", "Listen to the singing"],
        "eerie",
      );
    }

    // 2. Respond to rolls that answered a request.
    const rolls = answered(input.recent);
    if (rolls.length) {
      const r = rolls.at(-1)!;
      const hero = heroFor(input, r.actor);
      const who = hero?.name ?? "You";
      if (r.result.kind === "dice") {
        const foe = Object.values(s.monsters)[0];
        if (!foe) return turn(`${who}'s blow lands, but there is nothing left to strike.`);
        const total = r.result.roll.total;
        const dies = total >= foe.hp.current;
        const actions: DmAction[] = [
          {
            type: "apply_damage",
            targetId: foe.id,
            amount: total,
            damageType: "slashing",
            source: who,
          },
        ];
        if (dies) {
          actions.push({ type: "remove_monster", instanceId: foe.id });
          const remaining = Object.keys(s.monsters).length - 1;
          if (remaining <= 0) {
            actions.push(
              { type: "end_combat" },
              { type: "award_xp", amount: 100, reason: "Defeated the shrine's guardians" },
              {
                type: "give_item",
                characterId: hero?.id ?? r.actor,
                item: "potion-of-healing",
                qty: 1,
              },
            );
            return turn(
              `${who} strikes true for ${total}. The last of the creatures collapses into the shallows with a hiss. In the quiet that follows, the singing is clearer: it comes from behind a door of green copper. Among the debris, a small glass vial glints. It's a healing draught.`,
              actions,
              ["Open the copper door", "Tend your wounds", "Search the bodies"],
              "triumphant",
            );
          }
          return turn(
            `${who} deals ${total} and ${foe.name} falls with a wet shriek!`,
            [...actions, { type: "next_turn" }],
            ["Attack the next foe"],
            "combat",
          );
        }
        return turn(
          `${who} deals ${total}. ${foe.name} staggers but snarls and stays upright.`,
          [...actions, { type: "next_turn" }],
          [],
          "combat",
        );
      }
      const ok = r.result.success;
      const label = r.label.toLowerCase();
      if (label.startsWith("death saving throw")) {
        const nat = r.result.roll.natural;
        return turn(
          nat === 20
            ? `${who} gasps awake, clinging to life by a thread!`
            : ok
              ? `${who}'s breathing steadies, just a little.`
              : `${who} slips further into the dark.`,
          [{ type: "next_turn" }],
          [],
          "sombre",
        );
      }
      if (label.includes("attack")) {
        const atk = hero?.attacks[0];
        if (ok && atk) {
          const dice = r.result.roll.isCritical
            ? atk.damage.replace(/^(\d+)d/, (_, d) => `${Number(d) * 2}d`)
            : atk.damage;
          return turn(
            r.result.roll.isCritical
              ? `A perfect strike! Roll ${dice} damage, ${who}, and make it count.`
              : `Your ${atk.name.toLowerCase()} finds its mark. Roll damage!`,
            [{ type: "request_roll", characterId: hero!.id, dice, label: `${atk.name} damage` }],
            [],
            "combat",
          );
        }
        return turn(
          `${who}'s attack glances off weed-slick bone.`,
          [{ type: "next_turn" }],
          [],
          "combat",
        );
      }
      if (ok) {
        return turn(
          pick(
            [
              `${who} notices fresh footprints in the silt, small and bare, leading towards a stair that spirals down. Beside them, scratched into the wall, is a child's drawing of a smiling fish.`,
              `${who} spots a loose stone that hides a tin box: three silver coins and a note. "Don't follow the song," it reads.`,
              `The cellar reveals its secret to ${who}: a hidden lever behind the wine racks. Somewhere, gears groan and water begins to drain.`,
            ],
            n,
          ),
          [
            { type: "award_xp", amount: 25, reason: "A clever discovery" },
            { type: "journal", text: `${who} found a clue in the flooded cellar.` },
            ...(n % 3 === 1
              ? [{ type: "gold", characterId: hero?.id ?? r.actor, amount: 3 } as DmAction]
              : []),
          ],
          ["Follow the footprints", "Go deeper", "Call out to the girl"],
        );
      }
      return turn(
        `${who} searches, but the dark keeps its secrets. Water seeps in around your boots, a little higher than before.`,
        [],
        ["Try something else", "Press on"],
        "tense",
      );
    }

    // 3. Combat: a fallen party wakes later; downed heroes make death saves; monsters act.
    const current = currentTurn(s);
    const heroesUp = Object.values(s.party).filter((p) => p.hp.current > 0);
    if (s.combat && Object.keys(s.party).length && !heroesUp.length) {
      return turn(
        `Darkness takes you all. When you wake, you are lying on the mill's floor, soaked and aching, your purses lighter. The miller kneels beside you with a lantern. "I pulled you out," she says. "The water spat you back. It doesn't want you yet."`,
        [
          ...Object.keys(s.monsters).map(
            (id) => ({ type: "remove_monster", instanceId: id }) as DmAction,
          ),
          { type: "end_combat" },
          ...Object.keys(s.party).map(
            (id) => ({ type: "heal", targetId: id, amount: 1, source: "the miller" }) as DmAction,
          ),
          { type: "journal", text: "The party fell in the drowned shrine and woke in the mill." },
        ],
        ["Rest and try again", "Question the miller"],
        "sombre",
      );
    }
    if (s.combat && current?.kind === "pc" && current.hp.current <= 0) {
      if (current.hp.dead || current.hp.stable)
        return turn(`${current.name} lies still.`, [{ type: "next_turn" }], [], "sombre");
      return turn(
        `${current.name} lies in the cold water, fighting for breath.`,
        [
          {
            type: "request_check",
            characterId: current.id,
            kind: "death",
            ability: "con",
            skill: "",
            dc: 10,
            label: "Death saving throw",
            mode: "normal",
          },
        ],
        [],
        "sombre",
      );
    }
    if (s.combat && current?.kind === "monster") {
      const target = Object.values(s.party).find((p) => p.hp.current > 0);
      if (!target)
        return turn(
          "The creatures circle, but no one stands against them.",
          [{ type: "end_combat" }],
          [],
          "sombre",
        );
      return turn(
        `${current.name} lunges at ${target.name}, bony fingers raking through the dark water.`,
        [
          { type: "monster_attack", instanceId: current.id, action: "", targetId: target.id },
          { type: "next_turn" },
        ],
        [],
        "combat",
      );
    }

    const said = lastPlayer(input.recent);
    if (!said) {
      return turn(pick(AMBIENT, n), [], ["Look around", "Move on carefully"], "eerie");
    }
    const hero = heroFor(input, said.characterId)!;
    const text = said.text.toLowerCase();
    const skill = (k: string) => hero.skills[k] ?? 0;

    if (!s.combat && input.book) {
      const moved = this.bookExplore(input, text, hero);
      if (moved) return moved;
    }

    if (s.combat) {
      if (current && current.id !== hero.id) {
        return turn(`Hold, ${hero.name}. It is ${current.name}'s turn.`, [], [], "combat");
      }
      const foe = Object.values(s.monsters)[0];
      if (!foe) return turn("The fight is over.", [{ type: "end_combat" }]);
      if (/attack|strike|hit|swing|shoot|stab|slash|fire/.test(text)) {
        const atk = hero.attacks[0];
        return turn(
          `${hero.name} moves against ${foe.name}. Roll to hit!`,
          [
            {
              type: "request_check",
              characterId: hero.id,
              kind: "attack",
              ability: "str",
              skill: "",
              dc: foe.ac,
              label: `Attack ${foe.name}${atk ? ` with ${atk.name}` : ""}`,
              mode: "normal",
            },
          ],
          [],
          "combat",
        );
      }
      return turn(
        `${hero.name} ${said.text.replace(/^i /i, "")}. The creatures press closer.`,
        [{ type: "next_turn" }],
        ["Attack!"],
        "combat",
      );
    }

    if (
      /attack|fight|draw|charge|kill/.test(text) ||
      (/down|descend|trapdoor|stair|deeper|open/.test(text) &&
        n > 6 &&
        !Object.keys(s.quests).includes("shrine"))
    ) {
      return turn(
        `The stair ends in a drowned shrine. Two shapes rise from the black water: old bones lashed together with river weed, eye sockets lit by a cold green glow. Their jaws click in time with the wordless tune, and they lurch towards you!`,
        [
          {
            type: "set_scene",
            title: "The Drowned Shrine",
            description: "A flooded chapel beneath the mill, lit by green fungus.",
            map: "cave",
            ambience: "battle",
          },
          { type: "spawn_monsters", monsterId: "skeleton", count: 2 },
          { type: "start_combat" },
          {
            type: "quest",
            questId: "shrine",
            title: "Silence the singing",
            status: "active",
            note: "Creatures guard the drowned shrine.",
          },
        ],
        ["Attack!", "Hold the stair"],
        "combat",
      );
    }
    if (/look|search|investigate|examine|inspect|study/.test(text)) {
      const useInv = skill("investigation") >= skill("perception");
      return turn(
        `${hero.name} studies the gloom carefully.`,
        [
          {
            type: "request_check",
            characterId: hero.id,
            kind: "check",
            ability: useInv ? "int" : "wis",
            skill: useInv ? "investigation" : "perception",
            dc: 12,
            label: useInv ? "Investigation" : "Perception",
            mode: "normal",
          },
        ],
        [],
        "tense",
      );
    }
    if (/listen|hear|sing/.test(text)) {
      return turn(
        `${hero.name} holds still and listens.`,
        [
          {
            type: "request_check",
            characterId: hero.id,
            kind: "check",
            ability: "wis",
            skill: "perception",
            dc: 13,
            label: "Perception",
            mode: "normal",
          },
        ],
        [],
        "eerie",
      );
    }
    if (/talk|ask|persuade|question|convince|calm/.test(text)) {
      return turn(
        `"Please," the miller says, gripping ${hero.name}'s arm. "She's all I have."`,
        [
          {
            type: "request_check",
            characterId: hero.id,
            kind: "check",
            ability: "cha",
            skill: "persuasion",
            dc: 10,
            label: "Persuasion",
            mode: "normal",
          },
        ],
        [],
        "sombre",
        "The Miller",
      );
    }
    if (/sneak|hide|quiet|creep/.test(text)) {
      return turn(
        `${hero.name} slips forward, keeping to the shadows.`,
        [
          {
            type: "request_check",
            characterId: hero.id,
            kind: "check",
            ability: "dex",
            skill: "stealth",
            dc: 12,
            label: "Stealth",
            mode: "normal",
          },
        ],
        [],
        "tense",
      );
    }
    if (/down|descend|trapdoor|stair|deeper|open|go/.test(text)) {
      return turn(
        `${hero.name} hauls the trapdoor open. Cold air breathes out, and a ladder drops into knee-deep water. ${pick(AMBIENT, n)}`,
        [
          {
            type: "set_scene",
            title: "The Flooded Cellar",
            description: "Barrels float in black water; a stair spirals further down.",
            map: "dungeon",
            ambience: "dungeon",
          },
        ],
        ["Search the cellar", "Go deeper", "Listen"],
        "eerie",
      );
    }
    return turn(
      `${hero.name} ${said.text.replace(/^i /i, "").replace(/\.$/, "")}. ${pick(AMBIENT, n)}`,
      [],
      ["Search the area", "Go deeper", "Listen to the singing"],
      "calm",
    );
  }

  /** Where the party is in the book: chapter and scene index, by the scene title. */
  private bookPlace(input: DmInput): { chapter: number; scene: number } {
    const book = input.book!;
    const chapter = Math.min(input.state.chapter ?? 0, book.chapters.length - 1);
    const scenes = book.chapters[chapter]?.scenes ?? [];
    const at = scenes.findIndex((sc) => sc.title === input.state.scene?.title);
    return { chapter, scene: Math.max(0, at) };
  }

  /** Narrates a scene from the book and sets it on the board. */
  private bookScene(input: DmInput, chapter: number, scene: number): DmTurn {
    const book = input.book!;
    const ch = book.chapters[chapter]!;
    const sc = ch.scenes[scene];
    const opening = chapter === 0 && scene === 0 && !input.state.scene;
    const text = sc?.description || ch.summary;
    // The book's read-aloud text is for the players; its notes are for the DM alone.
    const spoken = sc ? sceneWords(sc, book.npcs) : playerSafe(text, 3) || `${ch.title}.`;
    const narration = opening ? `${book.title}. ${spoken}` : spoken;
    const actions: DmAction[] = [];
    if (chapter !== (input.state.chapter ?? 0)) actions.push({ type: "chapter", chapter });
    actions.push({
      type: "set_scene",
      title: sc?.title ?? ch.title,
      description: firstSentences(sc?.readAloud?.[0] ?? playerSafe(text, 1), 1),
      map: (sc?.map as "dungeon" | "cave" | "town" | "wilderness" | "none" | undefined) ?? "none",
      ambience:
        (sc?.ambience as
          "tavern" | "dungeon" | "forest" | "storm" | "town" | "battle" | "silence") ?? "silence",
    });
    if (opening)
      actions.push({
        type: "quest",
        questId: `chapter-${chapter}`,
        title: ch.goal ? firstSentences(ch.goal, 1) : ch.title,
        status: "active",
        note: firstSentences(ch.summary, 1),
      });
    const foes = (sc?.encounters ?? []).filter((e) =>
      input.bestiary.some((b) => b.id === e.monsterId),
    );
    if (foes.length) {
      for (const f of foes)
        actions.push({
          type: "spawn_monsters",
          monsterId: f.monsterId,
          count: Math.min(f.count, 4),
        });
      actions.push({ type: "start_combat" });
    }
    return turn(
      narration,
      actions,
      foes.length ? ["Attack!", "Fall back"] : ["Look around", "Talk to someone", "Move on"],
      foes.length ? "combat" : opening ? "tense" : "calm",
    );
  }

  /** Moving on, and talking to the book's people, when not in a fight. */
  private bookExplore(input: DmInput, text: string, hero: HeroBrief): DmTurn | null {
    const book = input.book!;
    const at = this.bookPlace(input);
    const ch = book.chapters[at.chapter]!;
    if (/move on|onward|continue|next|leave|travel|go |head |press on|deeper|follow/.test(text)) {
      if (at.scene + 1 < ch.scenes.length) return this.bookScene(input, at.chapter, at.scene + 1);
      if (at.chapter + 1 < book.chapters.length) return this.bookScene(input, at.chapter + 1, 0);
      return turn(
        `The tale of ${book.title} draws to its close. Whatever comes next is yours to write.`,
        [
          {
            type: "quest",
            questId: `chapter-${at.chapter}`,
            title: ch.title,
            status: "completed",
            note: "The book is finished.",
          },
        ],
        [],
        "triumphant",
      );
    }
    if (/talk|ask|speak|greet|question/.test(text)) {
      const sc = ch.scenes[at.scene];
      const name = sc?.npcs[0];
      const npc = book.npcs.find((p) => p.name === name) ?? book.npcs[0];
      if (npc)
        return turn(
          `${npc.name}${npc.role ? `, ${npc.role.replace(/\.$/, "")},` : ""} turns to ${hero.name}. ${npc.wants ? `It is clear they want ${npc.wants.replace(/\.$/, "")}.` : `"What can I do for you?"`}`,
          [],
          ["Ask about the way ahead", "Offer help", "Move on"],
          "calm",
          npc.name,
        );
    }
    if (/look|search|investigate|examine/.test(text)) {
      const more = ch.scenes[at.scene]?.readAloud?.[1];
      if (more) return turn(more.slice(0, 900), [], ["Talk to someone", "Move on"], "tense");
      const secret = ch.scenes[at.scene]?.secrets[0];
      if (secret)
        return turn(
          `${hero.name} looks closer. ${secret}`,
          [{ type: "journal", text: secret }],
          ["Move on", "Talk to someone"],
          "tense",
        );
    }
    return null;
  }
}

/** Words in a DM's notes that give the game away: rules, page references, plans. */
const DM_ONLY =
  /\b(the characters?|the party|DC \d+|check|saving throw|hit points|appendix|chapter \d|page \d+|initiative|NPC|stat block|XP|secret\w*|actually|in truth|unbeknownst|if the|hides?|hidden)\b/i;

/** The first sentences of a DM note that are safe to say to the players. */
function playerSafe(text: string, n: number): string {
  const parts = (text.match(/[^.!?]+[.!?]+["”’]*\s*/g) ?? []).filter((p) => !DM_ONLY.test(p));
  return parts.slice(0, n).join("").trim();
}

/** What the DM says on arriving in a scene: the book's read-aloud text, or who and what is here. */
function sceneWords(
  sc: NonNullable<DmInput["book"]>["chapters"][number]["scenes"][number],
  npcs: NonNullable<DmInput["book"]>["npcs"],
): string {
  const read = sc.readAloud?.[0];
  if (read) return read.length > 900 ? firstSentences(read, 6) : read;
  const here = sc.npcs
    .map((n) => npcs.find((p) => p.name === n))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .slice(0, 3)
    .map((p) => (p.role ? `${p.name} (${p.role.replace(/\.$/, "")})` : p.name));
  const place = sc.title.replace(/^[A-Z]{1,2}\d{1,2}[a-z]?\.\s*/, "");
  return [
    `${place}.`,
    playerSafe(sc.description, 2),
    here.length ? `Here you find ${here.join(", ")}.` : "",
    "What do you do?",
  ]
    .filter(Boolean)
    .join(" ");
}

function firstSentences(text: string, n: number): string {
  const parts = text.match(/[^.!?]+[.!?]+["”’]*\s*/g) ?? [text];
  return parts.slice(0, n).join("").trim();
}
