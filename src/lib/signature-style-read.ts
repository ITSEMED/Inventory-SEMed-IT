import "server-only";
import { prisma } from "@/lib/prisma";
import { SIGNATURE_STYLE_KEY, parseSignatureStyle, type SignatureStyle } from "@/lib/signature-ink.pure";

/**
 * ค่าการปรับเส้นลายเซ็นทั้งระบบ (แอดมินตั้งที่ /settings/signature-style) — ไม่คุมสิทธิ์โดยตั้งใจ:
 * กล่องเซ็นของฟอร์มสาธารณะก็ต้องอ่านค่านี้ (ผ่าน /api/signature-style) และค่าไม่ใช่ความลับ
 * อ่านไม่ได้ = ค่าเริ่มต้น ไม่โยน error
 */
export async function getSignatureStyle(): Promise<SignatureStyle> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: SIGNATURE_STYLE_KEY } });
    return parseSignatureStyle(row?.value ?? null);
  } catch {
    return parseSignatureStyle(null);
  }
}
