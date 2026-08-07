/** TEMP — วัดซ้ำหลังแก้: เนื้อหาที่โดน overflow-x:hidden ตัดหาย เหลือกี่ px */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.AUDIT_BASE_URL ?? "http://localhost:3000";
const AUTH = path.join(process.cwd(), ".auth", process.env.AUTH_FILE ?? "state.local.json");
const ROUTES = ["/assets/computers", "/assets/monitors", "/assets/peripherals", "/assets/ups", "/assets/mobiles", "/assets/printers"];
const WIDTHS = [1280, 1366, 1536, 1920];

async function main() {
  const state = JSON.parse(fs.readFileSync(AUTH, "utf8"));
  const la = state.cookies.find((c: { name: string }) => c.name === "last_activity");
  if (la) la.value = String(Date.now());

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ storageState: state });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/dashboard`, { waitUntil: "networkidle", timeout: 90_000 }).catch(() => {});
  if (page.url().includes("/login")) { console.error(`SESSION EXPIRED (${AUTH})`); await browser.close(); process.exit(1); }

  for (const route of ROUTES) {
    const parts: string[] = [];
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      try { await page.goto(`${BASE}${route}`, { waitUntil: "networkidle", timeout: 90_000 }); }
      catch { parts.push(`${w}:NAVFAIL`); continue; }
      const r = await page.evaluate(() => {
        let worst = 0;
        for (const el of Array.from(document.querySelectorAll("main, main *"))) {
          const ox = getComputedStyle(el).overflowX;
          if (ox !== "hidden" && ox !== "clip") continue;
          worst = Math.max(worst, el.scrollWidth - el.clientWidth);
        }
        const vw = window.innerWidth;
        const off = Array.from(document.querySelectorAll("main *")).filter((el) => {
          const cls = el.getAttribute("class") ?? "";
          if (cls.includes("neb-") || cls.includes("no-print") || el.closest("svg")) return false;
          const b = el.getBoundingClientRect();
          return b.width > 0 && b.right > vw + 1;
        }).length;
        return { worst, off };
      });
      parts.push(`${w}: ตัดหาย ${r.worst}px / เลยขอบ ${r.off} ชิ้น`);
    }
    console.log(`${(r0(route))} | ${parts.join(" | ")}`);
  }
  await browser.close();
}
function r0(s: string) { return s.padEnd(24); }
main();
