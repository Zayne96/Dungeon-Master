import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoute, href } from "./state/router";
import { settingsStore } from "./state/stores";
import { DiceProvider } from "./state/dice";
import { DiceTray } from "./components/DiceTray";
import { Home } from "./screens/Home";
import { Creator } from "./screens/Creator";
import { Sheet } from "./screens/Sheet";
import { Library } from "./screens/Library";
import { Chapel } from "./chapel/Chapel";
import { Crest } from "./brand/Logo";

export function App() {
  const route = useRoute();
  const settings = settingsStore.use();

  useEffect(() => {
    document.documentElement.style.setProperty("--text-scale", String(settings.textScale));
    document.body.classList.toggle("reduce-motion", settings.reducedMotion);
  }, [settings]);

  if (route.name === "chapel") return <Chapel />;
  const key = route.name === "sheet" ? `sheet-${route.id}` : route.name;

  return (
    <DiceProvider>
      <div className="shell">
        <header className="topbar">
          <a className="brand" href={href({ name: "home" })}>
            <Crest size={34} />
            <span className="display gilt brand-name">D&amp;D Digital</span>
          </a>
          <nav className="topnav" aria-label="Main">
            <a href="#/chapel">Play</a>
            <a
              href={href({ name: "home" })}
              aria-current={route.name === "home" ? "page" : undefined}
            >
              Heroes
            </a>
            <a
              href={href({ name: "create" })}
              aria-current={route.name === "create" ? "page" : undefined}
            >
              Forge
            </a>
            <a
              href={href({ name: "library" })}
              aria-current={route.name === "library" ? "page" : undefined}
            >
              Library
            </a>
          </nav>
        </header>
        <main className="page">
          <AnimatePresence mode="wait">
            <motion.div
              key={key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              {route.name === "home" && <Home />}
              {route.name === "create" && <Creator />}
              {route.name === "sheet" && <Sheet id={route.id} />}
              {route.name === "library" && <Library />}
            </motion.div>
          </AnimatePresence>
        </main>
        <footer
          style={{
            textAlign: "center",
            padding: "1rem 1rem 9rem",
            fontSize: "0.75rem",
            opacity: 0.55,
          }}
        >
          Includes material from the SRD 5.1 by Wizards of the Coast LLC, under CC-BY-4.0. See the
          Library for full credits.
        </footer>
        <DiceTray />
      </div>
    </DiceProvider>
  );
}
