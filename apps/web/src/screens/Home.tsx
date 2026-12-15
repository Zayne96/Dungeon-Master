import { useState } from "react";
import { deriveSheet } from "@dnd/rules-engine";
import { Token } from "../components/Sigil";
import { characterStore, useRuleset, packStore } from "../state/stores";
import { href, navigate } from "../state/router";
import { defaultToken, initialsOf } from "./creator-logic";
import { createTable, tableStore } from "../state/tables";
import { Viewport, emptyWorld } from "../mini/Viewport";
import { guild, recruit } from "../mini/party";
export function Home() {
  const heroes = characterStore.use();
  const { ruleset } = useRuleset();
  const latest = tableStore.use()[0];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function start() {
    if (latest) {
      navigate({ name: "table", id: latest.id });
      return;
    }
    try {
      setBusy(true);
      const party = heroes.length ? heroes.slice(0, 4) : recruit(ruleset);
      const meta = await createTable({
        name: "The Singing Below the Mill",
        premise: "The miller’s daughter vanished below a flooded mill.",
        heroes: party,
        server: null,
        packs: packStore.get(),
        rules: ruleset,
      });
      navigate({ name: "table", id: meta.id });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const gallery = heroes.length
    ? heroes
        .slice(0, 3)
        .map((c) => ({
          name: c.name,
          role: c.classId,
          race: c.raceId,
          paint: c.token?.color,
          trim: c.token?.frame,
        }))
    : guild;
  return (
    <div className="lobby">
      <div className="prologue">
        <div className="lede">
          <div className="eyebrow">The adventurers’ hall</div>
          <h1>
            {latest?.name ?? (
              <>
                The Singing
                <br />
                <em>Below the Mill</em>
              </>
            )}
          </h1>
          <p>
            {latest
              ? "Your party awaits. Return to the table or choose another adventure below."
              : "Three travellers, a missing girl and a voice beneath the millstones. The rain hasn’t stopped in days."}
          </p>
          <div className="start-row">
            <button className="btn primary" onClick={start} disabled={busy}>
              {latest
                ? "Resume adventure"
                : heroes.length
                  ? "Begin adventure"
                  : "Play with starter party"}{" "}
              <span>→</span>
            </button>
            <a href="#/tables">Choose campaign</a>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
        <div className="gallery">
          <div className="dial" />
          <Viewport
            world={{
              ...emptyWorld,
              showcase: true,
              pieces: gallery.map((p, i) => ({
                ...p,
                id: i === 0 ? "lead" : String(i),
                x: [0, -1.55, 1.55][i]!,
                y: i ? -0.72 : 0.46,
              })),
            }}
          />
          <span className="eyebrow">Drag to rotate</span>
        </div>
      </div>
      <div className="doors">
        {[
          ["01", "Host a table", "Open the shared board on a TV or computer.", "#/tables/board"],
          ["02", "Join a party", "Use a room code to play from your phone.", "#/join"],
          ["03", "Import a campaign", "Build a map from an adventure book.", "#/tables"],
        ].map(([n, title, copy, url]) => (
          <a key={n} href={url}>
            <small>{n}</small>
            <div>
              <h2>{title}</h2>
              <p>{copy}</p>
            </div>
            <span aria-hidden="true">→</span>
          </a>
        ))}
      </div>
      <section className="roster">
        <div>
          <h2>Hall of Heroes</h2>
          <a className="btn ghost small" href="#/create">
            + Forge a hero
          </a>
        </div>
        {!heroes.length ? (
          <p>Start with Seren, Thorn and Ilya or forge your own hero.</p>
        ) : (
          <div className="card-grid">
            {heroes.map((c) => {
              let detail = "Missing content pack";
              try {
                const s = deriveSheet(c, ruleset);
                detail = "Level " + c.level + " · " + s.race.name + " " + s.class.name;
              } catch {}
              return (
                <a className="choice-card" href={href({ name: "sheet", id: c.id })} key={c.id}>
                  <Token
                    style={c.token ?? defaultToken(c.classId)}
                    size={54}
                    initials={initialsOf(c.name)}
                  />
                  <div>
                    <h3>{c.name}</h3>
                    {detail}
                  </div>
                </a>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
