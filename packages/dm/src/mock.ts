/**
 * A scripted Dungeon Master that runs anywhere with no network or API key.
 * It walks the party through an adventure book (or the short mill adventure
 * when there is none): scenes, people, things to find, fights and the way on.
 * It never pretends to understand more than it does. When a line is beyond
 * it, it offers a roll or says plainly what there is to do.
 */
import type { CampaignState, RollEvent } from "@dnd/rules-engine";
import { currentTurn, encounterDifficulty } from "@dnd/rules-engine";
import type { BookBrief, DmInput, HeroBrief } from "./context.js";
import {
  MILL,
  asksForHelp,
  firstSentences,
  nextPlace,
  npcsIn,
  placeOf,
  placeTitle,
  plainTitle,
  playerSafe,
  recap,
  ruleAnswer,
  safeRole,
  undiscovered,
  type BookNpc,
  type BookScene,
  type Discovery,
  type Place,
} from "./explore.js";
import type { DmProvider } from "./provider.js";
import type { DmAction, DmTurn } from "./schema.js";

const pick = <T>(xs: readonly T[], n: number): T => xs[Math.abs(n) % xs.length]!;

const turn = (
  narration: string,
  actions: DmAction[] = [],
  suggestions: string[] = [],
  mood: DmTurn["mood"] = "calm",
  speaker = "Narrator",
): DmTurn => ({ narration, speaker, mood, actions, suggestions: suggestions.slice(0, 3) });

type Check = Extract<DmAction, { type: "request_check" }>;

/** What a line of play is really testing. First match wins. */
const DEEDS: [RegExp, string, Check["ability"], string][] = [
  [/sneak|creep|stealth|quietly|unseen|hide/, "stealth", "dex", "Stealth"],
  [/persuade|convince|calm|plead|charm|reassure|negotiate/, "persuasion", "cha", "Persuasion"],
  [/threat|intimidate|scare|shout at/, "intimidation", "cha", "Intimidation"],
  [/\blie\b|bluff|trick|deceive|pretend/, "deception", "cha", "Deception"],
  [
    /climb|jump|leap|swim|push|pull|lift|break|smash|force|kick|bash/,
    "athletics",
    "str",
    "Athletics",
  ],
  [/balance|tumble|dodge past|swing|squeeze/, "acrobatics", "dex", "Acrobatics"],
  [/pick|unlock|disarm|pocket|steal/, "sleightOfHand", "dex", "Sleight of Hand"],
  [/track|forage|hunt|find a path/, "survival", "wis", "Survival"],
  [/listen|hear|smell|watch|spot/, "perception", "wis", "Perception"],
  [/remember|recall|history|legend/, "history", "int", "History"],
  [/magic|rune|spell|arcane|sigil/, "arcana", "int", "Arcana"],
  [/pray|holy|shrine|god/, "religion", "int", "Religion"],
  [/read (him|her|them)|trust|lying|motive/, "insight", "wis", "Insight"],
  [/animal|beast|horse|dog|wolf/, "animalHandling", "wis", "Animal Handling"],
];

const check = (
  hero: HeroBrief,
  ability: Check["ability"],
  skill: string,
  label: string,
  dc = 12,
  stakes?: string,
): Check => ({
  type: "request_check",
  characterId: hero.id,
  kind: "check",
  ability,
  skill,
  dc,
  label,
  mode: "normal",
  ...(stakes ? { stakes } : {}),
});

/** What failing can cost, as the players read it before they roll. */
const HEARD = "Fail, and something may hear you";
const HURT = "Fail, and somebody gets hurt";
const WARY = "Fail, and word gets around";

const reached = (title: string) => `Reached ${plainTitle(title)}.`;
const won = (title: string) => `Won the fight at ${plainTitle(title)}.`;

export class MockDm implements DmProvider {
  readonly name = "mock";
  readonly instant = true;
  readonly fallbackBook = MILL;

  async takeTurn(input: DmInput): Promise<DmTurn> {
    return this.decide(input);
  }

  decide(input: DmInput): DmTurn {
    const s = input.state;
    const n = s.eventCount;
    const book = input.book ?? MILL;
    if (!s.scene) return this.arrive(input, book, { chapter: 0, scene: 0 });

    const at = placeOf(book, s);
    const ch = book.chapters[at.chapter]!;
    const sc = ch.scenes[at.scene];
    const ideas = this.ideas(s, book, at);

    // The whole party is down: the story goes on, at a price.
    if (
      s.combat &&
      Object.keys(s.party).length &&
      !Object.values(s.party).some((p) => p.hp.current > 0)
    )
      return turn(
        "Darkness takes you all. You wake later, sore and cold, a little way back from where you fell. Whatever beat you has gone to ground, but it is not finished with you.",
        [
          ...Object.keys(s.monsters).map((id): DmAction => ({
            type: "remove_monster",
            instanceId: id,
          })),
          { type: "end_combat" },
          ...Object.values(s.party).map((p): DmAction => ({
            type: "heal",
            targetId: p.id,
            amount: Math.max(1, Math.ceil(p.hp.max / 2)),
            source: "rest",
          })),
          { type: "journal", text: `The party fell at ${plainTitle(s.scene.title)}, and lived.` },
        ],
        ["We take a long rest", ...ideas],
        "sombre",
      );

    const rolls = input.recent.filter(
      (e): e is RollEvent => e.type === "roll" && Boolean(e.answers),
    );
    const said = input.recent.filter((e) => e.type === "player.said").at(-1);

    // The fight is over: breathe, get everyone up, and look to what is next.
    if (!s.combat && input.recent.some((e) => e.type === "combat.ended" && e.actor === "system")) {
      const down = Object.values(s.party).filter((p) => p.hp.current <= 0 && !p.hp.dead);
      const find = undiscovered(s, sc)[0];
      return turn(
        [
          "The last of them falls, and quiet comes back.",
          down.length
            ? `You get ${down.map((p) => p.name).join(" and ")} sitting up again.`
            : "You have a moment to catch your breath.",
          find ? "Something here may still be worth a look." : "",
        ]
          .filter(Boolean)
          .join(" "),
        [
          ...down.map((p): DmAction => ({
            type: "heal",
            targetId: p.id,
            amount: 1,
            source: "friends",
          })),
          { type: "journal", text: won(s.scene.title) },
        ],
        ["Look around", "We take a short rest", ...ideas.filter((x) => x !== "Look around")],
        "triumphant",
      );
    }

    if (rolls.length) return this.outcome(input, rolls.at(-1)!, sc, ideas);
    if (said?.type !== "player.said")
      return turn(playerSafe(sc?.description ?? "", 1) || "The place waits.", [], ideas);

    const hero = input.heroes.find((h) => h.id === said.characterId) ?? input.heroes[0]!;
    const text = said.text.toLowerCase();

    if (asksForHelp(said.text)) {
      const rule = ruleAnswer(text);
      return turn(
        rule ??
          (s.combat
            ? `${currentTurn(s)?.name ?? "Someone"} is up. Tap a foe to see your chance to hit, drink a potion if you are hurt, or use Help to get a fallen friend up.`
            : recap(s, book)),
        [],
        s.combat ? [] : ideas,
      );
    }

    if (s.combat) {
      const up = currentTurn(s);
      if (up && up.id !== hero.id)
        return turn(`Hold that thought, ${hero.name}. It is ${up.name}'s turn.`, [], [], "combat");
      if (s.combat.budget?.bonus)
        return turn(
          `${hero.name} has no time left for tricks this round. Attack, move, or end your turn.`,
          [],
          [],
          "combat",
        );
      const [, skill, ability, label] = DEEDS.find(([re]) => re.test(text)) ?? DEEDS[4]!;
      return turn(
        `Bold. If it works, ${hero.name}'s next attack has advantage.`,
        [
          { type: "spend", characterId: hero.id, cost: "bonus", reason: "A bold idea" },
          check(hero, ability, skill, `${label} stunt`),
        ],
        [],
        "combat",
      );
    }

    // Tapped on the board or the list: no guessing needed.
    const point = s.scene.points?.find((p) => p.id === said.pointId);
    // Something only this hero knew, told to everyone
    if (said.pointId?.startsWith("share:")) {
      const w = s.whispers?.[said.pointId.slice("share:".length)];
      const d = w?.secret ? undiscovered(s, sc).find((x) => x.text === w.secret) : undefined;
      if (d) return this.reveal(input, d, `${hero.name} tells the others.`, ideas, hero.id);
      return turn(`${hero.name} tells the others. Now you all know.`, [], ideas);
    }
    if (point?.kind === "way") {
      const [, c, i] = point.id.split(":").map(Number);
      return this.arrive(input, book, { chapter: c!, scene: i! });
    }
    if (point?.kind === "thing") return this.look(input, hero, sc, ideas, point.label, point.id);
    if (point?.kind === "person") {
      const npc = book.npcs.find((p) => `npc:${p.name}` === point.id);
      if (npc) return this.talk(input, book, at, hero, npc, text, point.id);
    }

    if (
      /\b(short rest|catch (our|my) breath|patch (up|ourselves))\b|\b(long rest|make camp|sleep|camp for)\b|^(we |i )?rest\b/.test(
        text,
      )
    ) {
      const long = /long|camp|sleep/.test(text);
      return turn(
        long
          ? "You make camp and take the watch in turns. By morning wounds are closed and spells are ready again."
          : "You bind your wounds and share what is in your packs. It is enough to go on.",
        [{ type: "rest", kind: long ? "long" : "short" }],
        ideas,
      );
    }
    if (/\b(go back|turn back|head back|return to)\b/.test(text) && at.scene > 0)
      return this.arrive(input, book, { chapter: at.chapter, scene: at.scene - 1 });

    const next = nextPlace(book, at);
    // Spoiling for a fight takes you to the next one, if the chapter has one left.
    if (/\b(attack|fight|charge|draw|kill)\b/.test(text)) {
      const i = ch.scenes.findIndex(
        (x, k) => k >= at.scene && x.encounters.length && !this.cleared(s, x.title),
      );
      if (i >= 0) return this.arrive(input, book, { chapter: at.chapter, scene: i });
      return turn(`${hero.name} draws steel, but nothing here wants a fight.`, [], ideas, "tense");
    }
    const talking = /\b(talk|ask|speak|greet|question|tell|say|chat)\b/.test(text);
    const people = npcsIn(book, sc);
    const named = people.find((p) =>
      p.name
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.length > 3 && text.includes(w)),
    );
    if ((talking || named) && people.length)
      return this.talk(
        input,
        book,
        at,
        hero,
        named ?? people[0]!,
        text,
        `npc:${(named ?? people[0]!).name}`,
      );
    if (/\b(look|search|investigate|examine|inspect|study|explore|check)\b/.test(text))
      return this.look(input, hero, sc, ideas);
    if (
      /\b(move on|onwards?|continue|next|leave|travel|go|head|press on|deeper|follow|down|descend|trapdoor|stairs?|open|enter|climb down|tale to its end)\b/.test(
        text,
      )
    ) {
      if (next) return this.arrive(input, book, next);
      return turn(
        `The tale of ${book.title} draws to its close. Whatever comes next is yours to write.`,
        [
          {
            type: "quest",
            questId: questId(book, at.chapter),
            title: questTitle(book, at.chapter),
            status: "completed",
            note: "The adventure is finished.",
          },
        ],
        [],
        "triumphant",
      );
    }
    if (talking) return turn("Nobody answers. You are alone here.", [], ideas);

    const deed = DEEDS.find(([re]) => re.test(text));
    if (deed) {
      const [, skill, ability, label] = deed;
      return turn(
        pick(
          [
            "That could work. Let the dice decide.",
            "Risky, but why not? Roll for it.",
            "Go on, then. Show me.",
          ],
          n,
        ),
        [
          check(
            hero,
            ability,
            skill,
            label,
            12,
            ability === "cha" ? WARY : this.stakes(input, book, at),
          ),
        ],
        [],
        "tense",
      );
    }
    return turn(`${hero.name} takes a moment over that. ${recap(s, book)}`, [], ideas);
  }

  private cleared(s: CampaignState, title: string) {
    return s.journal.includes(won(title));
  }

  /** Three things worth doing next, the freshest first. */
  private ideas(s: CampaignState, book: BookBrief, at: Place): string[] {
    const sc = book.chapters[at.chapter]?.scenes[at.scene];
    const seen = new Set(s.scene?.visited ?? []);
    const person = npcsIn(book, sc).find((p) => !seen.has(`npc:${p.name}`));
    const next = nextPlace(book, at);
    return [
      ...(person ? [`Talk to ${person.name}`] : []),
      ...(undiscovered(s, sc).length ? ["Look around"] : []),
      ...(next ? [`Head on to ${placeTitle(book, next)}`] : ["Bring the tale to its end"]),
    ];
  }

  /** What came of a roll the DM asked for. */
  private outcome(
    input: DmInput,
    r: RollEvent,
    sc: BookScene | undefined,
    ideas: string[],
  ): DmTurn {
    const s = input.state;
    const hero = input.heroes.find((h) => h.id === r.actor) ?? input.heroes[0];
    const who = hero?.name ?? "You";
    const ok = r.result.kind === "d20" ? r.result.success : true;
    if (/stunt$/.test(r.label))
      return ok
        ? turn(
            `It works! For a heartbeat every foe is looking the wrong way. ${who}'s next attack has advantage.`,
            hero ? [{ type: "grant_advantage", characterId: hero.id }] : [],
            [],
            "combat",
          )
        : turn(
            `Not this time. ${who} stumbles, but keeps their feet. You can still attack.`,
            [],
            [],
            "combat",
          );
    const find = undiscovered(s, sc)[0];
    // A bad roll always costs something, but never the story: a near miss or a
    // second try gets there anyway, and pays for it.
    if (!ok) {
      const cost = this.cost(input, r);
      const near =
        r.result.kind === "d20" && r.result.dc !== undefined
          ? r.result.dc - r.result.roll.total <= 3
          : false;
      if (find && (near || s.scene?.visited?.includes("missed"))) {
        const t = this.reveal(input, find, `${who} gets there, at a price.`, ideas, r.actor);
        return {
          ...t,
          narration: `${t.narration} ${cost.text}`,
          mood: "tense",
          actions: [...t.actions, ...cost.actions],
        };
      }
      return turn(
        `${find ? `${who} comes up short, though there is something here.` : `It doesn't come off for ${who}.`} ${cost.text}`,
        [...(find ? [{ type: "visited", pointId: "missed" } as DmAction] : []), ...cost.actions],
        ideas,
        "tense",
      );
    }
    if (find)
      return this.reveal(
        input,
        find,
        pick([`${who} has it.`, `Sharp eyes, ${who}.`, `Well done, ${who}.`], s.eventCount),
        ideas,
        r.actor,
      );
    return turn(
      `${who} pulls it off. There is nothing more to find here, though.`,
      [],
      ideas,
      "triumphant",
    );
  }

  /** What a failure here would put at risk, told before the roll. */
  private stakes(input: DmInput, book: BookBrief, at: Place): string {
    const s = input.state;
    const ahead = book.chapters[at.chapter]?.scenes.some(
      (x, i) => i > at.scene && x.encounters.length && !this.cleared(s, x.title),
    );
    return ahead && (s.danger ?? 0) < 3 ? HEARD : HURT;
  }

  /** The price of a failed roll: exactly what was at stake. Helpers share it. */
  private cost(input: DmInput, r: RollEvent): { text: string; actions: DmAction[] } {
    const s = input.state;
    const asked = input.recent.find(
      (e) => e.type === "check.requested" && e.requestId === r.answers,
    );
    const stakes = asked?.type === "check.requested" ? asked.stakes : undefined;
    if (stakes === HEARD)
      return {
        text: pick(
          [
            "Something clatters away into the dark, and somewhere ahead a sound stops.",
            "The noise carries. Whatever is ahead knows you are coming.",
            "A board cracks like a whip. Far off, something answers.",
          ],
          s.eventCount,
        ),
        actions: [{ type: "danger", by: 1, reason: "You were heard" }],
      };
    if (stakes === WARY)
      return {
        text: "The mood turns cold. That will be talked about.",
        actions: [{ type: "danger", by: 1, reason: "Word gets around" }],
      };
    if (stakes !== HURT) return { text: "No harm done, this time.", actions: [] };
    const hurt = [r.actor, ...(r.helpedBy ?? [])].flatMap((id) => {
      const p = s.party[id];
      const n = Math.min((p?.hp.current ?? 0) - 1, 1 + (s.eventCount % 4));
      return p && n > 0 ? [{ p, n }] : [];
    });
    if (!hurt.length) return { text: "It was a close thing.", actions: [] };
    return {
      text: `${pick(["A loose stone gives way.", "Something sharp was waiting there.", "The footing goes at the worst moment."], s.eventCount)} ${hurt.map(({ p, n }) => `${p.name} takes ${n}`).join(" and ")}.`,
      actions: hurt.map(({ p, n }) => ({
        type: "apply_damage",
        targetId: p.id,
        amount: n,
        damageType: "bludgeoning",
        source: "a bad turn of luck",
      })),
    };
  }

  /** The hero who is best at something the DM would check in secret. */
  private keenest(input: DmInput, score: (h: HeroBrief) => number, least: number) {
    const up = input.heroes.filter((h) => (input.state.party[h.id]?.hp.current ?? 0) > 0);
    if (up.length < 2) return undefined;
    const best = [...up].sort((a, b) => score(b) - score(a))[0]!;
    return score(best) >= least ? best : undefined;
  }

  private reveal(
    input: DmInput,
    d: Discovery,
    lead: string,
    ideas: string[],
    heroId: string,
    pointId?: string,
  ): DmTurn {
    const left = undiscovered(input.state, this.sceneNow(input)).length - 1;
    return turn(
      `${lead} ${d.text}`,
      [
        ...(d.free
          ? []
          : [{ type: "award_xp", amount: 25, reason: "A clever discovery" } as DmAction]),
        { type: "journal", text: d.text },
        ...(d.gold ? [{ type: "gold", characterId: heroId, amount: d.gold } as DmAction] : []),
        ...(d.item
          ? [{ type: "give_item", characterId: heroId, item: d.item, qty: 1 } as DmAction]
          : []),
        ...(pointId ? [{ type: "visited", pointId } as DmAction] : []),
      ],
      left > 0 ? ideas : ideas.filter((x) => x !== "Look around"),
    );
  }

  private sceneNow(input: DmInput) {
    const book = input.book ?? MILL;
    const at = placeOf(book, input.state);
    return book.chapters[at.chapter]?.scenes[at.scene];
  }

  /** Looking around, or at one thing: plain sights are told, the rest takes a roll. */
  private look(
    input: DmInput,
    hero: HeroBrief,
    sc: BookScene | undefined,
    ideas: string[],
    thing?: string,
    pointId?: string,
  ): DmTurn {
    const find = undiscovered(input.state, sc)[0];
    const what = thing ? `at ${thing.charAt(0).toLowerCase()}${thing.slice(1)}` : "around";
    const seen: DmAction[] = pointId ? [{ type: "visited", pointId }] : [];
    if (!find)
      return turn(
        `${hero.name} looks ${what} and finds nothing new. You have what there is to have here.`,
        seen,
        ideas.filter((x) => x !== "Look around"),
      );
    if (find.free) return this.reveal(input, find, "", ideas, hero.id, pointId);
    const book = input.book ?? MILL;
    const risk = this.stakes(input, book, placeOf(book, input.state));
    const inv = (hero.skills["investigation"] ?? 0) >= (hero.skills["perception"] ?? 0);
    return turn(
      `${hero.name} takes a careful look ${what}.`,
      [
        ...seen,
        inv
          ? check(hero, "int", "investigation", "Investigation", 13, risk)
          : check(hero, "wis", "perception", "Perception", 13, risk),
      ],
      [],
      "tense",
    );
  }

  /** A few honest words from someone in the scene: what they want, know, and where to go. */
  private talk(
    input: DmInput,
    book: BookBrief,
    at: Place,
    hero: HeroBrief,
    npc: BookNpc,
    text: string,
    pointId: string,
  ): DmTurn {
    const s = input.state;
    const ch = book.chapters[at.chapter]!;
    const next = nextPlace(book, at);
    // One of you may read more in a face than it means to show
    const doubt =
      /secret|disguis|pretend|pass(?:es)? off|\bfake|\blying|\blies\b|hiding/i.test(
        `${npc.role} ${npc.description}`,
      ) && !s.scene?.visited?.includes(`${pointId}:doubt`)
        ? this.keenest(input, (h) => 10 + (h.skills["insight"] ?? 0), 12)
        : undefined;
    const seen = (topic = ""): DmAction[] => [
      { type: "visited", pointId },
      ...(doubt
        ? [
            {
              type: "whisper",
              characterId: doubt.id,
              text: `${npc.name} is careful with their words. You are sure there is something they are not saying.`,
            } as DmAction,
            { type: "visited", pointId: `${pointId}:doubt` } as DmAction,
          ]
        : []),
      ...(topic ? [{ type: "visited", pointId: `${pointId}:${topic}` } as DmAction] : []),
    ];
    const short =
      npc.name.split(" ").length > 2 && !npc.name.startsWith("The ")
        ? npc.name.split(" ").slice(0, 2).join(" ")
        : npc.name;
    // Only questions that still have a fresh answer, then what else there is to do
    const asked = (t: string) => s.scene?.visited?.includes(`${pointId}:${t}`);
    // Everyone knows one thing worth telling; the rest is for the party to find.
    const tale = asked("know")
      ? undefined
      : undiscovered(s, ch.scenes[at.scene]).find((d) => !d.item && !d.gold);
    const questions = (now = "") => [
      ...(now === "need" || asked("need") ? [] : [`Ask ${short} what they need`]),
      ...(now === "know" || asked("know") ? [] : [`Ask ${short} what they know`]),
      ...this.ideas(s, book, at).filter((x) => x !== `Talk to ${npc.name}`),
    ];
    const wants = npc.wants ? playerSafe(npc.wants, 1).replace(/[.]$/, "") : "";
    if (/way|where|ahead|go\b|next/.test(text))
      return turn(
        next
          ? `"You'll want ${placeTitle(book, next)}," says ${npc.name}. "That is where I would go."`
          : `"This is as far as the road goes," says ${npc.name}.`,
        seen(),
        [...(next ? [`Head on to ${placeTitle(book, next)}`] : []), ...questions()],
        "calm",
        npc.name,
      );
    if (/know|heard|hear|rumou?r|happen|about/.test(text)) {
      if (tale)
        return this.reveal(
          input,
          tale,
          `${npc.name} leans in and tells ${hero.name} what they have seen.`,
          questions("know"),
          hero.id,
          `${pointId}:know`,
        );
      const word = playerSafe(ch.summary, 1);
      return turn(
        word
          ? `${npc.name} thinks it over. ${word}`
          : `"I have told you all I know," says ${npc.name}.`,
        seen("know"),
        questions("know"),
        "calm",
        npc.name,
      );
    }
    if (/need|want|help|offer|matter|wrong/.test(text)) {
      const goal = playerSafe(ch.goal ?? "", 1);
      return turn(
        wants
          ? `${npc.name} doesn't hide it: they want ${wants}.`
          : goal
            ? `${npc.name} is counting on you. ${goal}`
            : `"Just be careful," says ${npc.name}.`,
        seen("need"),
        questions("need"),
        "calm",
        npc.name,
      );
    }
    const role = safeRole(npc);
    const look = playerSafe(npc.description, 1);
    return turn(
      `${npc.name}${role ? `, ${role},` : ""} turns to ${hero.name}. ${look || "They have a moment for you."}`,
      seen(),
      questions(),
      "calm",
      npc.name,
    );
  }

  /** Narrates a scene of the book, sets it on the board, and starts its fight if it has one. */
  private arrive(input: DmInput, book: BookBrief, at: Place): DmTurn {
    const s = input.state;
    const ch = book.chapters[at.chapter];
    if (!ch) return turn("There is nothing further that way.");
    const sc = ch.scenes[at.scene];
    const opening = !s.scene;
    const title = sc?.title ?? ch.title;
    const been = s.journal.includes(reached(title));
    const spoken = sc ? sceneWords(sc, book.npcs) : playerSafe(ch.summary, 3) || `${ch.title}.`;
    const actions: DmAction[] = [];
    if (at.chapter !== (s.chapter ?? 0)) actions.push({ type: "chapter", chapter: at.chapter });
    actions.push({
      type: "set_scene",
      title,
      description: firstSentences(
        sc?.readAloud?.[0] ?? playerSafe(sc?.description || ch.summary, 1),
        1,
      ),
      map: (sc?.map as "dungeon" | undefined) ?? "none",
      ambience: (sc?.ambience as "silence" | undefined) ?? "silence",
    });
    if (!been) actions.push({ type: "journal", text: reached(title) });
    if (opening || at.chapter !== (s.chapter ?? 0)) {
      if (!opening)
        actions.push({
          type: "quest",
          questId: questId(book, s.chapter ?? 0),
          title: questTitle(book, s.chapter ?? 0),
          status: "completed",
          note: "",
        });
      actions.push({
        type: "quest",
        questId: questId(book, at.chapter),
        title: questTitle(book, at.chapter),
        status: "active",
        note: playerSafe(ch.summary, 1),
      });
    }
    // The mill's tale ends when the girl is found.
    if (book === MILL && at.scene === MILL.chapters[0]!.scenes.length - 1)
      actions.push(
        {
          type: "quest",
          questId: questId(book, 0),
          title: questTitle(book, 0),
          status: "completed",
          note: "She was behind the copper door.",
        },
        { type: "award_xp", amount: 100, reason: "The miller's daughter is found" },
      );
    const foes = (this.cleared(s, sc?.title ?? "") ? [] : (sc?.encounters ?? [])).filter((e) =>
      input.bestiary.some((b) => b.id === e.monsterId),
    );
    const danger = s.danger ?? 0;
    if (foes.length) {
      actions.push(...this.muster(input, foes, danger), { type: "start_combat" });
      if (danger) actions.push({ type: "danger", by: -3, reason: "The fight is on you" });
    } else if (!been && sc) {
      // The sharpest eyes catch something, and it is theirs to share or keep
      const eyes = this.keenest(input, (h) => h.passivePerception, 12);
      const hint = undiscovered(s, sc)
        .filter((d) => !d.free && !d.gold && !d.item)
        .at(-1);
      if (eyes && hint)
        actions.push({
          type: "whisper",
          characterId: eyes.id,
          text: `You notice something the others have missed. ${hint.text}`,
          secret: hint.text,
        });
    }
    const after: CampaignState = {
      ...s,
      chapter: at.chapter,
      scene: { title, description: "" },
    };
    return turn(
      `${opening && book !== MILL ? `${book.title}. ` : ""}${been ? `You are back at ${plainTitle(title)}.` : spoken}${foes.length && danger ? " They heard you coming, and they are ready." : ""}`,
      actions,
      foes.length ? [] : this.ideas(after, book, at),
      foes.length ? "combat" : opening ? "tense" : "calm",
    );
  }

  /** Brings on a scene's foes, fewer or weaker when the party is too small for them. */
  private muster(
    input: DmInput,
    foes: { monsterId: string; count: number }[],
    danger = 0,
  ): DmAction[] {
    const levels = Object.values(input.state.party).map((p) => p.level ?? 1);
    const cr = (id: string) => input.bestiary.find((b) => b.id === id)?.cr ?? "0";
    const list = foes.flatMap((f) =>
      Array.from({ length: Math.min(f.count, 6) }, () => f.monsterId),
    );
    const load = (ids: string[]) => encounterDifficulty(levels.length ? levels : [1], ids.map(cr));
    const tooMuch = (ids: string[]) => /hard|deadly/.test(load(ids).difficulty);
    while (list.length > Math.max(1, levels.length) && tooMuch(list)) list.pop();
    let might = 1;
    if (tooMuch(list)) {
      // Medium is what the thresholds call a fair fight: scale the rest of the way down.
      const fair = levels.reduce((n, l) => n + MEDIUM[Math.min(20, Math.max(1, l)) - 1]!, 0) || 50;
      might = Math.max(
        0.2,
        Math.min(1, Math.round(Math.sqrt(fair / load(list).adjustedXp) * 20) / 20),
      );
    }
    // Foes who were warned fight harder; at full strength already, they bring a friend
    if (danger && might < 1) might = Math.min(1, Math.round((might + danger * 0.05) * 20) / 20);
    else if (danger >= 2 && list.length < 6) list.push(list.at(-1)!);
    const count = new Map<string, number>();
    for (const id of list) count.set(id, (count.get(id) ?? 0) + 1);
    return [...count].map(([monsterId, c]) => ({
      type: "spawn_monsters",
      monsterId,
      count: c,
      ...(might < 1 ? { might } : {}),
    }));
  }
}

/** Fair-fight experience per hero, by level. */
const MEDIUM = [
  50, 100, 150, 250, 500, 600, 750, 900, 1100, 1200, 1600, 2000, 2200, 2500, 2800, 3200, 3900, 4200,
  4900, 5700,
];

const questId = (book: BookBrief, chapter: number) =>
  book === MILL ? "millers-daughter" : `chapter-${chapter}`;
const questTitle = (book: BookBrief, chapter: number) => {
  const ch = book.chapters[chapter];
  return playerSafe(ch?.goal ?? "", 1).replace(/[.]$/, "") || plainTitle(ch?.title ?? book.title);
};

/** What the DM says on arriving in a scene: the book's read-aloud text, or who and what is here. */
function sceneWords(sc: BookScene, npcs: BookNpc[]): string {
  const read = sc.readAloud?.[0];
  if (read) return read.length > 700 ? firstSentences(read, 5) : read;
  const here = sc.npcs
    .map((n) => npcs.find((p) => p.name === n))
    .filter((p): p is BookNpc => Boolean(p))
    .slice(0, 3)
    .map((p) => (safeRole(p) ? `${p.name} (${safeRole(p)})` : p.name));
  return [
    `${plainTitle(sc.title)}.`,
    playerSafe(sc.description, 2),
    here.length ? `Here you find ${here.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
