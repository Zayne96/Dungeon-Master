/**
 * What the players settle among themselves, wherever they play: who is ready,
 * whether to move on, who steps in front of a blow, who helps with a roll.
 * One question at a time, the most pressing first.
 */
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { CampaignState, Character, ReactionKind } from "@dnd/rules-engine";
import { LEAVE_WAIT, cannotHelp, voters, type PartyMove } from "@dnd/dm";
import { REACT_WAIT } from "../state/tables";
import { curly } from "../state/quotes";
import { Icon } from "./Icon";
import { heroModel } from "./board3d/logic";

const face = (model: string) => new URL(`./portraits/${model}.png`, document.baseURI).href;
const and = (xs: string[]) =>
  xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? "");

export type PartyAsk =
  | { kind: "gather" }
  | { kind: "react"; requestId: string; options: { characterId: string; kind: ReactionKind }[] }
  | { kind: "leave"; mine: boolean }
  | { kind: "help"; requestId: string; helper: string };

/** The question this player should answer now, if any. */
export function partyAsk(s: CampaignState, mine: string[]): PartyAsk | null {
  if (s.gathering) return { kind: "gather" };
  if (s.reaction) {
    const options = s.reaction.options.filter((o) => mine.includes(o.characterId));
    return options.length ? { kind: "react", requestId: s.reaction.requestId, options } : null;
  }
  if (s.combat) return null;
  for (const [requestId, p] of Object.entries(s.pendingChecks)) {
    // Your own rolls come with their own button, which offers the help
    if (mine.includes(p.characterId)) continue;
    const helper = mine.find((id) => !cannotHelp(s, requestId, id));
    if (helper) return { kind: "help", requestId, helper };
  }
  if (s.departure && !Object.keys(s.pendingChecks).length) {
    const asked = mine.some((id) => s.party[id] && !s.party[id]!.hp.dead);
    const left = mine.some((id) => voters(s).includes(id) && !s.departure!.agreed.includes(id));
    return asked ? { kind: "leave", mine: left } : null;
  }
  return null;
}

/** Where the party would go, in the words of whoever asked. */
export const whereTo = (s: CampaignState): string => {
  const d = s.departure;
  if (!d) return "";
  const point = s.scene?.points?.find((p) => p.id === d.pointId);
  if (point) return `head for ${point.label}`;
  const m = /head (?:on|back) to (.+?)[.!]?$/i.exec(d.text);
  if (m) return `head for ${m[1]}`;
  return /tale to its end/i.test(d.text) ? "bring the tale to its end" : "move on";
};

const REACTION: Record<ReactionKind, { label: string; icon: string }> = {
  shield: { label: "Raise a Shield", icon: "shield" },
  "uncanny-dodge": { label: "Roll with it", icon: "wind" },
  guard: { label: "Take it for them", icon: "shield" },
};

/** The heroes round the fire, and which of them are ready. */
export function Seats({ s, heroes }: { s: CampaignState; heroes: Character[] }) {
  return (
    <div className="seats">
      {Object.values(s.party).map((p) => {
        const ready = s.ready?.includes(p.id);
        return (
          <motion.div
            key={p.id}
            className={`seat${ready ? " ready" : ""}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <img src={face(heroModel(heroes.find((h) => h.id === p.id)?.classId ?? ""))} alt="" />
            <span className="display">{p.name}</span>
            <span className="small-caps">{ready ? "Ready" : "Getting ready"}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

export function PartyPrompts({
  state: s,
  mine,
  heroes,
  nameOf,
  party,
}: {
  state: CampaignState;
  /** Heroes this player runs. */
  mine: string[];
  heroes: Character[];
  nameOf: (id: string) => string;
  party: (move: PartyMove) => Promise<unknown>;
}) {
  const ask = partyAsk(s, mine);
  const [sending, setSending] = useState(false);
  const send = async (move: PartyMove) => {
    if (sending) return;
    setSending(true);
    try {
      await party(move);
    } finally {
      setSending(false);
    }
  };
  // The others get a moment to answer before anyone may leave without them
  const asked = s.departure?.at;
  const [waited, setWaited] = useState<string | null>(null);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => setWaited(asked), LEAVE_WAIT + 800);
    return () => clearTimeout(t);
  }, [asked]);
  if (!ask) return null;

  if (ask.kind === "gather") {
    const seated = mine.filter((id) => s.party[id]);
    const others = Object.keys(s.party).filter((id) => !seated.includes(id));
    const ready = seated.length > 0 && seated.every((id) => s.ready?.includes(id));
    const late = others.filter((id) => !s.ready?.includes(id));
    return (
      <section className="ask ask-gather" aria-label="Before the story">
        <Seats s={s} heroes={heroes} />
        <p className="ask-text">
          {!Object.keys(s.party).length
            ? "Nobody has taken a seat yet."
            : ready && late.length
              ? `Waiting for ${and(late.map(nameOf))}.`
              : others.length
                ? "The story opens when everyone is ready."
                : "Friends still coming? They join with the code. The story opens when you say so."}
        </p>
        {seated.length > 0 && (
          <div className="ask-row">
            {ready && late.length ? (
              <>
                <button
                  className="ask-no"
                  disabled={sending}
                  onClick={() => void send({ type: "ready", characterIds: seated, on: false })}
                >
                  Not yet
                </button>
                <button
                  className="ask-no"
                  disabled={sending}
                  onClick={() => void send({ type: "begin" })}
                >
                  Begin without them
                </button>
              </>
            ) : (
              <button
                className="ask-yes"
                disabled={sending}
                onClick={() => void send({ type: "ready", characterIds: seated, on: true })}
              >
                {others.length ? "I'm ready" : "Begin the story"}
              </button>
            )}
          </div>
        )}
      </section>
    );
  }

  if (ask.kind === "react") {
    const held = s.reaction!;
    return (
      <section className="ask ask-react" role="alert" key={ask.requestId}>
        <div className="ask-title display">
          {mine.includes(held.targetId)
            ? `${nameOf(held.foeId)} is about to hit ${ask.options.length && mine.length > 1 ? nameOf(held.targetId) : "you"} for ${held.amount}`
            : `${nameOf(held.foeId)} is about to hit ${nameOf(held.targetId)} for ${held.amount}`}
        </div>
        <motion.i
          className="ask-fuse"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: REACT_WAIT / 1000, ease: "linear" }}
        />
        <div className="ask-row">
          {ask.options.map((o) => (
            <button
              key={`${o.characterId}${o.kind}`}
              className="ask-yes"
              disabled={sending}
              onClick={() =>
                void send({
                  type: "react",
                  requestId: ask.requestId,
                  characterId: o.characterId,
                  kind: o.kind,
                })
              }
            >
              <Icon name={REACTION[o.kind].icon} size={20} />
              <span>
                {REACTION[o.kind].label}
                <small>
                  {o.kind === "shield"
                    ? "it misses · uses a spell slot"
                    : o.kind === "guard"
                      ? `${mine.length > 1 ? `${nameOf(o.characterId)} takes` : "you take"} ${held.amount}`
                      : "half the damage"}
                </small>
              </span>
            </button>
          ))}
          <button
            className="ask-no"
            disabled={sending}
            onClick={() =>
              void (async () => {
                for (const id of new Set(ask.options.map((o) => o.characterId)))
                  await send({
                    type: "react",
                    requestId: ask.requestId,
                    characterId: id,
                    kind: null,
                  });
              })()
            }
          >
            Let it land
          </button>
        </div>
      </section>
    );
  }

  if (ask.kind === "help") {
    const p = s.pendingChecks[ask.requestId]!;
    return (
      <section className="ask ask-help">
        <p className="ask-text">
          {nameOf(p.characterId)} is about to roll {p.label}
          {p.dc ? ` and needs ${p.dc}` : ""}.{p.stakes ? ` ${p.stakes}.` : ""}
        </p>
        <button
          className="ask-yes"
          disabled={sending}
          onClick={() =>
            void send({ type: "help", requestId: ask.requestId, characterId: ask.helper })
          }
        >
          <Icon name="hand" size={20} />
          <span>
            Lend a hand
            <small>they roll twice and keep the best</small>
          </span>
        </button>
      </section>
    );
  }

  const d = s.departure!;
  const late = voters(s).filter((id) => !d.agreed.includes(id));
  const yours = mine.filter((id) => voters(s).includes(id));
  return (
    <section className="ask ask-leave">
      <p className="ask-text">
        {ask.mine
          ? `${nameOf(d.by)} wants to ${whereTo(s)}. Are you done here?`
          : `You want to ${whereTo(s)}. Waiting for ${and(late.map(nameOf))}.`}
      </p>
      <div className="ask-row">
        <button
          className="ask-no"
          disabled={sending}
          onClick={() => void send({ type: "stay", characterId: yours[0]! })}
        >
          {ask.mine ? "Not yet" : "Stay after all"}
        </button>
        {ask.mine ? (
          <button
            className="ask-yes"
            disabled={sending}
            onClick={() => void send({ type: "agree", characterIds: yours })}
          >
            Let's go
          </button>
        ) : (
          <button
            className="ask-yes"
            disabled={sending || waited !== d.at}
            onClick={() => void send({ type: "go" })}
          >
            Go without waiting
          </button>
        )}
      </div>
    </section>
  );
}

/** How much trouble the party has stirred up. */
export function DangerPips({ level }: { level: number }) {
  return (
    <span className="danger-pips" title="The more noise you make, the harder the next fight">
      Danger
      {[1, 2, 3].map((n) => (
        <i key={n} className={n <= level ? "on" : ""} />
      ))}
    </span>
  );
}

/* ---------- Whispers ---------- */

const SEEN = "dd.whispers.seen";
const seenList = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/** The newest thing the DM told one of these heroes in private, until it is put away. */
export function useWhisper(s: CampaignState, mine: string[]) {
  const [seen, setSeen] = useState(seenList);
  const next = Object.entries(s.whispers ?? {}).find(
    ([id, w]) => mine.includes(w.characterId) && !w.shared && !seen.includes(id),
  );
  const putAway = (id: string) => {
    const list = [...seenList(), id].slice(-200);
    try {
      localStorage.setItem(SEEN, JSON.stringify(list));
    } catch {
      /* private mode: remembered until the page closes */
    }
    setSeen(list);
  };
  return { whisper: next ? { id: next[0], ...next[1] } : null, putAway };
}

export function WhisperCard({
  text,
  to,
  onShare,
  onKeep,
}: {
  text: string;
  to: string;
  onShare: () => void;
  onKeep: () => void;
}) {
  return (
    <motion.div
      className="whisper"
      role="dialog"
      aria-label={`A whisper for ${to}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.div
        className="whisper-note"
        initial={{ y: 40, rotate: -4 }}
        animate={{ y: 0, rotate: -1.2 }}
        exit={{ y: 60, rotate: 3 }}
      >
        <span className="small-caps">For {to}'s eyes only</span>
        <p>{curly(text)}</p>
        <div className="ask-row">
          <button className="whisper-keep" onClick={onKeep}>
            Keep it to myself
          </button>
          <button className="whisper-share" onClick={onShare}>
            Tell the others
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
