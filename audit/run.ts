/**
 * Sweep ทุกหน้า (จาก discoverRoutes) × 4 ขนาดจอ (375/768/1024/1440) ตรวจ layout/a11y/console error
 * บน production จริงแบบ read-only เท่านั้น — ไม่กด submit ปุ่มไหนทั้งสิ้น
 *
 * ใช้:
 *   AUDIT_BASE_URL=https://xxx.vercel.app npx tsx audit/run.ts
 *   AUDIT_BASE_URL=https://xxx.vercel.app npx tsx audit/run.ts --routes=/dashboard,/assets/computers  (จำกัดเฉพาะบางหน้า)
 *
 * ต้องมี .auth/state.json อยู่ก่อน (Playwright storageState ของบัญชีที่ล็อกอินแล้ว) — ถ้าไม่มีหรือหมดอายุ
 * สคริปต์จะเช็กตั้งแต่ต้นแล้วบอกวิธีสร้างใหม่ (ดู README ในโฟลเดอร์นี้)
 *
 * หน้า dynamic route ([assetId] ฯลฯ) เดินเองไม่ได้เพราะไม่มี id จริงให้ยิง — ถูกข้ามและ log ไว้ชัดเจน
 * ไม่ใช่นับว่า "ผ่าน" (ดู DESIGN.md — ห้ามนับความครอบคลุมที่ไม่ได้ทำจริงว่าเป็นความสำเร็จ)
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverRoutes } from "./routes";
import { renderReport, type PageResult } from "./report";

const BASE_URL = process.env.AUDIT_BASE_URL;
const AUTH_STATE = path.join(process.cwd(), ".auth", "state.json");
const OUT_DIR = path.join(process.cwd(), "audit", "out");
const SCREENSHOT_DIR = path.join(OUT_DIR, "screenshots");

// 1280/1366/1536 = จอโน้ตบุ๊คจริงที่คนใช้งานระบบนี้อยู่ (1920×1080 ที่ Windows scaling 125% = viewport
// 1536 CSS px, ที่ 150% = 1280) เดิมกระโดดจาก 1024 ไป 1440 ข้ามช่วงนี้ทั้งช่วง — บั๊กปุ่มท้ายแถวล้น
// ขอบขวา 84-235px ทุกหน้าอุปกรณ์จึงไม่เคยถูกจับ ทั้งที่ผู้ใช้เห็นของขาดทุกวัน
const VIEWPORTS = [
  { name: "375", width: 375, height: 800 },
  { name: "768", width: 768, height: 1024 },
  { name: "1024", width: 1024, height: 800 },
  { name: "1280", width: 1280, height: 800 },
  { name: "1366", width: 1366, height: 768 },
  { name: "1536", width: 1536, height: 864 },
  { name: "1440", width: 1440, height: 900 },
];

const TOUCH_TARGET_SELECTOR = "button, a[href], input[type=checkbox], input[type=radio], [role=button]";
const MIN_TOUCH_TARGET_PX = 44; // DESIGN.md §6 — เป้ากด ≥44px บนมือถือ

function slug(urlPath: string): string {
  return (urlPath === "/" ? "root" : urlPath.replace(/^\//, "").replace(/\//g, "_")) || "root";
}

async function checkPage(page: Page, url: string, viewport: (typeof VIEWPORTS)[number], screenshotPath: string) {
  const consoleErrors: string[] = [];
  const onConsole = (msg: import("@playwright/test").ConsoleMessage) => {
    if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 300));
  };
  const onPageError = (err: Error) => consoleErrors.push(`pageerror: ${err.message}`.slice(0, 300));
  page.on("console", onConsole);
  page.on("pageerror", onPageError);

  let navError: string | null = null;
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
  } catch (e) {
    navError = (e as Error).message.slice(0, 300);
  }

  let hOverflow = false;
  /** px ที่กว้างเกินกล่องซึ่ง overflow-x:hidden แล้วถูกตัดหายไปเลย (เลื่อนไปดูไม่ได้) */
  let clippedPx = 0;
  let overflowingEls: string[] = [];
  let touchTargetViolations: string[] = [];

  if (!navError) {
    // ⚠️ document.scrollWidth เชื่อไม่ได้เป็นตัวชี้วัดเดียว: (main)/layout.tsx ใส่ `overflow-x-hidden`
    // ไว้ที่ <main> เนื้อหาที่ล้นจึงถูก "ตัดทิ้งเงียบ ๆ" ไม่เคยดันให้ document เลื่อน — สคริปต์เลยรายงาน
    // ผ่านตลอดหลายรอบ ทั้งที่ปุ่มท้ายแถวหน้าอุปกรณ์โดนตัดหายไป 84-235px ทุกจอ
    // ตัวชี้วัดจริงคือ scrollWidth ของกล่องที่ overflow-x ไม่ใช่ visible (hidden = ตัดหาย, auto = ต้องเลื่อน)
    hOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

    clippedPx = await page.evaluate(() => {
      let worst = 0;
      for (const el of Array.from(document.querySelectorAll("main, main *"))) {
        const ox = getComputedStyle(el).overflowX;
        if (ox !== "hidden" && ox !== "clip") continue;
        worst = Math.max(worst, el.scrollWidth - el.clientWidth);
      }
      return worst;
    });

    overflowingEls = await page.evaluate(() => {
      const vw = window.innerWidth;
      const bad: string[] = [];
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        // ฉากหลัง nebula (neb-orb/neb-band) ล้นจอโดยตั้งใจ และรูปทรงใน <svg> ถูก clip ด้วย viewBox
        // อยู่แล้ว — เดิมสองอย่างนี้ท่วมรายงานจนบั๊กจริงจมหาย (ดูบันทึกรอบ ส.ค. 2569)
        const cls = el.getAttribute("class") ?? "";
        if (cls.includes("neb-") || cls.includes("no-print") || el.closest("svg")) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.right > vw + 1) {
          const tag = el.tagName.toLowerCase();
          const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30);
          bad.push(`${tag}${cls ? "." + cls.split(" ").slice(0, 2).join(".") : ""} "${label}" (เกิน ${Math.round(r.right - vw)}px)`);
        }
        if (bad.length >= 15) break; // กันรายงานยาวเกินอ่านไหวถ้าทั้งหน้าพังยกแผง
      }
      return bad;
    });

    if (viewport.width < 768) {
      touchTargetViolations = await page.evaluate((sel) => {
        const bad: string[] = [];
        for (const el of Array.from(document.querySelectorAll(sel))) {
          const r = (el as HTMLElement).getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue; // ซ่อนอยู่ (hidden md:block ฯลฯ) ไม่นับ
          if (r.width < 44 || r.height < 44) {
            const label = (el as HTMLElement).getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 20) ?? "";
            bad.push(`${el.tagName.toLowerCase()} "${label}" (${Math.round(r.width)}x${Math.round(r.height)})`);
          }
          if (bad.length >= 15) break;
        }
        return bad;
      }, TOUCH_TARGET_SELECTOR);
    }
  }

  let axeViolations: { id: string; impact: string; help: string; nodes: number }[] = [];
  if (!navError) {
    try {
      // หน้าที่มีตาราง/DOM ใหญ่มาก axe วิเคราะห์ได้นานถึงค้างได้ (ไม่มี timeout ในตัว) — กันด้วย
      // race กับ timeout เอง ไม่งั้นสวีปทั้งชุดค้างรอหน้าเดียวไม่จบ (เจอจริงกับ /agent-computers/changes)
      const results = await Promise.race([
        new AxeBuilder({ page }).analyze(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("axe timeout 20s")), 20_000)),
      ]);
      axeViolations = results.violations.map((v) => ({
        id: v.id, impact: v.impact ?? "unknown", help: v.help, nodes: v.nodes.length,
      }));
    } catch (e) {
      consoleErrors.push(`axe failed: ${(e as Error).message}`.slice(0, 300));
    }
  }

  if (!navError) {
    try { await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 10_000 }); } catch { /* ไม่ critical */ }
  }

  page.off("console", onConsole);
  page.off("pageerror", onPageError);

  return {
    navError, hOverflow, clippedPx, overflowingEls, touchTargetViolations, axeViolations,
    consoleErrors: consoleErrors.slice(0, 10),
  };
}

async function main() {
  if (!BASE_URL) {
    console.error("ต้องตั้ง AUDIT_BASE_URL ก่อนรัน เช่น:\n  AUDIT_BASE_URL=https://xxx.vercel.app npx tsx audit/run.ts");
    process.exit(1);
  }
  if (!fs.existsSync(AUTH_STATE)) {
    console.error(
      `ไม่พบ ${AUTH_STATE} — ต้องมี Playwright storageState ของบัญชีที่ล็อกอินแล้วก่อน\n` +
      "ดูวิธีสร้างใน audit/README.md (ล็อกอินด้วยมือครั้งเดียวผ่าน browser ที่ Playwright เปิด แล้ว save storage state)",
    );
    process.exit(1);
  }

  const onlyRoutes = process.argv.find((a) => a.startsWith("--routes="))?.split("=")[1]?.split(",");
  let routes = discoverRoutes();
  if (onlyRoutes) routes = routes.filter((r) => onlyRoutes.includes(r.urlPath));

  // จำกัดขนาดจอ เช่น --viewports=375 ตรวจเฉพาะมือถือ (สวีปเร็วขึ้นมากตอนโฟกัสมือถืออย่างเดียว)
  const onlyViewports = process.argv.find((a) => a.startsWith("--viewports="))?.split("=")[1]?.split(",");
  const activeViewports = onlyViewports ? VIEWPORTS.filter((v) => onlyViewports.includes(v.name)) : VIEWPORTS;

  const staticRoutes = routes.filter((r) => !r.dynamic);
  const dynamicRoutes = routes.filter((r) => r.dynamic);

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({ storageState: AUTH_STATE });
  const page = await context.newPage();

  // Preflight — เช็กว่า storageState ยังใช้ได้จริง ก่อนเสียเวลา sweep 120 หน้า x 4 จอ
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "networkidle", timeout: 30_000 }).catch(() => {});
  if (page.url().includes("/login")) {
    console.error(
      "Session ใน .auth/state.json หมดอายุแล้ว (ถูกเด้งไป /login) — ต้อง login ใหม่แล้ว save storageState อีกครั้ง\n" +
      "ดูวิธีใน audit/README.md",
    );
    await browser.close();
    process.exit(1);
  }

  const results: PageResult[] = [];
  let doneCount = 0;
  for (const route of staticRoutes) {
    const perViewport: PageResult["viewports"] = [];
    for (const vp of activeViewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const shotPath = path.join(SCREENSHOT_DIR, `${slug(route.urlPath)}-${vp.name}.png`);
      const r = await checkPage(page, `${BASE_URL}${route.urlPath}`, vp, shotPath);
      perViewport.push({
        viewport: vp.name,
        ...r,
        screenshot: path.relative(OUT_DIR, shotPath).split(path.sep).join("/"),
      });
    }
    results.push({ urlPath: route.urlPath, filePath: route.filePath, viewports: perViewport });
    doneCount++;
    console.log(`[${doneCount}/${staticRoutes.length}] ${route.urlPath}`);
  }

  await browser.close();

  const reportPath = path.join(OUT_DIR, "report.html");
  const jsonPath = path.join(OUT_DIR, "report.json");
  fs.writeFileSync(jsonPath, JSON.stringify({ results, dynamicRoutes, generatedAt: new Date().toISOString(), baseUrl: BASE_URL }, null, 2));
  fs.writeFileSync(reportPath, renderReport(results, dynamicRoutes, BASE_URL));

  const totalIssues = results.reduce((sum, r) => sum + r.viewports.filter((v) =>
    v.navError || v.hOverflow || v.clippedPx > 1 || v.overflowingEls.length > 0 || v.touchTargetViolations.length > 0 ||
    v.consoleErrors.length > 0 || v.axeViolations.some((a) => a.impact === "critical")
  ).length, 0);
  // แยกออกมาเน้นเอง — "เนื้อหาโดนตัดหาย" คือบั๊กที่ผู้ใช้เห็นแน่นอน ไม่ใช่ noise แบบ contrast/ปุ่มเล็ก
  const clipped = results.flatMap((r) => r.viewports.filter((v) => v.clippedPx > 1).map((v) => `${r.urlPath} @${v.viewport} (${v.clippedPx}px)`));

  console.log(`\nสแกน ${staticRoutes.length} หน้า (ข้าม ${dynamicRoutes.length} หน้า dynamic route — ต้องมี seed id ถึงจะเข้าได้จริง)`);
  console.log(`พบจุดที่มีปัญหา: ${totalIssues} จุด (จากทั้งหมด ${staticRoutes.length * activeViewports.length} การตรวจ)`);
  if (clipped.length) {
    console.log(`\n❌ เนื้อหาโดนตัดหาย (ผู้ใช้เลื่อนไปดูไม่ได้) ${clipped.length} จุด:`);
    for (const c of clipped.slice(0, 30)) console.log(`   ${c}`);
    if (clipped.length > 30) console.log(`   … อีก ${clipped.length - 30} จุด (ดูใน report.html)`);
  }
  console.log(`รายงาน: ${reportPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
