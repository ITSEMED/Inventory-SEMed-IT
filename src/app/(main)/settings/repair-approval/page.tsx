export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getTicketConfig, TICKET_DEFAULTS } from "@/lib/ticket-config";
import { RepairApprovalForm } from "./repair-approval-form";

/** วงเงินอนุมัติค่าซ่อม — ย้ายออกจากแท็บ "ทั่วไป" ของ /settings/service-desk (เป็นกติกาของใบซ่อม ไม่ใช่ของคำร้อง) */
export default async function RepairApprovalSettingsPage() {
  await requireAdmin();
  const cfg = await getTicketConfig();
  return (
    <PageShell title="วงเงินอนุมัติค่าซ่อม" subtitle="ใบซ่อมที่ค่าใช้จ่ายเกินวงเงินต้องมีผู้อนุมัติก่อนปิดงาน">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RepairApprovalForm amount={cfg.repairApprovalThreshold} defaultAmount={TICKET_DEFAULTS.repairApprovalThreshold} />
        </div>
      </div>
    </PageShell>
  );
}
