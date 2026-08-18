import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { CAT_SWATCH } from "./room-palette";

/**
 * กฎ UI ที่ตรวจด้วยสายตาไม่ไหวแล้ว — สแกนไฟล์แทน
 *
 * ทั้งสามข้อเป็นกฎที่เขียนไว้ใน DESIGN.md และเคยถูกละเมิดมาแล้วจริง
 * เทสต์นี้จับตอน `npm test` ไม่ต้องรอให้เจอตอนใช้งาน
 */

const norm = (p: string) => p.split(path.sep).join("/");

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p);
    return /\.tsx?$/.test(p) ? [norm(p)] : [];
  });
}

const FILES = walk("src").filter((f) => !/\.test\.tsx?$/.test(f));
const read = (f: string) => fs.readFileSync(f, "utf8");
/** ตัดคอมเมนต์ออกก่อนตรวจ — กฎที่เขียนอธิบายไว้ในคอมเมนต์ไม่ใช่การละเมิด */
const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("ห้ามใช้ window.confirm / alert / prompt — ใช้ useConfirm() หรือ <ConfirmDialog> (DESIGN.md §11)", () => {
  // ต้องจับ `confirm(...)` เปล่า ๆ ด้วย ไม่ใช่แค่ `window.confirm(...)` — ของเดิมจับแค่แบบมี window
  // นำหน้า ทำให้อีกหลายไฟล์หลุดมาได้ทั้งที่ผิดกฎเดียวกัน
  // ยกเว้นตอนที่มาจาก useConfirm() (เป็น promise ต้องมี await นำหน้า) และ property ของ object
  const ALLOW = new Set<string>([
    // beforeunload/popstate ต้องตัดสินใจแบบ synchronous — dialog ที่เป็น promise ใช้แทนไม่ได้จริง ๆ
    "src/hooks/use-unsaved-changes-guard.ts",
  ]);
  /**
   * ค้างไว้: ยังเป็น `confirm()` ของเบราว์เซอร์ รอแปลงเป็น useConfirm() ทีละไฟล์
   * (แต่ละไฟล์ต้องเพิ่ม hook + render {dialog} ในตำแหน่งที่ถูกต้องของ JSX ทำรวดเดียวเสี่ยงพัง)
   * ❗ ลบออกทีละไฟล์เมื่อแปลงเสร็จ ห้ามเพิ่มไฟล์ใหม่เข้าไป
   */
  // ทุกไฟล์แปลงเป็น useConfirm() หมดแล้ว (ส.ค. 2569) — เหลือ set นี้ไว้เผื่อมีไฟล์ใหม่หลุดเข้ามา
  // อีก ต้องแปลงทันทีที่เขียน ห้ามใส่ชื่อไฟล์ใหม่เข้ามาพัก
  const PENDING = new Set<string>([]);
  const bad: string[] = [];
  for (const f of FILES) {
    if (ALLOW.has(f) || PENDING.has(f)) continue;
    const src = code(f);
    if (/\bwindow\.(confirm|alert|prompt)\s*\(/.test(src)) { bad.push(f); continue; }
    // `confirm(` / `alert(` / `prompt(` ที่ไม่ได้นำหน้าด้วย await, ., หรือชื่อฟังก์ชันอื่น
    if (/(^|[^.\w])(confirm|alert|prompt)\s*\(/m.test(src.replace(/await\s+(confirm|prompt)\s*\(/g, "AWAITED("))) {
      bad.push(f);
    }
  }
  assert.deepEqual(bad, [], "กล่องของเบราว์เซอร์ไม่เข้าธีม บล็อกเธรด และผู้ใช้ปิดถาวรได้:\n  " + bad.join("\n  "));
});

test("กราฟห้ามใช้ contentStyle ของ Recharts — ต้องใช้ <ChartTooltip> (DefaultTooltipContent ฮาร์ดโค้ด color: entry.color || '#000' ทำให้แท่งที่ลงสีผ่าน <Cell> ตัวเลขในกล่อง tooltip ดำสนิท)", () => {
  const bad = FILES.filter((f) => /\.tsx$/.test(f) && /from ["']recharts["']/.test(code(f)) && /<Tooltip[^]*?contentStyle/.test(code(f)));
  assert.deepEqual(bad, [], "ใช้ content={<ChartTooltip .../>} จาก @/components/ui/chart-tooltip แทน contentStyle:\n  " + bad.join("\n  "));
});

test("กราฟแท่ง/เส้นที่มี <Tooltip> ต้องส่ง cursor (ไม่ส่ง = Recharts วาดสี่เหลี่ยมเทาทึบทับกราฟตอนชี้เมาส์)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!/\.tsx$/.test(f)) continue;
    const src = code(f);
    if (!/from ["']recharts["']/.test(src)) continue;
    if (!/<(BarChart|LineChart|AreaChart)\b/.test(src)) continue;
    if (!/<Tooltip\b/.test(src)) continue;
    if (/<Tooltip[^]*?cursor\s*=/.test(src)) continue;
    bad.push(f);
  }
  assert.deepEqual(bad, [], "ใส่ cursor={CHART_CURSOR} (หรือ CHART_CURSOR_LINE) จาก @/components/ui/chart-tooltip:\n  " + bad.join("\n  "));
});

test("กราฟห้ามฮาร์ดโค้ดสี hex — ต้องมาจาก src/lib/chart-palette.ts (บั๊กสีโหมดสว่างค้างในโหมดมืด)", () => {
  const charts = FILES.filter((f) => /charts?\.tsx$/.test(f) && !/chart-palette/.test(f));
  const bad: string[] = [];
  for (const f of charts) {
    const src = code(f);
    // category-chart ใช้ ramp 15 สีแบบ categorical ซึ่งเป็นกลางต่อธีมอยู่แล้ว — ยกเว้นโดยตั้งใจ
    if (/category-chart/.test(f)) continue;
    if (/(fill|stroke)\s*=\s*["']#[0-9a-fA-F]{3,8}["']/.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, [], "ใช้ CHART_COLOR / CHART_SERIES / CHART_STATUS_COLOR แทน:\n  " + bad.join("\n  "));
});

test("grid ที่มี sm:/md:/lg:/xl:grid-cols-N ต้องมี grid-cols-N ฐานด้วย (DESIGN.md §5)", () => {
  // ต่ำกว่า breakpoint แรก ถ้าไม่มี grid-cols-N ฐาน เบราว์เซอร์สร้าง implicit track แบบ
  // auto-size ตามเนื้อหา (เหมือน min-content ทั้งแถว) ไม่ยอมหดตามจอเลย — หนักกว่า "1fr เปล่า"
  // เสียอีก เจอจริง 56 จุดทั่วระบบพร้อมกัน (ธ.ค. 2569) จากการ copy pattern เดิมต่อ ๆ กันมา
  const bad: string[] = [];
  const CLASS_STR_RE = /"([^"]*\bgrid\b[^"]*)"/g;
  const BP_COLS_RE = /(?:^|\s)(?:sm|md|lg|xl|2xl):grid-cols-\d+/;
  const BARE_COLS_RE = /(?:^|\s)grid-cols-(?:\d+|\[)/;
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    let m: RegExpExecArray | null;
    while ((m = CLASS_STR_RE.exec(src))) {
      const cls = m[1];
      if (!BP_COLS_RE.test(cls)) continue;
      if (BARE_COLS_RE.test(cls)) continue;
      bad.push(`${f}: "${cls}"`);
    }
  }
  assert.deepEqual(bad, [], "เติม grid-cols-1 (หรือ grid-cols-[...]) ต่อจาก grid เสมอ:\n  " + bad.join("\n  "));
});

test("grid-cols/grid-rows แบบ arbitrary ([...]) ห้ามมี fr เปล่าไม่ห่อ minmax(0, ...) (DESIGN.md §5)", () => {
  // bare Nfr มี min-width เป็น auto (min-content) ตาม spec — คอลัมน์นั้นไม่ยอมหดต่ำกว่าเนื้อหาข้างใน
  // ถ้าเนื้อหา (กราฟ/ตาราง/ข้อความยาว) ไม่ยอมหดเอง กลายเป็นดันทั้งหน้าล้นแนวนอน เจอจริงพร้อมกันหลายจุด
  // (ส.ค. 2569) เพราะแพตเทิร์นนี้ถูก copy ต่อ ๆ กันมาโดยไม่รู้ตัว — ห่อด้วย minmax(0, ...) เสมอ
  // สแกนตรงจากซอร์ส (ไม่ผ่าน CLASS_STR_RE ด้านบนที่จับเฉพาะ double-quoted string) เพราะบางจุดเขียนเป็น
  // template literal (`grid-cols-[...] ${cond}`) หรือผ่าน cn(cond ? "..." : "...")
  const bad: string[] = [];
  const GRID_BRACKET_RE = /grid-(?:cols|rows)-\[([^\]]*)\]/g;
  const BARE_FR_TOKEN_RE = /^\d*\.?\d+fr$/;
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    let m: RegExpExecArray | null;
    while ((m = GRID_BRACKET_RE.exec(src))) {
      for (const token of m[1].split("_")) {
        if (BARE_FR_TOKEN_RE.test(token)) { bad.push(`${f}: grid-cols-[${m[1]}] → "${token}"`); break; }
      }
    }
  }
  assert.deepEqual(bad, [], "ห่อ fr ด้วย minmax(0, ...) เช่น minmax(0,1fr) แทน 1fr เปล่า:\n  " + bad.join("\n  "));
});

test("ปุ่มที่มีแต่ไอคอนลบต้องมี aria-label เจาะจง (DESIGN.md §6)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = read(f);
    // หา <button …>…<Trash2 …/>…</button> ที่ไม่มีข้อความและไม่มี aria-label
    const re = /<button\b([^>]*)>([\s\S]{0,400}?)<\/button>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const attrs = m[1];
      const body = m[2];
      if (!/<Trash2\b/.test(body)) continue;
      if (/aria-label/.test(attrs)) continue;
      // มีข้อความไทย/อังกฤษอยู่ในปุ่มด้วย = ไม่ใช่ปุ่มไอคอนล้วน
      // ต้องนับข้อความที่อยู่ใน JSX expression ด้วย เช่น {loading ? "กำลังลบ…" : "ลบคลิป"}
      const text = body.replace(/<[^>]*>/g, "");
      if (/[฀-๿a-zA-Z]/.test(text)) continue;
      bad.push(`${f} (บรรทัด ${src.slice(0, m.index).split("\n").length})`);
    }
  }
  assert.deepEqual(bad, [], "ปุ่มไอคอนต้องบอกว่าจะลบอะไร เช่น `ลบรายการชำรุด ${assetId}`:\n  " + bad.join("\n  "));
});

test("Select/DatePicker trigger ต้องมี min-w-0 คู่กับ truncate (DESIGN.md §3 — เจอบั๊กจริง ส.ค. 2569: ช่องยาวดันล้นขอบจอมือถือ)", () => {
  // flex item ที่ไม่มี min-w-0 จะไม่ยอมหดต่ำกว่าความกว้างเนื้อหา ทำให้ truncate ไม่มีผลจริง
  // เช็คแบบรายบรรทัด (ทั้งสองจุดที่แก้ใส่ min-w-0/truncate ไว้ในสตริง className บรรทัดเดียวกัน)
  const targets = ["src/components/ui/select.tsx", "src/components/ui/date-picker.tsx"];
  const bad: string[] = [];
  for (const f of targets) {
    const lines = code(f).split("\n");
    lines.forEach((line, i) => {
      if (/\btruncate\b/.test(line) && !/min-w-0/.test(line)) bad.push(`${f}:${i + 1}: "${line.trim().slice(0, 100)}"`);
    });
  }
  assert.deepEqual(bad, [], "ใส่ min-w-0 คู่กับ truncate เสมอ ไม่งั้นข้อความยาวจะดันกล่องล้นจอ:\n  " + bad.join("\n  "));
});

test("SignaturePad/ImageLightbox ต้องใช้ createPortal สำหรับ fullscreen overlay (บั๊กจริง ส.ค. 2569: Dialog มี transform ทำให้ position:fixed ถูกขังในกรอบ dialog แทนที่จะเต็มจอจริง)", () => {
  const targets = ["src/components/repairs/signature-pad.tsx", "src/components/ui/image-lightbox.tsx"];
  const bad = targets.filter((f) => !/from ["']react-dom["']/.test(code(f)) || !/createPortal/.test(code(f)));
  assert.deepEqual(bad, [], "overlay เต็มจอที่ซ้อนอยู่ใน Dialog ต้อง portal ไป document.body:\n  " + bad.join("\n  "));
});

test("overlay ที่ portal ไป document.body ต้องมี pointer-events-auto (บั๊กจริง ส.ค. 2569: Radix Dialog ตั้ง pointer-events:none ทั้ง body ทำให้เซ็นลายเซ็นเต็มจอไม่ได้)", () => {
  // Radix Dialog โหมด modal ตั้ง `pointer-events: none` ที่ <body> แล้วเปิดคืนเฉพาะใน DialogContent
  // overlay ที่ portal ไป body จึงอยู่นอกวงนั้น ต้องประกาศ pointer-events-auto เองเสมอ
  const targets = ["src/components/repairs/signature-pad.tsx", "src/components/ui/date-picker.tsx"];
  const bad = targets.filter((f) => !/pointer-events-auto/.test(code(f)));
  assert.deepEqual(bad, [], "เติม pointer-events-auto ที่ตัว overlay:\n  " + bad.join("\n  "));
});

test("control ทุกตัวใน ui/ ที่รับ id ต้องเรียก useFieldControl (ไม่งั้น <Label htmlFor> ของ Field ชี้ไป id ที่ไม่มีจริง)", () => {
  // เจอจริง ส.ค. 2569: DatePicker กับ Select ไม่ได้เรียก แล้วยังตั้ง aria-label สำรองจาก placeholder
  // ทับชื่อจาก <Label> อีก → ช่องวันที่ทุกช่องในฟอร์มชื่อ "เลือกวันที่" เหมือนกันหมด แยกไม่ออก
  const targets = [
    "src/components/ui/input.tsx",
    "src/components/ui/textarea.tsx",
    "src/components/ui/select.tsx",
    "src/components/ui/date-picker.tsx",
  ];
  const bad = targets.filter((f) => !/useFieldControl\s*\(/.test(code(f)));
  assert.deepEqual(bad, [], "เรียก useFieldControl(id) แล้วส่ง id/aria-describedby ลงไปที่ control:\n  " + bad.join("\n  "));
});

test("ฟอร์ม on-site ต้องมีที่เดียว — ห้ามเรียก createMaintenanceVisit ตรงจาก component (ข้อมูลจะขาดคนละแบบ)", () => {
  // เดิม open-repair-dialog เรียกเองด้วยฟิลด์แค่ 3 ช่อง ใบงานที่สร้างจากทางนั้นจึงไม่มีเวลานัด/
  // ชื่อช่าง/ลายเซ็น และ vendorId เป็น null — ทุกที่ต้องผ่าน submitVisitForm() ใน visit-fields.tsx
  const bad = FILES.filter((f) =>
    f.startsWith("src/components/") &&
    f !== "src/components/maintenance/visit-fields.tsx" &&
    /\bcreateMaintenanceVisit\s*\(/.test(code(f))
  );
  assert.deepEqual(bad, [], "ใช้ submitVisitForm() จาก components/maintenance/visit-fields.tsx แทน:\n  " + bad.join("\n  "));
});

test("ใบยืมที่ IT สร้างเองต้องออก trackToken เหมือนใบจากฟอร์มสาธารณะ (ไม่งั้นแชร์ลิงก์ติดตาม/ค้นที่ /service ไม่ได้)", () => {
  // /track-loan/[token] และ track-lookup.ts หาใบยืมด้วย trackToken/requestGroupToken เท่านั้น
  // ใบที่ไม่มี token จึงเข้าไม่ถึงเลย — เจอจริง ส.ค. 2569
  const src = code("src/lib/actions/loans.ts");
  const body = src.slice(src.indexOf("export async function createLoanDirect"));
  assert.ok(/trackToken/.test(body.slice(0, 2500)), "createLoanDirect ต้องสร้าง trackToken ตอน create");
});

test("issueStock ต้องเขียน issueType ลงไปเสมอ ไม่ปล่อย null (รายงานที่กรองที่ระดับ DB ตีความ null ไม่เหมือนกัน)", () => {
  const src = code("src/lib/actions/stock.ts");
  const body = src.slice(src.indexOf("export async function issueStock("));
  assert.ok(/issueType:\s*input\.issueType\s*\?\?\s*"internal"/.test(body.slice(0, 900)),
    "issueStock ต้องตั้งค่าตั้งต้น issueType เป็น \"internal\"");
});

test("format วันที่/เวลา ต้องระบุ timeZone เสมอ (Vercel รัน UTC ผู้ใช้ UTC+7 → เวลาเพี้ยน 7 ชม. + hydration mismatch)", () => {
  // เจอจริงจากสวีป prod ส.ค. 2569: React error #418 ใน 11 หน้า และเนื้อหาที่ render ฝั่ง server
  // โชว์เวลาผิดไป 7 ชั่วโมง — dev ไม่เจอเพราะเครื่อง dev อยู่โซนไทยอยู่แล้ว
  const bad: string[] = [];
  for (const f of FILES) {
    const lines = code(f).split("\n");
    lines.forEach((line, i) => {
      if (!/toLocale(String|DateString|TimeString)\s*\(/.test(line)) return;
      if (/timeZone/.test(line)) return;
      // สนใจเฉพาะที่ format วันที่/เวลา — toLocaleString ของตัวเลขล้วนไม่เกี่ยวกับโซนเวลา
      if (!/(hour|minute|second|day|month|year|weekday)\s*:/.test(line)) return;
      bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], "ใส่ timeZone: TH_TIME_ZONE (จาก @/lib/utils) ในตัวเลือกของ toLocale*:\n  " + bad.join("\n  "));
});

test("ห้ามอ่าน window/localStorage ใน initial state ของ useState (โครง HTML server≠client = hydration mismatch)", () => {
  // เจอจริงบน prod ส.ค. 2569: event-calendar ตั้งค่าเริ่มต้นจาก window.innerWidth
  // → server ได้ "month" client จอแคบได้ "list" = React error #418 ทั้ง 3 หน้าปฏิทิน
  // ต้องเริ่มด้วยค่าเดียวกับ server แล้วค่อยสลับใน useEffect หลัง mount
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    const re = /useState[^(]*\(\s*(?:\(\)\s*=>)?[^;]{0,200}?(window\.(innerWidth|innerHeight|matchMedia)|localStorage\.getItem)/g;
    if (re.test(src)) bad.push(f);
  }
  assert.deepEqual(bad, [], "ย้ายไปอ่านใน useEffect หลัง mount แทน:\n  " + bad.join("\n  "));
});

/**
 * ห้องเซิร์ฟเวอร์ (Rack/IPAM/Floorplan) ย้ายจาก "มืดคงที่ทั้งสองโหมด" ไปตามธีมของแอปจริง ๆ
 * ผ่านชั้น token --rk-* แล้ว (ดู src/lib/room-palette.ts + globals.css) — ไฟล์ใน PENDING
 * คือของที่ยังไม่ย้าย ลบออกทีละไฟล์เมื่อย้ายเสร็จ ห้ามเพิ่มไฟล์ใหม่เข้าไป
 *
 * ข้อยกเว้นถาวร (ROOM_ALLOW) — แผนที่แคมปัส 3 มิติ (campus-3d/*) ตั้งใจ**มืดคงที่** ไม่ตามธีม
 * ต่างจากทุกหน้าอื่นใน /network/*: มันคือ HUD คุมฉาก WebGL ที่วาดจักรวาล/แสงไฟจริงด้วย material
 * สีตายตัวของ three.js ซึ่ง parse `hsl(var(--x))` ไม่ได้ ต้องฉีด palette สดเข้า material +
 * สร้าง canvas texture ใหม่ทุกครั้งที่สลับธีม (ความเสี่ยงสูง ตรวจด้วยตาไม่ได้ในสภาพแวดล้อมนี้)
 * และ HUD ที่ลอยทับต้องมืดตามฉากเสมอ ไม่งั้นจะได้แผงสว่างลอยอยู่บนอวกาศมืด — ดูคอมเมนต์เต็มที่
 * campus-3d-map.tsx บรรทัดบนสุดของ component
 */
const ROOM_GLOBS = /^src\/(app\/\(main\)\/network|components\/network)\//;
const ROOM_ALLOW = new Set([
  "src/components/network/campus-3d/campus-scene.ts",
  "src/components/network/campus-3d/campus-3d-map.tsx",
  "src/components/network/campus-3d/scene-data.ts",
]);
const ROOM_PENDING = new Set<string>([]);

test("ห้องเซิร์ฟเวอร์ (network/**) ห้ามฮาร์ดโค้ดสี hex — ต้องมาจาก src/lib/room-palette.ts (--rk-*)", () => {
  const bad = FILES.filter((f) =>
    ROOM_GLOBS.test(f) && !ROOM_ALLOW.has(f) && !ROOM_PENDING.has(f) && /#[0-9a-fA-F]{3,8}\b/.test(code(f))
  );
  assert.deepEqual(bad, [], "ใช้ token --rk-* ผ่าน src/lib/room-palette.ts แทน (สีดิบจะค้างเป็นค่าของโหมดเดียว):\n  " + bad.join("\n  "));
});

test("ห้องเซิร์ฟเวอร์ (network/**) ห้ามใช้ Tailwind สีตายตัว (slate/zinc/gray/neutral/stone/cyan) — ล็อกความสว่างไว้ ตามธีมไม่ได้", () => {
  const PALETTE_RE = /\b(?:text|bg|border|from|via|to|ring|shadow|fill|stroke|decoration|outline|divide|accent)-(?:slate|zinc|gray|neutral|stone|cyan)-\d{2,3}\b/;
  const bad = FILES.filter((f) =>
    ROOM_GLOBS.test(f) && !ROOM_ALLOW.has(f) && !ROOM_PENDING.has(f) && PALETTE_RE.test(code(f))
  );
  assert.deepEqual(bad, [], "ใช้ token --rk-* (เช่น --rk-chassis-ink, --rk-hud-accent) แทน:\n  " + bad.join("\n  "));
});

test("--rk-cat-* ใน globals.css ต้องตรงกับ CAT_SWATCH ใน room-palette.ts (กัน 3D กับหน้าเว็บสีหลุดกัน)", () => {
  const css = read("src/app/globals.css");
  function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    s /= 100; l /= 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(255 * f(0)), Math.round(255 * f(8)), Math.round(255 * f(4))];
  }
  // .room-scope ถูกเขียนทับ token เป็นสองบล็อกแยก (chrome ทั่วไป + วัสดุ --rk-*) ต่อธีม
  // ต้องหาบล็อกที่มี --rk-cat-* อยู่จริง ไม่ใช่บล็อกแรกที่เจอ (ซึ่งเป็นบล็อก chrome ที่ไม่มี --rk-cat)
  function extractBlock(scopeSelectorRe: RegExp): Record<string, [number, number, number]> {
    const blocks = css.match(new RegExp(scopeSelectorRe.source + "[^{]*\\{[^}]*\\}", "g")) ?? [];
    const block = blocks.find((b) => /--rk-cat-/.test(b));
    assert.ok(block, "หาบล็อก .room-scope ที่มี --rk-cat-* ไม่เจอใน globals.css — โครงสร้างไฟล์เปลี่ยนไปหรือเปล่า?");
    const out: Record<string, [number, number, number]> = {};
    const re = /--(rk-cat-[a-z]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/g;
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(block!))) out[mm[1]] = hslToRgb(Number(mm[2]), Number(mm[3]), Number(mm[4]));
    return out;
  }
  const darkCss = extractBlock(/\.dark \.room-scope/);
  const lightCss = extractBlock(/:root:not\(\.dark\) \.room-scope/);

  const hexToRgb = (h: number): [number, number, number] => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const bad: string[] = [];
  for (const [key, swatch] of Object.entries(CAT_SWATCH)) {
    const token = swatch.token.replace(/^--/, "");
    for (const [label, cssMap, wantHex] of [
      ["dark", darkCss, swatch.dark],
      ["light", lightCss, swatch.light],
    ] as const) {
      const rgbCss = cssMap[token];
      if (!rgbCss) { bad.push(`${key} (${label}): ไม่มี --${token} ใน globals.css`); continue; }
      const rgbHex = hexToRgb(wantHex);
      const diff = rgbCss.map((v, i) => Math.abs(v - rgbHex[i]));
      if (diff.some((d) => d > 2)) bad.push(`${key} (${label}): CSS ${rgbCss} ≠ CAT_SWATCH ${rgbHex}`);
    }
  }
  assert.deepEqual(bad, [], "ค่า --rk-cat-* ใน globals.css กับ CAT_SWATCH ใน room-palette.ts หลุดกัน:\n  " + bad.join("\n  "));
});

/**
 * prop ของ <DataTable> ที่อยู่ใน dependency array ของ `filtered` useMemo (data-table.tsx)
 * ถ้าตัวไหนถูกส่งเป็น literal ใหม่ทุก render **และ** หน้านั้นส่ง onFilteredChange ด้วย
 * → filtered ไม่มีวันนิ่ง → effect ยิง onFilteredChange ทุก render → setState → re-render → วนไม่จบ
 * → React throw "Maximum update depth exceeded" (บั๊กจริงที่ /reports/acquisitions เจอสองรอบ:
 *    รอบแรกจาก columns/dateRange รอบสองจาก searchText/statusOf ที่แก้ตกไป)
 */
const FILTERED_DEP_PROPS = ["data", "statusOf", "searchText", "columns", "dateRange"] as const;

test("รายชื่อ prop ใน FILTERED_DEP_PROPS ต้องตรงกับ dependency array ของ filtered useMemo ใน data-table.tsx", () => {
  // กันเทสต์ข้างล่างล้าสมัยเงียบ ๆ — ถ้ามีคนเพิ่ม/ลบ deps ของ filtered แล้วไม่มาอัปเดตที่นี่
  // เทสต์ข้างล่างจะยังเขียวทั้งที่กฎเปลี่ยนไปแล้ว
  // ต้องยึดกับ `const filtered = useMemo(` ให้ชัด — ในไฟล์มี useMemo ตัวอื่น (colOptions) ที่ deps
  // ขึ้นต้นด้วย data เหมือนกัน ถ้าจับหลวมจะไปโดนตัวนั้นแทนแล้วเทสต์เขียวผิด ๆ
  const src = code("src/components/ui/data-table.tsx");
  const m = /const filtered = useMemo\([\s\S]*?\}, \[([\s\S]*?)\]\);/.exec(src);
  assert.ok(m, "หา dependency array ของ filtered useMemo ใน data-table.tsx ไม่เจอ — เทสต์นี้ต้องอัปเดตตาม");
  const deps = m![1].split(",").map((s) => s.trim()).filter(Boolean);
  const missing = FILTERED_DEP_PROPS.filter((p) => !deps.includes(p));
  assert.deepEqual(missing, [], `deps ของ filtered เปลี่ยนไปแล้ว (ตอนนี้: ${deps.join(", ")}) — อัปเดต FILTERED_DEP_PROPS ในไฟล์เทสต์นี้ให้ตรงกัน`);
});

test("<DataTable> ที่ใช้ onFilteredChange ห้ามส่ง prop ที่อยู่ใน deps ของ filtered เป็น literal ตรง ๆ — ต้องห่อ useMemo/useCallback", () => {
  // ตารางที่ไม่มี onFilteredChange ส่ง literal ได้ (แค่คำนวณซ้ำเปล่า ๆ ไม่ถึงกับพัง)
  // เพราะไม่มีฝั่งที่ setState กลับเข้า parent จึงไม่เกิดลูป
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    if (!/<DataTable\b/.test(src)) continue;
    if (!/\bonFilteredChange=/.test(src)) continue;
    for (const prop of FILTERED_DEP_PROPS) {
      if (prop === "data") continue; // data มาจาก props/state ของหน้าอยู่แล้ว ไม่เคยเป็น literal
      // literal = object {{, array {[, หรือ arrow function {(
      const re = new RegExp(`\\b${prop}=\\{(\\{|\\[|\\()`);
      if (re.test(src)) bad.push(`${f}: ${prop}={…} เป็น literal คู่กับ onFilteredChange`);
    }
  }
  assert.deepEqual(bad, [], "ห่อด้วย useMemo/useCallback แล้วส่งตัวแปรเข้าไปแทน literal ตรง ๆ:\n  " + bad.join("\n  "));
});

test("--border-strong ต้องผ่าน 3:1 บนการ์ดทั้งสองโหมด (WCAG 1.4.11 — ขอบคือสิ่งเดียวที่บอกว่านี่คือปุ่ม)", () => {
  // ผู้ใช้แจ้งว่า "กรอบจางมาก มองไม่ออกว่าเป็นปุ่ม" — วัดจริงแล้ว --border เดิมได้ 1.41:1 (light)
  // และ 1.24:1 (dark) ซึ่งตกเกณฑ์ทั้งคู่ · เทสต์นี้กันไม่ให้ใครปรับค่ากลับไปจางจนตกเกณฑ์อีก
  const css = read("src/app/globals.css");
  const hslToRgb = (h: number, s: number, l: number) => {
    s /= 100; l /= 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(255 * v));
  };
  const lum = (rgb: number[]) => {
    const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: number[], b: number[]) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const pick = (re: RegExp) => {
    const m = re.exec(css);
    assert.ok(m, `หา token ไม่เจอ: ${re}`);
    return m![1].trim().split(/\s+/).map((v) => parseFloat(v)) as [number, number, number];
  };
  const bad: string[] = [];
  const lightStrong = pick(/:root\s*\{[\s\S]*?--border-strong:\s*([^;]+);/);
  const darkStrong = pick(/\.dark\s*\{[\s\S]*?--border-strong:\s*([^;]+);/);
  const lightCard = pick(/:root\s*\{[\s\S]*?--card:\s*([^;]+);/);
  const darkCard = pick(/\.dark\s*\{[\s\S]*?--card:\s*([^;]+);/);
  const rl = ratio(hslToRgb(...lightStrong), hslToRgb(...lightCard));
  const rd = ratio(hslToRgb(...darkStrong), hslToRgb(...darkCard));
  if (rl < 3) bad.push(`light: ${rl.toFixed(2)}:1`);
  if (rd < 3) bad.push(`dark: ${rd.toFixed(2)}:1`);
  assert.deepEqual(bad, [], "--border-strong เทียบกับ --card ต้อง >= 3:1 แต่ได้:\n  " + bad.join("\n  "));
});

test("ลูกบิดสวิตช์ (role=switch) ต้องกำหนดตำแหน่งด้วย left-* ไม่ใช่ translate-x-* (บั๊กจริง: ลูกบิดล้นออกนอกราง ~19px)", () => {
  // <button> มี text-align:center จาก UA stylesheet และ Tailwind preflight ไม่ได้ override
  // ลูกบิดที่ absolute แต่ไม่มี left จึงเริ่มจาก static position กลางราง ไม่ใช่ขอบซ้าย
  // แล้ว translate-x ต่อจากตรงนั้น → หลุดออกนอกราง (เจอจริงที่ loanable-toggle.tsx)
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    if (!/role="switch"/.test(src)) continue;
    // ดึงค่า className ออกมาทีละอัน (ทั้ง template literal และ string ธรรมดา) แล้วค่อยตรวจ
    // — จะสแกนรวดเดียวทั้งไฟล์ไม่ได้ เพราะ ${cond ? "a" : "b"} มี " อยู่ข้างใน ทำให้ตัดคำผิดจุด
    const classNames = [
      ...[...src.matchAll(/className=\{`([^`]*)`\}/g)].map((m) => m[1]),
      ...[...src.matchAll(/className="([^"]*)"/g)].map((m) => m[1]),
    ];
    for (const cls of classNames) {
      if (!/\babsolute\b/.test(cls)) continue;
      if (!/translate-x-/.test(cls)) continue;
      if (/\bleft-/.test(cls)) continue; // มี left- กำกับแล้ว = ตำแหน่งเริ่มต้นชัดเจน ไม่ใช่บั๊กนี้
      bad.push(`${f}: ลูกบิดใช้ translate-x- ขณะที่ absolute แต่ไม่มี left-`);
    }
  }
  assert.deepEqual(bad, [], "ใช้ left-<ระยะ> แทน translate-x- (ดูตัวอย่างที่ถูกใน settings/ticket-system):\n  " + bad.join("\n  "));
});

test("ทุก export ในไฟล์ \"use server\" ต้องมี guard (requireAuth/requireCap/requireAdmin/requireStaff) — export = RPC endpoint ที่เบราว์เซอร์เรียกได้", () => {
  // ไฟล์ "use server" ทุก export คือ endpoint สาธารณะ ไม่ใช่ฟังก์ชันภายใน
  // helper ที่ไม่มี guard ของตัวเอง (ให้ผู้เรียกตรวจสิทธิ์) ต้องย้ายออกไปไฟล์ที่ไม่ใช่ "use server"
  // เช่น src/lib/employees/unassign.ts ที่ใช้ import "server-only" แทน
  const ALLOW = new Set<string>([
    // ตั้งใจให้เรียกได้โดยไม่ล็อกอิน — มีคอมเมนต์อธิบายเหตุผลไว้ในไฟล์นั้น ๆ แล้ว
    "src/lib/actions/kb.ts:voteKbArticleFeedback",      // โหวตจากหน้า QR สาธารณะ
    "src/lib/actions/kb.ts:recordKbArticleView",        // นับวิวจากหน้า QR สาธารณะ
    "src/lib/actions/app-settings.ts:getAppSettings",   // /track, /report-issue, cron ที่ไม่มี session
    "src/lib/actions/track-lookup.ts:resolveTrackToken",// หน้าติดตามสาธารณะ (ต้องมี token)
    "src/lib/actions/login-guard.ts:signIn",            // ตัวล็อกอินเอง (มี throttle ในตัว)
    "src/lib/actions/users.ts:changeOwnPassword",       // เปลี่ยนรหัสตัวเอง (ผูกกับ session ผู้เรียก)
  ]);
  const GUARDS = /\b(requireAuth|requireCap|requireAdmin|requireStaff|getOperator)\s*\(/;
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.startsWith("src/lib/actions/")) continue;
    const raw = read(f);
    if (!/^\s*["']use server["']/m.test(raw)) continue;
    const src = code(f);

    // เก็บเนื้อฟังก์ชันทุกตัวในไฟล์ (ทั้ง export และ private) ไว้ก่อน
    // — action หลายตัวเป็น wrapper บาง ๆ ที่ไป requireCap ใน helper ส่วนตัวอีกที
    //   (เช่น issueStock → moveStock, sendToRepair → simpleStatusMove) ต้องนับว่ามี guard ด้วย
    const bodies = new Map<string, string>();
    const defRe = /(?:export\s+)?async\s+function\s+(\w+)/g;
    const marks: { name: string; at: number }[] = [];
    for (let m = defRe.exec(src); m; m = defRe.exec(src)) marks.push({ name: m[1], at: m.index });
    marks.forEach((mk, i) => bodies.set(mk.name, src.slice(mk.at, marks[i + 1]?.at ?? src.length)));

    const guarded = (name: string, seen = new Set<string>()): boolean => {
      if (seen.has(name)) return false;
      seen.add(name);
      const body = bodies.get(name);
      if (!body) return false;
      if (GUARDS.test(body)) return true;
      // ตามต่อไปยังฟังก์ชันในไฟล์เดียวกันที่ถูกเรียกจากตัวนี้ (ลึกได้เรื่อย ๆ แต่กันวนซ้ำด้วย seen)
      for (const callee of bodies.keys()) {
        if (callee !== name && new RegExp(`\\b${callee}\\s*\\(`).test(body) && guarded(callee, seen)) return true;
      }
      return false;
    };

    for (const mk of marks) {
      if (!new RegExp(`export\\s+async\\s+function\\s+${mk.name}\\b`).test(src)) continue;
      if (ALLOW.has(`${f}:${mk.name}`)) continue;
      if (!guarded(mk.name)) bad.push(`${f}:${mk.name}`);
    }
  }
  assert.deepEqual(bad, [], "เพิ่ม guard หรือย้ายออกจากไฟล์ \"use server\":\n  " + bad.join("\n  "));
});

/**
 * ═══ Phase 3 — สวีปสี hardcode ทั่วระบบ (theme/verdant-console) ═══
 * ตอนเริ่มธีม Verdant Console (2569-08) พบว่า 198 ไฟล์ hardcode สี Tailwind แบบตายตัว
 * (bg-blue-500, text-emerald-600 ฯลฯ) ไม่ได้ผ่าน token — เปลี่ยนแค่ globals.css จึงรีธีมได้แค่ครึ่งเดียว
 *
 * แพตเทิร์นเดียวกับ ROOM_PENDING ด้านบน: ใส่ทุกไฟล์ที่ยังไม่แก้เข้า PALETTE_PENDING ก่อน
 * แล้ว **ลบออกทีละไฟล์เมื่อกวาดเสร็จ** ห้ามเพิ่มไฟล์ใหม่เข้าไปพัก — ไฟล์ใหม่ที่เขียนหลังจากนี้ต้องใช้
 * token ตั้งแต่แรก ไม่งั้นเทสต์จะจับตอน `npm test` ทันที
 */
const PALETTE_PENDING = new Set<string>([
  "src/app/(main)/agent-computers/[deviceId]/page.tsx",
  "src/app/(main)/agent-computers/devices/page.tsx",
  "src/app/(main)/agent-computers/page.tsx",
  "src/app/(main)/assets/item/[assetId]/page.tsx",
  "src/app/(main)/assets/labels/label-generator.tsx",
  "src/app/(main)/assistant/chat.tsx",
  "src/app/(main)/budget/compare/page.tsx",
  "src/app/(main)/budget/expenses/expenses-client.tsx",
  "src/app/(main)/budget/page.tsx",
  "src/app/(main)/budget/planning/planning-client.tsx",
  "src/app/(main)/budget/projects/projects-client.tsx",
  "src/app/(main)/budget/reports/page.tsx",
  "src/app/(main)/contracts/page.tsx",
  "src/app/(main)/defects/page.tsx",
  "src/app/(main)/layout.tsx",
  "src/app/(main)/loans/[loanNo]/page.tsx",
  "src/app/(main)/loans/calendar/page.tsx",
  "src/app/(main)/loans/report/page.tsx",
  "src/app/(main)/logs/page.tsx",
  "src/app/(main)/network/floorplan/floor-editor.tsx",
  "src/app/(main)/network/floorplan/floorplan-viewer.tsx",
  "src/app/(main)/network/floorplan/floorplan-workspace.tsx",
  "src/app/(main)/network/ipam/ipam-grid.tsx",
  "src/app/(main)/pm/add-pm-modal.tsx",
  "src/app/(main)/pm/bulk-pm-modal.tsx",
  "src/app/(main)/pm/labels/pm-label-picker.tsx",
  "src/app/(main)/pm/pm-dashboard.tsx",
  "src/app/(main)/pm/record-result.tsx",
  "src/app/(main)/procurement/[requestNo]/page.tsx",
  "src/app/(main)/procurement/issue-item-dialog.tsx",
  "src/app/(main)/procurement/procurement-board.tsx",
  "src/app/(main)/procurement/procurement-inbox.tsx",
  "src/app/(main)/procurement/request-items-panel.tsx",
  "src/app/(main)/procurement/requisition-list.tsx",
  "src/app/(main)/profile/page.tsx",
  "src/app/(main)/repairs/[ticketNo]/page.tsx",
  "src/app/(main)/repairs/calendar/page.tsx",
  "src/app/(main)/repairs/component-report/page.tsx",
  "src/app/(main)/repairs/device-report/page.tsx",
  "src/app/(main)/repairs/page.tsx",
  "src/app/(main)/repairs/requests/board-filters.tsx",
  "src/app/(main)/repairs/requests/list-logic.ts",
  "src/app/(main)/repairs/requests/request-card.tsx",
  "src/app/(main)/repairs/requests/request-detail-panel.tsx",
  "src/app/(main)/repairs/requests/request-list.tsx",
  "src/app/(main)/repairs/requests/request-row.tsx",
  "src/app/(main)/repairs/requests/shared.ts",
  "src/app/(main)/repairs/requests/sla-bar.tsx",
  "src/app/(main)/reports/acquisitions/acquisitions-report.tsx",
  "src/app/(main)/reports/builder/report-filter-drawer.tsx",
  "src/app/(main)/reports/compliance/page.tsx",
  "src/app/(main)/reports/lifecycle/page.tsx",
  "src/app/(main)/reports/repair-requests/repair-requests-report.tsx",
  "src/app/(main)/rooms/page.tsx",
  "src/app/(main)/sessions/sessions-table.tsx",
  "src/app/(main)/settings/backup/backup-manager.tsx",
  "src/app/(main)/settings/sites/site-coords-form.tsx",
  "src/app/(main)/settings/storage/storage-view.tsx",
  "src/app/(main)/settings/ticket-form/ticket-form-client.tsx",
  "src/app/(main)/settings/ticket-system/ticket-system-client.tsx",
  "src/app/(main)/software/[id]/page.tsx",
  "src/app/(main)/software/compliance/compliance-report.tsx",
  "src/app/(main)/software/license-keys-dialog.tsx",
  "src/app/(main)/software/register/[registrationNo]/page.tsx",
  "src/app/(main)/software/register/register-status-badge.tsx",
  "src/app/(main)/software/sam-table.tsx",
  "src/app/(main)/software/software-dashboard.tsx",
  "src/app/(main)/stock/[id]/page.tsx",
  "src/app/(main)/stock/report/page.tsx",
  "src/app/(main)/stocktake/[sessionId]/page.tsx",
  "src/app/(main)/stocktake/page.tsx",
  "src/app/(main)/today/calendar/page.tsx",
  "src/app/loan-request/loan-device-picker.tsx",
  "src/app/loan-request/loan-request-form.tsx",
  "src/app/login/page.tsx",
  "src/app/pm/[token]/_components/service-history.tsx",
  "src/app/pm/[token]/page.tsx",
  "src/app/procurement-request/procurement-request-form.tsx",
  "src/app/report-issue/report-form.tsx",
  "src/app/service/combined-track-lookup.tsx",
  "src/app/service/page.tsx",
  "src/app/track-loan/track-loan-lookup.tsx",
  "src/app/track-request/track-request-lookup.tsx",
  "src/app/track/[token]/status-tracker.tsx",
  "src/app/track/track-lookup.tsx",
  "src/components/alerts/alerts-board.tsx",
  "src/components/assets/asset-actions.tsx",
  "src/components/assets/asset-card-grid.tsx",
  "src/components/assets/asset-documents.tsx",
  "src/components/assets/asset-list-table.tsx",
  "src/components/assets/asset-row-config.ts",
  "src/components/assets/asset-row-view.tsx",
  "src/components/assets/care-chips.tsx",
  "src/components/assets/component-bom.tsx",
  "src/components/assets/document-preview.tsx",
  "src/components/assets/inspection-panel.tsx",
  "src/components/assets/linked-asset-card.tsx",
  "src/components/assets/loanable-toggle.tsx",
  "src/components/assets/movement-timeline.tsx",
  "src/components/assets/open-repair-chip.tsx",
  "src/components/assets/printer-toner-history.tsx",
  "src/components/assets/problem-note-dialog.tsx",
  "src/components/assets/repair-count-badge.tsx",
  "src/components/assets/ups-battery-history.tsx",
  "src/components/compliance/compliance-sections.tsx",
  "src/components/contracts/related-contracts-card.tsx",
  "src/components/contracts/vendor-list-view.tsx",
  "src/components/dashboard/health-score-badge.tsx",
  "src/components/dashboard/warranty-alert.tsx",
  "src/components/dashboard/welcome-bar.tsx",
  "src/components/defects/report-defect-dialog.tsx",
  "src/components/health/health-summary.tsx",
  "src/components/health/rule-group.tsx",
  "src/components/kb/grill-with-docs-form.tsx",
  "src/components/kb/kb-list.tsx",
  "src/components/kb/qr-button.tsx",
  "src/components/layout/alert-bell.tsx",
  "src/components/layout/coming-soon.tsx",
  "src/components/layout/idle-logout.tsx",
  "src/components/layout/sidebar.tsx",
  "src/components/layout/topbar.tsx",
  "src/components/loans/loan-custody-dialog.tsx",
  "src/components/loans/loan-history-table.tsx",
  "src/components/loans/loan-request-link.tsx",
  "src/components/loans/loan-return-checklist.tsx",
  "src/components/loans/loans-view.tsx",
  "src/components/logs/logs-view.tsx",
  "src/components/maintenance/maintenance-list.tsx",
  "src/components/maintenance/visit-fields.tsx",
  "src/components/maintenance/visit-rounds.tsx",
  "src/components/network/port-panel.tsx",
  "src/components/network/rack-cabinet.tsx",
  "src/components/network/rack-elevation.tsx",
  "src/components/network/racks-view.tsx",
  "src/components/pm/pm-table.tsx",
  "src/components/procurement/issue-asset-extras.tsx",
  "src/components/procurement/old-asset-picker.tsx",
  "src/components/procurement/procurement-status-view.tsx",
  "src/components/procurement/procurement-ticket-body.tsx",
  "src/components/procurement/procurement-tracker.tsx",
  "src/components/procurement/stock-item-picker.tsx",
  "src/components/profile/signature-card.tsx",
  "src/components/repairs/dispatch-board-view.tsx",
  "src/components/repairs/open-repair-dialog.tsx",
  "src/components/repairs/repair-actions.tsx",
  "src/components/repairs/repair-active-table.tsx",
  "src/components/repairs/repair-approve-button.tsx",
  "src/components/repairs/repair-comments.tsx",
  "src/components/repairs/repair-history-table.tsx",
  "src/components/repairs/repairs-dashboard.tsx",
  "src/components/repairs/request-tracker.tsx",
  "src/components/repairs/signature-pad.tsx",
  "src/components/reports/asset-depreciation-table.tsx",
  "src/components/reports/depreciation-summary.tsx",
  "src/components/reports/maintenance-risk-table.tsx",
  "src/components/reports/period-report.tsx",
  "src/components/reports/pm-inspections-table.tsx",
  "src/components/reports/vendor-scorecard-table.tsx",
  "src/components/scan/barcode-scanner.tsx",
  "src/components/settings/bulk-workbook-import.tsx",
  "src/components/settings/custom-fields-tab.tsx",
  "src/components/settings/kb-category-tab.tsx",
  "src/components/settings/notify-channels-card.tsx",
  "src/components/settings/people-directory.tsx",
  "src/components/settings/restore-drill-chip.tsx",
  "src/components/settings/restore-drill-integrity-card.tsx",
  "src/components/settings/settings-client.tsx",
  "src/components/settings/vendor-tab.tsx",
  "src/components/shared/event-calendar.tsx",
  "src/components/stock/issue-stock-form.tsx",
  "src/components/stock/restock-banner.tsx",
  "src/components/stock/stock-dashboard.tsx",
  "src/components/stock/stock-ledger.tsx",
  "src/components/stock/stock-row-actions.tsx",
  "src/components/stock/stock-table.tsx",
  "src/components/stocktake/count-screen.tsx",
  "src/components/today/today-board.tsx",
  "src/components/ui/aurora-bg.tsx",
  "src/components/ui/data-table.tsx",
  "src/components/ui/futuristic-bg.tsx",
  "src/components/ui/image-lightbox.tsx",
  "src/components/ui/star-rating.tsx",
  "src/components/ui/stat-tile.tsx",
  "src/components/ui/step-tracker.tsx",
  "src/components/ui/tabs.tsx",
  "src/lib/loan-status.ts",
  "src/lib/maintenance-status.ts",
  "src/lib/procurement.ts",
  "src/lib/repair-outcome.ts",
  "src/lib/repair-status.ts",
  "src/lib/repair-type.ts",
  "src/lib/user-display.ts",
  "src/lib/wipe-method.ts",
]);
/**
 * ครอบทุกตระกูลสี Tailwind (ไม่ใช่แค่โทนเทาแบบ PALETTE_RE ของ ROOM_GLOBS ด้านบน)
 *
 * "violet" ต้องมีเลขเฉด (-500 ฯลฯ) ตามหลังเสมอถึงจะนับผิด — ต่างจากสีอื่นที่ไม่มีเฉดก็ผิดแล้ว
 * เพราะ tailwind.config.ts เพิ่ม key "violet" (ไม่มีเฉด) แม็ปไปที่ hsl(var(--violet)) โดยตั้งใจ
 * (ธีม Verdant Console ใช้เป็น secondary accent) `text-violet`/`border-violet/30` จึงเป็น token
 * ที่ถูกต้องแล้ว ส่วน `violet-500`/`violet-600` ยังเป็นสีตายตัวจากพาเลตของ Tailwind ต้องห้ามเหมือนเดิม
 */
const ANY_PALETTE_RE =
  /\b(?:text|bg|border|from|via|to|ring|fill|stroke|shadow|divide|outline|decoration|accent|caret|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?|violet-\d{2,3})\b/;

test("ห้ามใช้ Tailwind palette utility ตายตัวนอก PALETTE_PENDING (ธีม Verdant Console — ต้องใช้ token)", () => {
  const bad = FILES.filter((f) =>
    !PALETTE_PENDING.has(f) && !ROOM_ALLOW.has(f) && ANY_PALETTE_RE.test(code(f))
  );
  assert.deepEqual(bad, [],
    "ใช้ token สีของธีม (bg-primary, text-muted-foreground, border-border ฯลฯ) หรือ helper ที่มีอยู่ " +
    "(chart-palette.ts / room-palette.ts / badge variant) แทน — ถ้าเป็นไฟล์เก่าที่ยังไม่ถึงคิวกวาด " +
    "ให้เพิ่มชื่อเข้า PALETTE_PENDING ชั่วคราว ห้ามเพิ่มไฟล์ที่เพิ่งเขียนใหม่เข้าไป:\n  " + bad.join("\n  "));
});

test("PALETTE_PENDING ต้องไม่มีไฟล์ที่แก้เสร็จแล้วค้างอยู่ (กันลืมลบตอนกวาดเสร็จ)", () => {
  // ตรงข้ามกับเทสต์ข้างบน — ถ้าไฟล์ไหนสะอาดแล้วแต่ชื่อยังค้างใน PENDING ให้เตือนว่าลบได้แล้ว
  // (ไม่ fail แรง ๆ แบบข้างบน เพราะไม่ใช่ของที่ "พัง" แค่ทำความสะอาดรายชื่อ)
  const stale = [...PALETTE_PENDING].filter((f) => fs.existsSync(f) && !ANY_PALETTE_RE.test(code(f)));
  assert.deepEqual(stale, [], "ไฟล์เหล่านี้กวาดสีเสร็จแล้ว — ลบชื่อออกจาก PALETTE_PENDING ได้:\n  " + stale.join("\n  "));
});

test("คู่สีที่เป็นตัวหนังสือบนพื้นต้องผ่าน WCAG AA (4.5:1) ทั้งสองโหมด — ธีม Verdant Console เข้มมากโดยตั้งใจ", () => {
  const css = read("src/app/globals.css");
  const hslToRgb = (h: number, s: number, l: number) => {
    s /= 100; l /= 100;
    const k = (n: number) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [f(0), f(8), f(4)].map((v) => Math.round(255 * v));
  };
  const lum = (rgb: number[]) => {
    const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const ratio = (a: number[], b: number[]) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const pickIn = (block: string, name: string) => {
    const m = new RegExp(`--${name}:\\s*([^;]+);`).exec(block);
    assert.ok(m, `หา token --${name} ไม่เจอในบล็อกนี้`);
    return m![1].trim().split(/\s+/).map((v) => parseFloat(v)) as [number, number, number];
  };
  const rootBlock = /:root\s*\{[\s\S]*?\n  \}/.exec(css)![0];
  const darkBlock = /\.dark\s*\{[\s\S]*?\n  \}/.exec(css)![0];

  const bad: string[] = [];
  for (const [label, block] of [["light", rootBlock], ["dark", darkBlock]] as const) {
    const pairs: [string, string, string][] = [
      ["foreground", "background", "ตัวหนังสือหลักบนพื้น"],
      ["foreground", "card", "ตัวหนังสือหลักบนการ์ด"],
      ["muted-foreground", "card", "ตัวหนังสือรองบนการ์ด"],
      ["primary-foreground", "primary", "ตัวหนังสือบนปุ่มหลัก"],
    ];
    for (const [fg, bg, desc] of pairs) {
      const r = ratio(hslToRgb(...pickIn(block, fg)), hslToRgb(...pickIn(block, bg)));
      if (r < 4.5) bad.push(`${label} — ${desc} (--${fg} vs --${bg}): ${r.toFixed(2)}:1`);
    }
  }
  assert.deepEqual(bad, [], "คู่สีต่อไปนี้ตกเกณฑ์ WCAG AA (4.5:1):\n  " + bad.join("\n  "));
});

test("ห้าม export ตัวนับ login failure — client โกหกได้ว่า 'ล็อกอินพลาด' แล้วล็อกคนอื่นออกจากระบบ", () => {
  // ช่องโหว่จริง: recordLoginFailure เคย export จากไฟล์ "use server" = เป็น RPC endpoint
  // ใครรู้อีเมลพนักงานยิง 8 ครั้งก็ล็อกคนนั้นออก 15 นาทีได้ (checkLoginGuard นับตาม byEmail)
  // การตรวจรหัสผ่านต้องอยู่ฝั่ง server ทั้งหมด (signIn) เท่านั้น
  const src = code("src/lib/actions/login-guard.ts");
  const bad: string[] = [];
  for (const fn of ["recordLoginFailure", "checkLoginGuard"]) {
    if (new RegExp(`export\\s+(async\\s+)?function\\s+${fn}\\b`).test(src)) bad.push(fn);
  }
  assert.deepEqual(bad, [], "ฟังก์ชันเหล่านี้ต้องเป็น private ในไฟล์ ให้ signIn() เรียกเองเท่านั้น:\n  " + bad.join("\n  "));
  assert.ok(/export\s+async\s+function\s+signIn\b/.test(src), "login-guard.ts ต้อง export signIn() ที่ตรวจรหัสผ่านฝั่ง server");
});
