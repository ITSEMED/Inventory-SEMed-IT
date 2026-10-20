import type { AssetStatus, Prisma } from "@prisma/client";

/**
 * เงื่อนไข "นับถอยหลังวันหมด" ของหมวดแจ้งเตือน — ใช้ร่วมกันระหว่างรายการ (getAlerts ใน lib/alerts.ts)
 * กับตัวนับเลขแดงของกระดิ่ง (getAlertPulse ใน actions/alerts.ts) ที่เดียว
 *
 * เดิมสองฝั่งเขียนแยกกัน: รายการกรองเครื่อง retired/transferred ทิ้งใน JS แต่ตัวนับไม่กรองเลย
 * → เลขแดงนับเครื่องที่ไม่มีในรายการ กดล้างเท่าไรก็ไม่ถึง 0 · SIM มือถือ/แท็บเล็ตไม่กรองสถานะทั้งสองฝั่ง
 *
 * คอลัมน์วันที่ทั้งหมดเป็น @db.Date (เที่ยงคืน UTC ของวันนั้น) — ต้องเทียบกับ thTodayDate() ไม่ใช่ new Date()
 * (เทียบกับเวลาปัจจุบัน แถวที่หมด "วันนี้" จะหลุดจากหมวดใกล้หมดตั้งแต่เช้า) ผู้เรียกส่ง todayStart เข้ามาเอง
 * ไฟล์นี้จึงเป็นตรรกะล้วน ทดสอบได้โดยไม่ต้องมีฐานข้อมูล
 */

const DAY_MS = 86_400_000;

/** สถานะที่ไม่ใช่ของที่องค์กรยังดูแลอยู่ — ไม่ต้องเตือนแบต/SIM/สัญญาของมันอีก */
export const EXPIRY_EXCLUDED_ASSET_STATUSES: readonly AssetStatus[] = ["retired", "transferred", "lost"];

/** ช่วง [วันนี้, วันนี้ + days] ของคอลัมน์ @db.Date */
export function dateWindow(todayStart: Date, days: number): { gte: Date; lte: Date } {
  return { gte: todayStart, lte: new Date(todayStart.getTime() + days * DAY_MS) };
}

const liveAsset: Prisma.AssetWhereInput = { status: { notIn: [...EXPIRY_EXCLUDED_ASSET_STATUSES] } };

/** ประกันเครื่องใกล้หมด — เฉพาะเครื่องที่ใช้งาน/สำรองอยู่ (ของเดิม ไม่เปลี่ยนความหมาย) */
export function warrantySoonWhere(todayStart: Date, days: number): Prisma.AssetWhereInput {
  return { warrantyEnd: dateWindow(todayStart, days), status: { in: ["active", "spare"] } };
}

/** ประกันหมดไปแล้ว (ก่อนวันนี้) */
export function warrantyExpiredWhere(todayStart: Date): Prisma.AssetWhereInput {
  return { warrantyEnd: { lt: todayStart }, status: { in: ["active", "spare"] } };
}

export function upsBatteryWhere(todayStart: Date, days: number): Prisma.AssetUpsDetailWhereInput {
  return { nextBatteryChangeDate: dateWindow(todayStart, days), asset: liveAsset };
}

/** SIM ของมือถือ/แท็บเล็ต */
export function mobileSimWhere(todayStart: Date, days: number): Prisma.AssetMobileDetailWhereInput {
  return { simExpiry: dateWindow(todayStart, days), asset: liveAsset };
}

/** SIM ของอุปกรณ์เครือข่าย (router 4G ฯลฯ) */
export function networkSimWhere(todayStart: Date, days: number): Prisma.AssetNetworkDetailWhereInput {
  return { simRenewalDate: dateWindow(todayStart, days), asset: liveAsset };
}

export function ispContractWhere(todayStart: Date, days: number): Prisma.AssetNetworkDetailWhereInput {
  return { ispContractEnd: dateWindow(todayStart, days), asset: liveAsset };
}

/** ลิขสิทธิ์ซอฟต์แวร์ใกล้หมด — ไม่นับใบที่ลบ (soft delete) หรือกดยกเลิกการใช้งานไปแล้ว */
export function softwareLicenseExpiryWhere(todayStart: Date, days: number): Prisma.SoftwareLicenseWhereInput {
  return { deletedAt: null, cancelledAt: null, expiryDate: dateWindow(todayStart, days) };
}
