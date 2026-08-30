/**
 * สวีปชั้นที่ 2 — ตรวจ "ของที่ต้องกดเปิดก่อนถึงจะเห็น" ซึ่ง audit/run.ts ตรวจไม่ได้เลย
 * (dialog, dropdown, เมนูคอลัมน์/เรียง, ปฏิทินเลือกวัน, combobox) บวกหน้า dynamic route ที่ run.ts
 * ข้ามทิ้งเพราะไม่มี id จริงให้ยิง
 *
 * ที่มา: ผู้ใช้แจ้ง 2569-08-30 ว่าบั๊กมือถือส่วนใหญ่ที่เจอด้วยตาอยู่ใน overlay พวกนี้ทั้งนั้น
 * (ปฏิทินล้นขอบ, เมนูคอลัมน์เปิดออกนอกจอซ้าย, dropdown เลื่อนไม่ได้, ฟอร์มในกล่องช่องทับกัน)
 * แต่รายงานของ run.ts บอกว่า "ผ่าน" หมดทุกหน้า เพราะไม่เคยกดอะไรเลย
 *
 * ใช้:
 *   AUDIT_BASE_URL=https://xxx.vercel.app npx tsx audit/interactive.ts
 *   ... npx tsx audit/interactive.ts --routes=/assets/computers   (จำกัดเฉพาะบางหน้า)
 *
 * ⚠️ ความปลอดภัยของข้อมูลจริง — สคริปต์นี้รันบน production ที่มีข้อมูลอุปกรณ์/พนักงานจริง
 * จึงกดได้เฉพาะปุ่มที่ "เปิดของมาดู" เท่านั้น ห้ามกดปุ่มที่เปลี่ยนข้อมูล:
 *   1) กดได้เฉพาะปุ่มที่ผ่าน SAFE_TRIGGER (allowlist) และไม่ติด DESTRUCTIVE (denylist) เท่านั้น
 *   2) พอ overlay เปิดแล้ว "ห้ามกดอะไรข้างในทั้งสิ้น" — วัดขนาดอย่างเดียวแล้วกด Escape ปิด
 *   3) ไม่ยุ่งกับ <form> ไม่พิมพ์ ไม่ submit
 * ถ้าจะเพิ่มคำใน SAFE_TRIGGER ต้องมั่นใจว่าปุ่มนั้นไม่มีทางบันทึก/ลบข้อมูลได้เลย
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "@playwright/test";
import { discoverRoutes } from "./routes";

const BASE_URL = process.env.AUDIT_BASE_URL;
// AUDIT_AUTH_STATE ให้ชี้ไฟล์ session อื่นได้ — cookie ผูกกับ origin จึงใช้ไฟล์ของ production
// กับ dev server (localhost:3000) ร่วมกันไม่ได้ ต้องแยกไฟล์กัน (เช่น .auth/local.json)
const AUTH_STATE = process.env.AUDIT_AUTH_STATE
  ? path.resolve(process.env.AUDIT_AUTH_STATE)
  : path.join(process.cwd(), ".auth", "state.json");
const OUT_DIR = path.join(process.cwd(), "audit", "out");
const SHOT_DIR = path.join(OUT_DIR, "interactive");

const VIEWPORT = { width: 412, height: 915 }; // vivo X300 Pro / Android เรือธงทั่วไปบน Chrome

/** ปุ่มที่ "เปิดของมาดู" เท่านั้น — ดูคำเตือนหัวไฟล์ก่อนเพิ่มคำใหม่ */
const SAFE_TRIGGER = /^(ตัวกรอง|คอลัมน์|เรียง|เพิ่ม|แก้ไข|เลือก|มุมมอง|ส่งออก|Export|ดู|รายละเอียด|สแกน|ค้นหา|เลื่อน|ปฏิทิน|วันที่|ตัวเลือก)/;
/** ห้ามแตะเด็ดขาด — เปลี่ยน/ลบข้อมูลจริงได้ */
const DESTRUCTIVE = /(ลบ|ยกเลิก|บันทึก|ยืนยัน|ส่ง|อนุมัติ|ปฏิเสธ|ปิดงาน|จ่าย|คืน|เบิก|โอน|รับเข้า|สูญหาย|ชำรุด|ปลดระวาง|ออกจากระบบ|รีเซ็ต|ล้าง|void|delete|submit)/i;

/**
 * ⚠️ อย่าตรวจ overlay ด้วย selector ตายตัว (role="dialog"/"menu"/Radix popper) — เมนูหลายตัวในแอปนี้
 * เป็น <div class="surface-menu absolute …"> ธรรมดาไม่มี role เลย (เช่นเมนู "คอลัมน์"/"เรียง" ใน
 * DataTable ซึ่งเป็นบั๊กที่ผู้ใช้แจ้งมาตรง ๆ ว่าเปิดออกนอกจอ) รอบแรกที่ใช้ selector จึงตรวจ 32 หน้า
 * แล้วเจอแค่ 3 จุด เพราะมองไม่เห็นเมนูพวกนี้เลย
 *
 * วิธีที่ใช้ตอนนี้: ก่อนกดปุ่ม ติดธงไว้ที่ element ทุกตัวในหน้า พอกดแล้ว "อะไรที่ไม่มีธง = ของที่
 * เพิ่งโผล่มา" แล้ววัดเฉพาะก้อนนั้น ครอบคลุมทุกแบบไม่ว่าจะเขียนด้วย Radix หรือ div เปล่า
 */
const SEEN_FLAG = "__auditSeen";

type Finding = { route: string; trigger: string; kind: string; detail: string; shot?: string };

function slug(s: string): string {
  return (s.replace(/^\//, "").replace(/[^a-zA-Z0-9]+/g, "_") || "root").slice(0, 60);
}

/**
 * หา id จริงมายิงหน้า dynamic route — เดินหน้ารายการที่เกี่ยวข้องแล้วเก็บลิงก์แรกที่ตรงรูปแบบ
 * (run.ts ข้ามหน้าพวกนี้ทั้งหมด ซึ่งคือหน้า "รายละเอียด" ที่ผู้ใช้เปิดบ่อยที่สุดในระบบ)
 */
async function seedDynamicRoutes(page: Page, dynamicPaths: string[]): Promise<Map<string, string>> {
  const seeded = new Map<string, string>();
  // แปลง /assets/item/[assetId] → ^/assets/item/[^/]+$ ไว้จับลิงก์จริงที่เจอระหว่างเดิน
  const patterns = dynamicPaths.map((p) => ({
    urlPath: p,
    re: new RegExp("^" + p.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, ".+").replace(/\[[^\]]+\]/g, "[^/]+") + "$"),
  }));

  // หน้ารายการที่มีลิงก์ไปหน้ารายละเอียดของแต่ละโมดูล
  const indexes = [
    "/assets/computers", "/assets/monitors", "/assets/printers", "/assets/ups", "/assets/mobiles",
    "/repairs", "/repairs/history", "/loans", "/procurement", "/maintenance", "/pm",
    "/access-requests", "/software/register", "/software", "/budget/projects", "/employees",
    "/network/racks", "/rooms", "/stock", "/movements", "/kb", "/sites",
    // เพิ่มรอบ 2569-08-30 — 23 แบบที่รอบแรกหา id ไม่เจอ ส่วนใหญ่เพราะไม่ได้เดินหน้ารายการของมันเลย
    "/vendors", "/agent-computers/devices", "/settings/sites", "/stocktake",
    "/repairs/requests", "/defects", "/pm", "/loans/report", "/stock/count",
  ];

  for (const idx of indexes) {
    if (patterns.every((p) => seeded.has(p.urlPath))) break;
    try {
      await page.goto(`${BASE_URL}${idx}`, { waitUntil: "domcontentloaded", timeout: 20_000 });
      await page.waitForTimeout(1200);
      const hrefs = await page.evaluate(() =>
        Array.from(document.querySelectorAll("a[href]"))
          .map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? "")
          .filter((h) => h.startsWith("/")),
      );
      for (const h of hrefs) {
        const clean = h.split("?")[0].split("#")[0];
        for (const p of patterns) {
          if (!seeded.has(p.urlPath) && p.re.test(clean)) seeded.set(p.urlPath, clean);
        }
      }
    } catch { /* หน้ารายการบางหน้าอาจโหลดช้า/ไม่มีสิทธิ์ — ข้ามไป ไม่ใช่เหตุให้ล้มทั้งสวีป */ }
  }
  return seeded;
}

/** ติดธงให้ element ที่มีอยู่ "ก่อนกด" — ของที่โผล่หลังกดจะไม่มีธง */
async function markExisting(page: Page): Promise<void> {
  await page.evaluate((flag) => {
    for (const el of Array.from(document.querySelectorAll("*"))) {
      (el as unknown as Record<string, boolean>)[flag] = true;
    }
  }, SEEN_FLAG);
}

/** วัดว่า element ที่เพิ่งเปิดล้นจอ / ถูกตัด / เลื่อนไม่ได้ หรือไม่ */
async function measureOverlays(page: Page, route: string, trigger: string): Promise<Finding[]> {
  const raw = await page.evaluate((flag) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const found: { kind: string; detail: string }[] = [];

    // ของที่เพิ่งโผล่ + เป็น "ก้อนลอย" (absolute/fixed) หรือ dialog — ไม่เอาข้อความ/ไอคอนย่อยข้างใน
    const fresh: Element[] = [];
    for (const el of Array.from(document.querySelectorAll("*"))) {
      if ((el as unknown as Record<string, boolean>)[flag]) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== "absolute" && cs.position !== "fixed" && el.getAttribute("role") !== "dialog") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 24) continue;          // เล็กเกินกว่าจะเป็นแผง
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      if (fresh.some((f) => f.contains(el))) continue;      // เอาเฉพาะก้อนนอกสุด ไม่นับซ้ำทั้งต้นไม้
      fresh.push(el);
    }

    for (const el of fresh) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40);

      /**
       * ล้นซ้าย/ขวา = บั๊กเสมอ (จอเลื่อนแนวนอนไม่ได้ ถูก overflow-x-hidden ตัดทิ้ง)
       * แต่ล้นบน/ล่างต้องแยกให้ออกว่า "เลื่อนหน้าลงไปดูได้ไหม" — element ที่อยู่ใต้เส้นพับของหน้ายาว ๆ
       * ตามปกติไม่ใช่บั๊ก (เจอ 46 จุดรอบแรกที่เป็นการ์ดในหน้า /performance ซึ่งเลื่อนดูได้สบาย)
       * ที่เป็นบั๊กจริงคือ "แผงลอย" ที่เลื่อนหน้าตามไม่ได้ — ในแอปนี้คือ position:fixed หรือแผงที่มา
       * คู่กับตัวดักคลิก fixed inset-0 (แพตเทิร์นเมนูของ DataTable: พอปัดจอเพื่อเลื่อน ตัวดักคลิกกิน
       * อีเวนต์แล้วปิดเมนูทิ้ง ส่วนที่พ้นขอบล่างจึงเข้าไม่ถึงจริง ๆ)
       */
      let floating = cs.position === "fixed";
      if (!floating && el.parentElement) {
        for (const sib of Array.from(el.parentElement.children)) {
          if (sib === el) continue;
          const scs = getComputedStyle(sib);
          if (scs.position === "fixed" && sib.getBoundingClientRect().height >= vh - 4) { floating = true; break; }
        }
      }

      if (r.right > vw + 1) found.push({ kind: "ล้นขอบขวา", detail: `เกินขอบขวา ${Math.round(r.right - vw)}px — "${label}"` });
      if (r.left < -1) found.push({ kind: "ล้นขอบซ้าย", detail: `เลยขอบซ้าย ${Math.round(-r.left)}px — "${label}"` });
      if (floating && r.bottom > vh + 1) found.push({ kind: "แผงลอยล้นขอบล่าง (เลื่อนไปดูไม่ได้)", detail: `เกินขอบล่าง ${Math.round(r.bottom - vh)}px — "${label}"` });
      if (floating && r.top < -1) found.push({ kind: "แผงลอยล้นขอบบน (เลื่อนไปดูไม่ได้)", detail: `เลยขอบบน ${Math.round(-r.top)}px — "${label}"` });

      // เนื้อหาในกล่องสูงเกินจอแต่กล่องไม่มีที่ให้เลื่อน = อ่านส่วนที่เหลือไม่ได้เลย
      let scrollable = cs.overflowY === "auto" || cs.overflowY === "scroll";
      // ลูกที่เลื่อนได้ก็นับ — dialog หลายตัวให้เนื้อในเป็นตัวเลื่อน ไม่ใช่ตัวกล่องเอง
      if (!scrollable) {
        for (const c of Array.from(el.querySelectorAll("*"))) {
          const ccs = getComputedStyle(c);
          if ((ccs.overflowY === "auto" || ccs.overflowY === "scroll") && c.scrollHeight > c.clientHeight + 2) { scrollable = true; break; }
        }
      }
      if (el.scrollHeight > el.clientHeight + 2 && !scrollable) {
        found.push({ kind: "เนื้อหาล้นแต่เลื่อนไม่ได้", detail: `สูงเกินกล่อง ${el.scrollHeight - el.clientHeight}px แต่ overflow-y=${cs.overflowY} — "${label}"` });
      }
      // ลูกในกล่องที่ยื่นออกนอกกล่องเอง (ตารางปฏิทิน/แถวปุ่มที่หดไม่ได้)
      for (const c of Array.from(el.querySelectorAll("*"))) {
        const cr = c.getBoundingClientRect();
        if (cr.width === 0) continue;
        if (cr.right > r.right + 1 && getComputedStyle(c).position !== "fixed") {
          found.push({
            kind: "เนื้อหาในกล่องล้นกรอบ",
            detail: `${c.tagName.toLowerCase()}.${(c.getAttribute("class") ?? "").split(" ").slice(0, 2).join(".")} ยื่นเกินกรอบ ${Math.round(cr.right - r.right)}px — "${(c.textContent ?? "").trim().slice(0, 25)}"`,
          });
          break;
        }
      }
    }
    return found;
  }, SEEN_FLAG);

  return raw.map((f) => ({ route, trigger, kind: f.kind, detail: f.detail }));
}

async function auditRoute(page: Page, route: string, findings: Finding[]) {
  try {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "domcontentloaded", timeout: 25_000 });
    await page.waitForTimeout(1500);
  } catch {
    findings.push({ route, trigger: "-", kind: "โหลดหน้าไม่สำเร็จ", detail: "goto timeout" });
    return;
  }
  if (page.url().includes("/login")) {
    findings.push({ route, trigger: "-", kind: "เด้งไปหน้า login", detail: "session หมดอายุระหว่างสวีป" });
    return;
  }

  // เก็บรายชื่อปุ่มที่ปลอดภัยจะกดไว้ก่อน แล้วค่อยกดทีละอันด้วย index (DOM เปลี่ยนหลังเปิด/ปิด overlay)
  const triggers = await page.evaluate(({ safeSrc, destrSrc }) => {
    const safe = new RegExp(safeSrc);
    const destructive = new RegExp(destrSrc, "i");
    const out: { label: string; idx: number }[] = [];
    const all = Array.from(document.querySelectorAll("button, [role='button'], [aria-haspopup]"));
    all.forEach((el, idx) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      if ((el as HTMLButtonElement).disabled) return;
      const label = ((el.getAttribute("aria-label") ?? el.textContent) ?? "").trim();
      if (!label) return;
      if (destructive.test(label)) return;
      const opensOverlay = !!el.getAttribute("aria-haspopup");
      if (!opensOverlay && !safe.test(label)) return;
      out.push({ label: label.slice(0, 40), idx });
    });
    // จำกัด 8 ปุ่มต่อหน้า — session ของ Supabase หมดอายุใน ~1 ชม. ถ้ากดทุกปุ่มทุกหน้าสวีปจะไม่จบทัน
    return out.slice(0, 8);
  }, { safeSrc: SAFE_TRIGGER.source, destrSrc: DESTRUCTIVE.source });

  for (const t of triggers) {
    try {
      const handle = (await page.evaluateHandle((idx) => {
        const all = Array.from(document.querySelectorAll("button, [role='button'], [aria-haspopup]"));
        return all[idx] ?? null;
      }, t.idx)).asElement();
      if (!handle) continue;

      await markExisting(page); // ติดธงก่อนกด — ของที่โผล่หลังจากนี้คือแผงที่ปุ่มนี้เปิด
      await handle.click({ timeout: 3000 });
      await page.waitForTimeout(600);

      const got = await measureOverlays(page, route, t.label);
      if (got.length) {
        const shot = path.join(SHOT_DIR, `${slug(route)}__${slug(t.label)}.png`);
        await page.screenshot({ path: shot, timeout: 8000 }).catch(() => {});
        const rel = path.relative(OUT_DIR, shot).split(path.sep).join("/");
        findings.push(...got.map((g) => ({ ...g, shot: rel })));
      }
    } catch { /* ปุ่มบางตัวคลิกไม่ติด (โดนบัง/หายไปหลัง re-render) — ข้าม ไม่ใช่ผลการตรวจ */ }

    // ปิดของที่เปิดค้างไว้เสมอ ก่อนกดปุ่มถัดไป — ห้ามกดอะไรข้างใน overlay
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(250);
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForTimeout(150);
  }
}

async function main() {
  if (!BASE_URL) {
    console.error("ต้องตั้ง AUDIT_BASE_URL ก่อน เช่น:\n  AUDIT_BASE_URL=https://xxx.vercel.app npx tsx audit/interactive.ts");
    process.exit(1);
  }
  if (!fs.existsSync(AUTH_STATE)) {
    console.error(`ไม่พบ ${AUTH_STATE} — ดูวิธีสร้างใน audit/README.md`);
    process.exit(1);
  }

  fs.mkdirSync(SHOT_DIR, { recursive: true });

  const all = discoverRoutes();
  const onlyRoutes = process.argv.find((a) => a.startsWith("--routes="))?.split("=")[1]?.split(",");

  const browser = await chromium.launch();
  const context = await browser.newContext({ storageState: AUTH_STATE, viewport: VIEWPORT });
  const page = await context.newPage();

  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => {});
  if (page.url().includes("/login")) {
    console.error("Session ใน .auth/state.json หมดอายุแล้ว — login ใหม่ตาม audit/README.md ก่อน");
    await browser.close();
    process.exit(1);
  }

  const dynamicPaths = all.filter((r) => r.dynamic).map((r) => r.urlPath);
  console.log(`หา id จริงให้หน้า dynamic route ${dynamicPaths.length} แบบ...`);
  const seeded = await seedDynamicRoutes(page, dynamicPaths);
  console.log(`  ยิงได้จริง ${seeded.size} แบบ · ยังหาไม่เจอ ${dynamicPaths.length - seeded.size} แบบ`);

  let routes = [...all.filter((r) => !r.dynamic).map((r) => r.urlPath), ...seeded.values()];
  if (onlyRoutes) routes = routes.filter((r) => onlyRoutes.some((o) => r.startsWith(o)));

  const findings: Finding[] = [];
  let n = 0;
  for (const route of routes) {
    await auditRoute(page, route, findings);
    n++;
    console.log(`[${n}/${routes.length}] ${route} — สะสม ${findings.length} จุด`);
  }

  // เซฟ session กลับลงไฟล์เดิม — เหตุผลเดียวกับใน run.ts (Supabase หมุน refresh token ทุกครั้ง)
  await context.storageState({ path: AUTH_STATE }).catch(() => {});
  await browser.close();

  const jsonPath = path.join(OUT_DIR, "interactive.json");
  fs.writeFileSync(jsonPath, JSON.stringify({
    generatedAt: new Date().toISOString(), baseUrl: BASE_URL, viewport: VIEWPORT,
    seededDynamicRoutes: Object.fromEntries(seeded),
    unseededDynamicRoutes: dynamicPaths.filter((p) => !seeded.has(p)),
    findings,
  }, null, 2));

  const byKind = new Map<string, number>();
  for (const f of findings) byKind.set(f.kind, (byKind.get(f.kind) ?? 0) + 1);
  console.log(`\nตรวจ ${routes.length} หน้า (รวมหน้า dynamic route ที่ยิง id จริงได้ ${seeded.size} หน้า)`);
  console.log(`พบ ${findings.length} จุด:`);
  for (const [k, v] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
  console.log(`รายละเอียด: ${jsonPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
