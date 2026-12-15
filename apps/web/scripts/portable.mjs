// Rebuild the standalone browser edition from the same entry as the LAN client.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const result = await build({
  configFile: false,
  publicDir: false,
  mode: "portable",
  base: "./",
  plugins: [react()],
  define: { __BUILD__: JSON.stringify("Miniature table · standalone") },
  build: {
    write: false,
    cssCodeSplit: false,
    assetsInlineLimit: 10_000_000,
    rolldownOptions: { output: { codeSplitting: false } },
    modulePreload: false,
  },
});
const files = result.output;
const scripts = files.filter((f) => f.type === "chunk");
const css = files.filter((f) => f.fileName.endsWith(".css"));
if (scripts.length !== 1 || css.length !== 1 || files.length !== 3)
  throw Error("Unexpected output " + files.map((f) => f.fileName));
const encode = (s) => gzipSync(s, { level: 9 }).toString("base64");
const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0a1016"><title>D&amp;D Digital · Miniature table</title>
<style>body{background:#0a1016;color:#e6c08a;margin:0}#opening{text-align:center;margin-top:40vh;font:24px Georgia,serif}</style>
</head><body><div id="root"><div id="opening">Preparing the table…</div></div>
<script type="module">
async function unpack(data){
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}
try{
 const style=document.createElement("style");
 style.textContent=await unpack("${encode(css[0].source)}");
 document.head.appendChild(style);
 const script=await unpack("${encode(scripts[0].code)}");
 await import(URL.createObjectURL(new Blob([script],{type:"text/javascript"})));
}catch(e){
 console.error(e);
 document.getElementById("root").textContent="Open the downloaded HTML in a recent version of Chrome, Edge, Safari or Firefox.";
}
</script></body></html>`;
await writeFile("../../docs/index.html", page);
