/**
 * "เกณฑ์และนโยบาย" (/settings/policies) — ค่าที่ใช้ร่วมกันทั้งระบบ ซึ่งเดิมฝังในโค้ด
 *
 * เก็บเป็น JSON ก้อนเดียวใน AppSetting `policy_settings` · ช่องที่ไม่มีในก้อน = ค่าเริ่มต้นด้านล่าง
 * (ค่าเริ่มต้นคือค่าที่เคยฝังในโค้ดก่อนมีหน้านี้ — ไม่ตั้งอะไรเลยระบบทำงานเหมือนเดิมทุกอย่าง)
 *
 * ไฟล์นี้ pure ล้วน (ไม่มี Prisma) ใช้ได้ทั้ง server และ client — ฝั่ง server อ่านผ่าน getPolicy()
 * (policy-server.ts) · ฝั่ง client อ่านผ่าน usePolicy() (components/policy-provider.tsx)
 *
 * ค่าที่ตั้งใจไม่ใส่ไว้ที่นี่ (ดูเหตุผลใน docs/handoff-policies.md):
 *  - VAT — ราคาที่บันทึกแล้วถูกหาร VAT สดทุกครั้ง เปลี่ยนอัตรากลางแล้วรายการเก่าจะคิดผิด (เก็บอัตราต่อเอกสารแทน)
 *  - สีของ % SLA — เส้นเขียวคือเป้า KPI ที่ตั้งได้ที่ /kpi/settings อยู่แล้ว
 *  - กรอบเวลา PDPA, รหัสฟอร์ม ISO, ปีงบ
 */

export const POLICY_KEY = "policy_settings";

/** หมวดที่นับถอยหลังไปหาวันหมด — "เริ่มเตือนเมื่อเหลือกี่วัน" ตั้งแยกต่อหมวด */
export const ALERT_WINDOW_KINDS = ["warranty", "component", "ups", "license", "contract", "isp", "sim", "domain", "cert"] as const;
export type AlertWindowKind = (typeof ALERT_WINDOW_KINDS)[number];

export type OrgIdentity = {
  /** หัวกระดาษ PDF ทุกฉบับ · พรอมต์ผู้ช่วย AI */
  name: string;
  /** ชื่อหน่วยงานเต็ม — บรรทัดรองของหัวกระดาษ */
  unit: string;
  /** ชื่อย่อหน่วยงานในท้ายกระดาษ */
  unitShort: string;
  /** ชื่อย่อองค์กรบนป้ายติดอุปกรณ์และจอทีวี */
  shortName: string;
  /** ต่อท้าย "พิมพ์จากระบบ …" */
  systemName: string;
  /** ผู้อนุมัติขั้นสุดท้ายบนใบ KPI (FM-MR-16) และใบจดทะเบียน Software (FM-IT-12) */
  approverName: string;
  approverTitle: string;
};

export type PolicySettings = {
  alertWindows: Record<AlertWindowKind, number>;
  /** วันที่ Discord ส่งสรุปซ้ำของหมวดที่นับถอยหลังนาน ๆ — เรียงจากมากไปน้อยเสมอ */
  escalationDays: number[];
  /** เหลือไม่เกินกี่วันถึงนับเป็นเลขแดงบนกระดิ่ง */
  redTierDays: number;
  org: OrgIdentity;
  /** รอบเปลี่ยนแบตเตอรี่ UPS (เดือน) — ใช้คิด "ครั้งถัดไป" ตอนบันทึกเปลี่ยนแบต */
  upsBatteryMonths: number;
};

export const DEFAULT_POLICY: PolicySettings = {
  // ค่าเดิมในโค้ด: ESCALATION_DAYS[0]/[1] (alert-throttle.ts) · alerts.ts (UPS/SIM 30, ISP/ลิขสิทธิ์/ชิ้นส่วน 90)
  // · monitor.pure.ts (EXPIRY_ALERT_DAYS 90, AUTO_CERT_ALERT_DAYS 14)
  alertWindows: { warranty: 90, component: 90, ups: 30, license: 90, contract: 60, isp: 90, sim: 30, domain: 90, cert: 14 },
  escalationDays: [90, 60, 30, 14, 7, 3, 1, 0],
  redTierDays: 30,
  org: {
    name: "โรงพยาบาลซีเมดลีฟวิ่งแคร์",
    unit: "ฝ่ายเทคโนโลยีสารสนเทศ",
    unitShort: "ฝ่าย IT",
    shortName: "SEMed",
    systemName: "SEMed Nexus",
    approverName: "นายพันธุ์สิทธิ์ ขลิบทอง",
    approverTitle: "กรรมการผู้จัดการ/ QMR",
  },
  upsBatteryMonths: 24,
};

export const POLICY_LIMITS = {
  window: { min: 1, max: 365 },
  escalationDay: { min: 0, max: 365 },
  escalationCount: { min: 1, max: 20 },
  redTier: { min: 1, max: 365 },
  upsMonths: { min: 6, max: 120 },
} as const;

export const ORG_FIELD_MAX: Record<keyof OrgIdentity, number> = {
  name: 80, unit: 60, unitShort: 30, shortName: 20, systemName: 40, approverName: 80, approverTitle: 60,
};

const intIn = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, Math.floor(n)));
};

/** วันส่งสรุป: จำนวนเต็มในช่วง ไม่ซ้ำ เรียงมาก→น้อย · ว่างหรือพัง → null (ใช้ค่าเริ่มต้น) */
export function normalizeEscalationDays(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const { min, max } = POLICY_LIMITS.escalationDay;
  const out = [...new Set(v.map((x) => intIn(x, min, max)).filter((x): x is number => x != null))].sort((a, b) => b - a);
  if (out.length < POLICY_LIMITS.escalationCount.min) return null;
  return out.slice(0, POLICY_LIMITS.escalationCount.max);
}

/** อ่านค่าจาก AppSetting อย่างปลอดภัย — JSON พัง/ช่องผิดชนิด ใช้ค่าเริ่มต้นของช่องนั้น ไม่ทำให้ทั้งระบบพัง */
export function parsePolicy(raw: string | null | undefined): PolicySettings {
  let obj: Record<string, unknown> = {};
  if (raw) {
    try {
      const j = JSON.parse(raw);
      if (j && typeof j === "object" && !Array.isArray(j)) obj = j as Record<string, unknown>;
    } catch { /* ค่าเสีย = ค่าเริ่มต้นทั้งหมด */ }
  }
  const d = DEFAULT_POLICY;
  const w = (obj.alertWindows && typeof obj.alertWindows === "object" ? obj.alertWindows : {}) as Record<string, unknown>;
  const alertWindows = Object.fromEntries(
    ALERT_WINDOW_KINDS.map((k) => [k, intIn(w[k], POLICY_LIMITS.window.min, POLICY_LIMITS.window.max) ?? d.alertWindows[k]]),
  ) as Record<AlertWindowKind, number>;
  const o = (obj.org && typeof obj.org === "object" ? obj.org : {}) as Record<string, unknown>;
  const org = Object.fromEntries(
    (Object.keys(d.org) as (keyof OrgIdentity)[]).map((k) => {
      const v = typeof o[k] === "string" ? (o[k] as string).trim().slice(0, ORG_FIELD_MAX[k]) : "";
      return [k, v || d.org[k]];
    }),
  ) as OrgIdentity;
  return {
    alertWindows,
    escalationDays: normalizeEscalationDays(obj.escalationDays) ?? [...d.escalationDays],
    redTierDays: intIn(obj.redTierDays, POLICY_LIMITS.redTier.min, POLICY_LIMITS.redTier.max) ?? d.redTierDays,
    org,
    upsBatteryMonths: intIn(obj.upsBatteryMonths, POLICY_LIMITS.upsMonths.min, POLICY_LIMITS.upsMonths.max) ?? d.upsBatteryMonths,
  };
}

/**
 * ก้อนที่จะเก็บ — เก็บเฉพาะช่องที่ต่างจากค่าเริ่มต้น (ช่องที่เท่าค่าเริ่มต้นไม่ถูกตรึงไว้
 * ถ้าวันหนึ่งค่าเริ่มต้นในโค้ดเปลี่ยน ช่องที่ไม่ได้ตั้งเองจะตามไปด้วย — กติกาเดียวกับหน้าอายุใช้งาน)
 */
export function policyToStored(p: PolicySettings): Record<string, unknown> {
  const d = DEFAULT_POLICY;
  const out: Record<string, unknown> = {};
  const w = Object.fromEntries(ALERT_WINDOW_KINDS.filter((k) => p.alertWindows[k] !== d.alertWindows[k]).map((k) => [k, p.alertWindows[k]]));
  if (Object.keys(w).length) out.alertWindows = w;
  if (p.escalationDays.join(",") !== d.escalationDays.join(",")) out.escalationDays = p.escalationDays;
  if (p.redTierDays !== d.redTierDays) out.redTierDays = p.redTierDays;
  const o = Object.fromEntries((Object.keys(d.org) as (keyof OrgIdentity)[]).filter((k) => p.org[k] !== d.org[k]).map((k) => [k, p.org[k]]));
  if (Object.keys(o).length) out.org = o;
  if (p.upsBatteryMonths !== d.upsBatteryMonths) out.upsBatteryMonths = p.upsBatteryMonths;
  return out;
}

/** "หัวกระดาษ" มาตรฐาน — ชื่อองค์กร · หน่วยงาน (แทน ORG เดิมใน export/pdf-theme.ts) */
export const orgLine = (o: OrgIdentity) => `${o.name} · ${o.unit}`;
/** ท้ายกระดาษ: "<ชื่อองค์กร> · <ชื่อย่อหน่วยงาน> · พิมพ์จากระบบ <ชื่อระบบ>" */
export const printedFromLine = (o: OrgIdentity) => `${o.name} · ${o.unitShort} · พิมพ์จากระบบ ${o.systemName}`;

/** วันครบกำหนดเปลี่ยนแบต UPS ถัดไป (yyyy-mm-dd → yyyy-mm-dd) — วันที่ไม่มีในเดือนปลายทาง ปัดเป็นวันสุดท้ายของเดือน */
export function addMonthsISO(iso: string, months: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "";
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  const y = Math.floor(total / 12), mo = total % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  const d = Math.min(Number(m[3]), last);
  return `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** ข้อความรอบแบต UPS สำหรับคำใบ้ในฟอร์ม เช่น "2 ปี" · "18 เดือน" */
export const monthsLabel = (m: number) => (m % 12 === 0 ? `${m / 12} ปี` : `${m} เดือน`);
