import type { AssetStatus } from "@prisma/client";

/**
 * ป้าย/สีของ AssetStatus — แหล่งเดียว (เดิมประกาศซ้ำใน 6+ ไฟล์ คำไทยไม่ตรงกัน เช่น
 * "ใช้งาน" vs "ใช้งานอยู่", "ยกเลิก" vs "ปลดระวาง" vs "ชำรุด/ยกเลิก" สำหรับ retired ตัวเดียวกัน
 * — รวมถึงใน prompt ของ AI chat ทำให้แชตบอตตอบคำที่ไม่ตรงกับ UI)
 * ยึดตามคำที่ src/components/assets/asset-table-shared.tsx ใช้ เพราะเป็นจุดที่ผู้ใช้เห็นบ่อยที่สุด
 * (badge สถานะในตารางอุปกรณ์ทุกหมวด)
 */
export const ASSET_STATUS_LABEL: Record<AssetStatus, string> = {
  active: "ใช้งาน",
  spare: "สำรอง",
  repair: "ส่งซ่อม",
  retired: "ยกเลิก",
  lost: "สูญหาย",
};

/** ชื่อ variant ตรงกับ key ของ AssetStatus พอดีอยู่แล้ว (ตั้งชื่อ Badge variant ตาม status ไว้แต่แรก) */
export const ASSET_STATUS_BADGE_VARIANT: Record<AssetStatus, AssetStatus> = {
  active: "active", spare: "spare", repair: "repair", retired: "retired", lost: "lost",
};

/** สีฮาร์ดโค้ดสำหรับกราฟ/แผนที่ (recharts, Leaflet popup) ที่ใช้ hex ตรงๆ แทน Badge component */
export const ASSET_STATUS_COLOR: Record<AssetStatus, string> = {
  active: "#10b981",
  spare: "#0ea5e9",
  repair: "#f59e0b",
  retired: "#71717a",
  lost: "#ef4444",
};
