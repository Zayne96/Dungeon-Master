import { useEffect, useRef, useState, type ReactNode } from "react";
import { chapel as book } from "@dnd/content";
import {
  deriveSheet,
  formatModifier,
  SKILL_NAMES,
  SKILLS,
  rollDie,
  type Skill,
} from "@dnd/rules-engine";
import { cue } from "./sound";
import { chapelSeat as seat, characterStore, settingsStore, useRuleset } from "../state/stores";
import { createPersistedStore } from "../state/persist";
import { Token } from "../components/Sigil";
import { Die } from "../components/Die";
import { defaultToken } from "../screens/creator-logic";
import { Icon } from "./Icon";
import { act, answer, start, view, type Game, type Ruling } from "./game";
import { consult } from "./host";
import vault from "./vault.webp";
import art from "./chapel.webp";
import "./chapel.css";

const saveKey = "dd.chapel.solo.v1";
const games = createPersistedStore<Record<string, Game>>(saveKey, {});
const effects = createPersistedStore("dd.chapel.audio", true);
const markers = [
  { place: "chapel", target: "widow", label: "Chapel door", x: 43, y: 50, icon: "door" },
  { place: "tower", target: "tower", label: "Belfry", x: 78, y: 25, icon: "bell" },
  { place: "water", target: "landing", label: "Landing", x: 74, y: 70, icon: "water" },
] as const;
type Panel =
  "Journal" | "Adventurer" | "Satchel" | "Dice" | "Table settings" | "Human DM" | "Restart chapter";
function PanelWindow({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="folio"
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div>
        <button className="shut" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}
type Mic = {
  start: () => void;
  abort: () => void;
  onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void;
  onerror: () => void;
  onend: () => void;
};
const speech = window as Window & {
  SpeechRecognition?: new () => Mic;
  webkitSpeechRecognition?: new () => Mic;
};
const Recognition = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
export function Chapel() {
  const heroes = characterStore.use();
  const selected = seat.use();
  const { ruleset } = useRuleset();
  const options = [book.guest, ...heroes].flatMap((c) => {
    try {
      return [deriveSheet(c, ruleset)];
    } catch {
      return [];
    }
  });
  const sheet = options.find((o) => o.character.id === selected) ?? options[0]!;
  const hero = sheet.character;
  const saves = games.use();
  const game = saves[hero.id] ?? start(sheet);
  const { state, choices, items, room, here } = view(game);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [draft, write] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, warn] = useState("");
  const [mode, setMode] = useState<"human" | "model">(
    document.querySelector('meta[name="local-dm"]') ? "model" : "human",
  );
  const [speaking, talk] = useState(false);
  const [listening, listen] = useState(false);
  const [loose, throwDie] = useState<{ sides: number; value: number; id: number }>();
  const [saveError, setSaveError] = useState(false);
  const mic = useRef<Mic | null>(null);
  const request = useRef<AbortController | null>(null);
  const column = useRef<HTMLElement>(null);
  const last = state.story.filter((s) => s.kind === "narration").at(-1)!;
  const roll = game.events
    .slice()
    .reverse()
    .find((e) => e.type === "roll" || e.type === "player.said");
  const result = roll?.type === "roll" && roll.result.kind === "d20" ? roll.result : null;
  const pending = game.pending;
  const locked = !!pending || busy || !!room.finale;
  const settings = settingsStore.use();
  const audio = effects.use();
  useEffect(
    () => () => {
      request.current?.abort();
      mic.current?.abort();
      window.speechSynthesis?.cancel();
    },
    [],
  );
  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
    mic.current?.abort();
    mic.current = null;
    listen(false);
    window.speechSynthesis?.cancel();
    talk(false);
  }
  function clear() {
    stop();
    warn("");
    write("");
    setPanel(null);
    column.current?.scrollTo(0, 0);
  }
  function commit(next: Game) {
    if (next === game) return;
    if ((games.get()[hero.id]?.events.length ?? 0) !== (saves[hero.id]?.events.length ?? 0)) return;
    if (audio) {
      const location = view(next).here;
      if (pending) cue("dice");
      else if (location !== here)
        cue(["tower", "vault", "ring", "ferry"].includes(location) ? "bell" : "paper");
    }
    games.set({ ...games.get(), [hero.id]: next });
    try {
      setSaveError(
        JSON.parse(localStorage.getItem(saveKey) || "{}")[hero.id]?.events?.at(-1)?.id !==
          next.events.at(-1)?.id,
      );
    } catch {
      setSaveError(true);
    }
    clear();
    if (window.innerWidth <= 900) column.current?.scrollIntoView({ block: "start" });
  }
  function speak() {
    if (speaking) {
      stop();
      return;
    }
    if (!window.speechSynthesis) {
      warn("Narration is unavailable on this device.");
      return;
    }
    const u = new SpeechSynthesisUtterance(last.text);
    u.rate = 0.9;
    u.pitch = 0.9;
    u.lang = "en-GB";
    u.onend = () => talk(false);
    u.onerror = (e) => {
      talk(false);
      if (e.error !== "canceled" && e.error !== "interrupted")
        warn("No voice available. Try a browser with speech synthesis.");
    };
    talk(true);
    window.speechSynthesis.speak(u);
  }
  function dictate() {
    if (listening) {
      mic.current?.abort();
      mic.current = null;
      listen(false);
      return;
    }
    if (!Recognition) return;
    const m = (mic.current = new Recognition());
    m.onresult = (e) =>
      mic.current === m && write((draft + " " + e.results[0][0].transcript).trim().slice(0, 600));
    m.onend = () => listen(false);
    m.onerror = () => {
      if (mic.current === m) warn("Microphone unavailable. You can type your action.");
    };
    warn("");
    listen(true);
    try {
      m.start();
    } catch {
      listen(false);
      warn("Dictation could not start. Type your action instead.");
    }
  }
  async function submit() {
    const input = draft.trim();
    if (!input || locked) return;
    if (mode === "human") {
      setPanel("Human DM");
      return;
    }
    const ctl = (request.current = new AbortController());
    setBusy(true);
    warn("");
    const timer = setTimeout(() => ctl.abort(), 46000);
    try {
      const reply = await consult(game, sheet, input, ctl.signal);
      if (!ctl.signal.aborted) commit(act(game, sheet, { input, reply }));
    } catch {
      if (request.current === ctl)
        warn(
          "Local DM unavailable or invalid reply. Your action is still here. Retry or pass it to a human DM.",
        );
    } finally {
      clearTimeout(timer);
      if (request.current === ctl) {
        setBusy(false);
        request.current = null;
      }
    }
  }
  function exportJournal() {
    const prose = state.story.map((s) => s.speaker + " · " + s.text).join("\n\n");
    const data = [book.name, hero.name, room.title, ...state.journal, prose].join("\n\n");
    const a = document.createElement("a");
    a.download = "Chapel-Journal.txt";
    a.href = URL.createObjectURL(new Blob([data], { type: "text/plain;charset=utf-8" }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const close = () => setPanel(null);
  const heroIcon = <Token style={hero.token ?? defaultToken(hero.classId)} size={59} />;
  const hp = hero.hp?.current ?? sheet.maxHp;
  return (
    <div className="chapel-game">
      <header className="campaign-bar">
        <div className="campaign-title">
          <Icon name="die" size={35} />
          <h1>{book.name}</h1>
        </div>
        <nav aria-label="Campaign">
          <button onClick={() => setPanel("Journal")} aria-label="Journal">
            <Icon name="book" />
            <span>Journal</span>
          </button>
          <a href="#/" aria-label="Heroes">
            <Icon name="person" />
            <span>Heroes</span>
          </a>
          <a href="#/library" aria-label="Library">
            <Icon name="scroll" />
            <span>Library</span>
          </a>
          <button onClick={() => setPanel("Table settings")} aria-label="Table settings">
            <Icon name="settings" />
          </button>
        </nav>
      </header>
      <main className="chapter-play">
        <section className="lake" aria-label="Chapel island">
          <div className="plate" data-place={room.place}>
            {room.place === "vault" ? (
              <img
                src={vault}
                alt="The bell in the flooded undercroft, with families sheltering on the last dry ledge."
              />
            ) : (
              <img
                src={art}
                alt="A traveller on the causeway overlooking a lantern-lit chapel, its bell tower and a flooded arch by the landing."
              />
            )}
            {markers.map((m) => {
              const which = choices.findIndex(
                (c) =>
                  c.to === m.target ||
                  (m.place === "chapel" && c.to === "welcome") ||
                  (m.place === "water" && c.to === "unlocked"),
              );
              if (which < 0 || locked) return null;
              return (
                <button
                  className="location"
                  key={m.place}
                  style={{ left: m.x + "%", top: m.y + "%" }}
                  onClick={() => commit(act(game, sheet, which))}
                  aria-label={"Travel to " + m.label}
                >
                  <i>
                    <Icon name={m.icon} />
                  </i>
                  <span>{m.label}</span>
                </button>
              );
            })}
            <div className="dust" aria-hidden="true">
              {Array.from({ length: 22 }, (_, i) => (
                <i
                  key={i}
                  style={{
                    left: ((i * 37) % 97) + "%",
                    top: 30 + ((i * 47) % 65) + "%",
                    animationDelay: -i * 0.84 + "s",
                  }}
                />
              ))}
            </div>
          </div>
          <div className="party">
            <button className="adventurer" onClick={() => setPanel("Adventurer")}>
              {heroIcon}
              <span>
                <strong>{hero.name}</strong>
                <small>
                  Level {hero.level} {sheet.class.name}
                </small>
                <i>
                  <b style={{ width: (100 * hp) / sheet.maxHp + "%" }} />
                </i>
              </span>
              <small>
                {hp}/{sheet.maxHp} HP
              </small>
            </button>
            <div>
              <button aria-label="Satchel" title="Satchel" onClick={() => setPanel("Satchel")}>
                <Icon name="bag" size={24} />
              </button>
              <button aria-label="Dice" title="Dice" onClick={() => setPanel("Dice")}>
                <Icon name="die" size={26} />
              </button>
            </div>
          </div>
        </section>
        <section className="leaf" ref={column} aria-label="Adventure">
          <div className="scene" key={hero.id + ":" + game.events.length}>
            <div className="chapter-line">
              <span />
              {room.finale ? "Epilogue" : "Chapter I"}
              <span />
            </div>
            <h2>{room.title}</h2>
            <div className="filigree">
              <span />✧<span />
            </div>
            <div className="narrator">
              <span>Dungeon Master</span>
              <button
                onClick={speak}
                title="Read aloud"
                aria-label={speaking ? "Stop narration" : "Read aloud"}
              >
                <Icon name={speaking ? "mute" : "sound"} size={19} />
              </button>
            </div>
            {result && (
              <div className="outcome">
                <Die sides={20} value={result.roll.natural} size={48} rollKey={roll?.id} />
                <span>
                  {roll?.type === "roll" && roll.label} · {result.success ? "Success" : "Failure"}
                  <small>
                    {result.roll.natural} {formatModifier(result.roll.modifier)} ={" "}
                    {result.roll.total} against DC {result.dc}
                  </small>
                </span>
              </div>
            )}
            <div aria-live="polite" className="prose">
              {last.text.split("\n\n").map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </div>
          {saveError && <p role="alert">Storage unavailable. This session is in memory only.</p>}
          {problem && (
            <p className="warning" role="alert">
              {problem} {draft && <button onClick={() => setPanel("Human DM")}>Pass to DM</button>}
            </p>
          )}
          {pending ? (
            <div className="check-box">
              <span>{state.story.filter((s) => s.kind === "player").at(-1)?.text}</span>
              <h3>
                {SKILL_NAMES[pending.skill]} {formatModifier(pending.bonus)} · DC {pending.dc}
              </h3>
              <button className="confirm" onClick={() => commit(answer(game, pending.id))}>
                <Icon name="die" />
                Roll d20
              </button>
            </div>
          ) : room.finale ? (
            <div className="paths">
              <button className="choice" onClick={() => setPanel("Journal")}>
                <Icon name="book" />
                Read your chronicle
              </button>
              <button className="choice" onClick={() => setPanel("Restart chapter")}>
                <Icon name="back" />
                Play again
              </button>
            </div>
          ) : (
            <div className="paths">
              <div className="decision">
                <span>What do you do?</span>
                <i />
              </div>
              {choices.map((c, i) => (
                <button
                  className="choice"
                  disabled={busy}
                  key={here + i}
                  onClick={() => commit(act(game, sheet, i))}
                >
                  <Icon name={c.icon} />
                  <span>{c.label}</span>
                  {c.check ? (
                    <small>
                      {SKILL_NAMES[c.check.skill]}{" "}
                      {formatModifier(sheet.skills[c.check.skill].modifier)}
                    </small>
                  ) : (
                    <Icon name="next" size={15} />
                  )}
                </button>
              ))}
              <form
                className="utterance"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                <Icon name="quill" size={20} />
                <input
                  aria-label="Custom action"
                  value={draft}
                  disabled={busy}
                  onChange={(e) => write(e.target.value)}
                  maxLength={600}
                  placeholder={
                    busy
                      ? "Listening for an answer…"
                      : listening
                        ? "Listening…"
                        : "Describe your own action…"
                  }
                />
                {Recognition && (
                  <button
                    type="button"
                    aria-label="Dictate action"
                    className={listening ? "lit" : ""}
                    disabled={busy}
                    onClick={dictate}
                  >
                    <Icon name="mic" size={19} />
                  </button>
                )}
                {busy ? (
                  <button type="button" aria-label="Cancel" onClick={stop}>
                    <Icon name="close" />
                  </button>
                ) : (
                  <button aria-label="Submit action" type="submit" disabled={!draft.trim()}>
                    <Icon name="send" size={19} />
                  </button>
                )}
              </form>
              {(draft || mode === "model") && (
                <button className="mode" onClick={() => setPanel("Table settings")}>
                  Custom actions · {mode === "model" ? "Local AI" : "Human DM"} · Change
                </button>
              )}
            </div>
          )}
        </section>
      </main>
      {panel && (
        <PanelWindow title={panel} close={close}>
          {panel === "Journal" && (
            <>
              <p className="caps">
                {room.finale ? "Completed" : "Quest"} · Find the source of the bell
              </p>
              {state.journal.length > 0 && (
                <>
                  <h3>Discoveries</h3>
                  {state.journal.map((s, i) => (
                    <p key={i}>◇ {s}</p>
                  ))}
                </>
              )}
              <button className="choice" onClick={exportJournal}>
                <Icon name="book" />
                Save journal as text
              </button>
              <h3>Chronicle</h3>
              {state.story.map((s) => (
                <div className="record" key={s.id}>
                  <small>{s.kind === "roll" ? "Dice" : s.speaker}</small>
                  <p>{s.text}</p>
                </div>
              ))}
            </>
          )}
          {panel === "Satchel" && (
            <>
              <h3>Chapter items</h3>
              {items.map((item) => (
                <div key={item}>
                  <b>{item}</b>
                  <p>
                    {item === book.receipt
                      ? "One barrel of lamp oil. Received below Vesper Chapel. Signed by Elias, ferryman."
                      : item === book.key
                        ? "A gift from the widow. Turn twice at the water gate."
                        : "Three bells recall the ferry. Lift the stone to open the sluice."}
                  </p>
                </div>
              ))}
              <h3>Equipment</h3>
              {hero.equipment.map((e, i) => (
                <p key={i}>
                  {e.qty} × {ruleset.items[e.item]?.name ?? e.item}
                </p>
              ))}
              <p>{hero.gold} gold pieces</p>
            </>
          )}
          {panel === "Adventurer" && (
            <>
              <div className="hero-detail">
                {heroIcon}
                <div>
                  <b>{hero.name}</b>
                  <p>
                    Level {hero.level} {sheet.race.name} {sheet.class.name} · AC{" "}
                    {sheet.armorClass.value}
                  </p>
                </div>
              </div>
              <p>Each hero keeps a separate chapter on this device.</p>
              {options.map((o) => (
                <button
                  className="choice"
                  key={o.character.id}
                  onClick={() => {
                    clear();
                    seat.set(o.character.id);
                  }}
                >
                  {o.character.name}
                  {o.character.id === hero.id ? " · Active" : ""}
                </button>
              ))}
              <p>
                <a href="#/create">Forge a hero</a>{" "}
                {hero.id !== book.guest.id && (
                  <a href={"#/sheet/" + encodeURIComponent(hero.id)}> · Character sheet</a>
                )}
              </p>
            </>
          )}
          {panel === "Dice" && (
            <>
              <p>Free rolls leave the adventure unchanged.</p>
              <div className="loose">
                {loose && (
                  <Die sides={loose.sides} value={loose.value} rollKey={loose.id} size={110} />
                )}
              </div>
              <div className="dice-set">
                {[4, 6, 8, 10, 12, 20, 100].map((sides) => (
                  <button
                    key={sides}
                    onClick={() => {
                      if (audio) cue("dice");
                      throwDie({ sides, value: rollDie(sides), id: Date.now() });
                    }}
                  >
                    d{sides}
                  </button>
                ))}
              </div>
            </>
          )}
          {panel === "Table settings" && (
            <>
              <h3>Custom actions</h3>
              <p>
                Play the written choices offline. For your own actions, pass the screen to a friend
                or connect the optional local AI host.
              </p>
              <select
                aria-label="Custom action mode"
                value={mode}
                onChange={(e) => setMode(e.target.value === "model" ? "model" : "human")}
              >
                <option value="human">Human DM</option>
                <option value="model">Local AI host</option>
              </select>
              <p>
                Speech uses your browser’s voice services. Dictation may process audio online.
                Review the transcript before sending.
              </p>
              <p>
                <label>
                  <input type="checkbox" checked={audio} onChange={() => effects.set(!audio)} />{" "}
                  Table sounds
                </label>
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={() =>
                    settingsStore.set({ ...settings, reducedMotion: !settings.reducedMotion })
                  }
                />{" "}
                Reduce motion
              </label>
              <p>
                <label>
                  Text size{" "}
                  <input
                    type="range"
                    min=".9"
                    max="1.35"
                    step=".05"
                    value={settings.textScale}
                    onChange={(e) =>
                      settingsStore.set({ ...settings, textScale: Number(e.target.value) })
                    }
                  />
                </label>
              </p>
              <button className="choice" onClick={() => setPanel("Restart chapter")}>
                Restart chapter
              </button>
            </>
          )}
          {panel === "Restart chapter" && (
            <>
              <p>
                Clear {hero.name}’s chapter and journal on this device? All heroes and other
                chapters will remain.
              </p>
              <button className="confirm" onClick={() => commit(start(sheet))}>
                Restart chapter
              </button>
            </>
          )}
          {panel === "Human DM" && (
            <HumanDM
              action={draft}
              done={(reply) => commit(act(game, sheet, { input: draft, reply }))}
            />
          )}
        </PanelWindow>
      )}
    </div>
  );
}

function HumanDM({ action, done }: { action: string; done: (r: Ruling) => void }) {
  const [skill, select] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const text = (field: string) => String(data.get(field) ?? "").trim();
        if (!text("text") || (skill && (!text("pass") || !text("fail")))) return;
        done({
          text: text("text"),
          ...(skill
            ? {
                skill: skill as Skill,
                dc: Number(data.get("dc")),
                pass: text("pass"),
                fail: text("fail"),
              }
            : {}),
        });
      }}
    >
      <p>Pass the screen to your DM. Resolve this action in the current scene.</p>
      <blockquote>{action}</blockquote>
      <textarea
        name="text"
        aria-label="Narration"
        required
        maxLength={900}
        placeholder="Narrate the response…"
      />
      <select aria-label="Skill" value={skill} onChange={(e) => select(e.target.value)}>
        <option value="">No roll required</option>
        {SKILLS.map((s) => (
          <option key={s} value={s}>
            {SKILL_NAMES[s]}
          </option>
        ))}
      </select>
      {skill && (
        <>
          <label>
            Difficulty <input type="number" name="dc" min="5" max="25" defaultValue="12" required />
          </label>
          <textarea name="pass" required maxLength={900} placeholder="On success…" />
          <textarea name="fail" required maxLength={900} placeholder="On failure…" />
        </>
      )}
      <button className="confirm">Return to player</button>
    </form>
  );
}
