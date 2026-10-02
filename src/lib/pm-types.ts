import { Monitor, Printer, Network, Camera, Server, FileEdit, BatteryCharging, Tv, DoorOpen, Wifi, Tablet, type LucideIcon } from "lucide-react";
import type { PmDeviceType } from "@prisma/client";

/**
 * แหล่งเดียวของ "ประเภทงาน PM" — เดิม hardcode ซ้ำกัน 4 จุด (pm-dashboard.tsx,
 * bulk-pm-modal.tsx ×2, add-pm-modal.tsx ×2) เป็น enum 6 ค่าตายตัวที่ไม่ผูกกับหมวดอุปกรณ์จริง
 * (AssetCategory) เลย ทำให้ตั้ง PM ให้ UPS/TV/Access Control/Access Point ไม่ได้ ต้องยัดลง
 * "กำหนดเอง" แล้วพิมพ์ checklist เอง
 *
 * รายการนี้ครอบคลุมเฉพาะหมวดที่ "ทำ PM จริง" ไม่ต้องครบ 15 หมวด — เพิ่มหมวดใหม่ทีหลังได้โดย
 * แก้ไฟล์นี้ที่เดียว (+ เพิ่มค่า enum ใน schema.prisma + migration ถ้ายังไม่มีใน PmDeviceType)
 *
 * ป้ายชื่อ (label) ไม่ hardcode ที่นี่ — ดึงจาก AssetCategory.nameTh ผ่าน listCategories()
 * แสดงเป็น "01 · เครื่องคอมพิวเตอร์" ตามแพตเทิร์นเดียวกับ open-repair-dialog.tsx
 */

export type PmTypeDef = {
  key: PmDeviceType;
  /** null เฉพาะ "กำหนดเอง" — ไม่ผูกกับหมวดอุปกรณ์ไหน */
  categoryCode: string | null;
  icon: LucideIcon;
  checklist: string[];
};

export const PM_TYPES: PmTypeDef[] = [
  {
    // "อัพเดท Software" เปลี่ยนเป็น "ไม่มีซอฟต์แวร์ต้องห้าม" (2569-08-29, docs/adr/0009) - Agent เช็ค
    // "ซอฟต์แวร์อัพเดทหรือยัง" ไม่ได้จริง มีแค่รายชื่อ+ธง blacklist ให้เช็คแทน
    key: "computer", categoryCode: "01", icon: Monitor,
    checklist: ["แสกนไวรัส", "ทำความสะอาดเครื่อง", "ตรวจสอบพื้นที่ Disk", "อัพเดท Windows", "ไม่มีซอฟต์แวร์ต้องห้าม", "ตรวจสอบ Hardware", "สำรองข้อมูล"],
  },
  {
    key: "server", categoryCode: "01", icon: Server,
    checklist: ["ตรวจสอบ Log", "ตรวจสอบพื้นที่จัดเก็บ", "สำรองข้อมูล", "ตรวจสอบอุณหภูมิ/พัดลม", "อัพเดท Security Patch"],
  },
  {
    // เพิ่ม 2569-09-08 ผ่าน /wayfinder (ticket T-G) — แท็บเล็ตอยู่ในขอบเขต PM รอบแรก ไม่มี Agent
    // telemetry (deviceTypeSupportsAgent ใน pm-auto-check.ts ไม่รวม "tablet") checklist จึงเป็น manual
    // ล้วน ไม่มี ruleKey ผูกไว้เลยสักข้อ (ดู CHECKLIST_RULE_KEY_BY_LABEL ด้านล่าง)
    key: "tablet", categoryCode: "07", icon: Tablet,
    checklist: ["ตรวจสอบแบตเตอรี่/การชาร์จ", "ตรวจสอบหน้าจอ/ทัชสกรีน", "ตรวจสอบพื้นที่จัดเก็บ", "อัพเดทระบบปฏิบัติการ", "ตรวจสอบการลงทะเบียน MDM", "ทำความสะอาดตัวเครื่อง"],
  },
  {
    key: "ups", categoryCode: "05", icon: BatteryCharging,
    checklist: ["ตรวจสอบสถานะแบตเตอรี่", "ทดสอบตัดไฟจำลอง (self-test)", "ตรวจสอบพัดลมระบายความร้อน", "ทำความสะอาดตัวเครื่อง/ช่องระบายอากาศ", "บันทึกรอบเปลี่ยนแบตเตอรี่ครั้งถัดไป"],
  },
  {
    key: "tv", categoryCode: "08", icon: Tv,
    checklist: ["ทำความสะอาดหน้าจอ", "ตรวจสอบสายสัญญาณ/สาย HDMI", "ตรวจสอบขาตั้ง/จุดยึดผนัง", "ทดสอบรีโมท/ปุ่มควบคุม"],
  },
  {
    key: "access_control", categoryCode: "10", icon: DoorOpen,
    checklist: ["ทดสอบสแกนลายนิ้วมือ/บัตร", "ตรวจสอบกลอนไฟฟ้า/มอเตอร์ประตู", "ตรวจสอบสำรองไฟ (battery backup)", "ดึงรายงาน log การเข้าออก"],
  },
  {
    key: "access_point", categoryCode: "11", icon: Wifi,
    checklist: ["ตรวจสอบสัญญาณ/Signal", "รีสตาร์ทอุปกรณ์", "ตรวจสอบ Firmware", "ตรวจสอบสาย LAN/PoE"],
  },
  {
    key: "cctv", categoryCode: "12", icon: Camera,
    checklist: ["ตรวจสอบการบันทึก", "ตรวจสอบพื้นที่จัดเก็บ", "ทำความสะอาดเลนส์กล้อง", "ตรวจสอบมุมกล้อง"],
  },
  {
    key: "network", categoryCode: "13", icon: Network,
    checklist: ["ตรวจสอบสัญญาณ/Signal", "รีสตาร์ทอุปกรณ์", "ตรวจสอบ Firmware", "ตรวจสอบสาย LAN"],
  },
  {
    key: "printer", categoryCode: "14", icon: Printer,
    checklist: ["ทำความสะอาดหัวพิมพ์", "ตรวจสอบระดับหมึก/โทนเนอร์", "ทำความสะอาดลูกกลิ้ง", "ตรวจสอบการทำงานเครือข่าย"],
  },
  { key: "custom", categoryCode: null, icon: FileEdit, checklist: [] },
];

export const PM_TYPE_MAP: Record<PmDeviceType, PmTypeDef> = Object.fromEntries(PM_TYPES.map((t) => [t.key, t])) as Record<PmDeviceType, PmTypeDef>;

/**
 * ข้อความ checklist (label) -> rule key ของ auto-check จาก Agent (ดู src/lib/pm-auto-check.ts,
 * docs/adr/0009-pm-checklist-agent-autocheck.md) — จับคู่ตอนสร้าง PmChecklistItem เท่านั้น
 * (createPmSchedule/createPmBatch ใน actions/pm.ts) ค่า ruleKey ที่ได้ถูกเก็บลง DB ทันที ไม่มีการ
 * จับคู่ข้อความซ้ำอีกหลังจากนั้น — เปลี่ยนข้อความในนี้ทีหลังจะไม่กระทบ item ที่สร้างไปแล้ว
 *
 * ไม่ครบทุกข้อความใน checklist ข้างบนโดยตั้งใจ — ข้อที่ Agent ไม่มีสัญญาณให้เช็คได้จริง (ทำความสะอาด/
 * สำรองข้อมูล/ตรวจสอบ Log ฯลฯ) ไม่มีใน map นี้ เลย ruleKey จะเป็น null (manual ตลอดไป)
 */
export const CHECKLIST_RULE_KEY_BY_LABEL: Record<string, string> = {
  "ตรวจสอบพื้นที่ Disk": "disk_free_space",
  "ตรวจสอบพื้นที่จัดเก็บ": "disk_free_space",
  "อัพเดท Windows": "os_patch_age",
  "อัพเดท Security Patch": "os_patch_age",
  "ตรวจสอบ Hardware": "hardware_health",
  "ตรวจสอบอุณหภูมิ/พัดลม": "hardware_health",
  "แสกนไวรัส": "edr_installed",
  "ไม่มีซอฟต์แวร์ต้องห้าม": "no_blacklisted_software",
};

/** หมวดอุปกรณ์ (code) → ประเภทงาน PM ที่แนะนำ — ใช้ตอนเลือกอุปกรณ์แล้วอยากเดา deviceType ให้อัตโนมัติ
 *  หมวด 01 มีทั้ง computer/server ปนกัน — ผู้เรียกต้องแยกเองด้วย itemType (ดู pm/page.tsx เดิม) */
export const CATEGORY_TO_PM_TYPE: Record<string, PmDeviceType> = Object.fromEntries(
  PM_TYPES.filter((t) => t.categoryCode).map((t) => [t.categoryCode as string, t.key])
);

/** หมวดที่อยู่ในขอบเขต PM ประจำปีรอบแรก (ตกลงกับผู้ใช้ 2569-09-08 ผ่าน /wayfinder) — คอมพิวเตอร์ทุกชนิด
 *  (01) + แท็บเล็ต (07) ใช้ตัดสิน `Asset.pmRequired` เริ่มต้นตอนสร้างอุปกรณ์ใหม่เท่านั้น (ไม่ผูกกับ
 *  ฟอร์มเพิ่มอุปกรณ์ — ตั้งอัตโนมัติฝั่ง server แล้วแก้ทีหลังได้จากฟอร์มแก้ไข เพราะเป็นธงต่อเครื่องที่
 *  ยืดหยุ่นได้ ไม่ใช่กฎตายตัวตามหมวด) */
export const PM_REQUIRED_DEFAULT_CATEGORY_CODES = new Set(["01", "07"]);

export function defaultPmRequired(categoryCode: string): boolean {
  return PM_REQUIRED_DEFAULT_CATEGORY_CODES.has(categoryCode);
}

/** ป้ายชื่อชนิดอุปกรณ์ของงาน PM (ภาษาไทย) — ใช้ในหน้าแม่แบบ Checklist */
export const PM_DEVICE_TYPE_LABEL: Record<PmDeviceType, string> = {
  computer: "คอมพิวเตอร์",
  server: "เซิร์ฟเวอร์",
  tablet: "แท็บเล็ต",
  ups: "เครื่องสำรองไฟ (UPS)",
  tv: "โทรทัศน์",
  access_control: "ระบบควบคุมการเข้าออก",
  access_point: "Access Point",
  cctv: "กล้องวงจรปิด",
  network: "อุปกรณ์เครือข่าย",
  printer: "เครื่องพิมพ์",
  custom: "กำหนดเอง",
};

/** ป้ายชื่อรอบของแม่แบบ Checklist (PmCycle) */
export const PM_CYCLE_LABEL: Record<string, string> = {
  monthly: "รายเดือน",
  quarterly: "รายไตรมาส",
  yearly: "รายปี",
  adhoc: "รายครั้ง",
};
