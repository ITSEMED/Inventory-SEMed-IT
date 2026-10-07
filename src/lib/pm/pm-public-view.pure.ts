import type { MaintenanceKind, MaintenanceStatus, RepairStatus, RepairType } from "@prisma/client";
import { REPAIR_STATUS_LABEL } from "@/lib/repair-status";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";

/**
 * ตรรกะของหน้าสาธารณะของสติ๊กเกอร์ QR บนตัวเครื่อง (/pm/[token]) — ไม่แตะฐานข้อมูล ไม่จัดรูปวันที่
 * หน้าและฟอร์มแจ้งซ่อม (ตอนเปิดจากปุ่ม "แจ้งปัญหาของเครื่องนี้") ใช้ชื่อเครื่องจากที่นี่ที่เดียว
 */

/** รหัสของสติ๊กเกอร์: Crockford base32 8 ตัว — ชุดเดียวกับ generateTrackToken() และ allowlist ใน src/proxy.ts */
export const PM_PUBLIC_TOKEN_RE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/** ค่าที่กรอกไว้แค่ขีดหรือเว้นว่าง (เช่น Serial No. "--") ถือว่าไม่มีข้อมูล ไม่โชว์บนหน้าสาธารณะ */
export function cleanValue(v: string | null | undefined): string | null {
  const s = v?.trim() ?? "";
  return s === "" || /^[-–—\s]+$/.test(s) ? null : s;
}

/** ชื่อที่ขึ้นหัวหน้า: ชื่อเครื่อง → ยี่ห้อ + รุ่น → รหัสเครื่อง (เครื่องติดผนังส่วนใหญ่ไม่มีชื่อเครื่อง) */
export function publicDeviceTitle(a: { deviceName: string | null; brand: string | null; series: string | null; assetId: string }): string {
  const name = cleanValue(a.deviceName);
  if (name) return name;
  const model = [cleanValue(a.brand), cleanValue(a.series)].filter(Boolean).join(" ");
  return model || a.assetId;
}

/** ข้อความที่แนบไปกับคำร้องเมื่อแจ้งปัญหาจากหน้าสแกน — ชื่อเครื่องคู่กับรหัส ให้ IT หาเครื่องได้ทันที */
export function scannedDeviceLabel(a: { deviceName: string | null; brand: string | null; series: string | null; assetId: string }): string {
  const title = publicDeviceTitle(a);
  return title === a.assetId ? `รหัส ${a.assetId}` : `${title} · รหัส ${a.assetId}`;
}

export type InspectionKind = "pass" | "fail" | "unknown" | "none";

/** ผลตรวจเก็บเป็นข้อความไทย ("ผ่าน"/"ไม่ผ่าน") — อย่างอื่นรวมถึงว่าง = ตรวจแล้วแต่ไม่ระบุผล */
export function inspectionKind(result: string | null | undefined): Exclude<InspectionKind, "none"> {
  return result === "ผ่าน" ? "pass" : result === "ไม่ผ่าน" ? "fail" : "unknown";
}

export const INSPECTION_KIND_LABEL: Record<InspectionKind, string> = {
  pass: "ผ่าน", fail: "ไม่ผ่าน", unknown: "ไม่ระบุผล", none: "ไม่มีบันทึก",
};

export type FiscalYearCell = { year: number; kind: InspectionKind; current: boolean };

/** แถบ 1 ช่อง = 1 ปีงบ ย้อนหลัง `count` ปี เรียงเก่า → ใหม่ ปีงบปัจจุบันอยู่ขวาสุด */
export function fiscalYearCells(inspections: { fiscalYear: number; result: string | null }[], currentFy: number, count = 5): FiscalYearCell[] {
  const byYear = new Map(inspections.map((i) => [i.fiscalYear, i]));
  return Array.from({ length: count }, (_, i) => {
    const year = currentFy - (count - 1 - i);
    const rec = byYear.get(year);
    return { year, kind: rec ? inspectionKind(rec.result) : "none", current: year === currentFy };
  });
}

export type InspectionVerdict<T> =
  | { state: "current"; record: T }
  | { state: "previous"; record: T }
  | { state: "never" };

/** คำตอบของคำถาม "ปีงบนี้ตรวจแล้วหรือยัง": ตรวจแล้ว / ยังไม่ตรวจแต่เคยตรวจปีก่อน / ไม่เคยมีบันทึก */
export function inspectionVerdict<T extends { fiscalYear: number }>(inspections: T[], currentFy: number): InspectionVerdict<T> {
  const cur = inspections.find((i) => i.fiscalYear === currentFy);
  if (cur) return { state: "current", record: cur };
  const last = [...inspections].filter((i) => i.fiscalYear < currentFy).sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  return last ? { state: "previous", record: last } : { state: "never" };
}

export type PublicRepair = {
  ticketNo: string; type: RepairType; status: RepairStatus; symptom: string | null;
  sentDate: Date | null; returnedDate: Date | null; createdAt: Date;
};
export type PublicVisit = {
  visitNo: string; kind: MaintenanceKind; status: MaintenanceStatus;
  visitDate: Date; completedDate: Date | null; workSummary: string | null;
};
export type ServiceEntry = { key: string; date: Date; heading: string; statusLabel: string; state: "done" | "open"; detail: string | null };

const VISIT_KIND: Record<MaintenanceKind, string> = { corrective: "ช่างเข้าซ่อม", preventive: "ช่างเข้าบำรุงรักษา" };

/**
 * รวมใบซ่อมกับใบช่างเข้าหน้างานเป็นเส้นประวัติเดียว ใหม่อยู่บน
 * ใบที่ยกเลิกไม่ขึ้นหน้าสาธารณะ (ผู้ใช้สั่ง 2569-10-07) — งานที่ไม่ได้เกิดขึ้นจริงไม่ใช่ประวัติของเครื่อง
 */
export function toServiceEntries(repairs: PublicRepair[], visits: PublicVisit[], limit = 10): ServiceEntry[] {
  const fromRepairs = repairs.filter((r) => r.status !== "cancelled").map<ServiceEntry>((r) => ({
    key: `r-${r.ticketNo}`,
    date: r.returnedDate ?? r.sentDate ?? r.createdAt,
    heading: REPAIR_TYPE_LABEL[r.type],
    statusLabel: REPAIR_STATUS_LABEL[r.status],
    state: r.status === "returned" ? "done" : "open",
    detail: cleanValue(r.symptom),
  }));
  const fromVisits = visits.filter((v) => v.status !== "cancelled").map<ServiceEntry>((v) => ({
    key: `v-${v.visitNo}`,
    date: v.completedDate ?? v.visitDate,
    heading: VISIT_KIND[v.kind],
    statusLabel: v.status === "completed" ? "จบงานแล้ว" : "กำลังดำเนินการ",
    state: v.status === "completed" ? "done" : "open",
    detail: cleanValue(v.workSummary),
  }));
  return [...fromRepairs, ...fromVisits].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, limit);
}

/** อายุใช้งานนับจากวันรับเข้า — "1 ปี 2 เดือน" / "3 เดือน" */
export function ageText(from: Date | null, now: Date): string | null {
  if (!from) return null;
  const months = Math.max(0, Math.floor((now.getTime() - from.getTime()) / (1000 * 60 * 60 * 24 * 30.44)));
  const y = Math.floor(months / 12);
  return y > 0 ? `${y} ปี ${months % 12} เดือน` : `${months} เดือน`;
}
