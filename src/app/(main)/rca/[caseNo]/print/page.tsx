import { notFound } from "next/navigation";
import { DocumentPreview } from "@/components/assets/document-preview";
import { getOperator, requireCap } from "@/lib/actions/_session";
import { loadRcaCase } from "@/lib/rca-query";
import { buildRcaSummarySpec } from "@/lib/export/rca-summary-spec";

export const dynamic = "force-dynamic";

export default async function RcaPrintPage({ params }: { params: Promise<{ caseNo: string }> }) {
  const { caseNo } = await params;
  await requireCap("rca:update");
  const [data, op] = await Promise.all([loadRcaCase(caseNo), getOperator()]);
  if (!data) notFound();
  const spec = buildRcaSummarySpec(data, { name: op.name, jobTitle: op.jobTitle }, new Date());
  return (
    <DocumentPreview
      spec={spec}
      filename={`rca-${data.caseNo}`}
      title="ใบสรุป RCA/CAPA"
      subtitle={data.caseNo}
      backFallback={`/rca/${data.caseNo}`}
    />
  );
}
