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
import "./styles/atelier.css";
import { App } from "./App";
import { registerServiceWorker } from "./state/push";

if (import.meta.env.MODE !== "portable") registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
