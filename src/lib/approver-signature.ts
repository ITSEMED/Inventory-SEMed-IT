import { prisma } from "@/lib/prisma";
import { getSignedUrl } from "@/lib/media";

/**
 * ภาพลายเซ็นประจำตัวของผู้อนุมัติ (ไม่ใช่ผู้เปิดเอกสาร) — ใช้ตอนพิมพ์ใบเอกสารที่มีคนอนุมัติแล้ว
 * คืน null เสมอถ้าปิด showSignatureImage ไว้ (ค่าเริ่มต้น) หรือยังไม่เคยตั้งลายเซ็น — บล็อกอนุมัติ
 * อิเล็กทรอนิกส์ (ชื่อ/ตำแหน่ง/เวลา/QR) ยังต้องแสดงเสมอไม่ว่าฟังก์ชันนี้จะคืนอะไร (ดู pdf-signature.tsx)
 *
 * signed URL อายุสั้น (1 ชม. ผ่าน getSignedUrl ธรรมดา ไม่ใช่ getCachedSignedUrl 30 นาที) — ตั้งใจ
 * ไม่ cache ยาวเพราะเอกสารที่มีรูปลายเซ็นควรออก URL ใหม่ทุกครั้งที่กดพิมพ์ ไม่ผูกอายุกับการ cache อื่น
 */
export async function getApproverSignatureImageUrl(email: string | null | undefined): Promise<string | null> {
  if (!email) return null;
  const user = await prisma.appUser.findUnique({
    where: { email },
    select: { signaturePath: true, showSignatureImage: true },
  });
  if (!user?.showSignatureImage || !user.signaturePath) return null;
  return getSignedUrl(user.signaturePath);
}
