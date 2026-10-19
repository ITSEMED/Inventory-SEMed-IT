export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { loadChangeApprovers, loadChangeApproverOptions, loadChangeSystems } from "@/lib/changes-server";
import { ChangeApprovalForm } from "./change-approval-form";

/** สายอนุมัติการเปลี่ยนแปลงระบบ — ย้ายจากหน้าต่างในหน้า /changes มาอยู่ในตั้งค่า (ผู้ดูแลระบบเท่านั้น) */
export default async function ChangeApprovalSettingsPage() {
  await requireAdmin();
  const [systems, employees, approvers] = await Promise.all([loadChangeSystems(), loadChangeApproverOptions(), loadChangeApprovers()]);
  return (
    <PageShell title="สายอนุมัติการเปลี่ยนแปลงระบบ" subtitle="หัวหน้า IT · ผู้อำนวยการ · เจ้าของระบบ">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ChangeApprovalForm systems={systems} employees={employees} itHeadEmployeeId={approvers.itHeadEmployeeId} directorEmployeeId={approvers.directorEmployeeId} />
        </div>
      </div>
    </PageShell>
  );
}
