import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireCap } from "@/lib/actions/_session";
import { getSignedUrls } from "@/lib/media";
import { listRcaOwners, loadRcaCase, loadRcaSettings } from "@/lib/rca-query";
import { RcaCaseNx } from "@/components/rca/rca-case-nx";

export const dynamic = "force-dynamic";

export default async function RcaCasePage({ params }: { params: Promise<{ caseNo: string }> }) {
  const { caseNo } = await params;
  const op = await requireCap("rca:view");
  const [data, owners, settings] = await Promise.all([loadRcaCase(caseNo), listRcaOwners(), loadRcaSettings()]);
  if (!data) notFound();
  // ไฟล์หลักฐานของมาตรการ — เซ็น URL ครั้งเดียวทั้งหน้า
  const fileUrls = await getSignedUrls(data.actions.flatMap((a) => a.attachments.map((f) => f.filePath)));

  return (
    <PageShell title={data.title} subtitle={`${data.caseNo} · วิเคราะห์สาเหตุราก (RCA)`}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          {/* key: เปลี่ยนเรื่องแล้วให้ร่างการวิเคราะห์เริ่มใหม่ (state ของ client ค้างข้าม route เดียวกัน) */}
          <RcaCaseNx
            key={data.id}
            data={data} owners={owners} categories={settings.fishboneCategories} fileUrls={fileUrls} meEmail={op.email} isAdmin={op.isSystemAdmin}
            watchDays={settings.recurrenceWatchDays} repeatWindowDays={settings.repeatWindowDays}
          />
        </div>
      </div>
    </PageShell>
  );
}
