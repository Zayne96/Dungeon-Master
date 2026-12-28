import { motion } from "motion/react";
import { deriveSheet } from "@dnd/rules-engine";
import { Frame, Divider } from "../components/Frame";
import { InkReveal } from "../components/Ink";
import { Token } from "../components/Sigil";
import { Wordmark } from "../brand/Logo";
import { characterStore, useRuleset } from "../state/stores";
import { href } from "../state/router";
import { defaultToken, initialsOf } from "./creator-logic";

export function Home() {
  const characters = characterStore.use();
  const { ruleset } = useRuleset();
  return (
    <div style={{ display: "grid", gap: "2rem" }}>
      <section
        className="home-hero"
        style={{ textAlign: "center", padding: "clamp(1.5rem, 6vw, 4rem) 1rem 0" }}
      >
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
          className="mode-grid"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.2 }}
        >
          <a className="mode-card leather-panel" href={href({ name: "tables", board: true })}>
            <span className="mode-icon" aria-hidden="true">
              🖥
            </span>
            <span className="display gilt mode-title">Board &amp; DM screen</span>
            <span className="mode-text">
              For the TV or computer. Shows the map, the story and whose turn it is. Players join
              with the room code.
            </span>
          </a>
          <a className="mode-card mode-join leather-panel" href={href({ name: "join", code: "" })}>
            <span className="mode-icon" aria-hidden="true">
              📱
            </span>
            <span className="display gilt mode-title">Join a table</span>
            <span className="mode-text">
              For your phone. Enter the room code from the board, pick your hero, then act and roll
              from here.
            </span>
          </a>
          <a className="mode-card leather-panel" href={href({ name: "tables" })}>
            <span className="mode-icon" aria-hidden="true">
              🎲
            </span>
            <span className="display gilt mode-title">Play on this device</span>
            <span className="mode-text">Everything on one screen: story, map and your heroes.</span>
          </a>
        </motion.div>
        <div style={{ marginTop: "1.2rem" }}>
          <a
            className="btn ghost"
            href={href({ name: "create" })}
            style={{ textDecoration: "none" }}
          >
            Forge a new hero
          </a>
        </div>
      </section>

      <Frame>
        <h2 className="display" style={{ color: "var(--ink)", textAlign: "center" }}>
          Character closet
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
          How a game night works
        </h2>
        <p style={{ opacity: 0.85, marginTop: 0 }}>
          On the TV or computer, choose Board &amp; DM screen and start an adventure. It shows a
          room code and a QR code. Each player opens this app on their phone, chooses Player
          controller, enters the code and picks a hero. The board tells the story and shows the map;
          phones are for acting, talking and rolling.
        </p>
      </section>
    </div>
  );
}
