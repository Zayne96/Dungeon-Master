import { motion } from "motion/react";
import { deriveSheet } from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { InkReveal } from "../components/Ink";
import { Token } from "../components/Sigil";
import { Wordmark } from "../brand/Logo";
import { characterStore, useRuleset } from "../state/stores";
import { href } from "../state/router";
import { initialsOf } from "./Creator";
import { defaultToken } from "./creator-logic";

export function Home() {
  const characters = characterStore.use();
  const { ruleset } = useRuleset();
  return (
    <div style={{ display: "grid", gap: "2rem" }}>
      <section style={{ textAlign: "center", padding: "clamp(1.5rem, 6vw, 4rem) 1rem 0" }}>
        <motion.h1
          initial={{ opacity: 0, scale: 0.94, filter: "blur(6px)" }}
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }}
          style={{ margin: "0 auto 0.6rem", display: "flex", justifyContent: "center" }}
        >
          <Wordmark width="min(620px, 92vw)" />
        </motion.h1>
        <InkReveal
          as="p"
          className="flavour on-dark"
          delay={0.6}
          text="Pull up a chair by the fire, traveller. The tome is open, and the story waits for its heroes."
        />
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.6 }}
          style={{ marginTop: "1.6rem" }}
        >
          <a
            className="btn primary"
            href={href({ name: "create" })}
            style={{ textDecoration: "none" }}
          >
            Forge a new hero
          </a>
        </motion.div>
      </section>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)", textAlign: "center" }}>
          Hall of Heroes
        </h2>
        <Divider />
        {characters.length === 0 ? (
          <p className="flavour" style={{ textAlign: "center" }}>
            The hall stands empty. Its first portrait is yours to paint.
          </p>
        ) : (
          <div className="card-grid">
            {characters.map((c, i) => {
              let line = "";
              try {
                const s = deriveSheet(c, ruleset);
                line = `Level ${c.level} ${s.race.name} ${s.class.name}`;
              } catch {
                line = "Missing content pack";
              }
              return (
                <motion.a
                  key={c.id}
                  href={href({ name: "sheet", id: c.id })}
                  className="choice-card"
                  style={{ textDecoration: "none", display: "flex", gap: 12, alignItems: "center" }}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                >
                  <Token
                    style={c.token ?? defaultToken(c.classId)}
                    size={64}
                    initials={initialsOf(c.name)}
                  />
                  <div>
                    <h3>{c.name}</h3>
                    <p className="flavour">{line}</p>
                  </div>
                </motion.a>
              );
            })}
          </div>
        )}
      </Frame>

      <section
        className="leather-panel"
        style={{ padding: "1.5rem", border: "1px solid rgba(201,154,59,0.25)" }}
      >
        <h2 className="display gilt" style={{ fontSize: "1.1rem" }}>
          What lies ahead
        </h2>
        <p style={{ opacity: 0.85, marginTop: 0 }}>
          This first chapter holds the rules engine, hero creation and the living character sheet.
          Next come the AI Dungeon Master, the procedurally drawn board with dice you throw
          yourself, the TV and phone pairing for your party, and a narrator's voice to carry it all.
        </p>
      </section>
    </div>
  );
}
