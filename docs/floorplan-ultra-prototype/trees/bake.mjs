// node bake.mjs — อบ impostor atlas ของต้นไม้ทุกต้นในโฟลเดอร์นี้ → <ชื่อ>-atlas.png + <ชื่อ>-meta.json
import { createRequire } from "node:module"; import { readFileSync, existsSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path";
const repoDir = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT", rq = createRequire(repoDir + "/package.json"), { build } = rq("esbuild"), { chromium } = rq("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
await build({ entryPoints: [path.join(here, "bake-entry.ts")], bundle: true, outfile: path.join(here, "bake.bundle.js"), format: "iife", logLevel: "error", nodePaths: [repoDir + "/node_modules", path.join(here, "../eztree/node_modules")], alias: { "@dgreenheck/ez-tree": path.join(here, "../eztree/package/build/ez-tree.es.js") } });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--js-flags=--max-old-space-size=8192"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE", String(e)));
await page.route("http://fp.test/**", (r) => { const u = decodeURIComponent(new URL(r.request().url()).pathname); if (u === "/") return r.fulfill({ body: '<!doctype html><script src="/b.js"></script>', contentType: "text/html" }); if (u === "/b.js") return r.fulfill({ body: readFileSync(path.join(here, "bake.bundle.js")), contentType: "text/javascript" }); const f = path.join(here, u); return existsSync(f) ? r.fulfill({ body: readFileSync(f) }) : r.fulfill({ status: 404 }); });
await page.goto("http://fp.test/"); await page.waitForFunction(() => window.ready);
for (const t of process.argv.slice(2)) {
  const res = await page.evaluate((u) => window.bake(u), t.startsWith("ez:") ? t : `/${t}/${t}.gltf`); const name = t.replace(/[: ]/g, "_");
  writeFileSync(path.join(here, `${name}-atlas.png`), Buffer.from(res.png.split(",")[1], "base64")); writeFileSync(path.join(here, `${name}-meta.json`), JSON.stringify(res.meta));
  console.log(t, JSON.stringify(res.meta));
}
await browser.close();
