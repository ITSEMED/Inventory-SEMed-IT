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
