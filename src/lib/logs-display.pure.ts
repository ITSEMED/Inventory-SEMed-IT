/**
 * ทำให้แถว audit log อ่านเป็นประโยคภาษาไทย (หน้า /logs แบบ A "สมุดเหตุการณ์", mockup docs/mockups/logs-nx-a.src.html)
 * pure — ใช้ได้ทั้งฝั่ง server (ตัวเขียน log เรียก `periodLabelTh`) และ client (หน้าจอ) และเทสต์
 *
 * ต้นทางเขียนข้อความไทยแล้วตั้งแต่ 2569-11-06 (kpi.ts, design-requests.ts, loans.ts, trash-purge.ts)
 * `humanizeLogSummary` มีไว้แปล **แถวเก่าที่บันทึกไปแล้ว** เท่านั้น — แก้ข้อความใหม่ให้แก้ที่ต้นทาง ไม่ใช่ที่นี่
 */
import { DESIGN_STATUS_META } from "@/lib/design/status";
import { LOAN_CONDITION_LABEL } from "@/lib/loans/custody-labels";

const TH_MONTH_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** งวดรายเดือน → "ต.ค. 2569" (ปี ค.ศ. เข้า) */
export function periodLabelTh(year: number, month: number): string {
  return `${TH_MONTH_SHORT[(month - 1 + 12) % 12]} ${year + 543}`;
}

/** yyyy-mm-dd → "6 พ.ย. 2569" — ไม่ผ่าน Date จึงไม่มีปัญหาเขตเวลา */
export function isoDateLabelTh(iso: string): string {
  const hit = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!hit) return iso; // รูปแบบอื่น (มีเวลา/เขตเวลา) — คืนค่าเดิม ไม่เดา
  const [y, m, d] = hit.slice(1).map(Number);
  return `${d} ${TH_MONTH_SHORT[m - 1]} ${y + 543}`;
}

/** ข้อมูลเครื่องของแถว log อุปกรณ์ — สภาพตอนนี้ ไม่ใช่ตอนเกิดเหตุการณ์ (โหลดที่ logs-devices.server.ts) */
export type AssetBrief = { assetId: string; cat: string; name: string | null; model: string | null; site: string | null; loc: string | null; dept: string | null; user: string | null; room: string | null };

export type LogLike = {
  id: number;
  entity: string;
  entityId: number | null;
  entityRef: string | null;
  action: "create" | "update" | "delete" | "view";
  summary: string | null;
  byEmail: string | null;
  createdAt: string;
};

/** ชื่อช่องของ KPI ที่เคยหลุดเป็นคีย์ดิบในแถวเก่า — มาจาก inputs ใน kpi/definitions.ts (แถวใหม่ใช้ label จากฐานข้อมูลแล้ว) */
const KPI_INPUT_LABEL: Record<string, string> = {
  handled: "จัดการได้", detected: "มัลแวร์ที่ตรวจพบ",
};

/** แปลคำดิบในข้อความของแถวเก่า (คีย์ฟิลด์ สถานะ enum ปี ค.ศ.) — แถวที่ไม่ตรงรูปแบบคืนข้อความเดิม */
export function humanizeLogSummary(row: Pick<LogLike, "entity" | "summary">): string {
  let s = row.summary ?? "";
  if (row.entity === "kpi") {
    s = s.replace(/ช่อง ([A-Za-z_][\w]*):/, (m, k: string) => (KPI_INPUT_LABEL[k] ? `ช่อง “${KPI_INPUT_LABEL[k]}”:` : m))
      .replace(/(งวด )(\d{4})-(\d{1,2})(?!\d)/g, (_m, p: string, y: string, mo: string) => p + periodLabelTh(Number(y), Number(mo)));
  }
  if (row.entity === "design_request") {
    s = s.replace(/เป็น ([a-z_]+)$/, (m, k: string) => {
      const meta = (DESIGN_STATUS_META as Record<string, { label: string }>)[k];
      return meta ? `เป็น “${meta.label}”` : m;
    }).replace(/ยืนยันส่ง (\d{4}-\d{2}-\d{2})/, (_m, d: string) => `ยืนยันส่ง ${isoDateLabelTh(d)}`);
  }
  if (row.entity === "loan") {
    s = s.replace(/สภาพ (good|minor_flaw|damaged)\b/, (_m, k: keyof typeof LOAN_CONDITION_LABEL) => `สภาพ${LOAN_CONDITION_LABEL[k]}`);
  }
  return s;
}

/** ป้ายการกระทำที่แสดง — ละเอียดกว่า action ในฐานข้อมูล (ล็อกงวด, ค้นจากหน้าสาธารณะ, ล็อกอินไม่สำเร็จ) */
export type LogTagKey = "create" | "update" | "delete" | "view" | "login" | "lock" | "public";
export function logTag(row: Pick<LogLike, "entity" | "action" | "summary">): LogTagKey {
  if (row.entity === "login_fail") return "login";
  if (row.entity === "track_lookup") return "public";
  if (row.entity === "kpi" && /^(ปลด)?ล็อกงวด/.test(row.summary ?? "")) return "lock";
  return row.action;
}

/** แถวที่ป้ายอ้างอิงซ้ำกับข้อความอยู่แล้ว (หรือเป็นงวด/IP ที่ข้อความบอกเอง) ไม่ต้องโชว์ป้ายซ้ำ */
export function showLogRef(row: Pick<LogLike, "entity" | "entityRef" | "summary">): boolean {
  if (!row.entityRef) return false;
  if (row.entity === "kpi") return false; // ref = "2026-10" ซ้ำกับ "งวด ต.ค. 2569" ในข้อความ
  return !(row.summary ?? "").includes(row.entityRef);
}

/** ส่วนหัวของข้อความก่อน ": " — แถวที่ขึ้นต้นเหมือนกันถือเป็นเรื่องเดียวกัน (เช่น "เพิ่มที่นั่งที่บันทึกมือ: <ชื่อ>") */
export function logVerb(summary: string | null): string {
  const s = summary ?? "";
  const i = s.indexOf(": ");
  return i > 0 ? s.slice(0, i) : s;
}

/** รายละเอียดของแถวย่อยในกลุ่ม — ส่วนหลัง ": " ถ้ามี ไม่งั้นป้ายอ้างอิง ไม่งั้น null (บันทึกเก่าที่ไม่มีชื่อ) */
export function logItemDetail(row: Pick<LogLike, "summary" | "entityRef">): string | null {
  const s = row.summary ?? "";
  const i = s.indexOf(": ");
  if (i > 0) return s.slice(i + 2);
  return row.entityRef || null;
}

export const LOG_GROUP_GAP_MS = 10 * 60_000;
export const LOG_GROUP_MIN = 3;

/**
 * รวมแถวที่ติดกัน (เรียงใหม่→เก่า) ซึ่งคนเดียวกันทำเรื่องเดียวกัน: entity + action + ผู้ทำ + ส่วนหัวข้อความ (ก่อน ": ") เดียวกัน
 * ห่างกันทีละแถวไม่เกิน 10 นาที และวันเดียวกัน — รายการย่อยต่างกันได้ (ลบถาวรหลายชิ้น, เพิ่มที่นั่งหลายคน) ดูได้ตอนกางกลุ่ม
 * กลุ่มที่สั้นกว่า 3 แถวแตกกลับเป็นแถวเดี่ยว · ไม่รวมแถวที่ไม่มีผู้ทำ (หน้าสาธารณะ/ระบบ) เพราะไม่รู้ว่าเป็นคนเดียวกัน
 */
export function groupLogRows<T extends LogLike>(rows: T[], dayOf: (iso: string) => string): T[][] {
  const out: { key: string; items: T[] }[] = [];
  for (const r of rows) {
    const key = r.byEmail
      ? [r.entity, r.action, r.byEmail, logVerb(r.summary)].join("|")
      : `solo:${r.id}`;
    const g = out[out.length - 1];
    const prev = g?.items[g.items.length - 1];
    if (g && prev && g.key === key && Date.parse(prev.createdAt) - Date.parse(r.createdAt) <= LOG_GROUP_GAP_MS && dayOf(prev.createdAt) === dayOf(r.createdAt)) {
      g.items.push(r);
    } else out.push({ key, items: [r] });
  }
  return out.flatMap((g) => (g.items.length >= LOG_GROUP_MIN ? [g.items] : g.items.map((r) => [r])));
}
