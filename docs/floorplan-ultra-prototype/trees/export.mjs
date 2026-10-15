import { createRequire } from "node:module"; import { writeFileSync, readFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path";
const repoDir = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT", rq = createRequire(repoDir + "/package.json"), { build } = rq("esbuild"), { chromium } = rq("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
await build({ entryPoints: [path.join(here, "export-entry.ts")], bundle: true, outfile: path.join(here, "export.bundle.js"), format: "iife", logLevel: "error", nodePaths: [repoDir + "/node_modules"], alias: { "@dgreenheck/ez-tree": path.join(here, "../eztree/package/build/ez-tree.es.js") } });
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11"] }); const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE", String(e)));
await page.route("http://fp.test/**", (r) => { const u = new URL(r.request().url()).pathname; if (u === "/") return r.fulfill({ body: '<!doctype html><script src="/b.js"></script>', contentType: "text/html" }); return r.fulfill({ body: readFileSync(path.join(here, "export.bundle.js")), contentType: "text/javascript" }); });
await page.goto("http://fp.test/"); await page.waitForFunction(() => window.ready);
for (const [p, s, n] of [["Oak Large", 7, "oak"], ["Ash Large", 3, "ash"]]) { const b64 = await page.evaluate(([p, s]) => window.exp(p, s), [p, s]); writeFileSync(path.join(here, `tree-${n}.glb`), Buffer.from(b64, "base64")); console.log(n, Math.round(b64.length * 0.75 / 1024), "KB"); }
await browser.close();
