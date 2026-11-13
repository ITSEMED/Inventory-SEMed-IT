/**
 * ตรรกะของหน้า /vendors ที่ไม่ผูกกับหน้าจอ — จัดกลุ่มร้านตามสิ่งที่เราใช้ ค้นหา เส้นเวลาสัญญา
 * หน้าจอ: src/components/vendors/nx-vendors.tsx · ไม่มี import จาก server/prisma (เทสต์รันตรง ๆ ได้)
 */

/** ป้ายไทยของแต่ละความสัมพันธ์ — คีย์ชุดเดียวกับ VENDOR_RELATIONS ใน actions/vendor.ts (ไฟล์ "use server" export ค่าคงที่ไม่ได้) */
export const VENDOR_RELATION_LABEL: Record<string, string> = {
  assets: "อุปกรณ์", repairTickets: "ใบซ่อม", assetComponents: "ชิ้นส่วน",
  upsBatteryReplacements: "แบต UPS", printerTonerReplacements: "หมึกพิมพ์", budgetExpenses: "รายจ่าย",
  stockTransactions: "รายการคลัง", contracts: "สัญญา", maintenanceVisits: "งาน PM", procurementRequests: "คำขอจัดซื้อ",
  systemIncidents: "เหตุขัดข้อง",
};

const BUY_KEYS = ["assets", "assetComponents", "upsBatteryReplacements", "printerTonerReplacements", "budgetExpenses", "stockTransactions", "procurementRequests"];
const FIX_KEYS = ["repairTickets", "maintenanceVisits"];

export type VendorContract = {
  id: number;
  contractNo: string;
  title: string;
  value: number | null;
  /** วันคงเหลือถึงวันสิ้นสุดสัญญา (ติดลบ = หมดอายุแล้ว) — คิดฝั่ง server ตามเวลาไทย */
  daysLeft: number;
  /** จำนวนเครื่องที่ผูกกับสัญญานี้ (ContractAsset) */
  assetCount: number;
};

export type VendorRow = {
  id: number;
  name: string;
  /** signed URL — เซ็นมาจากหน้า server แล้ว (ไม่ใช่ storage path ดิบ) */
  logoUrl: string | null;
  /** ผู้ติดต่อหลัก (VendorContact) — ไม่ใช่ Vendor.contact/phone ที่ deprecated แล้ว */
  contact: string | null;
  phone: string | null;
  contactCount: number;
  rating: number | null;
  serviceType: string | null;
  status: string;
  /** สัญญาที่ยังไม่ถูกลบ (รวมที่หมดอายุแล้ว) */
  contracts: VendorContract[];
  /** จำนวนของที่ผูกอยู่แยกตามความสัมพันธ์ — ไม่รวมผู้ติดต่อ (ย้ายตามร้านเอง ไม่กันลบ) · contracts นับรวมฉบับที่ลบแบบ soft delete */
  use: Record<string, number>;
};

export type VendorGroup = "contract" | "buy" | "fix" | "none";
export const VENDOR_GROUPS: Array<{ key: VendorGroup; label: string }> = [
  { key: "contract", label: "มีสัญญากับเรา" },
  { key: "buy", label: "ซื้อของ" },
  { key: "fix", label: "ซ่อมและ PM" },
  { key: "none", label: "ยังไม่เคยใช้" },
];

/** ค่าที่คำนวณจากแถวร้าน ใช้ทั้งรายชื่อ ตาราง และนามบัตร */
export type VendorView = VendorRow & {
  /** จำนวนของที่ผูกอยู่รวมทุกตาราง — 0 = ลบได้ */
  usage: number;
  expiring: number;
  expired: number;
  /** สัญญาที่ยังไม่หมดอายุ */
  live: number;
  /** มูลค่ารวมของทุกสัญญาที่ยังไม่ถูกลบ */
  value: number;
  /** เครื่องที่ผูกกับสัญญาของร้านนี้ */
  assetCount: number;
  /** วันคงเหลือของสัญญาฉบับที่จะหมดถัดไป */
  nextDays: number | null;
  buys: boolean;
  fixes: boolean;
  group: VendorGroup;
  similar: boolean;
};

/** `contractWindowDays` = policy.alertWindows.contract (/settings/policies) */
export function toVendorView(row: VendorRow, similarIds: Set<number>, contractWindowDays: number): VendorView {
  const usage = Object.values(row.use).reduce((sum, n) => sum + n, 0);
  const expired = row.contracts.filter((c) => c.daysLeft < 0).length;
  const expiring = row.contracts.filter((c) => c.daysLeft >= 0 && c.daysLeft <= contractWindowDays).length;
  const live = row.contracts.length - expired;
  const upcoming = row.contracts.filter((c) => c.daysLeft >= 0).map((c) => c.daysLeft);
  const buys = BUY_KEYS.some((k) => (row.use[k] ?? 0) > 0);
  const fixes = FIX_KEYS.some((k) => (row.use[k] ?? 0) > 0);
  return {
    ...row, usage, expiring, expired, live,
    value: row.contracts.reduce((sum, c) => sum + (c.value ?? 0), 0),
    assetCount: row.contracts.reduce((sum, c) => sum + c.assetCount, 0),
    nextDays: upcoming.length ? Math.min(...upcoming) : null,
    buys, fixes,
    // ร้านหนึ่งอยู่กลุ่มเดียว: สัญญามาก่อน (ผูกพันกันยาวที่สุด) แล้วซื้อของ แล้วซ่อม
    group: live > 0 ? "contract" : buys ? "buy" : fixes ? "fix" : "none",
    similar: similarIds.has(row.id),
  };
}

/**
 * รายการ "เราใช้ร้านนี้ทำอะไร" เรียงจากมากไปน้อย
 * สัญญาแสดงเฉพาะฉบับที่ยังอยู่ ส่วนฉบับที่ลบแล้ว (ยังผูกร้านอยู่ จึงยังกันลบ) แยกเป็นอีกบรรทัด — ผลรวมเท่ากับ usage เสมอ
 */
export function usageBreakdown(v: Pick<VendorRow, "use" | "contracts">): Array<{ key: string; label: string; count: number }> {
  const out: Array<{ key: string; label: string; count: number }> = [];
  for (const [key, count] of Object.entries(v.use)) {
    if (count <= 0) continue;
    if (key === "contracts") {
      const kept = Math.min(count, v.contracts.length);
      if (kept > 0) out.push({ key, label: VENDOR_RELATION_LABEL.contracts, count: kept });
      if (count > kept) out.push({ key: "contractsDeleted", label: "สัญญาที่ลบแล้ว", count: count - kept });
    } else {
      out.push({ key, label: VENDOR_RELATION_LABEL[key] ?? key, count });
    }
  }
  return out.sort((a, b) => b.count - a.count);
}

/** ค้นจากชื่อ ผู้ติดต่อ ประเภทบริการ รหัส V-xx และเบอร์โทร (พิมพ์มีขีดหรือไม่มีขีดก็เจอ) */
export function matchesVendorQuery(query: string, v: Pick<VendorRow, "id" | "name" | "contact" | "phone" | "serviceType">): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [v.name, v.contact, v.phone, v.serviceType, `V-${v.id}`].filter(Boolean).join(" ").toLowerCase();
  if (hay.includes(q)) return true;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 3 && (v.phone ?? "").replace(/\D/g, "").includes(digits);
}

/** อักษรย่อแทนโลโก้ของร้านที่ยังไม่ได้อัปโหลดโลโก้ */
export function vendorInitials(name: string): string {
  const s = name.replace(/^(บริษัท|ห้างหุ้นส่วนจำกัด|หจก\.?|บจก\.?|ร้าน)\s*/, "").trim() || name.trim();
  if (/^[A-Za-z0-9]/.test(s)) {
    return s.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  }
  return Array.from(s)[0] ?? "?";
}

export type ContractTone = "ok" | "warn" | "crit";
export const contractTone = (daysLeft: number, windowDays: number): ContractTone =>
  daysLeft < 0 ? "crit" : daysLeft <= windowDays ? "warn" : "ok";
export const contractDaysLabel = (daysLeft: number): string =>
  daysLeft < 0 ? `หมดแล้ว ${-daysLeft} วัน` : daysLeft === 0 ? "หมดอายุวันนี้" : `เหลือ ${daysLeft} วัน`;

export const TIMELINE_DAYS = 365;
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** ขีดต้นเดือนของเส้นเวลา 12 เดือนข้างหน้า — todayISO = yyyy-mm-dd ตามเวลาไทย (คิดฝั่ง server) */
export function timelineTicks(todayISO: string): Array<{ label: string; percent: number }> {
  const [y, m, d] = todayISO.split("-").map(Number);
  if (!y || !m || !d) return [];
  const today = Date.UTC(y, m - 1, d);
  const ticks: Array<{ label: string; percent: number }> = [];
  for (let i = 1; i <= 12; i++) {
    const first = new Date(Date.UTC(y, m - 1 + i, 1));
    const days = (first.getTime() - today) / 86_400_000;
    if (days > TIMELINE_DAYS) break;
    ticks.push({ label: TH_MONTHS[first.getUTCMonth()], percent: (days / TIMELINE_DAYS) * 100 });
  }
  return ticks;
}
