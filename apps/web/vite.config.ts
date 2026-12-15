import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // Relative base so the built app runs from any folder or static host.
  base: "./",
  plugins: [react()],
  server: { host: true, port: 5173 },
});
