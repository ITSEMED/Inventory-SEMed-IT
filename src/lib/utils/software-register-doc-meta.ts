/**
 * เมทาดาทาเอกสารควบคุม FM-IT-14 — แหล่งเดียวที่ทั้ง document band บนหน้า list
 * และหัวกระดาษของ register-print.tsx ต้อง import (กันเลข/วันที่เพี้ยนกันระหว่างจอกับกระดาษ)
 */
export const SOFTWARE_REGISTER_DOC_META = {
  formCode: "FM-IT-14",
  revision: "03",
  effectiveDate: "2024-10-01", // 01 ต.ค. 2567
} as const;

/**
 * เมทาดาทาเอกสารควบคุม FM-IT-12/0 — ใบขึ้นทะเบียนซอฟต์แวร์รายตัว (ต่างจาก FM-IT-14 ด้านบน
 * ที่เป็นทะเบียนรวมทั้งลิสต์) แหล่งเดียวที่ register-single-print.tsx ต้อง import
 */
export const SOFTWARE_REGISTER_ENTRY_DOC_META = {
  formCode: "FM-IT-12/0",
  revision: "00",
  effectiveDate: "2025-03-06", // "วันปรกาศใช้ 6/3/2568" ตามท้ายกระดาษแบบฟอร์มต้นฉบับจริง (2568 พ.ศ. = 2025 ค.ศ.)
} as const;
