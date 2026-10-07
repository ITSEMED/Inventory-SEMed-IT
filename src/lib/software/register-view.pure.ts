/**
 * ตรรกะของหน้าทะเบียนซอฟต์แวร์ ISO `/software/register` (แบบ "สมุดทะเบียน") — pure TS ไม่ import prisma/server
 * สถานะของรายการ (ใช้งานอยู่/ใกล้หมดอายุ/รอต่ออายุ/หมดอายุแล้ว/ยกเลิก) คิดฝั่ง server ด้วย deriveRegisterStatus()
 * (`lib/utils/software-register-status.ts`) แล้วส่งมาในแถว — ไฟล์นี้ไม่คิดสถานะซ้ำและไม่แตะ "วันนี้"
 */
import type { DerivedRegisterStatus } from "@/lib/utils/software-register-status";

export type RegisterItem = {
  registrationNo: string;
  type: "internal" | "external";
  category: "APP" | "UTL" | "SYS";
  name: string;
  description: string | null;
  licenseType: string | null;
  isPerpetual: boolean;
  /** yyyy-mm-dd · null = ไม่ได้ระบุ */
  expiryISO: string | null;
  /** วันหมดอายุที่จัดรูปแล้วฝั่ง server */
  expiryLabel: string | null;
  /** ติดลบ = เลยวันหมดอายุ · null = ไม่มีวันหมดอายุ */
  daysToExpiry: number | null;
  onPc: boolean;
  onCloud: boolean;
  onServer: boolean;
  departmentNames: string[];
  attachmentCount: number;
  derived: DerivedRegisterStatus;
};

// ── กลุ่มตามเลขทะเบียน (ภายนอก/ภายใน × หมวด) ──

export type RegisterKind = `${RegisterItem["type"]}-${RegisterItem["category"]}`;
const TYPE_LABEL: Record<RegisterItem["type"], string> = { external: "ภายนอก", internal: "ภายใน" };
// ป้ายหมวด — ตามที่ผู้ใช้ระบุ (2569-08-26): APP = แอพพลิเคชั่น, SYS = SYSTEM, UTL = Utility
export const REGISTER_CATEGORY_LABEL: Record<RegisterItem["category"], string> = { APP: "แอพพลิเคชั่น", UTL: "Utility", SYS: "SYSTEM" };
const KIND_ORDER: RegisterKind[] = ["external-APP", "external-UTL", "external-SYS", "internal-APP", "internal-UTL", "internal-SYS"];

export const kindOf = (r: Pick<RegisterItem, "type" | "category">): RegisterKind => `${r.type}-${r.category}`;
export function kindLabel(kind: RegisterKind): string {
  const [type, category] = kind.split("-") as [RegisterItem["type"], RegisterItem["category"]];
  return `${TYPE_LABEL[type]} · ${REGISTER_CATEGORY_LABEL[category]}`;
}
/** กลุ่มที่มีรายการอยู่จริง เรียงภายนอกก่อนภายใน */
export function kindCounts(rows: RegisterItem[]): { kind: RegisterKind; label: string; count: number }[] {
  return KIND_ORDER.map((kind) => ({ kind, label: kindLabel(kind), count: rows.filter((r) => kindOf(r) === kind).length })).filter((k) => k.count > 0);
}

// ── ปีที่ขึ้นทะเบียน (ปี พ.ศ. ในเลขทะเบียน เช่น EXT-APP-2562-0002) ──

/** ปี พ.ศ. ในเลขทะเบียน · null = เลขทะเบียนไม่อยู่ในรูปแบบมาตรฐาน */
export function registerYear(registrationNo: string): number | null {
  const m = /-(\d{4})-\d+$/.exec(registrationNo);
  return m ? Number(m[1]) : null;
}
/** แยกเลขทะเบียนเป็นส่วนหน้า (ประเภท-หมวด) กับส่วนปี-ลำดับ สำหรับเน้นตอนแสดง */
export function splitRegistrationNo(registrationNo: string): { head: string; tail: string } {
  const m = /^(.*-)(\d{4}-\d+)$/.exec(registrationNo);
  return m ? { head: m[1], tail: m[2] } : { head: "", tail: registrationNo };
}
/** จำนวนที่ขึ้นทะเบียนรายปี ต่อเนื่องจากปีแรกถึงปีล่าสุด (ปีที่ไม่มีรายการ = 0) */
export function yearCounts(rows: RegisterItem[]): { year: number; count: number }[] {
  const years = rows.map((r) => registerYear(r.registrationNo)).filter((y): y is number => y != null);
  if (years.length === 0) return [];
  const out: { year: number; count: number }[] = [];
  for (let y = Math.min(...years); y <= Math.max(...years); y++) out.push({ year: y, count: years.filter((v) => v === y).length });
  return out;
}

// ── สิ่งที่ต้องติดตาม ──

export type RegisterFollow = "all" | "expired" | "nearExpiry" | "pendingRenewal" | "noproof" | "cancelled";
export const REGISTER_FOLLOWS: { key: RegisterFollow; label: string }[] = [
  { key: "all", label: "ทั้งหมด" },
  { key: "expired", label: "หมดอายุแล้ว" },
  { key: "nearExpiry", label: "ใกล้หมดอายุ" },
  { key: "pendingRenewal", label: "รอต่ออายุ" },
  { key: "noproof", label: "ยังไม่แนบหลักฐาน" },
  { key: "cancelled", label: "ยกเลิกใช้งาน" },
];
/** "ยังไม่แนบหลักฐาน" = รายการที่ยังใช้งานอยู่และไม่มีไฟล์เอกสารอนุมัติแนบ (รายการที่ยกเลิกแล้วไม่ต้องตาม) */
export const lacksProof = (r: RegisterItem) => r.derived !== "cancelled" && r.attachmentCount === 0;
export function matchesFollow(r: RegisterItem, follow: RegisterFollow): boolean {
  if (follow === "all") return true;
  if (follow === "noproof") return lacksProof(r);
  return r.derived === follow;
}

// ── กรอง / เรียง ──

export type RegisterPlatform = "" | "pc" | "cloud" | "server";
export type RegisterSort = "no" | "name" | "expiry";
export type RegisterFilter = {
  follow: RegisterFollow;
  kind: RegisterKind | null;
  year: number | null;
  platform: RegisterPlatform;
  department: string;
  query: string;
};
export const EMPTY_REGISTER_FILTER: RegisterFilter = { follow: "all", kind: null, year: null, platform: "", department: "", query: "" };
export const isFiltered = (f: RegisterFilter) => f.follow !== "all" || f.kind != null || f.year != null || f.platform !== "" || f.department !== "" || f.query.trim() !== "";

const onPlatform = (r: RegisterItem, p: RegisterPlatform) => p === "" || (p === "pc" ? r.onPc : p === "cloud" ? r.onCloud : r.onServer);

export function filterRegister<T extends RegisterItem>(rows: T[], f: RegisterFilter): T[] {
  const q = f.query.trim().toLowerCase();
  return rows.filter((r) =>
    matchesFollow(r, f.follow)
    && (f.kind == null || kindOf(r) === f.kind)
    && (f.year == null || registerYear(r.registrationNo) === f.year)
    && onPlatform(r, f.platform)
    && (f.department === "" || r.departmentNames.includes(f.department))
    && (q === "" || [r.registrationNo, r.name, r.description, r.licenseType].some((v) => v?.toLowerCase().includes(q))));
}

/** เรียงตามวันหมดอายุ: ใกล้/เลยกำหนดขึ้นก่อน รายการที่ไม่มีวันหมดอายุ (ตลอดชีพ/ไม่ระบุ) อยู่ท้าย */
export function sortRegister<T extends RegisterItem>(rows: T[], sort: RegisterSort): T[] {
  const out = [...rows];
  if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name, "th") || a.registrationNo.localeCompare(b.registrationNo));
  else if (sort === "expiry") {
    const key = (r: RegisterItem) => (r.isPerpetual || !r.expiryISO ? "9999-99-99" : r.expiryISO);
    out.sort((a, b) => key(a).localeCompare(key(b)) || a.registrationNo.localeCompare(b.registrationNo));
  } else out.sort((a, b) => a.registrationNo.localeCompare(b.registrationNo));
  return out;
}

// ── ข้อความในแถว ──

export const platformsOf = (r: Pick<RegisterItem, "onPc" | "onCloud" | "onServer">) => [r.onPc && "PC", r.onCloud && "Cloud", r.onServer && "Server"].filter((v): v is string => !!v);

/** บรรทัดอายุสิทธิ์ใต้ประเภทสิทธิ์ */
export function termText(r: RegisterItem): string {
  if (r.isPerpetual) return "ตลอดชีพ";
  if (!r.expiryISO || r.daysToExpiry == null) return "ไม่ได้ระบุวันหมดอายุ";
  return `ถึง ${r.expiryLabel ?? r.expiryISO} · ${r.daysToExpiry < 0 ? `เลยมา ${-r.daysToExpiry} วัน` : `เหลือ ${r.daysToExpiry} วัน`}`;
}

/** แผนกที่ใช้: ไม่เกิน 2 แผนกเขียนชื่อครบ มากกว่านั้นเขียนชื่อแรกกับจำนวนที่เหลือ */
export function departmentsText(names: string[]): string {
  if (names.length === 0) return "ไม่ได้ระบุแผนก";
  if (names.length <= 2) return names.join(" · ");
  return `${names[0]} และอีก ${names.length - 1} แผนก`;
}
