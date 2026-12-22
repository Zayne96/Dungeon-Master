/**
 * The phone as a game controller: one screen, no page scrolling, nothing to
 * get lost in. Your hero and what is left of your turn at the top, the
 * Dungeon Master's latest words, the board, and under it what you can do
 * right now. Moving never takes the controls away.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { GameMap, Pt } from "@dnd/mapgen";
import {
  deriveSheet,
  type CampaignState,
  type Character,
  type CharacterSheet,
  type GameEvent,
  type Ruleset,
  type ScenePoint,
  type Spell,
} from "@dnd/rules-engine";
import {
  attacksOf,
  besideSpot,
  canSecondWind,
  cannotHelp,
  chanceOf,
  castable,
  feetLeft,
  healingItem,
  hitChance,
  isBonusSpell,
  isFriendly,
  itemsLeft,
  nearestFoe,
  planAttack,
  spellMode,
  worth,
  provokes,
  slotFor,
  slotsOf,
  spellBlocked,
  tacticalTip,
  type HeroAction,
  type PartyMove,
  type Waiting,
} from "@dnd/dm";
import { Diorama } from "../components/board3d/Diorama";
import { useTheme } from "../components/board3d/stage";
import { Moments } from "../components/Moments";
import {
  DangerPips,
  PartyPrompts,
  WhisperCard,
  partyAsk,
  useWhisper,
} from "../components/PartyPrompts";
import { SpeedPicker } from "../components/SpeedPicker";
import { type BoardTap } from "../components/TopBoard";
import { foeModel, folkModel, heroModel } from "../components/board3d/logic";
import { curly } from "../state/quotes";
import { pace } from "../state/stores";
import { Icon } from "../components/Icon";
import { href } from "../state/router";
import { setController, type TableClient, type TableMeta } from "../state/tables";
import { useSpeechInput } from "../state/voice";
import { ReminderToggle, StoryLine } from "./Table";

type Page = "hero" | "story";
/** What the panel under the board is showing. */
type Panel =
  | { kind: "main" }
  | { kind: "foe"; id: string }
  | { kind: "spells" }
  | { kind: "spell"; spell: Spell }
  | { kind: "items" }
  | { kind: "item"; item: string }
  | { kind: "help"; hands?: boolean }
  | { kind: "more" };
const MAIN: Panel = { kind: "main" };

/** What a player means to do when their turn comes. */
interface Plan {
  action: HeroAction;
  label: string;
}

const portrait = (model: string) => new URL(`./portraits/${model}.png`, document.baseURI).href;
const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " ");

interface Choice {
  key: string;
  label: string;
  sub?: string | undefined;
  icon?: string;
  face?: string;
  /** Why it can't be picked now. */
  no?: string | null | undefined;
  tone?: "lead" | "end";
  /** Average damage, to put the best option first. */
  worth?: number;
  run: () => void;
}

const wayIcon = (label: string) =>
  /^(talk|ask)/i.test(label)
    ? "chat"
    : /^look/i.test(label)
      ? "eye"
      : /rest/i.test(label)
        ? "heart"
        : "compass";

/** The id of the last word or roll the DM has not answered yet, if any. */
export function owedTo(events: GameEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]!;
    if (e.type === "player.said" || (e.type === "roll" && e.answers)) return e.id;
    if (e.type === "narration" || e.type === "check.requested" || e.type === "scene.set")
      return null;
  }
  return null;
}

export function Controller({
  meta,
  client,
  state: s,
  thinking,
  connected,
  error,
  events,
  heroes,
  ruleset,
  map,
  nameOf,
  waiting,
  suggestions,
}: {
  meta: TableMeta;
  client: TableClient;
  state: CampaignState;
  thinking: boolean;
  connected: boolean;
  error: string | null;
  events: GameEvent[];
  heroes: Character[];
  ruleset: Ruleset;
  map: GameMap | null;
  nameOf: (id: string) => string;
  waiting: Waiting;
  suggestions: string[];
}) {
  const [page, setPage] = useState<Page | null>(null);
  const [panel, setPanel] = useState<Panel>(MAIN);
  const [menu, setMenu] = useState(false);
  const [step, setStep] = useState<{ to: Pt; feet: number; path: Pt[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const mine = meta.heroIds.filter((id) => s.party[id]);
  const turnId = s.combat ? (s.combat.order[s.combat.turn]?.id ?? null) : null;
  const [pick, setPick] = useState<string | null>(null);
  // Follow whichever of your heroes is up
  useEffect(() => {
    if (turnId && mine.includes(turnId)) setPick(turnId);
    setPanel(MAIN);
    setStep(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnId, s.scene?.title]);
  const heroId = pick && mine.includes(pick) ? pick : (mine[0] ?? meta.heroIds[0] ?? "");
  const c = s.party[heroId];
  const h = heroes.find((x) => x.id === heroId);
  const sheets = useMemo(
    () =>
      heroes.flatMap((x) => {
        try {
          return s.party[x.id] ? [deriveSheet(x, ruleset)] : [];
        } catch {
          return [];
        }
      }),
    [heroes, ruleset, s.party],
  );
  const sheet = sheets.find((x) => x.character.id === heroId) ?? null;
  const speed = sheet?.speed ?? 30;

  const fighting = Boolean(s.combat);
  const myTurn = Boolean(turnId && turnId === heroId);
  const down = Boolean(c && c.hp.current <= 0);
  // On somebody else's turn the same buttons make a plan instead
  const planning = fighting && !myTurn && !down;
  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    if (!fighting) setPlan(null);
  }, [fighting]);
  const planTarget =
    plan && "targetId" in plan.action && plan.action.targetId ? plan.action.targetId : null;
  const planGone = Boolean(
    planTarget && !s.party[planTarget] && !((s.monsters[planTarget]?.hp.current ?? 0) > 0),
  );
  const myRolls = Object.entries(s.pendingChecks).filter(([, p]) =>
    meta.heroIds.includes(p.characterId),
  );
  const rolling = Object.keys(s.pendingChecks).length > 0;
  // The DM owes an answer to the last thing said or rolled. Until it lands the
  // buttons wait, so an eager second tap can't start the same thing again.
  const due = owedTo(events);
  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!due) return;
    const t = setTimeout(() => setLate(due), 8000);
    return () => clearTimeout(t);
  }, [due]);
  const busy = thinking || rolling || sending || Boolean(due && due !== late);
  const budget = s.combat?.budget;
  const feet = fighting ? feetLeft(s, heroId, speed) : Infinity;

  // One message at a time, gone when read
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (error) setToast(error);
  }, [error]);

  const asking = useRef(false);
  const once = useCallback(async (send: () => Promise<unknown>) => {
    if (asking.current) return;
    asking.current = true;
    setSending(true);
    try {
      await send();
    } finally {
      asking.current = false;
      setSending(false);
    }
  }, []);
  const say = useCallback(
    (text: string, via: "voice" | "text" = "text", pointId?: string) => {
      if (!heroId || !text.trim()) return;
      setPage(null);
      setPanel(MAIN);
      setReading(false);
      void once(() => client.say(heroId, text.trim(), via, pointId));
    },
    [client, heroId, once],
  );
  const describe = (a: HeroAction): string => {
    const at =
      "targetId" in a && a.targetId ? (a.targetId === heroId ? "myself" : nameOf(a.targetId)) : "";
    if (a.type === "attack")
      return `${sheet?.attacks.find((w) => w.itemId === a.weapon)?.name ?? "Attack"} on ${at}`;
    if (a.type === "cast") return `${ruleset.spells[a.spellId]?.name ?? "A spell"} on ${at}`;
    if (a.type === "item") return `${cap(a.item)} for ${at}`;
    return at ? `${cap(a.type)} ${at}` : cap(a.type);
  };
  const act = async (action: HeroAction) => {
    if (planning) {
      setPlan({ action, label: describe(action) });
      setPanel(MAIN);
      navigator.vibrate?.(8);
      return;
    }
    if (sending) return;
    setSending(true);
    setPage(null);
    setReading(false);
    const no = await client.act(heroId, action);
    setSending(false);
    // A plan that no longer works is dropped, so its button never sits there dead
    setPlan(null);
    if (no) return setToast(no);
    setPanel(MAIN);
    setStep(null);
    navigator.vibrate?.(12);
  };
  const walk = async (to: Pt) => {
    setStep(null);
    const no = await client.move(heroId, to.x, to.y);
    if (no) setToast(no);
    return !no;
  };

  // The Dungeon Master's latest words. A new passage opens in full over the
  // board, because reading it here is quicker than waiting for the voice.
  const latest = [...events].reverse().find((e) => e.type === "narration");
  const [reading, setReading] = useState(false);
  const readId = useRef<string | null>(null);
  useEffect(() => {
    if (latest?.type !== "narration" || readId.current === latest.id) return;
    readId.current = latest.id;
    setReading(!latest.aside && latest.text.length > 170);
  }, [latest]);

  const visit = async (p: ScenePoint) => {
    if (busy) return;
    // Walk over first, so the board tells the same story
    if (map && p.x !== undefined && p.y !== undefined && p.kind !== "way") {
      const to = besideSpot(s, heroId, { x: p.x, y: p.y });
      if (to) await client.move(heroId, to.x, to.y);
    }
    say(
      p.kind === "person"
        ? `I talk to ${p.label}.`
        : p.kind === "way"
          ? `We head on to ${p.label}.`
          : `I take a closer look at ${lower(p.label)}.`,
      "text",
      p.id,
    );
  };

  const onTap = (t: BoardTap) => {
    if (reading) return setReading(false);
    if (s.gathering) return;
    if (t.kind === "point") return void visit(t.point);
    if (t.kind === "creature") {
      setStep(null);
      if (s.monsters[t.id]) return setPanel({ kind: "foe", id: t.id });
      const p = s.party[t.id];
      return setToast(p ? `${p.name}: ${p.hp.current} of ${p.hp.max} hit points` : null);
    }
    if (t.feet === null || !t.path) {
      setStep(null);
      if (!fighting) return setToast("There is no way there yet.");
      return setToast(
        !myTurn
          ? `Wait for your turn. ${turnId ? nameOf(turnId) : "Someone"} is up.`
          : feet > 0
            ? `Too far. You have ${feet} ft left.`
            : "You have no movement left this turn.",
      );
    }
    if (!fighting) return void walk(t.at);
    setStep({ to: t.at, feet: t.feet, path: t.path });
  };

  // ---- What you can do now ----
  const caster = sheet?.spellcasting;
  const slots = sheet ? slotsOf(sheet, c) : { max: [], left: [] };
  const spells = useMemo(() => (sheet ? castable(sheet, ruleset) : []), [sheet, ruleset]);
  const foes = Object.values(s.monsters).filter((m) => m.hp.current > 0);
  const foe = panel.kind === "foe" ? s.monsters[panel.id] : undefined;
  // What the turn has used up says nothing about your own next one
  const usedAction = budget?.action && !planning ? "Action used" : null;
  const usedBonus = budget?.bonus && !planning ? "Bonus used" : null;
  const kit = sheet ? itemsLeft(sheet, c) : [];
  const potion = kit.find((x) => healingItem(x.item));

  const spellChoice = (sp: Spell, foeId?: string): Choice => {
    const slot = slotFor(sp, slots.left);
    const spent = isBonusSpell(sp) ? usedBonus : usedAction;
    const blocked = foeId && !planning ? spellBlocked(s, heroId, foeId, sp) : null;
    const target = foeId ? s.monsters[foeId] : undefined;
    const odds =
      target && caster
        ? hitChance(caster.attackBonus, target.ac, spellMode(s, heroId, target.id, sp))
        : 0;
    const how =
      sp.effect?.kind === "attack" && target && caster
        ? `${odds}%`
        : sp.effect?.kind === "save" && caster
          ? `${sp.effect.save?.toUpperCase()} save ${caster.saveDc}`
          : sp.effect?.kind === "heal"
            ? "heals"
            : "";
    return {
      key: sp.id,
      label: sp.name,
      ...(sp.level === 0 && sp.effect?.kind === "attack" && target && caster
        ? {
            worth: worth(odds, sp.effect.dice ?? "0"),
          }
        : {}),
      icon: isFriendly(sp) ? "heart" : "spark",
      sub: [how, sp.level ? `slot ${slot ?? sp.level}` : "free", isBonusSpell(sp) ? "bonus" : ""]
        .filter(Boolean)
        .join(" · "),
      no: slot === null ? "No slots left" : (spent ?? blocked),
      run: () =>
        foeId
          ? void act({ type: "cast", spellId: sp.id, targetId: foeId })
          : setPanel({ kind: "spell", spell: sp }),
    };
  };
  const friends = (run: (id: string) => void, no: (id: string) => string | null): Choice[] =>
    Object.values(s.party)
      .filter((p) => !p.hp.dead)
      .map((p) => ({
        key: p.id,
        label: p.id === heroId ? "Myself" : p.name,
        face: portrait(heroModel(heroes.find((x) => x.id === p.id)?.classId ?? "")),
        sub: `${p.hp.current}/${p.hp.max} HP`,
        no: no(p.id),
        run: () => run(p.id),
      }));
  const whole = (id: string) => {
    const p = s.party[id]!;
    return p.hp.current >= p.hp.max ? "Not hurt" : null;
  };

  let title = "";
  let choices: Choice[] = [];
  if (panel.kind === "foe" && foe && sheet) {
    title = foe.name;
    choices = [
      ...attacksOf(sheet).map((w): Choice => {
        const plan = planAttack(s, heroId, foe.id, w, speed);
        const odds = hitChance(w.attackBonus, foe.ac, plan.mode);
        return {
          key: w.itemId,
          label: w.name,
          icon: plan.ranged ? "bow" : "sword",
          sub: `${odds}% · ${w.damage}${plan.approach ? ` · walk ${plan.approach.feet} ft` : ""}`,
          no: usedAction ?? (plan.ok || planning ? null : plan.why),
          worth: worth(odds, w.damage),
          run: () => void act({ type: "attack", targetId: foe.id, weapon: w.itemId }),
        };
      }),
      ...spells.filter((sp) => !isFriendly(sp)).map((sp) => spellChoice(sp, foe.id)),
    ]
      // What works comes first, and the best of it leads
      .sort(
        (a, b) => Number(Boolean(a.no)) - Number(Boolean(b.no)) || (b.worth ?? 0) - (a.worth ?? 0),
      )
      .map((x, i): Choice => (i === 0 && !x.no && x.worth ? { ...x, tone: "lead" } : x));
  } else if (panel.kind === "spells") {
    title = slots.max.length
      ? `Spells · slots ${slots.max
          .map((n, i) => (n ? `${slots.left[i]}/${n}` : ""))
          .filter(Boolean)
          .join("  ")}`
      : "Spells";
    choices = spells
      .filter((sp) => fighting || sp.effect?.kind === "heal")
      .map((sp) => spellChoice(sp));
  } else if (panel.kind === "spell") {
    const sp = panel.spell;
    title = `${sp.name} on whom?`;
    choices = isFriendly(sp)
      ? friends(
          (id) => void act({ type: "cast", spellId: sp.id, targetId: id }),
          (id) =>
            (sp.effect?.kind === "heal" ? whole(id) : null) ?? spellBlocked(s, heroId, id, sp),
        )
      : foes.map((m) => ({
          ...spellChoice(sp, m.id),
          key: m.id,
          label: m.name,
          face: portrait(foeModel(m.monsterId ?? m.name.toLowerCase()).model),
        }));
  } else if (panel.kind === "items") {
    title = "Your pack";
    choices = kit
      .filter((x) => !sheet?.attacks.some((a) => a.itemId === x.item))
      .sort((a, b) => Number(!healingItem(a.item)) - Number(!healingItem(b.item)))
      .map((x) => ({
        key: x.item,
        label: `${cap(x.item)}${x.qty > 1 ? ` ×${x.qty}` : ""}`,
        icon: healingItem(x.item) ? "flask" : "bag",
        run: () => takeItem(x.item),
      }));
  } else if (panel.kind === "item") {
    title = `${cap(panel.item)} for whom?`;
    choices = friends(
      (id) => void act({ type: "item", item: panel.item, targetId: id }),
      (id) => whole(id) ?? (id === heroId ? usedBonus : usedAction),
    );
  } else if (panel.kind === "help") {
    title = panel.hands ? "Lay on Hands" : "Help whom?";
    choices = friends(
      (id) => void act({ type: panel.hands ? "lay-on-hands" : "help", targetId: id }),
      (id) => (panel.hands ? whole(id) : null) ?? usedAction,
    ).filter((x) => panel.hands || x.key !== heroId);
  } else if (panel.kind === "more") {
    title = "More actions";
    const simple = (
      type: "dodge" | "dash" | "disengage" | "hide",
      icon: string,
      sub: string,
    ): Choice => ({
      key: type,
      label: cap(type),
      icon,
      sub,
      no: usedAction,
      run: () => void act({ type }),
    });
    choices = [
      simple("dodge", "shield", "harder to hit"),
      simple("dash", "wind", `${speed} ft more`),
      simple("disengage", "door", "walk away safely"),
      simple("hide", "hide", sheet ? `Stealth ${sign(sheet.skills.stealth.modifier)}` : ""),
      {
        key: "help",
        label: "Help",
        icon: "hand",
        sub: "a friend",
        no: usedAction,
        run: () => setPanel({ kind: "help" }),
      },
      {
        key: "stunt",
        label: "Something else",
        icon: "quill",
        sub: "tell the DM",
        run: () => setTyping(true),
      },
    ];
  }
  const takeItem = (item: string) => {
    setPage(null);
    if (healingItem(item)) setPanel({ kind: "item", item });
    else say(`I use my ${cap(item).toLowerCase()}.`);
  };

  // Class moves worth a button of their own
  const special: Choice | null =
    !sheet || !c
      ? null
      : sheet.class.id === "fighter" && canSecondWind(sheet, c)
        ? {
            key: "sw",
            label: "Second Wind",
            icon: "heart",
            sub: "bonus · heals",
            no: usedBonus,
            run: () => void act({ type: "second-wind" }),
          }
        : sheet.class.id === "fighter" &&
            sheet.level >= 2 &&
            budget?.action &&
            !c.featuresUsed?.includes("action-surge")
          ? {
              key: "as",
              label: "Action Surge",
              icon: "spark",
              sub: "one more action",
              run: () => void act({ type: "action-surge" }),
            }
          : sheet.class.id === "barbarian" && !s.combat?.stances?.[heroId]?.includes("raging")
            ? {
                key: "rage",
                label: "Rage",
                icon: "spark",
                sub: "bonus",
                no: usedBonus,
                run: () => void act({ type: "rage" }),
              }
            : sheet.class.id === "paladin" && !c.featuresUsed?.includes("lay-on-hands")
              ? {
                  key: "loh",
                  label: "Lay on Hands",
                  icon: "heart",
                  sub: "action · heals",
                  no: usedAction,
                  run: () => setPanel({ kind: "help", hands: true }),
                }
              : null;

  const tip = useMemo(
    () => (sheet && !rolling ? tacticalTip({ state: s, sheets, rules: ruleset }, heroId) : null),
    [s, sheets, sheet, ruleset, heroId, rolling],
  );
  const best = fighting
    ? // The one the tip talks about, so the words and the button agree
      (foes.find((m) => tip?.includes(m.name)) ?? nearestFoe(s, heroId))
    : undefined;
  const fightMain: Choice[] = [
    {
      key: "attack",
      label: "Attack",
      icon: "sword",
      sub: best ? best.name : "no foe",
      no: usedAction,
      tone: "lead",
      run: () => best && setPanel({ kind: "foe", id: best.id }),
    },
    ...(spells.length
      ? [
          {
            key: "cast",
            label: "Cast",
            icon: "spark",
            sub: slots.left.some(Boolean) ? "a spell" : "cantrips",
            run: () => setPanel({ kind: "spells" }),
          } as Choice,
        ]
      : []),
    ...(special ? [special] : []),
    ...(potion
      ? [
          {
            key: "potion",
            label: "Potion",
            icon: "flask",
            sub: `${potion.qty} left`,
            run: () => takeItem(potion.item),
          } as Choice,
        ]
      : []),
    {
      key: "more",
      label: "More",
      icon: "dots",
      sub: "dodge, dash…",
      run: () => setPanel({ kind: "more" }),
    },
  ];

  // Out of a fight: the DM's ideas first, then whoever and whatever else is here
  const said = suggestions.join(" ").toLowerCase();
  const seen = new Set(s.scene?.visited ?? []);
  const explore: Choice[] = [
    ...suggestions.map((x): Choice => ({ key: x, label: x, icon: wayIcon(x), run: () => say(x) })),
    ...[...(s.scene?.points ?? [])]
      .filter((p) => !said.includes(p.label.toLowerCase()))
      .sort((a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)))
      .map((p): Choice => ({
        key: p.id,
        label: p.kind === "way" && p.sub === "Go back" ? `Back to ${p.label}` : p.label,
        icon: p.kind === "person" ? "chat" : p.kind === "way" ? "compass" : "eye",
        run: () => void visit(p),
      })),
  ].slice(0, 4);
  if (!suggestions.length && explore.length < 6 && !said.includes("look around"))
    explore.unshift({
      key: "look",
      label: "Look around",
      icon: "eye",
      run: () => say("I look around."),
    });

  const spentUp = myTurn && Boolean(budget?.action);

  // Speak or type
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const voice = useSpeechInput(useCallback((t: string) => say(t, "voice"), [say]));
  useEffect(() => {
    if (voice.error) setToast(voice.error);
  }, [voice.error]);

  const pct = c ? Math.max(0, Math.min(1, c.hp.current / Math.max(1, c.hp.max))) : 1;
  const risk = step ? provokes(s, heroId, step.to) : [];
  const status = !connected
    ? "Reconnecting to the table…"
    : thinking
      ? "The Dungeon Master is thinking…"
      : fighting
        ? myTurn
          ? "Your turn"
          : `${turnId ? nameOf(turnId) : "Someone"}'s turn`
        : s.gathering
          ? "Before the story"
          : waiting.kind === "roll" && !myRolls.length
            ? `${waiting.heroIds.map(nameOf).join(" and ")} to roll`
            : (s.scene?.title ?? "The tale begins").replace(/^[A-Z]{1,2}\d{1,2}[a-z]?[.:]\s*/, "");

  const held = busy && !planning;
  const grid = (list: Choice[], cols: 2 | 3, last?: React.ReactNode) => (
    <div className={`ctl-grid cols-${cols}`}>
      {list.map((a) => (
        <button
          key={a.key}
          className={`ctl-act${a.tone && !a.no ? ` ${a.tone}` : ""}`}
          // Refusals still answer a tap, with the reason
          aria-disabled={Boolean(a.no) || held}
          onClick={() => (held ? undefined : a.no ? setToast(a.no) : a.run())}
        >
          {a.face ? (
            <img src={a.face} alt="" className="ctl-act-face" />
          ) : (
            <Icon name={a.icon ?? "spark"} size={20} />
          )}
          <span className="ctl-act-words">
            <span className="ctl-act-label">{a.label}</span>
            {(a.no || a.sub) && <span className="ctl-act-sub">{a.no || a.sub}</span>}
          </span>
        </button>
      ))}
      {last}
    </div>
  );

  // What the players settle among themselves comes before the DM's business
  const ask = partyAsk(s, mine);
  const prompts = {
    state: s,
    mine,
    heroes,
    nameOf,
    party: async (move: PartyMove) => {
      const no = await client.party(move);
      if (no) setToast(no);
    },
  };
  const odds = (p: CampaignState["pendingChecks"][string]) => {
    const own = sheets.find((x) => x.character.id === p.characterId);
    return own ? chanceOf(p, own) : null;
  };
  /** Who is helping with your roll, or who could. */
  const helpers = (rid: string) => {
    const p = s.pendingChecks[rid]!;
    if (p.helpedBy?.length)
      return <p className="ctl-tip good">{p.helpedBy.map(nameOf).join(" and ")} is helping you.</p>;
    const able = Object.keys(s.party).filter((id) => !cannotHelp(s, rid, id));
    const own = able.find((id) => mine.includes(id));
    if (own)
      return (
        <button
          className="ctl-back"
          onClick={() => void prompts.party({ type: "help", requestId: rid, characterId: own })}
        >
          <Icon name="hand" size={18} /> {nameOf(own)} helps
        </button>
      );
    return able.length ? (
      <p className="ctl-tip">Ask {able.map(nameOf).join(" or ")} to lend a hand first.</p>
    ) : null;
  };
  const { whisper, putAway } = useWhisper(s, mine);

  // The board runs behind everything; it needs to know what is covered
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [insets, setInsets] = useState({ top: 150, bottom: 260 });
  useEffect(() => {
    const read = () => {
      const top = topRef.current?.offsetHeight ?? 0;
      const bottom = bottomRef.current?.offsetHeight ?? 0;
      setInsets((v) => (v.top === top && v.bottom === bottom ? v : { top, bottom }));
    };
    const ro = new ResizeObserver(read);
    if (topRef.current) ro.observe(topRef.current);
    if (bottomRef.current) ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, []);
  const [beat, setBeat] = useState(false);
  const theme = useTheme(map, s.scene, s.name);
  const words = latest?.type === "narration" ? latest : null;
  const speaker =
    words && words.speaker !== "Narrator" && words.speaker !== "The Dungeon Master"
      ? words.speaker
      : null;

  return (
    <div
      className={`ctl${fighting ? " fighting" : ""}${down ? " dying" : ""}`}
      style={{ "--accent": theme.accent } as React.CSSProperties}
    >
      {map ? (
        <Diorama
          map={map}
          state={s}
          heroes={heroes}
          heroId={heroId}
          speed={speed}
          canWalk={!s.gathering && !down && !busy && (!fighting || myTurn)}
          target={foe?.id ?? null}
          path={step?.path ?? null}
          onTap={onTap}
          insets={insets}
          mood={s.gathering ? "camp" : words?.mood}
          sounds={meta.mode === "local"}
        />
      ) : (
        <div className="ctl-empty flavour">{curly(s.scene?.description ?? "")}</div>
      )}
      <div className="ctl-shade" aria-hidden="true" />
      <div className="ctl-top" ref={topRef}>
        <header className="ctl-hero">
          <button
            className="ctl-portrait"
            onClick={() =>
              mine.length > 1
                ? setPick(mine[(mine.indexOf(heroId) + 1) % mine.length]!)
                : setPage("hero")
            }
            aria-label={mine.length > 1 ? "Switch hero" : (c?.name ?? "Your hero")}
          >
            {h && <img src={portrait(heroModel(h.classId))} alt="" />}
            {mine.length > 1 && (
              <span className="ctl-swap">
                {mine.indexOf(heroId) + 1}/{mine.length}
              </span>
            )}
          </button>
          <div className="ctl-who">
            <div className="ctl-name-row">
              <span className="ctl-name display">{c?.name ?? h?.name ?? "Your hero"}</span>
              {c?.conditions.map((x) => (
                <span key={x} className="ctl-chip bad">
                  {cap(x)}
                </span>
              ))}
              {s.combat?.stances?.[heroId]
                ?.filter((x) => ["dodging", "hidden", "helped", "raging", "disengaged"].includes(x))
                .map((x) => (
                  <span key={x} className="ctl-chip good">
                    {x === "helped" ? "Advantage" : cap(x)}
                  </span>
                ))}
            </div>
            {c && (
              <div className="ctl-vitals">
                <div className="ctl-hp" aria-label={`${c.hp.current} of ${c.hp.max} hit points`}>
                  <motion.i
                    initial={false}
                    animate={{ width: `${pct * 100}%` }}
                    className={pct <= 0.35 ? "low" : ""}
                  />
                  <span>
                    {c.hp.current}/{c.hp.max}
                    {c.hp.temp ? ` +${c.hp.temp}` : ""}
                  </span>
                </div>
                <span className="ctl-ac" aria-label={`Armour class ${c.ac}`}>
                  <Icon name="shield" size={15} /> {c.ac}
                </span>
              </div>
            )}
          </div>
          <button className="ctl-menu-btn" onClick={() => setMenu(true)} aria-label="Menu">
            <Icon name="dots" size={24} />
          </button>
        </header>

        <div className={`ctl-banner ${myTurn || myRolls.length ? "mine" : ""}`} role="status">
          <span className="ctl-banner-text">{status}</span>
          {myTurn && !down ? (
            <span className="ctl-pips">
              <span className={budget?.action ? "off" : ""}>Action</span>
              <span className={budget?.bonus ? "off" : ""}>Bonus</span>
              <span className={feet > 0 ? "" : "off"}>{feet} ft</span>
            </span>
          ) : (
            <span className="ctl-banner-aside">
              {fighting ? (
                `Round ${s.combat!.round}`
              ) : s.danger ? (
                <DangerPips level={s.danger} />
              ) : null}
            </span>
          )}
        </div>

        <button className="ctl-dm" onClick={() => words && setReading(true)}>
          {speaker && (
            <img className="ctl-dm-face" src={portrait(folkModel(speaker).model)} alt="" />
          )}
          <span className="ctl-dm-words">
            {speaker && <span className="ctl-dm-who small-caps">{speaker}</span>}
            <span className="ctl-dm-text flavour">
              {curly(words?.text ?? s.premise ?? "The tale is about to begin.")}
            </span>
          </span>
        </button>
      </div>

      <main className="ctl-body">
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast}
              className="ctl-toast"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              onClick={() => setToast(null)}
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <div className="ctl-bottom" ref={bottomRef}>
        <section className="ctl-dock" aria-label="What you can do">
          {ask && ask.kind !== "help" && !(ask.kind === "leave" && panel.kind !== "main") ? (
            <PartyPrompts {...prompts} />
          ) : myRolls.length > 0 ? (
            myRolls.slice(0, 1).map(([rid, p]) => (
              <div key={rid} className="ctl-rolling">
                {p.stakes && <p className="ctl-tip">{p.stakes}.</p>}
                <motion.button
                  className="ctl-roll"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={sending}
                  onClick={() => void once(() => client.roll(rid))}
                >
                  <span className="ctl-roll-die" aria-hidden="true">
                    <Icon name="d20" size={34} />
                  </span>
                  <span className="ctl-roll-what">
                    <span className="display">
                      {p.kind === "roll" ? `Roll ${p.dice}` : `Roll ${p.label}`}
                    </span>
                    <span className="ctl-sub">
                      {nameOf(p.characterId)}
                      {p.dc ? ` needs ${p.dc} or more` : ""}
                      {odds(p) !== null ? ` · ${odds(p)}%` : ""}
                      {p.mode && p.mode !== "normal" ? ` · ${p.mode}` : ""}
                    </span>
                  </span>
                </motion.button>
                {helpers(rid)}
              </div>
            ))
          ) : ask?.kind === "help" ? (
            <PartyPrompts {...prompts} />
          ) : step ? (
            <>
              {risk.length > 0 && (
                <p className="ctl-tip warn">
                  {risk.map(nameOf).join(" and ")} will get a free swing at you.
                </p>
              )}
              <div className="ctl-pair">
                <button className="ctl-back" onClick={() => setStep(null)}>
                  Cancel
                </button>
                <button className="ctl-go" onClick={() => void walk(step.to)}>
                  <Icon name="boot" size={22} /> Walk here · {step.feet} ft
                </button>
              </div>
            </>
          ) : panel.kind !== "main" && (panel.kind !== "foe" || foe) ? (
            <>
              <div className="ctl-dock-head">
                <button className="ctl-back" onClick={() => setPanel(MAIN)}>
                  <Icon name="back" size={18} /> Back
                </button>
                <span className="ctl-dock-title display">{title}</span>
                {foe && (
                  <span className="ctl-sub">
                    {foe.hp.current}/{foe.hp.max} HP · AC {foe.ac}
                  </span>
                )}
                {foe && foes.length > 1 && (
                  <button
                    className="ctl-back"
                    onClick={() =>
                      setPanel({
                        kind: "foe",
                        id: foes[(foes.findIndex((x) => x.id === foe.id) + 1) % foes.length]!.id,
                      })
                    }
                  >
                    Next
                  </button>
                )}
              </div>
              {foe && down ? (
                <p className="ctl-tip">You can't strike while you are down.</p>
              ) : (
                <div className="ctl-dock-list">
                  {choices.length ? (
                    grid(choices, 2)
                  ) : (
                    <p className="ctl-tip">Nothing here to use.</p>
                  )}
                </div>
              )}
            </>
          ) : fighting ? (
            myTurn && !down ? (
              <>
                {plan && !budget?.action && (
                  <div className="ctl-pair">
                    <button
                      className="ctl-back ctl-plan-drop"
                      onClick={() => setPlan(null)}
                      aria-label="Drop the plan"
                    >
                      {planGone ? "They have fallen" : "Change"}
                    </button>
                    {!planGone && (
                      <button
                        className="ctl-go"
                        disabled={busy}
                        onClick={() => void act(plan.action)}
                      >
                        <Icon name="sword" size={20} /> As planned: {plan.label}
                      </button>
                    )}
                  </div>
                )}
                {tip && !plan && <p className="ctl-tip">{tip}</p>}
                {grid(
                  fightMain,
                  3,
                  <button
                    className={`ctl-end${spentUp ? " glow" : ""}`}
                    style={{ gridColumn: `span ${3 - (fightMain.length % 3)}` }}
                    disabled={busy}
                    onClick={() => void act({ type: "end-turn" })}
                  >
                    End turn
                  </button>,
                )}
              </>
            ) : (
              <div className="ctl-wait">
                <p className="ctl-tip">
                  {down
                    ? c?.hp.stable
                      ? "You are out cold but stable. Healing gets you up."
                      : "You are down. Friends can use Help, a potion or a spell to get you up."
                    : plan && !planGone
                      ? `Your plan: ${plan.label}. It is ready when your turn comes.`
                      : planGone
                        ? "Your target has fallen. Plan again."
                        : `${turnId ? nameOf(turnId) : "Someone"} is up. Plan your turn while you wait.`}
                </p>
                {planning && grid(fightMain, 3)}
                <Order s={s} heroes={heroes} />
              </div>
            )
          ) : (
            <>
              {grid(explore, 2)}
              <div className="ctl-pair">
                <button className="ctl-back" disabled={busy} onClick={() => say("What can we do?")}>
                  <Icon name="help" size={18} /> Ask the DM
                </button>
                {c && c.hp.current < c.hp.max && potion && (
                  <button
                    className="ctl-back"
                    disabled={busy}
                    onClick={() => takeItem(potion.item)}
                  >
                    <Icon name="flask" size={18} /> Potion
                  </button>
                )}
                {c && c.hp.current < c.hp.max && spells.some((x) => x.effect?.kind === "heal") && (
                  <button
                    className="ctl-back"
                    disabled={busy}
                    onClick={() => setPanel({ kind: "spells" })}
                  >
                    <Icon name="spark" size={18} /> Heal
                  </button>
                )}
                <button
                  className="ctl-back"
                  disabled={busy}
                  onClick={() => say("We take a short rest.")}
                >
                  <Icon name="heart" size={18} /> Rest
                </button>
              </div>
            </>
          )}
        </section>

        <nav className="ctl-tabs" aria-label="Controller">
          <button className={!page ? "on" : ""} onClick={() => setPage(null)} aria-current={!page}>
            <Icon name="map" size={22} />
            <span>Play</span>
          </button>
          <button
            className={page === "hero" ? "on" : ""}
            onClick={() => setPage("hero")}
            aria-current={page === "hero"}
          >
            <Icon name="scroll" size={22} />
            <span>Hero</span>
          </button>
          <button
            className={`ctl-mic${voice.listening ? " on" : ""}`}
            onClick={
              voice.supported ? (voice.listening ? voice.stop : voice.start) : () => setTyping(true)
            }
            aria-label={voice.listening ? "Stop listening" : "Speak to the Dungeon Master"}
          >
            <Icon name="mic" size={26} />
          </button>
          <button
            className={page === "story" ? "on" : ""}
            onClick={() => setPage("story")}
            aria-current={page === "story"}
          >
            <Icon name="book" size={22} />
            <span>Story</span>
          </button>
          <button onClick={() => setTyping(true)}>
            <Icon name="quill" size={22} />
            <span>Type</span>
          </button>
        </nav>
      </div>

      <Moments state={s} quiet={Boolean(page || typing || menu)} onBusy={setBeat} />

      <AnimatePresence>
        {reading && words && !beat && (
          <motion.div
            className="ctl-reading"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReading(false)}
          >
            <motion.div
              className="ctl-scroll"
              initial={{ scaleY: 0.2, opacity: 0 }}
              animate={{ scaleY: 1, opacity: 1 }}
              exit={{ scaleY: 0.4, opacity: 0 }}
              transition={{ duration: 0.34 / pace(), ease: [0.2, 0.9, 0.3, 1] }}
            >
              <div className="ctl-scroll-in">
                {speaker && <span className="ctl-dm-who small-caps">{speaker}</span>}
                <p className="flavour">{curly(words.text)}</p>
              </div>
              <button className="ctl-dm-go">Continue</button>
            </motion.div>
          </motion.div>
        )}
        {whisper && !reading && !beat && !page && !typing && (
          <WhisperCard
            key={whisper.id}
            to={nameOf(whisper.characterId)}
            text={whisper.text}
            onKeep={() => putAway(whisper.id)}
            onShare={() => {
              putAway(whisper.id);
              void once(() =>
                client.say(
                  whisper.characterId,
                  `I tell the others: ${whisper.secret ?? whisper.text}`,
                  "text",
                  `share:${whisper.id}`,
                ),
              );
            }}
          />
        )}
        {voice.listening && (
          <motion.div
            className="ctl-hearing"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
          >
            {voice.interim || `Say what ${c?.name ?? "your hero"} does…`}
          </motion.div>
        )}
        {page && (
          <motion.div
            key={page}
            className="ctl-page"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={{ duration: 0.18 }}
          >
            <div className="ctl-dock-head">
              <button className="ctl-back" onClick={() => setPage(null)}>
                <Icon name="back" size={18} /> Back to play
              </button>
              <span className="ctl-dock-title display">
                {page === "hero" ? (c?.name ?? "Your hero") : "The story so far"}
              </span>
            </div>
            <div className="ctl-page-scroll">
              {page === "hero" ? (
                <>
                  {sheet && <SheetTab sheet={sheet} say={say} busy={busy || fighting} />}
                  {h && (
                    <KitTab
                      hero={h}
                      sheet={sheet}
                      c={c}
                      use={takeItem}
                      busy={busy || (fighting && !myTurn)}
                    />
                  )}
                </>
              ) : (
                <div className="ctl-story">
                  {events
                    .slice(-80)
                    .filter((e) => e.type !== "whisper" || mine.includes(e.characterId))
                    .map((e) => (
                      <StoryLine key={e.id} e={e} fresh={false} nameOf={nameOf} />
                    ))}
                  <StoryEnd n={events.length} />
                </div>
              )}
            </div>
          </motion.div>
        )}
        {typing && (
          <motion.div
            className="ctl-type"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setTyping(false)}
          >
            {/* At the top of the screen, where the keyboard can't cover it */}
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                say(text);
                setText("");
                setTyping(false);
              }}
            >
              <div className="ctl-sub">
                {fighting
                  ? "Try anything: “I swing from the beam” or “I attack Goblin 2”."
                  : "Say what you do, talk to someone, or ask the DM a question."}
              </div>
              <input
                autoFocus
                className="ctl-input hand-input"
                placeholder={`What does ${c?.name ?? "your hero"} do?`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Your action"
                enterKeyHint="send"
              />
              <div className="ctl-pair">
                <button type="button" className="ctl-back" onClick={() => setTyping(false)}>
                  Cancel
                </button>
                <button type="submit" className="ctl-go" disabled={!text.trim() || thinking}>
                  <Icon name="send" size={20} /> Send
                </button>
              </div>
            </form>
          </motion.div>
        )}
        {menu && (
          <motion.div
            className="ctl-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMenu(false)}
          >
            <motion.div
              className="ctl-menu"
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="display gilt">{meta.name}</div>
              {meta.code && <div className="ctl-sub">Room code {meta.code}</div>}
              <button className="btn" onClick={() => setController(meta.id, false)}>
                Show the full table
              </button>
              {h && (
                <a className="btn" href={href({ name: "sheet", id: h.id })}>
                  Open {h.name}'s full sheet
                </a>
              )}
              <SpeedPicker />
              <ReminderToggle meta={meta} />
              <a className="btn ghost" href={href({ name: "tables" })}>
                Leave the table
              </a>
              <button className="btn ghost" onClick={() => setMenu(false)}>
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);

/** Who acts when, as a row of faces. */
function Order({ s, heroes }: { s: CampaignState; heroes: Character[] }) {
  if (!s.combat) return null;
  const { order, turn } = s.combat;
  return (
    <div className="ctl-order" aria-label="Turn order">
      {order.map((o, i) => {
        const w = s.party[o.id] ?? s.monsters[o.id];
        if (!w) return null;
        const model =
          w.kind === "pc"
            ? heroModel(heroes.find((x) => x.id === o.id)?.classId ?? "")
            : foeModel(w.monsterId ?? w.name.toLowerCase()).model;
        return (
          <img
            key={o.id}
            src={portrait(model)}
            alt={w.name}
            className={`${w.kind === "pc" ? "hero" : "foe"}${i === turn ? " now" : ""}${w.hp.current <= 0 ? " down" : ""}`}
          />
        );
      })}
    </div>
  );
}

function StoryEnd({ n }: { n: number }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [n]);
  return <div ref={end} />;
}

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

function SheetTab({
  sheet,
  say,
  busy,
}: {
  sheet: CharacterSheet;
  say: (t: string) => void;
  busy: boolean;
}) {
  const skills = Object.entries(sheet.skills)
    .filter(([, v]) => v.proficient)
    .slice(0, 8);
  return (
    <div className="ctl-sheet">
      <div className="ctl-abilities">
        {ABILITIES.map((a) => (
          <div key={a} className="ctl-ability">
            <span className="small-caps">{a}</span>
            <strong className="display">{sign(sheet.modifiers[a])}</strong>
            <span className="ctl-sub">{sheet.scores[a]}</span>
          </div>
        ))}
      </div>
      <div className="ctl-row3">
        <div>
          <span className="small-caps">Prof.</span>
          <strong>{sign(sheet.proficiencyBonus)}</strong>
        </div>
        <div>
          <span className="small-caps">Init.</span>
          <strong>{sign(sheet.initiative)}</strong>
        </div>
        <div>
          <span className="small-caps">Passive</span>
          <strong>{sheet.passivePerception}</strong>
        </div>
      </div>
      {sheet.spellcasting && (
        <div className="ctl-spell small-caps">
          Spell save DC {sheet.spellcasting.saveDc} · spell attack{" "}
          {sign(sheet.spellcasting.attackBonus)}
        </div>
      )}
      <div className="ctl-skills">
        {skills.map(([k, v]) => (
          <button
            key={k}
            className="ctl-skill"
            disabled={busy}
            onClick={() => say(`I try ${cap(k)}.`)}
          >
            <span>{cap(k)}</span>
            <strong>{sign(v.modifier)}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

function KitTab({
  hero,
  sheet,
  c,
  use,
  busy,
}: {
  hero: Character;
  sheet: CharacterSheet | null;
  c: CampaignState["party"][string] | undefined;
  use: (item: string) => void;
  busy: boolean;
}) {
  const items = sheet ? itemsLeft(sheet, c) : [];
  return (
    <div className="ctl-kit">
      {sheet && sheet.attacks.length > 0 && (
        <div className="ctl-attacks">
          {sheet.attacks.map((a) => (
            <div key={a.itemId} className="ctl-attack">
              <Icon name="sword" size={18} />
              <span className="display">{a.name}</span>
              <span className="ctl-sub">
                {sign(a.attackBonus)} · {a.damage} {a.damageType}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="ctl-items">
        {items.map((it, i) => (
          <button
            key={`${it.item}-${i}`}
            className="ctl-item"
            disabled={busy}
            onClick={() => use(it.item)}
          >
            <span>{cap(it.item)}</span>
            {it.qty > 1 && <span className="ctl-sub">×{it.qty}</span>}
          </button>
        ))}
      </div>
      <div className="ctl-gold small-caps">
        {c?.gold ?? hero.gold ?? 0} gold · {c?.xp ?? 0} XP
      </div>
    </div>
  );
}
