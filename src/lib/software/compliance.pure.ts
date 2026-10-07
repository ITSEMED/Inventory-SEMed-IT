/**
 * ตรรกะของรายงาน Compliance `/software/compliance` (แบบ "ใบตรวจ") — pure TS ไม่ import prisma/server
 * ทั้งหน้าเว็บ, PDF และ CSV เรียกชุดเดียวกัน · การตัดสิน "เกินสิทธิ์ / หมดอายุ / ใกล้หมดอายุ" มาจาก license-view.pure.ts
 * (ชุดเดียวกับหน้าทะเบียน /software) ไม่คิดซ้ำที่นี่
 *
 * ข้อตรวจ 3 ข้อ ต่อใบสิทธิ์ (แผนย่อยรวมอยู่ในใบแม่แล้ว):
 *   seats    ใช้ไม่เกินสิทธิ์ที่ซื้อ   — เกิน = ไม่ผ่าน · มีแผนที่ไม่ได้ระบุจำนวนสิทธิ์ = ข้อสังเกต
 *   term     สิทธิ์ยังไม่หมดอายุ      — หมดอายุ = ไม่ผ่าน · ใกล้หมดอายุ = ข้อสังเกต
 *   evidence มีหลักฐานการได้สิทธิ์    — ไม่มีสัญญาและไม่มีคีย์ หรือยังไม่ผูกทะเบียน ISO = ข้อสังเกต (ไม่มีทางเป็น "ไม่ผ่าน")
 * "ไม่ผ่าน" จึงมีได้จากสองเรื่องเท่านั้น: ใช้เกินสิทธิ์ กับ สิทธิ์หมดอายุ
 */
import { isExpired, isExpiring, LICENSE_EXPIRING_DAYS, type LicenseCore } from "./license-view.pure";

export type ComplianceLicense = LicenseCore & {
  name: string;
  /** วันหมดอายุที่จัดรูปแล้ว (ฝั่ง server ตามเวลาไทย) · null = ไม่มีวันหมดอายุ */
  endLabel: string | null;
  /** มีสัญญา/ใบสั่งซื้อผูกไว้ */
  hasContract: boolean;
  /** จำนวนคีย์ที่บันทึก (คลังคีย์ + คีย์แบบเก่าที่เก็บในตัวลิขสิทธิ์) */
  keyCount: number;
  /** เลขทะเบียนซอฟต์แวร์ ISO ที่ผูกไว้ · null = ยังไม่ผูก */
  isoNo: string | null;
};

export type CheckKey = "seats" | "term" | "evidence";
export type CheckResult = "pass" | "note" | "fail";

export const COMPLIANCE_CHECKS: { key: CheckKey; label: string; hint: string }[] = [
  { key: "seats", label: "ใช้ไม่เกินสิทธิ์ที่ซื้อ", hint: "เทียบที่นั่งที่ใช้จริงกับสิทธิ์ รายแผน" },
  { key: "term", label: "สิทธิ์ยังไม่หมดอายุ", hint: `ใกล้หมดอายุ = เหลือไม่เกิน ${LICENSE_EXPIRING_DAYS} วัน` },
  { key: "evidence", label: "มีหลักฐานการได้สิทธิ์", hint: "สัญญาหรือคีย์ และรายการในทะเบียน ISO" },
];

export function checkLicense(l: ComplianceLicense, key: CheckKey): CheckResult {
  if (key === "seats") {
    if (l.plans.some((p) => p.total != null && p.used > p.total)) return "fail";
    return l.plans.some((p) => p.total == null) ? "note" : "pass";
  }
  if (key === "term") return isExpired(l) ? "fail" : isExpiring(l) ? "note" : "pass";
  return (l.hasContract || l.keyCount > 0) && l.isoNo ? "pass" : "note";
}

/** ผลรวมของใบ — ร้ายแรงสุดในสามข้อ */
export function licenseResult(l: ComplianceLicense): CheckResult {
  const r = COMPLIANCE_CHECKS.map((c) => checkLicense(l, c.key));
  return r.includes("fail") ? "fail" : r.includes("note") ? "note" : "pass";
}

export const RESULT_LABEL: Record<CheckResult, string> = { fail: "ไม่ผ่าน", note: "ผ่าน · มีข้อสังเกต", pass: "ผ่านทุกข้อ" };

export type Finding = {
  severity: "fail" | "note";
  licenseId: number;
  licenseName: string;
  /** สิ่งที่พบ */
  what: string;
  /** สิ่งที่ต้องทำ */
  action: string;
};

/** สิ่งที่ตรวจพบของทั้งรายงาน — ข้อที่ไม่เป็นไปตามสิทธิ์ขึ้นก่อน ลำดับใบคงเดิม */
export function buildFindings(all: ComplianceLicense[]): Finding[] {
  const out: Finding[] = [];
  for (const l of all) {
    const add = (severity: Finding["severity"], what: string, action: string) => out.push({ severity, licenseId: l.id, licenseName: l.name, what, action });
    const multi = l.plans.length > 1;
    for (const p of l.plans) {
      if (p.total != null && p.used > p.total) {
        add("fail", `ใช้ ${p.used} จากสิทธิ์ ${p.total} เกิน ${p.used - p.total} ที่นั่ง${multi ? ` (แผน ${p.name})` : ""}`, "ซื้อสิทธิ์เพิ่ม หรือถอนการใช้ให้ไม่เกินสิทธิ์");
      } else if (p.total == null) {
        add("note", `ไม่ได้ระบุจำนวนสิทธิ์${multi ? `ของแผน ${p.name}` : ""} จึงเทียบกับที่ใช้ ${p.used} ที่นั่งไม่ได้`, "กรอกจำนวนสิทธิ์ที่ซื้อในใบสิทธิ์");
      }
    }
    const d = l.daysToExpiry;
    if (isExpired(l)) add("fail", `สิทธิ์หมดอายุเมื่อ ${l.endLabel ?? "-"} ผ่านมา ${-(d ?? 0)} วัน`, "ต่ออายุ หรือยกเลิกการใช้งานในทะเบียน");
    else if (isExpiring(l)) add("note", `สิทธิ์จะหมดอายุ ${l.endLabel ?? "-"} อีก ${d} วัน`, "เตรียมต่ออายุก่อนวันหมดอายุ");
    if (!l.hasContract && l.keyCount === 0) add("note", "ไม่มีสัญญาหรือคีย์บันทึกไว้เป็นหลักฐาน", "ผูกสัญญา/ใบสั่งซื้อ หรือบันทึกคีย์");
    if (!l.isoNo) add("note", "ยังไม่ได้ผูกกับรายการในทะเบียนซอฟต์แวร์ ISO", "เลือกรายการในทะเบียน ISO ให้ใบสิทธิ์นี้");
  }
  // sort ของ JS คงลำดับเดิมของตัวที่เท่ากัน (stable)
  return out.sort((a, b) => (a.severity === "fail" ? 0 : 1) - (b.severity === "fail" ? 0 : 1));
}

export type ComplianceFilter = "all" | CheckResult | CheckKey;

const isCheckKey = (f: ComplianceFilter): f is CheckKey => COMPLIANCE_CHECKS.some((c) => c.key === f);

/** กรองรายใบ: ตามผลรวม หรือ "ยังไม่ผ่านข้อตรวจนี้" (รวมข้อสังเกต) */
export function matchesComplianceFilter(l: ComplianceLicense, f: ComplianceFilter): boolean {
  if (f === "all") return true;
  if (isCheckKey(f)) return checkLicense(l, f) !== "pass";
  return licenseResult(l) === f;
}

export type ComplianceSummary = {
  licenses: number;
  plans: number;
  /** จำนวนใบตามผลรวม */
  byResult: Record<CheckResult, number>;
  /** จำนวนข้อที่พบ (หนึ่งใบมีได้หลายข้อ) */
  failFindings: number;
  noteFindings: number;
  /** % ของใบที่ไม่มีข้อ "ไม่ผ่าน" · null = ไม่มีใบให้ตรวจ */
  compliantPct: number | null;
};

export function summarizeCompliance(all: ComplianceLicense[], findings: Finding[] = buildFindings(all)): ComplianceSummary {
  const byResult: Record<CheckResult, number> = { pass: 0, note: 0, fail: 0 };
  for (const l of all) byResult[licenseResult(l)]++;
  return {
    licenses: all.length,
    plans: all.reduce((s, l) => s + l.plans.length, 0),
    byResult,
    failFindings: findings.filter((f) => f.severity === "fail").length,
    noteFindings: findings.filter((f) => f.severity === "note").length,
    compliantPct: all.length ? Math.round(((all.length - byResult.fail) / all.length) * 100) : null,
  };
}
