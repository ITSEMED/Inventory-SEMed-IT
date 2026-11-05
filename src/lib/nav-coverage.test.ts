import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ASSET_CATEGORY_ROUTES } from "./asset-category-routes";
import { REPORT_HUB_HREFS } from "./report-hub";
import { PDF_TOOLS, pdfToolHref } from "./pdf-tools/tools";

/**
 * ตรวจเมนูทั้งสองทาง หลังยุบเมนูข้างจาก 15 กลุ่ม/71 ลิงก์ → 9 กลุ่ม/29 ลิงก์
 *
 *   1. ไม่มีลิงก์ตาย  — ทุก href ในเมนูทุกชั้นต้องมีไฟล์ page.tsx จริงรองรับ
 *   2. ไม่มีหน้าหาย  — ทุกหน้าใน (main) ต้องเข้าถึงได้จากเมนูใดเมนูหนึ่ง
 *
 * ข้อ 2 คือข้อที่สำคัญกว่า: การยุบเมนูคือ "ย้ายทางเข้า ไม่ย้ายหน้า" ถ้าเผลอย้ายลิงก์ออกจากเมนูข้าง
 * แล้วลืมใส่กลับเป็นแท็บ/การ์ดในหน้าแม่ หน้านั้นจะกลายเป็นหน้ากำพร้าที่ยังทำงานได้แต่ไม่มีใครหาเจอ
 * — บั๊กที่มองไม่เห็นจากการกดใช้งานปกติ เพราะหน้าไม่พัง แค่หาไม่เจอ
 *
 * สแกนซอร์สแทน import: ไฟล์เมนูเป็น "use client" ที่ import next/link + next/navigation
 * ซึ่ง import ตรง ๆ ใน node test runner ไม่ได้ (แพตเทิร์นเดียวกับ ui-conventions.test.ts)
 */

const norm = (p: string) => p.split(path.sep).join("/");
const root = path.join(process.cwd(), "src");

/** ไฟล์ที่ "นิยามเมนู" ทุกชั้น — เพิ่มเมนูใหม่ที่ไหนต้องมาเพิ่มที่นี่ด้วย ไม่งั้นเทสต์ข้อ 2 จะฟ้อง */
const NAV_SOURCES = [
  "components/layout/sidebar.tsx",          // เมนูข้าง + bottom nav มือถือ
  "components/layout/module-subnavs.tsx",   // แท็บย่อยของแต่ละโมดูล
  "components/layout/topbar.tsx",           // ปุ่มสแกนบนแถบบน
  "components/layout/profile-menu.tsx",     // เมนูโปรไฟล์
  "components/assets/asset-category-nav.tsx", // ชิปหมวดอุปกรณ์ 14 หมวด + พิมพ์ป้าย
  "components/budget/budget-subnav.tsx",    // แท็บโมดูลงบประมาณ
  "components/settings/settings-client.tsx", // การ์ดในหน้า /settings (SYSTEM_LINKS)
  "app/(main)/pm/pm-tools-menu.tsx",        // เมนู "เครื่องมือ" ในหน้า /pm — ปุ่ม "พิมพ์สติ๊กเกอร์ QR (PM)"/"ตั้งค่าแม่แบบใบบันทึกผล" — ทางเข้าเดียวของ /pm/labels, /pm/settings
];

/** ดึง path ทุกอันที่เขียนเป็น literal ในไฟล์เมนู — ครอบคลุมทั้ง href: "/x" และ href="/x" */
function hrefsIn(file: string): string[] {
  const src = fs.readFileSync(path.join(root, file), "utf8");
  const found = new Set<string>();
  for (const m of src.matchAll(/href(?:=|:\s*)"(\/[^"?#]*)"/g)) found.add(m[1]);
  return [...found];
}

const navHrefs = new Set<string>([
  ...NAV_SOURCES.flatMap(hrefsIn),
  // sidebar/asset-category-nav อ้าง route ผ่าน ASSET_CATEGORY_ROUTES ไม่ใช่ literal — เติมเอง
  ...Object.values(ASSET_CATEGORY_ROUTES),
  ...REPORT_HUB_HREFS,
  // หน้ารวม /tools/pdf (อยู่ในเมนูข้าง) เป็นเมนูของเครื่องมือ PDF ทุกตัว — ลิงก์สร้างจาก PDF_TOOLS ไม่ใช่ literal
  ...PDF_TOOLS.map((t) => pdfToolHref(t.key)),
]);

/** เดินหา route ทั้งหมดที่มี page.tsx จริง แปลง path ไฟล์ → path URL */
function routeOf(pageFile: string): string {
  const rel = norm(path.relative(path.join(root, "app"), pageFile)).replace(/(^|\/)page\.tsx$/, "");
  const segs = rel.split("/").filter((s) => s && !/^\(.+\)$/.test(s)); // ตัด route group เช่น (main)
  return "/" + segs.join("/");
}

function allPages(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return allPages(p);
    return e.name === "page.tsx" ? [p] : [];
  });
}

const pageFiles = allPages(path.join(root, "app"));
const allRoutes = new Set(pageFiles.map(routeOf));

test("ไม่มีลิงก์ตาย: ทุก href ในเมนูมีหน้าจริงรองรับ", () => {
  const dead = [...navHrefs].filter((h) => !allRoutes.has(h));
  assert.deepEqual(dead, [], `เมนูชี้ไปหน้าที่ไม่มีอยู่จริง (404): ${dead.join(", ")}`);
});

/**
 * หน้าที่ไม่ต้องอยู่ในเมนู — ต้องมีเหตุผลกำกับทุกบรรทัด
 * ห้ามใส่เพิ่มเพื่อให้เทสต์ผ่านเฉย ๆ ถ้าหน้าหนึ่งควรหาเจอ ให้ไปเพิ่มทางเข้าในเมนู ไม่ใช่มาเพิ่มที่นี่
 */
const OFF_MENU_OK = [
  /\[[^\]]+\]/,                 // หน้ารายละเอียด/หน้าที่ต้องมี id — เข้าจากรายการเสมอ
  /^\/$/,                        // landing portal
  /^\/(login|reset-password)$/,  // ยังไม่ล็อกอิน
  /^\/join$/,                    // หน้าลับสมัครด้วย Key สมัคร — ตั้งใจไม่ให้มีทางเข้าจากเมนู (แอดมินส่งลิงก์ให้เอง)
  /^\/(report-issue|loan-request|procurement-request|access-request|design-request|improvement-ideas)$/, // ฟอร์มสาธารณะ เข้าจาก QR/ลิงก์ที่แชร์ (การ์ดใน /service)
  /^\/(track|track-request|track-loan|track-design|track-idea)$/,   // หน้าติดตามสถานะแบบมี token
  /^\/print(\/|$)|\/print$/,     // หน้าสำหรับพิมพ์ เปิดจากปุ่มพิมพ์ในหน้าแม่
  /^\/kb\/(category|grill-with-docs|new)/, // เข้าจากในหน้า /kb เอง (ปุ่ม "เพิ่มเอกสาร")
  /^\/(repairs\/requests|his|crm|facility)\/history$/, // เข้าจากในบอร์ดของ stream นั้นเอง (ลิงก์ "ประวัติคำร้องปิดแล้วทั้งหมด") — หน้าพวกนี้ไม่มี subnav
  /^\/pm\/checklists\/new$/,   // เข้าจากปุ่ม "สร้างแม่แบบ"/"ทำสำเนา" ในหน้า /pm/checklists (ซึ่งเข้าจากเมนู "เครื่องมือ" ของ /pm)
  /^\/tv$/,                   // หน้าเล่นของทีวีจอประชาสัมพันธ์ (สาธารณะ เปิดจากทีวี/แอป APK) — ไม่ใช่หน้าของเจ้าหน้าที่
  /^\/styleguide$/,              // หน้าอ้างอิงดีไซน์ สำหรับคนพัฒนา ไม่ใช่เมนูผู้ใช้
  /^\/settings\/employees$/,     // stub ที่ redirect ไป /settings (ของเดิมย้ายไปเป็นแท็บแล้ว)
  /^\/settings\/(ticket-system|holidays|request-streams)$/, // stub ที่ redirect ไป /settings/service-desk?tab=… (ADR 0023 — บุ๊กมาร์ก/ลิงก์เก่าต้องไม่ตาย)
  /^\/profile$/,                 // อยู่ในเมนูโปรไฟล์ (ProfileMenu ใช้ router ไม่ใช่ <Link href>)
  /^\/kpi\/present$/,            // โหมดนำเสนอ — เข้าจากปุ่ม "นำเสนอ" บน /kpi และบนใบ KPI ทุกข้อ
  /^\/reports\/ideas\/present$/, // โหมดนำเสนอไอเดีย — เข้าจากปุ่ม "นำเสนอ" บน /reports/ideas และ /ideas
  /^\/signage\/report$/,        // รายงานการออกอากาศ — เข้าจากปุ่ม "รายงาน" ในส่วนสรุปของ /signage (ชุด C)
];

test("ไม่มีหน้าหาย: ทุกหน้าใน (main) เข้าถึงได้จากเมนู", () => {
  const orphans = [...allRoutes]
    .filter((r) => !navHrefs.has(r))
    .filter((r) => !OFF_MENU_OK.some((re) => re.test(r)))
    .sort();
  assert.deepEqual(
    orphans,
    [],
    `หน้าเหล่านี้ยังอยู่ในระบบแต่ไม่มีทางเข้าจากเมนูใดเลย — เพิ่มทางเข้าในเมนู/แท็บ/hub ` +
      `หรือถ้าตั้งใจให้เข้าจากในหน้าอื่นเท่านั้น ให้ใส่เหตุผลใน OFF_MENU_OK: ${orphans.join(", ")}`
  );
});
