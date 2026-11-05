/**
 * บัญชีที่ได้รับการป้องกัน (Super admin — AppUser.isProtected)
 *
 * ตั้งธงได้ทางฐานข้อมูลเท่านั้น (ไม่มีปุ่มในหน้าเว็บ ไม่งั้นแอดมินคนไหนก็ติดธงให้ตัวเองได้)
 * กติกา (ผู้ใช้เลือก 2569-11-05 "ห้ามแตะทั้งหมด"):
 *   - คนอื่น (รวมผู้ดูแลระบบ) แก้ ลบ ปิดใช้งาน รีเซ็ตรหัส เปลี่ยนบทบาท หรือแก้ระเบียนพนักงานที่ผูกอยู่ไม่ได้
 *   - เจ้าของบัญชีแก้ข้อมูลของตัวเองได้ แต่ลบ ปิดใช้งาน หรือถอดบทบาทผู้ดูแลระบบของตัวเองไม่ได้เช่นกัน
 *     (`ownerToo`) — บัญชีนี้ต้องเป็นผู้ดูแลระบบที่ใช้งานอยู่เสมอ
 * ด่านฝั่ง DB อยู่ที่ `assertNotProtectedUser()` ใน `src/lib/roles.ts` ไฟล์นี้เก็บแค่กติกาให้เทสต์ได้
 */

export const PROTECTED_USER_ERROR =
  "บัญชีนี้เป็น Super admin ที่ได้รับการป้องกัน — แก้ไข ลบ หรือปิดใช้งานได้เฉพาะเจ้าของบัญชีเท่านั้น";
export const PROTECTED_USER_SELF_ERROR =
  "บัญชี Super admin ต้องเป็นผู้ดูแลระบบที่ใช้งานอยู่เสมอ — ลบ ปิดใช้งาน หรือถอดบทบาทผู้ดูแลระบบไม่ได้";

/** คืนข้อความ error ถ้าการกระทำนี้ต้องถูกปฏิเสธ หรือ null ถ้าทำได้ */
export function protectedUserBlock(
  target: { email: string; isProtected: boolean } | null | undefined,
  operatorEmail: string | null | undefined,
  opts: { ownerToo?: boolean } = {},
): string | null {
  if (!target?.isProtected) return null;
  const isOwner = !!operatorEmail && operatorEmail.trim().toLowerCase() === target.email.trim().toLowerCase();
  if (!isOwner) return PROTECTED_USER_ERROR;
  return opts.ownerToo ? PROTECTED_USER_SELF_ERROR : null;
}
