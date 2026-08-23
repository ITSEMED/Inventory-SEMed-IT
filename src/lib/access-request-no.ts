import type { AccessRequestKind } from "@prisma/client";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";

/**
 * เลขที่คำขอสิทธิ์ — **คือเลขทะเบียนเอกสาร ISO เอง** ไม่ใช่แค่เลขอ้างอิงภายในระบบ
 * รูปแบบ `FM-IT-{formNo}-{revision}-{running}` เช่น `FM-IT-01-0-0001` (ดู docs/adr/0003 สำหรับเหตุผล
 * ที่เบี่ยงจากรูปแบบวันที่+running ของโมดูลอื่นในแอปนี้ทั้งหมด)
 *
 * running นับต่อเนื่องต่อ 1 formNo เท่านั้น **ไม่สนใจ revision และไม่รีเซ็ตตามปี** — revision เปลี่ยน
 * แค่เปลี่ยนเลขที่ฝังในคำขอ**ใหม่**ที่สร้างหลังจากนั้น ไม่กระทบตัวนับ (ตกลงกับผู้ใช้แล้ว)
 */
export function accessRequestSearchPrefix(kind: AccessRequestKind): string {
  return `FM-IT-${accessDocMetaForKind(kind).formNo}-`;
}

export function formatAccessRequestNo(kind: AccessRequestKind, seq: number): string {
  const meta = accessDocMetaForKind(kind);
  return `FM-IT-${meta.formNo}-${meta.revision}-${String(seq).padStart(4, "0")}`;
}

/** เลขรันจากเลขที่คำขอหนึ่งใบ — เอาส่วนหลังขีดสุดท้ายเสมอ (ไม่ผูกความยาว prefix ตายตัว เผื่อ revision
 *  เปลี่ยนความยาว) คืน 0 ถ้า parse ไม่ได้ (กันพังถ้าเจอเลขที่รูปแบบเก่า AR-/RV- หลงเหลืออยู่) */
export function parseAccessRequestSeq(requestNo: string): number {
  const lastSegment = requestNo.slice(requestNo.lastIndexOf("-") + 1);
  const n = parseInt(lastSegment, 10);
  return Number.isFinite(n) ? n : 0;
}

/** เลขรันถัดไป — เอาค่ามากสุดจากเลขที่คำขอเดิมทั้งหมดของ formNo เดียวกัน (ไม่กรอง revision) */
export function nextAccessRequestSeq(existingRequestNos: string[]): number {
  const max = existingRequestNos.reduce((m, no) => Math.max(m, parseAccessRequestSeq(no)), 0);
  return max + 1;
}
