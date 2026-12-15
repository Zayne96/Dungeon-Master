import { execSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function buildStamp() {
  let commit = "dev";
  try {
    commit = execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    /* not a git checkout */
  }
  return `${commit} · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export default defineConfig({
  // Relative base so the built app runs from any folder or static host.
  base: "./",
  plugins: [react()],
  define: { __BUILD__: JSON.stringify(buildStamp()) },
  server: { host: true, port: 5173 },
});
