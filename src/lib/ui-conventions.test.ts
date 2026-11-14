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

test("<Link> ต้อง import จาก @/components/ui/link ไม่ใช่ next/link (prefetch เฉพาะตอนชี้ — กัน CPU ของ Vercel เกินโควตา 2569-11-14)", () => {
  const bad = FILES.filter((f) => f !== "src/components/ui/link.tsx" && /from\s+["']next\/link["']/.test(code(f)));
  assert.deepEqual(bad, [], "ใช้ import Link from \"@/components/ui/link\" แทน");
});

test("ห้ามใช้ window.confirm / alert / prompt — ใช้ useConfirm() หรือ <ConfirmDialog> (DESIGN.md §11)", () => {
  // ต้องจับ `confirm(...)` เปล่า ๆ ด้วย ไม่ใช่แค่ `window.confirm(...)` — ของเดิมจับแค่แบบมี window
  // นำหน้า ทำให้อีกหลายไฟล์หลุดมาได้ทั้งที่ผิดกฎเดียวกัน
  // ยกเว้นตอนที่มาจาก useConfirm() (เป็น promise ต้องมี await นำหน้า) และ property ของ object
  const ALLOW = new Set<string>([
    // beforeunload/popstate ต้องตัดสินใจแบบ synchronous — dialog ที่เป็น promise ใช้แทนไม่ได้จริง ๆ
    "src/hooks/use-page-exit-guard.ts",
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
  const targets = ["src/components/repairs/signature-pad.tsx", "src/components/ui/image-lightbox.tsx", "src/components/ui/image-popup-link.tsx"];
  const bad = targets.filter((f) => !/from ["']react-dom["']/.test(code(f)) || !/createPortal/.test(code(f)));
  assert.deepEqual(bad, [], "overlay เต็มจอที่ซ้อนอยู่ใน Dialog ต้อง portal ไป document.body:\n  " + bad.join("\n  "));
});

test("overlay ที่ portal ไป document.body ต้องมี pointer-events-auto (บั๊กจริง ส.ค. 2569: Radix Dialog ตั้ง pointer-events:none ทั้ง body ทำให้เซ็นลายเซ็นเต็มจอไม่ได้)", () => {
  // Radix Dialog โหมด modal ตั้ง `pointer-events: none` ที่ <body> แล้วเปิดคืนเฉพาะใน DialogContent
  // overlay ที่ portal ไป body จึงอยู่นอกวงนั้น ต้องประกาศ pointer-events-auto เองเสมอ
  const targets = ["src/components/repairs/signature-pad.tsx", "src/components/ui/date-picker.tsx", "src/components/ui/image-popup-link.tsx"];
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
      // new Intl.DateTimeFormat(...) ด้วย — หลุดจากเทสต์นี้มาตลอดจน "ออกเมื่อ" ในหัว PDF รายงาน 15 ตัวคลาด 7 ชม.
      // (2569-09-29: ออกรายงานตอน 16:08 แต่หัวกระดาษพิมพ์ 09:08)
      if (!/toLocale(String|DateString|TimeString)\s*\(|new Intl\.DateTimeFormat\s*\(/.test(line)) return;
      if (/timeZone/.test(line)) return;
      // สนใจเฉพาะที่ format วันที่/เวลา — toLocaleString ของตัวเลขล้วนไม่เกี่ยวกับโซนเวลา
      if (!/(hour|minute|second|day|month|year|weekday|dateStyle|timeStyle)\s*:/.test(line)) return;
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
// ว่างแล้วตั้งแต่ 2569-10-11: ฉากแคมปัสเดิมถูกแทนด้วย src/lib/floorplan/scene/floor-scene.ts ซึ่งตามโหมดสีของแอป (สีของฉากอยู่ใต้ src/lib ไม่ใช่ใต้ network/**)
const ROOM_ALLOW = new Set<string>([]);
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
    "src/lib/actions/my-sent.ts:getMySentStatuses",     // "เรื่องที่ส่งจากเครื่องนี้" บน /service (ต้องมี token, จำกัดอัตราต่อ IP)
    "src/lib/actions/access-requests.ts:acknowledgeAccessRequest", // หน้าติดตามสาธารณะ กด "รับทราบ" (ต้องมี trackToken)
    "src/lib/actions/access-approval-public.ts:loadApprovalByToken", // ลิงก์อนุมัติเฉพาะกิจ (ต้องมีโทเคน)
    "src/lib/actions/access-approval-public.ts:decideByToken",       // ลิงก์อนุมัติเฉพาะกิจ (ต้องมีโทเคน)
    "src/lib/actions/change-approval-public.ts:loadChangeApprovalByToken", // ลิงก์อนุมัติใบขอเปลี่ยนแปลง (ต้องมีโทเคน)
    "src/lib/actions/change-approval-public.ts:decideChangeByToken",       // ลิงก์/การ์ด LINE อนุมัติใบขอเปลี่ยนแปลง (ต้องมีโทเคน)
    "src/lib/actions/login-guard.ts:signIn",            // ตัวล็อกอินเอง (มี throttle ในตัว)
    "src/lib/actions/signup-join.ts:signupWithKey",     // หน้าลับ /join สมัครด้วย Key สมัคร (ต้องมี key ที่แอดมินออก + จำกัดครั้งที่ผิดต่อ IP)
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
 * ตอนเริ่มธีม Verdant Console (2569-08) พบว่า 193 ไฟล์ hardcode สี Tailwind แบบตายตัว
 * (bg-blue-500, text-emerald-600 ฯลฯ) ไม่ได้ผ่าน token — เปลี่ยนแค่ globals.css จึงรีธีมได้แค่ครึ่งเดียว
 * กวาดเสร็จแล้ว 173 ไฟล์ (สวีปด้วย background agent 11 ตัวขนานกัน + 8 ไฟล์ lib ที่ทำเอง)
 *
 * เหลือ 20 ไฟล์ด้านล่าง — **ข้อยกเว้นถาวรที่ตรวจแล้วทีละจุด** ไม่ใช่ของที่ยังไม่ได้แก้
 * ทุกจุดเป็นสีที่ต้อง "คงที่ไม่ว่าธีมแอปจะเป็นอะไร" ด้วยเหตุผลเชิงฟิสิกส์/มาตรฐานภายนอก ไม่ใช่ความหมายเชิงสถานะ:
 *   - กระดาษ/ลายเซ็น/พรีวิวป้ายพิมพ์ ต้องขาว-ดำเสมอเพื่อให้ตรงกับสิ่งที่พิมพ์ออกมาจริง
 *     (label-generator, signature-pad, signature-card, document-preview, repair-approve-button
 *      ปุ่มลายเซ็น, repairs/[ticketNo] รูปลายเซ็นที่คืนแล้ว, report-form/loan-request-form รูปแนบ)
 *   - QR code ต้องมี quiet zone ขาวล้วนให้สแกนเนอร์อ่านได้ (qr-button)
 *   - กล้อง/สแกนเนอร์ใช้ scrim ดำทึบเป็นพื้นหลังวิดีโอ ไม่ใช่สีความหมาย (barcode-scanner, count-screen)
 *   - ห้องเซิร์ฟเวอร์แบบจำลองวัสดุจริง (โลหะ/สกรู/เงา) ใช้ระบบสี --rk-* ของตัวเอง ไม่ใช่ token ของธีม
 *     (floor-editor, floorplan-viewer — HUD ในหน้านี้
 *      จับคู่กับสี s.color ต่อหมวดจาก floor-shared.tsx ซึ่งเป็นคนละระบบ)
 *   - ปุ่ม/ลูกบิดสลับสถานะบนพื้นสีทึบ (toggle knob) ใช้ขาวคงที่ตามธีมเดิม เพื่อคอนทราสต์แน่นอน
 *     (asset-card-grid, loanable-toggle)
 *   - ปุ่ม merge บนพื้น violet ทึบใน people-directory.tsx ใช้ text-white ตรง ๆ (ยังไม่มี
 *     -foreground token คู่กับ violet ในระบบตอนนี้ — ควรพิจารณาเพิ่มถ้ามีจุดแบบนี้เพิ่มอีก)
 *
 * แพตเทิร์นเดียวกับ ROOM_PENDING ด้านบน: ห้ามเพิ่มไฟล์ใหม่เข้ามาพัก ไฟล์ใหม่ต้องใช้ token ตั้งแต่แรก
 */
const PALETTE_PENDING = new Set<string>([
  "src/app/(main)/assets/labels/label-generator.tsx",
  // hover overlay บนรูปจริงของห้อง — สีต้องคงที่ไม่ขึ้นกับธีม เหมือนเหตุผลของ document-preview.tsx
  // login/page.tsx ออกจากรายการแล้ว — เขียนใหม่เป็นทิศทาง CIRCUIT ไม่มี Tailwind palette utility เหลือ
  // (ชุดสีของหน้านั้นอยู่ใน src/app/login/login-nx.css เป็นตัวแปร CSS ของธีม nx ไม่ใช่ utility)
  "src/components/assets/asset-card-grid.tsx",
  "src/components/kb/qr-button.tsx",
  "src/components/repairs/signature-pad.tsx",
  "src/components/scan/barcode-scanner.tsx",
  "src/components/settings/people-directory.tsx",
]);
/**
 * ครอบทุกตระกูลสี Tailwind (ไม่ใช่แค่โทนเทาแบบ PALETTE_RE ของ ROOM_GLOBS ด้านบน)
 *
 * "violet"/"sky" ต้องมีเลขเฉด (-500 ฯลฯ) ตามหลังเสมอถึงจะนับผิด — ต่างจากสีอื่นที่ไม่มีเฉดก็ผิดแล้ว
 * เพราะ tailwind.config.ts เพิ่ม key "violet"/"sky" (ไม่มีเฉด) แม็ปไปที่ hsl(var(--violet))/
 * hsl(var(--sky)) โดยตั้งใจ (ธีม Verdant Console ใช้เป็น secondary accent — "sky" เพิ่มมาให้สถานะ
 * "แปลงเป็นใบซ่อม" ในกระดาน repairs/requests มีสีของตัวเอง แยกจาก violet ที่ waiting_parts ใช้อยู่)
 * `text-violet`/`border-violet/30`/`text-sky`/`border-sky/30` จึงเป็น token ที่ถูกต้องแล้ว ส่วน
 * `violet-500`/`sky-500` ฯลฯ ยังเป็นสีตายตัวจากพาเลตของ Tailwind ต้องห้ามเหมือนเดิม
 */
// "teal"/"lime" ก็เป็น token ธีมของเราเองแล้ว (2569-09-07, ดู globals.css/tailwind.config.ts — สีบริการ
// HIS/CRM) เหมือน violet/sky — ต้องมีเลขต่อท้ายเสมอถึงจะถือว่าเป็นสี Tailwind ดิบตายตัว (bare "text-teal"
// ไม่ใช่สีดิบ แต่ "text-teal-500" คือสีดิบของ Tailwind ที่ต้องห้าม)
const ANY_PALETTE_RE =
  /\b(?:text|bg|border|from|via|to|ring|fill|stroke|shadow|divide|outline|decoration|accent|caret|placeholder)-(?:(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|green|emerald|cyan|blue|indigo|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?|(?:violet|sky|teal|lime)-\d{2,3})\b/;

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
      // --magenta เป็นสีบริการงานสั่งทำกราฟิกบนหน้าสาธารณะ (2569-09-05) — ไม่มีเทสต์ตัวไหนคุมคอนทราสต์
      // ให้อัตโนมัติเหมือน token อื่น เพิ่มคู่นี้เองกันสีที่อ่านไม่ออกหลุดผ่าน CI ไปเงียบ ๆ
      ["magenta", "card", "สีประจำบริการงานกราฟิกบนการ์ด"],
      // --teal/--lime แยกสี HIS/CRM ออกจากกัน (2569-09-07 — เดิมทั้งคู่ใช้ --warm ร่วมกับ "repair"
      // แล้วดูเหมือนการ์ดซ้ำ) คุมคอนทราสต์เหมือน magenta ด้านบน
      ["teal", "card", "สีประจำบริการปัญหาระบบ HIS บนการ์ด"],
      ["lime", "card", "สีประจำบริการปัญหาระบบ CRM บนการ์ด"],
      // --gold เพิ่มใหม่สำหรับบริการ "เสนอไอเดียปรับปรุงพัฒนาระบบ" (T-I, 2569-09-14) — คุมคอนทราสต์
      // เหมือน magenta/teal/lime ด้านบน กันสีที่อ่านไม่ออกหลุดผ่าน CI ไปเงียบ ๆ
      ["gold", "card", "สีประจำบริการเสนอไอเดียบนการ์ด"],
      ["steel", "card", "สีประจำบริการปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะบนการ์ด"],
      ["steel-foreground", "steel", "ตัวหนังสือบนปุ่มสีบริการ (ปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ)"],
      // ปุ่ม "ส่งคำร้อง" ของหน้าสาธารณะลงสีตามบริการแล้ว (--svc/--svc-ink ดู src/lib/public-services.ts)
      // โหมดมืดสีบริการทุกตัวสว่างมากจนตัวอักษรขาวตก AA ทุกตัว — คุมไว้ที่นี่ กันใครเผลอเปลี่ยนกลับเป็นขาว
      ["warm-foreground", "warm", "ตัวหนังสือบนปุ่มสีบริการ (แจ้งซ่อม)"],
      ["violet-foreground", "violet", "ตัวหนังสือบนปุ่มสีบริการ (ขอเบิก)"],
      ["sky-foreground", "sky", "ตัวหนังสือบนปุ่มสีบริการ (ขอสิทธิ์)"],
      ["magenta-foreground", "magenta", "ตัวหนังสือบนปุ่มสีบริการ (งานกราฟิก)"],
      ["teal-foreground", "teal", "ตัวหนังสือบนปุ่มสีบริการ (ปัญหาระบบ HIS)"],
      ["lime-foreground", "lime", "ตัวหนังสือบนปุ่มสีบริการ (ปัญหาระบบ CRM)"],
      ["gold-foreground", "gold", "ตัวหนังสือบนปุ่มสีบริการ (เสนอไอเดีย)"],
    ];
    for (const [fg, bg, desc] of pairs) {
      const r = ratio(hslToRgb(...pickIn(block, fg)), hslToRgb(...pickIn(block, bg)));
      if (r < 4.5) bad.push(`${label} — ${desc} (--${fg} vs --${bg}): ${r.toFixed(2)}:1`);
    }
  }
  assert.deepEqual(bad, [], "คู่สีต่อไปนี้ตกเกณฑ์ WCAG AA (4.5:1):\n  " + bad.join("\n  "));
});

/**
 * ไฟล์ที่ยกเว้นจากกฎ "<button> ในไฟล์ที่มี <form> ต้องระบุ type" — ตอนนี้ว่าง เพราะกวาดครบแล้ว
 * (ส.ค. 2569) ห้ามใส่ชื่อไฟล์ใหม่เข้ามาพักโดยไม่มีเหตุผลกำกับ: ถ้าปุ่มนั้นเป็นปุ่ม submit จริง
 * ให้เขียน type="submit" ตรง ๆ ไปเลย เทสต์ก็ผ่านเองโดยไม่ต้องยกเว้น
 */
const BUTTON_TYPE_PENDING = new Set<string>([]);

test("<button> ดิบในไฟล์ที่มี <form> ต้องระบุ type เสมอ (บั๊กจริง ส.ค. 2569: ปุ่ม \"เปลี่ยน\" ใน open-repair-dialog เปิดใบซ่อมผิดเครื่อง)", () => {
  // ตามสเปก HTML <button> ที่ไม่ระบุ type คือ type="submit" — ปุ่มธรรมดาที่บังเอิญอยู่ในฟอร์ม
  // จึง submit ฟอร์มไปด้วยในคลิกเดียว โดย handler ของ onSubmit ยัง closure ค่า state "ก่อนกด" อยู่
  // เจอจริง: ปุ่ม "เปลี่ยน" (ล้างอุปกรณ์ที่เลือก) ใน open-repair-dialog.tsx ทำให้ระบบสร้างใบซ่อม
  // ผูกกับเครื่องที่ผู้ใช้กำลังจะทิ้งทันที — เป็นข้อมูลจริงในฐานข้อมูล ไม่ใช่แค่ UI เพี้ยน
  //
  // ⚠️ ข้อจำกัดของเทสต์นี้ (อ่านก่อนจะด่าว่ามันหลอน): regex พิสูจน์ "อยู่ในฟอร์มจริงไหม" ไม่ได้
  // ไฟล์เดียวอาจมีหลาย component และ <form> อยู่คนละตัวกับปุ่ม เทสต์จึงตรวจแบบ "ทั้งไฟล์" —
  // เข้มเกินจริงบ้าง (false positive) แต่ไม่มี false negative ในไฟล์ที่มีฟอร์ม และการเติม
  // type="button" ให้ปุ่มที่ไม่ได้อยู่ในฟอร์มก็ไม่เสียหายอะไร ได้ความชัดเจนเพิ่มด้วยซ้ำ
  // (ตรวจเฉพาะ <button> ดิบ — <Button> จาก ui/button.tsx ส่ง type ผ่าน props ได้ ไม่ได้อยู่ในขอบเขตนี้)
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    if (BUTTON_TYPE_PENDING.has(f)) continue;
    const src = code(f); // ตัดคอมเมนต์ออกแล้ว — ตัวอย่าง <button> ในคอมเมนต์ไม่นับเป็นการละเมิด
    if (!/<form\b/.test(src)) continue;
    const re = /<button(?=[\s>])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      // อ่านแท็กเปิดให้จบ: ข้าม ">" ที่อยู่ในวงเล็บปีกกา (arrow function / template literal) ไปก่อน
      let depth = 0;
      let i = m.index + "<button".length;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (c === ">" && depth === 0) break;
      }
      if (i >= src.length) continue; // อ่านแท็กไม่จบ (ไฟล์เพี้ยน) — ปล่อยผ่าน ดีกว่าเตือนมั่ว
      if (/\stype\s*=/.test(src.slice(m.index, i + 1))) continue;
      bad.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
  assert.deepEqual(bad, [],
    "เติม type=\"button\" (หรือ type=\"submit\" ถ้าตั้งใจให้ส่งฟอร์มจริง) ที่ <button> เหล่านี้ — " +
    "เลขบรรทัดอ้างอิงจากซอร์สที่ตัดคอมเมนต์ออกแล้ว อาจคลาดเคลื่อนจากไฟล์จริงเล็กน้อย " +
    "ถ้าตรวจแล้วว่าปุ่มไม่ได้อยู่ในฟอร์มจริงและมีเหตุผลไม่เติม ให้ใส่ชื่อไฟล์ใน BUTTON_TYPE_PENDING พร้อมคอมเมนต์:\n  " +
    bad.join("\n  "));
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

test("ห้ามประกาศคอมโพเนนต์ชื่อ Field/FieldWrap นอก ui/field.tsx — ต้องใช้ <Field> ตัวกลางตัวเดียว (DESIGN.md §7)", () => {
  // เคยมี 4 สำเนาในฟอร์มสาธารณะแล้วหลุดจากกันจริง: บั๊ก "กดส่งแล้วหน้านิ่งสนิท" (fieldset กลุ่มไม่มี id
  // ให้โฟกัส) ถูกแก้แค่ 2 ใน 4 สำเนา ส่วนตัวกลางที่ไดอะล็อก 25 ใบใช้อยู่กลับไม่มี required/aria-invalid
  // เลย — รวมเหลือชุดเดียวไปแล้ว 2569-09-16 เทสต์นี้กันไม่ให้สำเนาที่ 5 เกิดใหม่
  const bad = FILES.filter((f) => f !== "src/components/ui/field.tsx").filter((f) =>
    /(?:function|const)\s+(?:Field|FieldWrap)/.test(code(f))
  );
  assert.deepEqual(bad, [], `ไฟล์เหล่านี้ประกาศ Field/FieldWrap เอง — ให้ import { Field } from "@/components/ui/field" แทน (ถ้าเป็นคู่ "ป้าย: ค่า" แบบอ่านอย่างเดียว ให้ตั้งชื่ออื่น เช่น Fact)`);
});

test("Field ต้องมี content-start ทั้งสองสาขา — กันช่องในแถวเดียวกันหลุดระดับกัน (DESIGN.md §7)", () => {
  // Field เป็น grid item ที่ถูกยืด (align-items ปริยาย = stretch) ให้สูงเท่าช่องที่สูงที่สุดในแถว
  // ถ้าตัวมันเองไม่ตั้ง align-content ค่าปริยาย normal = stretch จะยืดแถวข้างใน (ป้าย/control/hint)
  // ตามความสูงส่วนเกิน → control ต่ำกว่าช่องข้าง ๆ ที่ไม่มี hint/error ราว 16-19px (วัดจริงที่
  // /access-request และไดอะล็อก "รับคืนจากซ่อม" — ผู้ใช้แจ้ง 2569-09-18)
  const src = code("src/components/ui/field.tsx");
  const roots = src.match(/"grid min-w-0[^"]*"/g) ?? [];
  assert.ok(roots.length >= 2, "คาดว่าเจอ root ของ Field ทั้งสาขา group (fieldset) และสาขาปกติ (div)");
  const missing = roots.filter((cls) => !cls.includes("content-start"));
  assert.deepEqual(missing, [], "root ของ Field ต้องมีคลาส content-start เสมอ ไม่งั้นช่องที่อยู่แถวเดียวกันจะไม่อยู่ระดับเดียวกัน");
});

test("ห้ามเขียนโค้ดเลื่อนจอไปหา error เอง — ต้องใช้ focusFirstError() (DESIGN.md §7)", () => {
  // เดิมก๊อปกันไว้ 6 ที่แล้วหลุดจากกัน: 3 ใน 6 มีแต่ scrollIntoView ไม่มี focus() ผู้ใช้มือถือ/
  // screen reader จึงไม่รู้ว่าช่องไหนผิด (กติกา MUST "on submit, focus first error")
  const bad = FILES.filter((f) => f !== "src/lib/focus-first-error.ts").filter((f) =>
    /getElementById\([`"']f-|getElementById\(Object\.keys\(/.test(code(f))
  );
  assert.deepEqual(bad, [], 'ไฟล์เหล่านี้หาช่องที่ผิดเอง — ให้เรียก focusFirstError(errors) จาก "@/lib/focus-first-error" แทน');
});

/**
 * ═══ เฟส 4 — เทสต์คุมมาตรฐานฟอร์ม/ไดอะล็อก (DESIGN.md §7, 2569-09-16) ═══
 *
 * ทั้ง 4 ข้อนี้ (T1/T2/T4/T5 ตามแผน vectorized-marinating-thimble.md) **ไม่มีรายการยกเว้น** ตามที่
 * ตกลงกันไว้ตั้งแต่ต้นงาน — กวาดไดอะล็อกทั้ง 25+ ใบ (รวมสโคปเพิ่มอีก 20 ไฟล์นอกแผนเดิมที่เจอ pattern
 * เดียวกัน) ให้สะอาดก่อนแล้วค่อยเปิดกฎ ถ้าเทสต์ข้อไหนแดง ให้แก้ไฟล์นั้นตามมาตรฐาน ห้ามเพิ่ม allowlist
 */

test("ไดอะล็อกที่มี <form> ต้องเรียก useUnsavedChangesGuard (DESIGN.md §7 — กันข้อมูลที่กรอกหายตอนปิดโดยไม่ตั้งใจ)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    if (!/<Dialog[\s>]/.test(src)) continue;
    if (!/<form[\s>]/.test(src)) continue;
    if (/useUnsavedChangesGuard\s*\(/.test(src)) continue;
    bad.push(f);
  }
  assert.deepEqual(bad, [], "เพิ่ม useConfirm() + useUnsavedChangesGuard(isDirty, confirm) แล้วผูกกับ onOpenChange/ปุ่มยกเลิก:\n  " + bad.join("\n  "));
});

test("<Button type=\"submit\"> ต้องระบุ variant เสมอ (DESIGN.md §7 — ปุ่มยืนยันไม่มี variant ก็ยังใช้งานได้ แต่หน้าตาไม่สม่ำเสมอทั้งระบบ)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    const re = /<Button(?=[\s>])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      let depth = 0;
      let i = m.index + "<Button".length;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (c === ">" && depth === 0) break;
      }
      if (i >= src.length) continue;
      const tag = src.slice(m.index, i + 1);
      if (!/type\s*=\s*"submit"/.test(tag)) continue;
      if (/variant\s*=/.test(tag)) continue;
      bad.push(`${f}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
  assert.deepEqual(bad, [], 'เติม variant="primary" (หรือ "destructive" ถ้าปุ่มนี้ทำลายข้อมูล) ให้ปุ่มเหล่านี้:\n  ' + bad.join("\n  "));
});

test("ห้ามใช้ <Label> เปล่าคู่กับ input — ต้องผ่าน <Field> (DESIGN.md §7 — Field ให้ required/error/aria-invalid/role=alert มาให้ฟรี ที่ <Label> ดิบไม่มี)", () => {
  // "เปล่า" = <Label>เนื้อหา</Label> ไม่มี attribute เลย — ถ้ามี htmlFor/className แปลว่าจับคู่กับ
  // checkbox/input เฉพาะทางอย่างตั้งใจแล้ว (เช่น checkbox ที่ label อยู่ข้าง ๆ ไม่ใช่ข้างบน) ไม่ใช่กรณีนี้
  const bad = FILES.filter((f) => f !== "src/components/ui/field.tsx" && /<Label>/.test(code(f)));
  assert.deepEqual(bad, [], "แทนที่ <Label>X</Label> + control ด้วย <Field label=\"X\">control</Field>:\n  " + bad.join("\n  "));
});

test("ห้ามมี \" *\" ในข้อความ label — ต้องใช้ required prop ของ <Field> แทน (DESIGN.md §7)", () => {
  // จับเฉพาะ label="... *" ตรง ๆ (attribute string) — เครื่องหมายบังคับที่เขียนก๊อปในข้อความทำให้
  // ไม่ได้ style/aria-required ที่ Field ให้มาฟรี และเคยมี 3 แบบปนกัน (ดูหัวเรื่อง T5 ในแผน)
  const bad: string[] = [];
  const RE = /\blabel=["'][^"']*\*["']/g;
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    if (RE.test(src)) bad.push(f);
    RE.lastIndex = 0;
  }
  assert.deepEqual(bad, [], 'ใช้ <Field label="X" required> แทน <Field label="X *">:\n  ' + bad.join("\n  "));
});

test("ไดอะล็อกห้าม toast.error(ข้อความคงที่) สำหรับ validation — ต้องขึ้น inline ใต้ช่อง (DESIGN.md §7, T3)", () => {
  // "ข้อความคงที่" = string/template literal ล้วน ๆ ไม่มีส่วนที่มาจากตัวแปร/ผลลัพธ์ของ action เลย
  // (เช่น "กรุณากรอกชื่อ") — ข้อความที่มาจาก action จริง (`res.error ?? "…"`, ต่อสตริงด้วย
  // `.message`, ผ่าน ternary ฯลฯ) ยังปล่อยผ่าน เพราะนั่นคือ "ผลของการกระทำ" ตาม DESIGN.md §11
  // ไม่ใช่ validation ที่ควรขึ้นใต้ช่องแทน — 2569-09-16 กวาดไดอะล็อกทั้งหมดให้สะอาดแล้วก่อนเปิดกฎนี้
  function isBareLiteral(arg: string): boolean {
    const t = arg.trim();
    if (/^"(?:[^"\\]|\\.)*"$/.test(t)) return true;
    if (/^'(?:[^'\\]|\\.)*'$/.test(t)) return true;
    // template literal ที่ไม่มี ${...} เลย — มี ${ ก็แปลว่ามีส่วนคำนวณแทรกอยู่ ปล่อยผ่าน
    if (/^`(?:[^`$\\]|\\.)*`$/.test(t)) return true;
    return false;
  }
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    const src = code(f);
    if (!/<Dialog[\s>]/.test(src)) continue;
    const re = /toast\.error\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      let depth = 1;
      let i = m.index + m[0].length;
      for (; i < src.length && depth > 0; i++) {
        if (src[i] === "(") depth++;
        else if (src[i] === ")") depth--;
      }
      const arg = src.slice(m.index + m[0].length, i - 1);
      if (isBareLiteral(arg)) { bad.push(`${f}:${src.slice(0, m.index).split("\n").length}`); }
    }
  }
  assert.deepEqual(bad, [], "ย้าย validation นี้ไปขึ้นใต้ช่องด้วย <Field error> แทน toast.error ข้อความคงที่:\n  " + bad.join("\n  "));
});

/**
 * บั๊กจริง 2569-09-23: กด "ดาวน์โหลด PDF" ที่ /reports/incidents แล้วขึ้น
 *   "Could not resolve font for Sarabun, fontWeight 400, fontStyle italic"
 *
 * ต้นเหตุ: pdf-charts.tsx สไตล์ empty state ใช้ fontStyle:"italic" แต่ registerPdfFonts() ลงทะเบียน
 * Sarabun ไว้แค่ normal/bold (public/fonts/ ไม่มีไฟล์ Italic เลย) react-pdf จึงหาฟอนต์ไม่เจอแล้ว throw
 * — **กราฟทุกชนิดที่ไม่มีข้อมูลจะพัง** ไม่ใช่เฉพาะรายงานเหตุขัดข้อง (เป็นบั๊กแฝงที่มีมาก่อน เพิ่งมีคนเปิด
 * รายงานที่ข้อมูลว่างจริงเป็นครั้งแรก)
 */
test("PDF: ห้ามใช้ fontStyle italic ถ้าไม่ได้ลงทะเบียนฟอนต์ variant นั้นไว้ (react-pdf throw ทั้งไฟล์)", () => {
  const fontFile = "src/lib/export/pdf-fonts.ts";
  const registeredStyles = new Set(["normal", ...[...read(fontFile).matchAll(/fontStyle:\s*"([a-z]+)"/g)].map((m) => m[1]!)]);
  const used = new Map<string, string[]>();
  for (const f of FILES.filter((x) => x.startsWith("src/lib/export/") && x !== fontFile)) {
    for (const m of code(f).matchAll(/fontStyle:\s*["']([a-z]+)["']/g)) {
      const style = m[1]!;
      if (!registeredStyles.has(style)) used.set(style, [...(used.get(style) ?? []), f]);
    }
  }
  assert.deepEqual(
    [...used.entries()],
    [],
    `มีการขอ fontStyle ที่ ${fontFile} ไม่ได้ลงทะเบียนไว้ — react-pdf จะ throw ทำให้ PDF ทั้งใบสร้างไม่ได้`
  );
});

/**
 * บั๊กจริง 2569-09-23: ชิปตัวกรองที่ /reports/incidents ชิปที่ถูกเลือกไม่มีขอบเลย ขณะที่ชิปอื่นมีขอบ
 *
 * ต้นเหตุ: .neb-pill-active ใน globals.css ให้แค่ border-color แต่คลาสนี้ถูกใช้ "แทนที่" .neb-pill
 * (ทุกจุดเขียน active ? "neb-pill-active" : "neb-pill") ตัวที่ active จึงไม่เหลือ border-width/style
 * ให้วาดขอบ นอกจากผู้เรียกจะใส่ utility `border` เองครบทุกจุด — ซึ่งพลาดได้ง่ายและพลาดมาแล้วจริง
 */
test("neb-pill-active ต้องประกาศ border ย่อทั้งชุด (ไม่ใช่ border-color เดี่ยว) — ไม่งั้นชิปที่เลือกอยู่ไม่มีขอบ", () => {
  const css = fs.readFileSync("src/app/globals.css", "utf8");
  const rule = css.match(/\.neb-pill-active\s*\{[\s\S]*?\}/)?.[0] ?? "";
  assert.ok(rule, "ไม่พบกฎ .neb-pill-active ใน globals.css");
  assert.match(
    rule.replace(/\/\*[\s\S]*?\*\//g, ""),
    /border:\s*\d/,
    ".neb-pill-active ต้องมี `border: <width> <style> <color>` ในตัวเอง เพราะมันแทนที่ .neb-pill ที่มี border ครบ"
  );
});

/**
 * ยกเครื่องโมดูล vendor/contract (2569-09-23): ผู้ติดต่อของร้านย้ายมาอยู่ที่ตาราง VendorContact
 * แหล่งเดียวแล้ว — Vendor.contact/phone/email ยังไม่ถูก DROP COLUMN (เผื่อพลาด) แต่ต้อง**ไม่มีใครอ่าน/
 * เขียนอีก** สแกนแทนกฎ data-quality เพราะกฎแบบนั้นตรวจแค่ "ข้อมูลยังไม่ย้าย" ซึ่งจะเขียวทันทีหลัง
 * backfill ทั้งที่ยังมีโค้ดอ่านฟิลด์นี้อยู่ — ตัวจับที่แม่นกว่าคือดูว่ายังมีใคร select/อ่านฟิลด์นี้ไหม
 * (ก่อนจะลบคอลัมน์จริงในอนาคต ต้องรอเทสต์นี้เขียวบน production มาสักพักก่อน)
 */
test("ห้าม select/อ่าน Vendor.contact|phone|email — ย้ายไปตาราง VendorContact แล้ว (เตรียม DROP COLUMN)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (f === "src/lib/actions/vendor.ts") continue; // renameVendor ยังรับ input เดิมได้ (ไม่เขียนแล้ว) + createVendor เขียน VendorContact คู่กัน
    if (f === "prisma/backfill-vendor-contacts.ts" || !f.startsWith("src/")) continue;
    const c = code(f);
    // จับ `vendor: { select: { ... contact/phone/email: true ... } }` (Prisma include/select ของความสัมพันธ์ vendor)
    const vendorSelectBlocks = [...c.matchAll(/vendor:\s*\{\s*select:\s*\{([^}]*)\}/g)].map((m) => m[1]!);
    for (const block of vendorSelectBlocks) {
      if (/\b(contact|phone|email)\s*:\s*true\b/.test(block)) bad.push(`${f}: select vendor.{contact|phone|email}`);
    }
    // จับการอ่านค่าออกจากตัวแปร/พร็อพชื่อ vendor ตรง ๆ เช่น vendor.contact, v.vendor.phone
    for (const m of c.matchAll(/\bvendor\.(contact|phone|email)\b/g)) {
      bad.push(`${f}: อ่าน vendor.${m[1]}`);
    }
  }
  assert.deepEqual(
    bad, [],
    "พบการอ่าน/select ฟิลด์ Vendor.contact|phone|email ที่ deprecated แล้ว — ใช้ VendorContact " +
    "(orderBy [{isPrimary:desc},{id:asc}] take 1) แทน:\n  " + bad.join("\n  ")
  );
});

/**
 * .tap-target ขยายพื้นที่กดด้วย ::after ของตัวมันเอง (globals.css) — ถ้าตัวเดียวกันมี overflow ที่ไม่ใช่
 * visible (truncate / line-clamp / overflow-*) แผ่น ::after จะถูกตัดเหลือเท่าตัวปุ่ม = ไม่ได้ผลอะไรเลย
 * แบบเงียบ ๆ (เจอจริง 2569-09-28 ที่ /kpi และ /settings/sites — สวีปที่อ่านค่า CSS บอกว่าผ่าน
 * แต่ elementFromPoint ยืนยันว่าแตะข้างปุ่มแล้วไม่โดน) → ย้าย truncate ไปไว้ที่ <span> ข้างในแทน
 */
test(".tap-target ห้ามอยู่คู่กับ truncate / line-clamp / overflow-* ในตัวเดียวกัน (::after จะถูกตัดทิ้ง)", () => {
  const bad: string[] = [];
  for (const f of FILES) {
    if (!f.endsWith(".tsx")) continue;
    for (const m of code(f).matchAll(/className=\{?[`"]([^`"]*\btap-target\b[^`"]*)[`"]/g)) {
      if (/(^|\s)(truncate|line-clamp-\S+|overflow-(hidden|auto|scroll|clip|x-\S+|y-\S+))(\s|$)/.test(m[1]!)) bad.push(`${f}: ${m[1]}`);
    }
  }
  assert.deepEqual(bad, [], "ย้าย truncate/line-clamp ไปที่ <span className=\"block truncate\"> ข้างใน:\n  " + bad.join("\n  "));
});
