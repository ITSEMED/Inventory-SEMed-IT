import { notFound } from "next/navigation";
import { DocumentPreview } from "@/components/assets/document-preview";
import { viewGate } from "@/components/layout/require-view";
import { buildPmRoundSummarySpec } from "@/lib/export/pm-round-summary-spec";
import { loadPmRound } from "@/lib/pm-print-data";

export const dynamic = "force-dynamic";

/**
 * พิมพ์ใบสรุปรอบ PM ทั้งรอบ (A4 แนวนอน) — ?devices=1 = ต่อท้ายด้วยใบบันทึกผลรายเครื่องทุกเครื่อง
 * ทางเข้า: ปุ่ม "พิมพ์สรุปรอบ" ในแผงของรอบ หน้า /pm (pm-overview-nx.tsx)
 */
export default async function PmRoundPrintPage({ params, searchParams }: {
  params: Promise<{ batchNo: string }>; searchParams: Promise<{ devices?: string }>;
}) {
  const denied = await viewGate("pm:view");
  if (denied) return denied;
  const [{ batchNo }, sp] = await Promise.all([params, searchParams]);
  const round = await loadPmRound(decodeURIComponent(batchNo));
  if (!round) notFound();
  const withDevices = sp.devices === "1";
  return (
    <DocumentPreview
      spec={buildPmRoundSummarySpec(round, new Date(), { withDevices })}
      filename={`pm-round-${round.batchNo}${withDevices ? "-full" : ""}`}
      title={withDevices ? "ใบสรุปรอบ PM + ใบรายเครื่อง" : "ใบสรุปรอบ PM"}
      subtitle={`${round.batchNo} · ${round.tasks.length} เครื่อง`}
      backFallback="/pm"
    />
  );
}
