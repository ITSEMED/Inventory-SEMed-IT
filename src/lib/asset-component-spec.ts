import type { ComponentType } from "@prisma/client";

/**
 * componentType (BOM) → ฟิลด์ใน AssetComputerSpec ที่ต้อง sync ด้วย — "monitor" ไม่อยู่ในนี้โดยตั้งใจ
 * เพราะ AssetComputerSpec.monitorInfo คนละความหมายกัน (จอนอกที่ต่อกับเครื่อง เช่น "Dell 24 นิ้ว"
 * ไม่ใช่จอที่ผูกติดในตัวเครื่องแบบที่ BOM componentType=monitor สื่อถึง) เอามาผูกกันจะข้อมูลผิดประเภท
 *
 * อยู่แยกไฟล์ (ไม่ใช่ "use server") เพราะทั้งฝั่ง server (syncComponentSpec ใน
 * assets/component-spec-sync.ts, listActiveComponentSpecFields ใน actions/asset-components.ts) และ
 * client component (asset-form.tsx เช็คว่าช่องไหน read-only) ต้องใช้ map เดียวกัน —
 * ไฟล์ "use server" export ได้แค่ async function เท่านั้น
 */
export const SPEC_FIELD_BY_COMPONENT_TYPE: Partial<Record<ComponentType, "cpu" | "ram" | "vga" | "storage" | "motherboard" | "psu" | "caseChassis" | "cooler" | "otherSpec">> = {
  cpu: "cpu",
  ram: "ram",
  gpu: "vga",
  storage: "storage",
  motherboard: "motherboard",
  psu: "psu",
  case_chassis: "caseChassis",
  cooler: "cooler",
  other: "otherSpec",
};

/**
 * ชื่อไทยของชนิดชิ้นส่วน (BOM) — แหล่งเดียวของทั้งระบบ
 *
 * เดิมตารางนี้ถูกก๊อปไว้ 5 ที่ (หน้ารายละเอียดอุปกรณ์ · หน้างานซ่อม · หน้าใบซ่อม · actions/asset-components ·
 * actions/lookups) และเริ่มเพี้ยนกันแล้วจริง — หน้ารายละเอียดอุปกรณ์เขียน "Storage/SSD" กับ "ชิ้นส่วนอื่น"
 * ส่วนอีก 4 ที่เขียน "Storage" กับ "ชิ้นส่วน" คนคนเดียวกันจึงเห็นชื่อชนิดเดียวกันไม่ตรงกันระหว่างหน้า
 * (รวมมาไว้ที่นี่ 2569-09-18 โดยยึดถ้อยคำของฝั่งที่มี 4 เสียง เพื่อให้หน้าอื่นไม่เปลี่ยนตาม)
 */
export const COMPONENT_TYPE_LABEL: Record<string, string> = {
  cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
  psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
};
