import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { defineConfig, type Plugin } from "vite";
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

/**
 * The text reader for scanned books (Tesseract, Apache-2.0), served from the
 * app itself under ocr/ so nothing is fetched from another site. Only loaded
 * when someone imports a scanned PDF.
 */
function ocrAssets(): Plugin {
  const require = createRequire(import.meta.url);
  const dir = (pkg: string) => dirname(require.resolve(`${pkg}/package.json`));
  const files: Record<string, string> = {
    "worker.min.js": join(dir("tesseract.js"), "dist/worker.min.js"),
    "tesseract-core-lstm.wasm.js": join(dir("tesseract.js-core"), "tesseract-core-lstm.wasm.js"),
    "tesseract-core-simd-lstm.wasm.js": join(
      dir("tesseract.js-core"),
      "tesseract-core-simd-lstm.wasm.js",
    ),
    "eng.traineddata.gz": join(dir("@tesseract.js-data/eng"), "4.0.0_best_int/eng.traineddata.gz"),
    // PDF.js decodes scanned pages' JPEG 2000 and JBIG2 images with these.
    ...Object.fromEntries(
      [
        "openjpeg.wasm",
        "openjpeg_nowasm_fallback.js",
        "jbig2.wasm",
        "jbig2_nowasm_fallback.js",
        "qcms_bg.wasm",
      ].map((f) => [`pdfjs/${f}`, join(dir("pdfjs-dist"), "wasm", f)]),
    ),
  };
  return {
    name: "ocr-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split("?")[0]?.match(/\/ocr\/((?:pdfjs\/)?[^/]+)$/)?.[1];
        const file = name ? files[name] : undefined;
        if (!file) return next();
        res.setHeader(
          "Content-Type",
          name!.endsWith(".js")
            ? "text/javascript"
            : name!.endsWith(".wasm")
              ? "application/wasm"
              : "application/octet-stream",
        );
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [name, file] of Object.entries(files))
        this.emitFile({ type: "asset", fileName: `ocr/${name}`, source: readFileSync(file) });
    },
  };
}

export default defineConfig({
  // Relative base so the built app runs from any folder or static host.
  base: "./",
  plugins: [react(), ocrAssets()],
  define: { __BUILD__: JSON.stringify(buildStamp()) },
  server: { host: true, port: 5173 },
});
