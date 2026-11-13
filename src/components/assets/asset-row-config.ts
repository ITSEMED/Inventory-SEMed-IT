import type { AssetRow } from "./asset-list-table";
import { TH_TIME_ZONE } from "@/lib/utils";
import { AGENT_SILENT_DAYS } from "@/lib/agent-computers/thresholds.pure";

export type ChipTone = "neutral" | "good" | "bad";
export type Chip = { label: string; tone: ChipTone };
export type CareTone = "red" | "orange" | "slate" | "amber";
/**
 * `nowMs` ต้องรับเข้ามา ห้ามเรียก `Date.now()` ในนี้
 *
 * กฎพวกนี้ถูกประเมินระหว่าง render (ผ่าน useMemo ใน asset-list-table) ซึ่งรันทั้งฝั่ง server
 * ตอน SSR และฝั่ง client ตอน hydrate — ถ้าอ่านนาฬิกาเองสองรอบจะได้คนละค่า พอผลลัพธ์ต่างกัน
 * React จะทิ้ง HTML จาก server แล้วเตือน #418 (ดู DESIGN.md / semed-ui ข้อ 7)
 */
export type CareRule = { key: string; label: string; tone: CareTone; match: (r: AssetRow, nowMs: number) => boolean };
export type RowConfig = {
  typeBadge?: (r: AssetRow) => string | null;
  /** `nowMs` รับเข้ามาด้วยเหตุผลเดียวกับ CareRule.match — ห้ามอ่านนาฬิกาเองระหว่าง render */
  chips: (r: AssetRow, nowMs: number) => Chip[];
  care: CareRule[];
  /**
   * คีย์คอลัมน์ที่ `typeBadge`/`chips` ของหมวดนี้แสดงไปแล้ว
   *
   * มุมมองแถวเอาคอลัมน์อื่นที่ผู้ใช้เปิดจากเมนู "คอลัมน์" มาต่อท้ายเป็นชิป — ถ้าไม่บอกว่าอะไรแสดง
   * ไปแล้ว จะได้ชิปซ้ำสองอัน (เช่น เปิดคอลัมน์ "OS" แล้วขึ้น `OS Y OEM` ซ้ำกับที่ chips ใส่ไว้)
   * คีย์ที่โครง 5 ช่องแสดงเองอยู่แล้ว (assetId/brand/assignedEmployee/department/status/warrantyEnd)
   * ไม่ต้องใส่ที่นี่ — ROW_BASE_KEYS ใน asset-row-view.tsx คุมให้ทุกหมวดพร้อมกัน
   */
  covered: string[];
};

/** variant ของ asset-list-table — นิยามซ้ำเป็น string union ที่นี่เพื่อเลี่ยง import วน */
export type RowVariant =
  | "computer" | "monitor" | "peripheral" | "accessory" | "ups"
  | "mobile" | "phone" | "tablet" | "accesscontrol" | "network" | "ap" | "generic";

/**
 * รหัสหมวด (AssetCategory.code) → variant ของ ROW_CONFIG
 *
 * ต้องตรงกับ prop `variant` ที่ `src/app/(main)/assets/*​/page.tsx` แต่ละหน้าส่งให้ AssetListTable
 * มีไว้ให้ที่ที่รู้แค่ code (เช่น การ์ดอุปกรณ์ที่ผูกกัน ซึ่งลูกเป็นหมวดอะไรก็ได้) หยิบชิปของหมวดนั้นมาใช้ซ้ำ
 * แทนที่จะเขียนกฎ "หมวดนี้ควรโชว์อะไร" ขึ้นใหม่อีกชุด
 */
export const CODE_TO_ROW_VARIANT: Record<string, RowVariant> = {
  "01": "computer", "02": "monitor", "03": "peripheral", "04": "accessory",
  "05": "ups", "06": "phone", "07": "tablet", "08": "generic",
  "09": "mobile", "10": "accesscontrol", "11": "ap", "12": "generic",
  "13": "network", "14": "generic", "15": "generic",
};

/** สีชิปตามโทน — ใช้ร่วมกันระหว่างมุมมองแถวกับการ์ดอุปกรณ์ที่ผูกกัน */
export const CHIP_TONE: Record<ChipTone, string> = {
  neutral: "border-border bg-muted text-muted-foreground",
  good: "border-primary/30 bg-primary/10 text-primary",
  bad: "border-destructive/30 bg-destructive/10 text-destructive",
};

/** สีแถบซ้าย = สีสถานะ (ผูกกับ statusConfig เดิม) เรืองแสงด้วย currentColor */
export const STATUS_BAR: Record<string, string> = {
  active: "bg-primary text-primary",
  spare: "bg-violet text-violet",
  repair: "bg-warm text-warm",
  retired: "bg-muted-foreground text-muted-foreground",
  lost: "bg-destructive text-destructive",
};

export const isExpired = (d: string | Date | null | undefined, nowMs: number): boolean => {
  if (!d) return false;
  const t = new Date(d).getTime();
  return Number.isFinite(t) && t < nowMs;
};
/** ครบกำหนดภายใน N วัน (หรือเลยแล้ว) */
const dueWithin = (d: string | Date | null | undefined, days: number, nowMs: number): boolean => {
  if (!d) return false;
  const t = new Date(d).getTime();
  return Number.isFinite(t) && t < nowMs + days * 86400000;
};

/** Agent เงียบเกินกี่วันถึงนับว่า "ไม่รายงานตัว" */
export const AGENT_STALE_DAYS = AGENT_SILENT_DAYS;
/**
 * เครื่องที่ควรมี Agent แต่ยังไม่ได้ผูก (ผู้ใช้ขอ 2569-10-26) — ไม่นับ Server, เครื่อง Linux
 * และเครื่องที่ยกเลิก/สูญหาย/โอนออกแล้ว · หมวดที่ไม่มี Agent (hasAgent undefined) ไม่เข้าเงื่อนไขเลย
 */
export const agentMissing = (r: AssetRow): boolean =>
  r.hasAgent === false && ["active", "spare", "repair"].includes(r.status) &&
  r.deviceType?.toUpperCase() !== "SERVER" && !/linux/i.test(r.osLicenseType ?? "");

/** คลังกฎ "ต้องดูแล" ที่ใช้ซ้ำได้ทุกหมวด */
export const CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr" | "batteryDue" | "agentStale" | "noAgent", CareRule> = {
  warrantyExpired: { key: "warrantyExpired", label: "ประกันหมดอายุ", tone: "red",    match: (r, now) => isExpired(r.warrantyEnd, now) },
  noEdr:           { key: "noEdr",           label: "ไม่มี EDR",     tone: "orange", match: (r) => r.edrInstalled === false },
  unassigned:      { key: "unassigned",      label: "ยังไม่ผูกผู้ใช้", tone: "slate",  match: (r) => !r.assignedEmployee },
  inRepair:        { key: "inRepair",        label: "กำลังซ่อม",     tone: "amber",  // เกณฑ์เดียวกับชิป "ซ่อม" ในแถว (ใบซ่อมที่เปิดอยู่) — ไม่ใช่ status="repair" ซึ่งหลุดจากกันได้
    match: (r) => r.openRepair != null },
  // ผูก Agent ไว้แล้วแต่เงียบเกิน AGENT_SILENT_DAYS วัน (เครื่องปิดยาว/ถอด Agent/ย้ายออก) — ไม่นับเครื่องที่ไม่เคยผูก Agent
  agentStale:      { key: "agentStale",      label: "Agent ไม่รายงานตัว", tone: "orange", match: (r, now) => r.agentLastSeen != null && now - new Date(r.agentLastSeen).getTime() > AGENT_STALE_DAYS * 86_400_000 },
  noAgent:         { key: "noAgent",         label: "ยังไม่มี Agent", tone: "orange", match: (r) => agentMissing(r) },
  batteryDue:      { key: "batteryDue",      label: "แบตครบกำหนด",   tone: "orange", match: (r, now) => dueWithin(r.upsNextBattery, 30, now) },
};

export function careCounts(rows: AssetRow[], rules: CareRule[], nowMs: number): Record<string, number> {
  const c: Record<string, number> = Object.fromEntries(rules.map((x) => [x.key, 0]));
  for (const r of rows) for (const rule of rules) if (rule.match(r, nowMs)) c[rule.key]++;
  return c;
}

/** helper สร้างชิปจากค่าที่มี (ตัด null/ว่างทิ้ง) */
const chip = (label: string | null | undefined, tone: ChipTone = "neutral"): Chip | null =>
  label ? { label, tone } : null;
const chips = (...xs: (Chip | null)[]): Chip[] => xs.filter((x): x is Chip => x !== null);

export const ROW_CONFIG: Partial<Record<RowVariant, RowConfig>> = {
  computer: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => {
      const out: Chip[] = [];
      if (r.deviceName) out.push({ label: r.deviceName, tone: "neutral" });
      if (r.osLicenseType) out.push({ label: `OS ${r.osLicenseType}`, tone: "neutral" });
      if (r.edrInstalled === true) out.push({ label: "EDR", tone: "good" });
      else if (r.edrInstalled === false) out.push({ label: "ไม่มี EDR", tone: "bad" });
      return out;
    },
    covered: ["deviceType", "deviceName", "os", "edr"],
    care: [CARE.warrantyExpired, CARE.noEdr, CARE.noAgent, CARE.agentStale, CARE.unassigned, CARE.inRepair],
  },

  monitor: {
    typeBadge: (r) => r.screenSize ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.parentAsset ? `→ ${r.parentAsset.assetId}` : null)),
    covered: ["screenSize", "deviceName", "parent"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  peripheral: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    covered: ["itemType", "deviceName", "serialNo"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  accessory: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    covered: ["itemType", "deviceName", "serialNo"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  ups: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r, now) => chips(chip(r.serialNo), chip(r.upsNextBattery ? `แบตครบ ${fmtDate(r.upsNextBattery)}` : null, dueWithin(r.upsNextBattery, 30, now) ? "bad" : "neutral")),
    covered: ["itemType", "serialNo", "battery"],
    care: [CARE.warrantyExpired, CARE.batteryDue, CARE.inRepair],
  },

  mobile: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => chips(chip(r.phoneNumber), chip(r.simPackage), chip(r.imei ? `IMEI ${r.imei}` : null)),
    covered: ["deviceType", "phone", "sim", "imei"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  phone: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deskPhoneNumber ? `โต๊ะ ${r.deskPhoneNumber}` : null), chip(r.deviceName)),
    covered: ["itemType", "deskPhone", "deviceName"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  tablet: {
    typeBadge: (r) => r.numberLabel ?? null,
    chips: (r) => chips(chip(r.phoneNumber), chip(r.imei ? `IMEI ${r.imei}` : null)),
    covered: ["numberLabel", "phone", "imei"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },

  // อุปกรณ์โครงสร้างพื้นฐาน — ไม่มีผู้ถือครองรายคน จึงไม่ใส่ care "ยังไม่ผูกผู้ใช้"
  accesscontrol: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.label), chip(r.ipAddress ? `IP ${r.ipAddress}` : null), chip(r.deviceNumber != null ? `#${r.deviceNumber}` : null)),
    covered: ["itemType", "label", "ip"],
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  network: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.ipAddress ? `IP ${r.ipAddress}` : null)),
    covered: ["itemType", "deviceName", "ip"],
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  ap: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.ipAddress ? `IP ${r.ipAddress}` : null)),
    covered: ["itemType", "deviceName", "ip"],
    care: [CARE.warrantyExpired, CARE.inRepair],
  },

  generic: {
    typeBadge: (r) => r.itemType ?? null,
    chips: (r) => chips(chip(r.deviceName), chip(r.serialNo)),
    covered: ["itemType", "deviceName", "serialNo"],
    care: [CARE.warrantyExpired, CARE.unassigned, CARE.inRepair],
  },
};

function fmtDate(d: string | Date): string {
  try { return new Date(d).toLocaleDateString("th-TH", { year: "2-digit", month: "short", day: "numeric", timeZone: TH_TIME_ZONE }); }
  catch { return String(d); }
}
