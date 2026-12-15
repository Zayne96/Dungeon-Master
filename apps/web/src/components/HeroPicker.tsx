import { deriveSheet, type Character, type Ruleset } from "@dnd/rules-engine";
import { Token } from "./Sigil";
import { initialsOf } from "../screens/Creator";
import { defaultToken } from "../screens/creator-logic";

/** Pick heroes for a table. Heroes whose content pack is missing cannot be chosen. */
export function HeroPicker({
  heroes,
  ruleset,
  chosen,
  onChange,
  seated = [],
}: {
  heroes: Character[];
  ruleset: Ruleset;
  chosen: string[];
  onChange: (ids: string[]) => void;
  /** Heroes already at the table, perhaps from another device. */
  seated?: string[];
}) {
  return (
    <div className="card-grid">
      {heroes.map((h) => {
        let line = "";
        let ok = true;
        try {
          const s = deriveSheet(h, ruleset);
          line = `Level ${h.level} ${s.race.name} ${s.class.name}`;
        } catch {
          line = "Missing content pack";
          ok = false;
        }
        const here = seated.includes(h.id);
        const on = chosen.includes(h.id);
        return (
          <button
            key={h.id}
            className="choice-card"
            aria-pressed={on}
            disabled={!ok}
            onClick={() => onChange(on ? chosen.filter((x) => x !== h.id) : [...chosen, h.id])}
            style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left" }}
          >
            <Token
              style={h.token ?? defaultToken(h.classId)}
              size={48}
              initials={initialsOf(h.name)}
            />
            <div>
              <h3>{h.name}</h3>
              <p className="flavour">
                {here ? "At this table: choose to take the seat back" : line}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function isPlayable(h: Character, ruleset: Ruleset): boolean {
  try {
    deriveSheet(h, ruleset);
    return true;
  } catch {
    return false;
  }
}
