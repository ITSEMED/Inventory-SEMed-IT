import type { AccessRequestKind } from "@prisma/client";

/**
 * เมทาดาทาเอกสารควบคุมของทั้ง 3 ฟอร์ม (FM-IT-01 ขอสิทธิ์ / FM-IT-09 แก้ไขสิทธิ์ / FM-IT-10 ยกเลิกสิทธิ์)
 * แหล่งเดียวที่ทั้งเลขที่คำขอ (access-request-no.ts) และหน้าพิมพ์ (access-request-form-specs.ts) ต้อง
 * import (กันเลข/revision เพี้ยนกันระหว่างจอกับกระดาษ) — `formCode` ที่โชว์บนกระดาษ ("FM-IT-01/0") กับ
 * `{formNo}-{revision}` ที่ฝังในเลขที่คำขอจริง ("FM-IT-01-0-0001") ต้องมาจากค่าเดียวกันเสมอ
 *
 * แก้ revision (DCC อนุมัติปรับปรุงฟอร์มแล้ว) — แก้ค่า `revision` ที่ไฟล์นี้ที่เดียว จบ ไม่ต้อง migrate
 * อะไรย้อนหลัง: คำขอเก่าเก็บ revision ที่ตัวเองถูกสร้างไว้ในเลขที่คำขอตายตัวอยู่แล้ว (ไม่เปลี่ยนตาม) ส่วน
 * เลขรันนับต่อเนื่องข้าม revision เสมอ ไม่รีเซ็ต (ตกลงกับผู้ใช้แล้ว — ดู docs/adr/0003)
 */
type AccessDocMeta = {
  /** เลขฟอร์ม 2 หลักตาม FM-IT-xx เช่น "01" — ฝังในเลขที่คำขอ */
  formNo: string;
  /** revision ปัจจุบัน (ยังไม่เคยผ่านการขอปรับปรุงทั้ง 3 ฟอร์ม ณ 2569-08-23 จึงเป็น "0" ทั้งหมด) */
  revision: string;
  /** ป้ายที่พิมพ์บนหัวฟอร์ม — คำนวณจาก formNo/revision เสมอ ห้ามพิมพ์แยกที่อื่น */
  formCode: string;
  effectiveDate: string;
};

function meta(formNo: string, revision: string, effectiveDate: string): AccessDocMeta {
  return { formNo, revision, formCode: `FM-IT-${formNo}/${revision}`, effectiveDate };
}

export const ACCESS_GRANT_DOC_META = meta("01", "0", "2025-03-06");
export const ACCESS_MODIFY_DOC_META = meta("09", "0", "2025-03-06");
export const ACCESS_REVOKE_DOC_META = meta("10", "0", "2025-03-06");

export function accessDocMetaForKind(kind: AccessRequestKind): AccessDocMeta {
  if (kind === "grant") return ACCESS_GRANT_DOC_META;
  if (kind === "modify") return ACCESS_MODIFY_DOC_META;
  return ACCESS_REVOKE_DOC_META;
}
