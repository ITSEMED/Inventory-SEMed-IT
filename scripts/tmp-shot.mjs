import { chromium } from "playwright";
import { writeFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const dir = process.argv[2], views = JSON.parse(readFileSync(path.join(dir, "views.json"), "utf8"));
const js = readFileSync(path.join(dir, "scene.bundle.js"), "utf8");
writeFileSync(path.join(dir, "scene.html"), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0}#c{width:1200px;height:700px;display:block}</style><canvas id="c"></canvas><script>${js.replace(/<\/script/g, "<\\/script")}</script>`);
const browser = await chromium.launch({ args: ["--use-angle=d3d11", "--enable-webgl", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 700 } });
const errs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
await page.goto(pathToFileURL(path.join(dir, "scene.html")).href);
await page.waitForTimeout(1200); if (process.argv[3] === 'door') await page.evaluate(() => { window.doorTest = true; });
for (const [name, p, t] of views) { await page.evaluate(([p, t]) => window.shot(p, t), [p, t]); await page.waitForTimeout(400); await page.screenshot({ path: path.join(dir, `s-${name}.png`) }); }
console.log(JSON.stringify(await page.evaluate(() => window.thumbs()))); await page.waitForTimeout(600); await page.screenshot({ path: path.join(dir, "s-thumbs.png") });
console.log(JSON.stringify(errs));
await browser.close();
