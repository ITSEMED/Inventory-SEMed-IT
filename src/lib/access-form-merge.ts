import "server-only";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { renderAccessFormOverlay } from "@/lib/access-form-render";
import type { AccessFormCode } from "@/lib/access-form-fields";

const FORM_CODE_BY_KIND: Record<string, AccessFormCode> = {
  grant: "FM-IT-01",
  modify: "FM-IT-09",
  revoke: "FM-IT-10",
};

/**
 * รวมฟอร์ม PDF (วางค่าทับแม่แบบต้นฉบับที่ตั้งไว้ที่ ตั้งค่า › สายอนุมัติสิทธิ์ › แบบฟอร์ม PDF — ดู
 * access-form-render.ts) ของหลายคำขอเป็นไฟล์เดียว เรียงตามวันที่ยื่นเก่า→ใหม่ — ใช้กับปุ่ม "ปริ้นทุกใบ"
 * ต่อคนในหน้ารายละเอียด/รายงาน ใบไหนยังไม่มีแม่แบบตั้งไว้ (renderAccessFormOverlay คืน null) จะถูกข้าม
 * ไปเงียบๆ ไม่ทำให้ทั้งไฟล์พังไปด้วย — ผู้เรียกดู skipped.length เพื่อแจ้งผู้ใช้ว่าขาดกี่ใบ
 */
export async function mergeAccessRequestForms(requestIds: number[]): Promise<{ bytes: Uint8Array | null; skipped: number[]; total: number }> {
  if (requestIds.length === 0) return { bytes: null, skipped: [], total: 0 };

  const requests = await prisma.accessRequest.findMany({
    where: { id: { in: requestIds } },
    include: {
      department: { select: { name: true } },
      systems: { include: { option: true } },
      steps: { orderBy: { stepNo: "asc" } },
      accounts: true,
    },
    orderBy: { createdAt: "asc" },
  });

  const merged = await PDFDocument.create();
  const skipped: number[] = [];
  for (const req of requests) {
    const formCode = FORM_CODE_BY_KIND[req.kind];
    const bytes = await renderAccessFormOverlay(formCode, req);
    if (!bytes) { skipped.push(req.id); continue; }
    const doc = await PDFDocument.load(bytes);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((p) => merged.addPage(p));
  }

  if (merged.getPageCount() === 0) return { bytes: null, skipped, total: requests.length };
  return { bytes: await merged.save(), skipped, total: requests.length };
}
