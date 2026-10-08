import "server-only";
import QRCode from "qrcode";
import { getApproverSignatureImageUrl } from "@/lib/approver-signature";
import { formatDate, formatDateTime } from "@/lib/utils";
import type { SignatureBlockData } from "@/lib/export/pdf-signature";

/**
 * ประกอบบล็อกลายเซ็นผู้อนุมัติสำหรับใบเอกสาร (procurement/loans/repairs) — เรียกใน server
 * component เท่านั้น (สร้าง QR ด้วย qrcode ฝั่ง Node + query ภาพลายเซ็นจาก DB)
 *
 * ยังไม่มีคนอนุมัติ (name/approvedAt ว่าง) → คืนโหมด "blank" (เส้นประเปล่า) แทนกรอบอนุมัติเปล่า ๆ
 */
export async function buildApprovalSignature(opts: {
  role: string;
  name: string | null | undefined;
  jobTitle?: string | null;
  email?: string | null;
  approvedAt?: Date | null;
  /**
   * approvedAt มาจากคอลัมน์วันที่ล้วน (`@db.Date` เช่น วันส่งมอบ/วันรับคืนของใบยืม) — พิมพ์เฉพาะวันที่
   * ไม่งั้นตราประทับขึ้นเวลา 07:00 เสมอ (เที่ยงคืน UTC ของวันนั้นตามเวลาไทย) ซึ่งไม่ใช่เวลาที่ทำจริง
   */
  dateOnly?: boolean;
  docNo: string;
  /** URL หน้า track สาธารณะ ให้คนถือกระดาษสแกนตรวจสอบย้อนหลังได้ — ไม่ใส่ = ไม่มี QR */
  trackUrl?: string | null;
}): Promise<SignatureBlockData> {
  if (!opts.name?.trim() || !opts.approvedAt) {
    return { role: opts.role, mode: "blank" };
  }
  const [qrDataUrl, signatureImageUrl] = await Promise.all([
    opts.trackUrl ? QRCode.toDataURL(opts.trackUrl, { width: 160, margin: 1, errorCorrectionLevel: "M" }) : Promise.resolve(undefined),
    getApproverSignatureImageUrl(opts.email),
  ]);
  return {
    role: opts.role,
    mode: "eapproval",
    nameValue: opts.name.trim(),
    jobTitle: opts.jobTitle ?? undefined,
    signedAt: opts.dateOnly ? formatDate(opts.approvedAt) : formatDateTime(opts.approvedAt),
    docNo: opts.docNo,
    qrDataUrl,
    signatureImageUrl: signatureImageUrl ?? undefined,
  };
}
