import { notFound } from "next/navigation";
import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { loadChangeApprovers, loadChangeDetail, loadChangeFormOptions, loadChangeSystems, loadChangeViewer } from "@/lib/changes-server";
import { ChangeDetail } from "@/components/changes/change-detail";

export const dynamic = "force-dynamic";

const currentTimeMs = () => Date.now();

/** หน้ารายละเอียดใบขอเปลี่ยนแปลง (/changes/CHG-2569-0001) — หน้าจอ: components/changes/change-detail.tsx */
export default async function ChangeDetailPage({ params }: { params: Promise<{ changeNo: string }> }) {
  const op = await requireCap("change:view");
  const { changeNo } = await params;
  const detail = await loadChangeDetail(decodeURIComponent(changeNo));
  if (!detail) notFound();
  const [systems, options, approvers, viewer, canUpdate, canDelete] = await Promise.all([
    loadChangeSystems(), loadChangeFormOptions(), loadChangeApprovers(), loadChangeViewer(op.email), hasCap("change:update"), hasCap("change:delete"),
  ]);
  return (
    <PageShell title={detail.row.changeNo} subtitle={detail.row.title}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ChangeDetail
            row={detail.row} clash={detail.clash} systems={systems}
            viewer={{ ...viewer, isAdmin: op.isSystemAdmin }} canUpdate={canUpdate} canDelete={canDelete} nowMs={currentTimeMs()}
            options={{ implementers: options.implementers, employees: options.employees, requests: options.requests, ...approvers }}
            incidents={options.incidents} rcaCases={options.rcaCases}
          />
        </div>
      </div>
    </PageShell>
  );
}
