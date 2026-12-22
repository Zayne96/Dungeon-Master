import { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useRoute, href, type Route } from "./state/router";
import { Icon } from "./components/Icon";
import { settingsStore } from "./state/stores";
import { DiceProvider } from "./state/dice";
import { DiceTray } from "./components/DiceTray";
import { DiceStage } from "./components/DiceStage";
import { Home } from "./screens/Home";
// Screens load when first visited, so the first page opens quickly on a phone.
const Creator = lazy(() => import("./screens/Creator").then((m) => ({ default: m.Creator })));
const Sheet = lazy(() => import("./screens/Sheet").then((m) => ({ default: m.Sheet })));
const Library = lazy(() => import("./screens/Library").then((m) => ({ default: m.Library })));
const Tables = lazy(() => import("./screens/Tables").then((m) => ({ default: m.Tables })));
const Table = lazy(() => import("./screens/Table").then((m) => ({ default: m.Table })));
const Join = lazy(() => import("./screens/Join").then((m) => ({ default: m.Join })));
const Tv = lazy(() => import("./screens/Tv").then((m) => ({ default: m.Tv })));

function Loading() {
  return (
    <p className="flavour on-dark" style={{ textAlign: "center", opacity: 0.7 }}>
      Turning the page…
    </p>
  );
}
import { Crest } from "./brand/Logo";

export function App() {
  const route = useRoute();
  const settings = settingsStore.use();

  useEffect(() => {
    document.documentElement.style.setProperty("--text-scale", String(settings.textScale));
    document.body.classList.toggle("reduce-motion", settings.reducedMotion);
  }, [settings]);

  const key =
    route.name === "sheet" || route.name === "table" || route.name === "tv"
      ? `${route.name}-${route.id}`
      : route.name;

  // The TV is the whole screen: no menus, no dice tray.
  if (route.name === "tv")
    return (
      <DiceProvider>
        <Suspense fallback={<Loading />}>
          <Tv key={key} id={route.id} />
        </Suspense>
        <DiceStage />
      </DiceProvider>
    );

  return (
    <DiceProvider>
      <div className="shell">
        <header className="topbar">
          <a className="brand" href={href({ name: "home" })}>
            <Crest size={34} />
            <span className="display gilt brand-name">D&amp;D Digital</span>
          </a>
          <nav className="topnav" aria-label="Main">
            <a
              href={href({ name: "home" })}
              aria-current={route.name === "home" ? "page" : undefined}
            >
              Closet
            </a>
            <a
              href={href({ name: "create" })}
              aria-current={route.name === "create" ? "page" : undefined}
            >
              Forge
            </a>
            <a
              href={href({ name: "tables" })}
              aria-current={
                route.name === "tables" || route.name === "table" || route.name === "join"
                  ? "page"
                  : undefined
              }
            >
              Play
            </a>
            <a
              href={href({ name: "library" })}
              aria-current={route.name === "library" ? "page" : undefined}
            >
              Library
            </a>
          </nav>
        </header>
        <main className="page" id="page">
          <AnimatePresence mode="wait">
            <motion.div
              key={key}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Suspense fallback={<Loading />}>
                {route.name === "home" && <Home />}
                {route.name === "create" && <Creator join={route.join} />}
                {route.name === "sheet" && <Sheet id={route.id} />}
                {route.name === "library" && <Library />}
                {route.name === "tables" && <Tables board={Boolean(route.board)} />}
                {route.name === "table" && <Table id={route.id} />}
                {route.name === "join" && <Join code={route.code} hero={route.hero} />}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
        <footer
          className="site-foot"
          style={{
            textAlign: "center",
            padding: "1rem 1rem 9rem",
            fontSize: "0.75rem",
            opacity: 0.55,
          }}
        >
          Includes material from the SRD 5.1 by Wizards of the Coast LLC, under CC-BY-4.0. See the
          Library for full credits.
          <br />
          Build {__BUILD__}
        </footer>
        {/* Phones: the app's sections as a tab bar along the bottom. */}
        <nav className="tabbar" aria-label="Sections">
          {(
            [
              ["home", "Closet", "shield"],
              ["create", "Forge", "quill"],
              ["tables", "Play", "sword"],
              ["library", "Library", "book"],
            ] as const
          ).map(([name, label, icon]) => (
            <a
              key={name}
              href={href({ name } as Route)}
              aria-current={
                route.name === name ||
                (name === "tables" && (route.name === "table" || route.name === "join")) ||
                (name === "home" && route.name === "sheet")
                  ? "page"
                  : undefined
              }
            >
              <Icon name={icon} size={22} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        {/* At the table, rolls live in the story itself. */}
        {route.name !== "table" && <DiceTray />}
        <DiceStage />
      </div>
    </DiceProvider>
  );
}
