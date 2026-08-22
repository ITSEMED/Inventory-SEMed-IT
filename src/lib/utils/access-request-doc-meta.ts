/**
 * เมทาดาทาเอกสารควบคุม FM-IT-01/0 (ขอสิทธิ์) และ FM-IT-10/0 (ยกเลิกสิทธิ์) — แหล่งเดียวที่ทั้งหน้า
 * list และหน้าพิมพ์ (access-request-form-specs.ts) ต้อง import (กันเลข/วันที่เพี้ยนกันระหว่างจอกับกระดาษ)
 *
 * ถ้า DCC อนุมัติเปลี่ยนหัวคอลัมน์ "รหัสผู้ใช้งาน" เป็น "รหัสผ่านชั่วคราว" ให้แก้ formCode/revision
 * ของ ACCESS_GRANT_DOC_META ที่ไฟล์นี้ที่เดียว (เช่น "FM-IT-01/1", revision "01")
 */
export const ACCESS_GRANT_DOC_META = {
  formCode: "FM-IT-01/0",
  revision: "00",
  effectiveDate: "2025-03-06", // "ประกาศใช้วันที่ 6/3/2568" ตามท้ายกระดาษแบบฟอร์มต้นฉบับจริง (2568 พ.ศ. = 2025 ค.ศ.)
} as const;

export const ACCESS_REVOKE_DOC_META = {
  formCode: "FM-IT-10/0",
  revision: "00",
  effectiveDate: "2025-03-06", // "วันที่ประกาศใช้ 6/3/2568" ตามท้ายกระดาษแบบฟอร์มต้นฉบับจริง
} as const;
