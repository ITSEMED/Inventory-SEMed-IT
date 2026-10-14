// node ultra.mjs <level 0-3> <day|night> <clear|rain> <shot|perf|both> [outPrefix]
// หน้าต่าง Chromium จริงบนการ์ดจอเครื่องนี้ 1920×1080 · ไม่จำกัดเฟรม (วัด throughput)
import { createRequire } from "node:module";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const repoDir = "c:/Users/IT/Documents/GitHub/Inventory-SEMed-IT";
const rq = createRequire(repoDir + "/package.json");
const { build } = rq("esbuild"), { chromium } = rq("playwright");
const here = path.dirname(fileURLToPath(import.meta.url));
const [lv = "0", tod = "day", wx = "clear", mode = "both", pre = `${lv}-${tod}-${wx}`] = process.argv.slice(2);
const bundle = path.join(here, "ultra.bundle.js");
if (!process.env.NOBUILD) await build({ entryPoints: [path.join(here, "ultra-entry.ts")], bundle: true, outfile: bundle, format: "iife", logLevel: "error", nodePaths: [repoDir + "/node_modules"],
  alias: { "@": repoDir + "/src" }, plugins: [{ name: "shim", setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(here, "three-shim.ts") })); b.onResolve({ filter: /^three-real$/ }, () => ({ path: repoDir + "/node_modules/three/build/three.module.js" })); } }], define: { DATA: readFileSync(path.join(here, "realdata.json"), "utf8") } });
const W = 1920, H = 1080;
const html = `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#0b0f14;overflow:hidden}#v{position:relative;width:${W}px;height:${H}px}#c{width:100%;height:100%;display:block}#o{position:absolute;inset:0;pointer-events:none}</style><div id="v"><canvas id="c"></canvas><div id="o"></div></div>
<script>window.ULTRA={level:${+lv},dark:${tod === "night"},wx:${JSON.stringify(wx)},cols:{},wet:{value:0},refl:{value:null},reflMat:{value:null},reflOn:{value:0},tex:null,mats:[]};${process.env.AO_ALWAYS ? "window.AO_ALWAYS=1;" : ""}${process.env.NOAO ? "window.NOAO=1;" : ""}${process.env.AODBG ? "window.AODBG=1;" : ""}${process.env.REFLDBG ? "window.REFLDBG=1;" : ""}${process.env.ENVI ? `window.ENVI=${process.env.ENVI};` : ""}${process.env.KEEPSHADOW ? "window.KEEPSHADOW=1;" : ""}${process.env.NOBLOOM ? "window.NOBLOOM=1;" : ""}</script><script src="/ultra.bundle.js"></script>`;
const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-gpu-vsync", "--disable-frame-rate-limit", `--window-size=${W + 40},${H + 140}`] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
const errs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(m.text().slice(0, 300)); });
await page.route("http://fp.test/**", (r) => {
  const u = decodeURIComponent(new URL(r.request().url()).pathname);
  if (u === "/") return r.fulfill({ body: html, contentType: "text/html" });
  if (u === "/ultra.bundle.js") return r.fulfill({ body: readFileSync(bundle), contentType: "text/javascript" });
  const f = u.startsWith("/tex/") ? path.join(here, u) : path.join(repoDir, "public", u);
  return existsSync(f) ? r.fulfill({ body: readFileSync(f) }) : r.fulfill({ status: 404 });
});
await page.goto("http://fp.test/");
await page.waitForFunction(() => window.ready || window.fail, null, { timeout: 120000 });
const fail = await page.evaluate(() => window.fail); if (fail) { console.log("FAIL", fail, errs); await browser.close(); process.exit(1); }
const gpu = await page.evaluate(() => { const gl = document.createElement("canvas").getContext("webgl2"), e = gl.getExtension("WEBGL_debug_renderer_info"); return gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
const VIEWS = JSON.parse(readFileSync(path.join(here, "views.json"), "utf8"));
await page.evaluate((v) => { window.CAM = v; }, VIEWS[0][1]);
await page.waitForTimeout(9000);   // โมเดลทั่วไป + รถคมชัดโหลดเสร็จ ฉากสร้างใหม่ แล้วคอมไพล์ shader
const sum = (name, f) => {
  const dts = f.map((x) => x.dt).sort((a, b) => a - b), w = f.map((x) => x.work).sort((a, b) => a - b), q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0;
  const span = f.length ? (f[f.length - 1].t - f[0].t) / 1000 : 0;
  return { name, frames: f.length, fps: +(f.length / (span || 1)).toFixed(1), dtMedian: +q(dts, 0.5).toFixed(2), dt95: +q(dts, 0.95).toFixed(2), dtMax: +(dts[dts.length - 1] ?? 0).toFixed(1), over22ms: f.filter((x) => x.dt > 22.2).length, workMedian: +q(w, 0.5).toFixed(2) };
};
const take = async (ms) => { await page.evaluate(() => { window.frames.length = 0; }); await page.waitForTimeout(ms); return page.evaluate(() => window.frames.slice()); };
const out = { lv: +lv, tod, wx, gpu, errs: [] };
if (mode !== "shot") {
  out.idle = sum("กล้องนิ่ง", await take(5000));
  await page.evaluate(() => { window.CAM = null; window.ORBIT = { c: [6, 4, 0], r: 58, h: 22, w: 0.35, a0: performance.now() / -1000 * 0.35 - 0.6 }; });
  out.orbit = sum("กล้องหมุนรอบตึก 115", await take(6000));
  await page.evaluate(() => { window.ORBIT = null; });
  out.info = await page.evaluate(() => { const r = window.R; return r ? { calls: r.info.render.calls, tris: r.info.render.triangles, programs: r.info.programs?.length } : null; });
}
if (mode !== "perf") {
  mkdirSync(path.join(here, "shots"), { recursive: true });
  errs.length = 0; for (const [name, v] of VIEWS) { await page.evaluate((v) => { window.CAM = v; }, v); await page.waitForTimeout(1500); await page.screenshot({ path: path.join(here, "shots", `${pre}-${name}.png`) }); }
  out.cols = await page.evaluate(() => window.ULTRA.cols);
  if (process.env.DUMPREFL) { const u = await page.evaluate(() => { const rt = window.reflRT, w = rt.width, h = rt.height, px = new Uint8Array(w * h * 4); window.R.readRenderTargetPixels(rt, 0, 0, w, h, px); const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"), im = g.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); g.putImageData(im, 0, 0); return c.toDataURL(); }); writeFileSync(path.join(here, "shots", pre + "-refl.png"), Buffer.from(u.split(",")[1], "base64")); } out.dbg = await page.evaluate(() => { const L = []; let rs = 0, cs = 0, n = 0; window.S.traverse((o) => { if (o.isDirectionalLight) L.push({ cast: o.castShadow, map: o.shadow.map && o.shadow.map.width, i: o.intensity, pos: o.position.toArray().map(Math.round) }); if (o.isMesh) { n++; if (o.receiveShadow) rs++; if (o.castShadow) cs++; } }); return { L, n, rs, cs, sm: window.R.shadowMap.enabled, type: window.R.shadowMap.type }; }); out.stats = await page.evaluate(() => window.stats);
}
out.errs = [...new Set(errs)].slice(0, 8);
writeFileSync(path.join(here, "shots", `${pre}.json`), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, cols: undefined, errs: out.errs.filter((e) => !e.includes('X4122')) }));
await browser.close();
