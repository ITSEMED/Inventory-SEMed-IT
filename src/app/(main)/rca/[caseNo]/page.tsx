import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { requireCap } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { listRcaOwners, loadRcaCase, loadRcaSettings } from "@/lib/rca-query";
import { RcaCaseView } from "./rca-case-view";

export const dynamic = "force-dynamic";

export default async function RcaCasePage({ params }: { params: Promise<{ caseNo: string }> }) {
  const { caseNo } = await params;
  const op = await requireCap("rca:update");
  const [data, owners, settings] = await Promise.all([loadRcaCase(caseNo), listRcaOwners(), loadRcaSettings()]);
  if (!data) notFound();
  // ไฟล์หลักฐานของมาตรการ — เซ็น URL ครั้งเดียวทั้งหน้า
  const fileUrls = await getSignedUrls(data.actions.flatMap((a) => a.attachments.map((f) => f.filePath)));

  return (
    <PageShell title={data.title} subtitle={`${data.caseNo} · วิเคราะห์สาเหตุราก (RCA)`}>
      <BackLink href="/rca" label="กลับหน้า RCA" className="w-fit" />
      <RcaCaseView data={data} owners={owners} categories={settings.fishboneCategories} fileUrls={fileUrls} meEmail={op.email} isAdmin={op.role === "admin"} />
    </PageShell>
  );
}
