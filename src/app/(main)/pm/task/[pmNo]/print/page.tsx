import { notFound } from "next/navigation";
import { DocumentPreview } from "@/components/assets/document-preview";
import { OverlayDocumentPreview } from "@/components/assets/overlay-document-preview";
import { viewGate } from "@/components/layout/require-view";
import { buildPmRecordSpec } from "@/lib/export/pm-record-spec";
import { hasPmOverlayTemplate, loadPmRecord } from "@/lib/pm-print-data";

export const dynamic = "force-dynamic";

/**
 * พิมพ์ใบบันทึกผล PM รายเครื่อง — มีแม่แบบ PDF ต้นฉบับที่วางช่องแล้ว (/pm/settings) = พิมพ์ทับแม่แบบนั้น
 * ไม่งั้นใช้ใบที่ระบบจัดหน้าเอง (pm-record-spec) · ใช้ได้ทุกสถานะ
 */
export default async function PmTaskPrintPage({ params }: { params: Promise<{ pmNo: string }> }) {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  const { pmNo } = await params;
  const [rec, overlay] = await Promise.all([loadPmRecord(decodeURIComponent(pmNo)), hasPmOverlayTemplate()]);
  if (!rec) notFound();
  const back = `/pm/task/${encodeURIComponent(rec.pmNo)}`;

  if (overlay) {
    return <OverlayDocumentPreview pdfUrl={`/api/pm/${rec.id}/overlay-pdf`} filename={`pm-${rec.pmNo}`} title="ใบบันทึกผล PM" subtitle={rec.pmNo} backFallback={back} />;
  }
  return <DocumentPreview spec={buildPmRecordSpec(rec, new Date())} filename={`pm-${rec.pmNo}`} title="ใบบันทึกผล PM" subtitle={rec.pmNo} backFallback={back} />;
}
