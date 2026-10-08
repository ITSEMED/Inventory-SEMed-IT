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
  transferred: "โอนออก",
};

/** ชื่อ variant ตรงกับ key ของ AssetStatus พอดีอยู่แล้ว (ตั้งชื่อ Badge variant ตาม status ไว้แต่แรก) */
export const ASSET_STATUS_BADGE_VARIANT: Record<AssetStatus, AssetStatus> = {
  active: "active", spare: "spare", repair: "repair", retired: "retired", lost: "lost", transferred: "transferred",
};

/**
 * สีฮาร์ดโค้ดสำหรับ Google Maps marker (src/app/(main)/sites/map/map-inner.tsx) — จุดเดียวที่
 * "ต้อง" เป็น hex ดิบจริง ๆ เพราะ Google Maps Symbol.fillColor วาดนอก DOM/CSS ของหน้า
 * hsl(var(--x)) ใช้ไม่ได้ (เหมือนข้อจำกัดของ campus-3d ใน room-palette.ts) — ที่อื่นทั้งหมด
 * (กราฟ/badge) ต้องใช้ token ผ่าน chart-palette.ts/badge.tsx ไม่ใช่ไฟล์นี้
 *
 * ค่านี้ล็อกตามธีม Verdant Console (Phase 0): ยึดโทนของโหมดมืดเพราะเด่นชัดบนพื้นแผนที่ทุกแบบ
 * ไม่ผูกกับโหมดสว่าง/มืดของแอป (แผนที่ Google ไม่รับรู้ธีมของเราอยู่แล้ว) */
export const ASSET_STATUS_COLOR: Record<AssetStatus, string> = {
  active: "#30cf46",
  spare: "#59cfab",
  repair: "#f5a824",
  retired: "#8a9e8d",
  lost: "#f0493d",
  transferred: "#7aa7d9",
};
