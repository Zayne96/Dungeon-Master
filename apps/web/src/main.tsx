import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cormorant-sc/latin-500.css";
import "@fontsource/cormorant-sc/latin-600.css";
import "@fontsource/cormorant-sc/latin-700.css";
import "@fontsource/eb-garamond/latin-400.css";
import "@fontsource/eb-garamond/latin-400-italic.css";
import "@fontsource/eb-garamond/latin-600.css";
import "@fontsource/im-fell-english/latin-400.css";
import "@fontsource/im-fell-english/latin-400-italic.css";
import "@fontsource/homemade-apple/latin-400.css";
import "./styles/tome.css";
import { App } from "./App";
import { registerServiceWorker } from "./state/push";
import { hydrateStores } from "./state/persist";
import { keepData } from "./state/idb";

registerServiceWorker();
// A page opened before an update asks for files that are gone. Load the new version, once.
window.addEventListener("vite:preloadError", () => {
  const last = Number(sessionStorage.getItem("dd.reloaded") ?? 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem("dd.reloaded", String(Date.now()));
  location.reload();
});
keepData();

// Like an app, not a web page: no pinch or double-tap zoom (iOS ignores the viewport's say).
for (const type of ["gesturestart", "gesturechange", "gestureend"])
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
document.addEventListener(
  "touchmove",
  (e) => {
    if ((e as TouchEvent).touches.length > 1) e.preventDefault();
  },
  { passive: false },
);

// Saved heroes, books and settings are read before the first screen draws.
void hydrateStores().finally(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
