import type { PmDeviceType } from "@prisma/client";
import { PM_TYPES, CHECKLIST_RULE_KEY_BY_LABEL } from "@/lib/pm-types";

/**
 * แม่แบบ Checklist PM ตั้งต้น (ADR 0024) — ใช้เฉพาะ prisma/seed-pm-templates.ts ตอนติดตั้งครั้งแรก
 * หลังจากนั้นแม่แบบอยู่ในฐานข้อมูลและแก้ได้ที่ /pm/checklists (ห้ามเอาไฟล์นี้มาเป็นแหล่งความจริงตอนรัน)
 * pure TS ไม่ import prisma/server — ให้เทสต์ได้
 */

export type PmSeedItem = {
  kind: "section" | "passfail" | "number" | "text";
  label: string;
  unit?: string;
  minValue?: number;
  maxValue?: number;
  required?: boolean;
  ruleKey?: string;
};

export type PmTemplateSeed = {
  code: string;
  name: string;
  description: string;
  deviceType: PmDeviceType;
  cycle: "monthly" | "quarterly" | "yearly" | "adhoc";
  items: PmSeedItem[];
};

const TYPE_ABBR: Partial<Record<PmDeviceType, { abbr: string; name: string }>> = {
  computer: { abbr: "PC", name: "คอมพิวเตอร์" },
  server: { abbr: "SRV", name: "เซิร์ฟเวอร์" },
  tablet: { abbr: "TAB", name: "แท็บเล็ต" },
  ups: { abbr: "UPS", name: "เครื่องสำรองไฟ (UPS)" },
  tv: { abbr: "TV", name: "โทรทัศน์" },
  access_control: { abbr: "AC", name: "ระบบควบคุมการเข้าออก" },
  access_point: { abbr: "AP", name: "Access Point" },
  cctv: { abbr: "CCTV", name: "กล้องวงจรปิด" },
  network: { abbr: "NET", name: "อุปกรณ์เครือข่าย" },
  printer: { abbr: "PRT", name: "เครื่องพิมพ์" },
};

/** แปลงรายการข้อความเดิมใน PM_TYPES เป็นแม่แบบรายปี (CL-<ชนิด>-Y) — ข้อทุกข้อเป็น ผ่าน/ไม่ผ่าน/N/A */
const YEARLY_FROM_PM_TYPES: PmTemplateSeed[] = PM_TYPES.filter((t) => t.checklist.length > 0 && TYPE_ABBR[t.key]).map((t) => {
  const meta = TYPE_ABBR[t.key]!;
  return {
    code: `CL-${meta.abbr}-Y`,
    name: `PM ${meta.name} รายปี`,
    description: `รายการตรวจ PM ประจำปีของ${meta.name} (แปลงจากรายการตั้งต้นเดิม)`,
    deviceType: t.key,
    cycle: "yearly" as const,
    items: t.checklist.map((label) => ({
      kind: "passfail" as const,
      label,
      required: true,
      ruleKey: CHECKLIST_RULE_KEY_BY_LABEL[label],
    })),
  };
});

/** เซิร์ฟเวอร์รายเดือน — ค่าเกณฑ์เป็นค่าตั้งต้นให้ผู้ดูแลปรับที่ /pm/checklists ให้ตรงกับเครื่องจริง */
const SERVER_MONTHLY: PmTemplateSeed = {
  code: "CL-SRV-M",
  name: "ตรวจเช็คเซิร์ฟเวอร์ประจำเดือน",
  description: "ตรวจประจำเดือน: ฮาร์ดแวร์ (สถานะ/พลังงาน/อุณหภูมิ/พื้นที่) และซอฟต์แวร์-ความปลอดภัย (Backup/Log/Patch)",
  deviceType: "server",
  cycle: "monthly",
  items: [
    { kind: "section", label: "ฮาร์ดแวร์" },
    { kind: "passfail", label: "ไฟสถานะ iLO/iDRAC ปกติ ไม่มี Alert" },
    { kind: "passfail", label: "Power Supply ทั้ง 2 ชุดทำงาน (Redundant)" },
    { kind: "number", label: "อุณหภูมิ Inlet", unit: "°C", minValue: 18, maxValue: 27 },
    { kind: "number", label: "พื้นที่ดิสก์คงเหลือ", unit: "%", minValue: 20, maxValue: 100 },
    { kind: "section", label: "ซอฟต์แวร์และความปลอดภัย" },
    { kind: "passfail", label: "Backup ล่าสุดสำเร็จ (Veeam/Acronis)" },
    { kind: "passfail", label: "ตรวจสอบ Log ไม่พบเหตุผิดปกติ" },
    { kind: "passfail", label: "อัพเดท Security Patch", ruleKey: CHECKLIST_RULE_KEY_BY_LABEL["อัพเดท Security Patch"] },
    { kind: "text", label: "ข้อสังเกตเพิ่มเติม", required: false },
  ],
};

export const PM_TEMPLATE_SEEDS: PmTemplateSeed[] = [...YEARLY_FROM_PM_TYPES, SERVER_MONTHLY];
