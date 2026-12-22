import { READY_HEROES } from "@dnd/content";
import type { Ruleset } from "@dnd/rules-engine";
import { heroModel } from "./board3d/logic";

/** Six heroes to pick up and play, for anyone who doesn't want to make one first. */
export function ReadyHeroes({
  ruleset,
  chosen,
  onPick,
}: {
  ruleset: Ruleset;
  /** The one picked, if it is one of these. */
  chosen: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div className="ready-heroes">
      {READY_HEROES.map(({ character: c, pitch }) => (
        <button
          key={c.id}
          className="ready-hero"
          aria-pressed={chosen === c.id}
          onClick={() => onPick(c.id)}
        >
          <img
            src={new URL(`./portraits/${heroModel(c.classId)}.png`, document.baseURI).href}
            alt=""
          />
          <span className="display">{c.name}</span>
          <span className="ready-hero-kind small-caps">
            {ruleset.races[c.raceId]?.name} {ruleset.classes[c.classId]?.name}
          </span>
          <span className="ready-hero-pitch">{pitch}</span>
        </button>
      ))}
    </div>
  );
}
