export const dynamic = "force-dynamic";

import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { requireAdmin } from "@/lib/actions/_session";
import { getAppSettings } from "@/lib/actions/app-settings";
import { LEAVE_QUOTAS, LEAVE_LABELS, LEAVE_TYPES } from "@/lib/performance/constants";
import { LEAVE_QUOTA_KEY, parseLeaveQuotaConfig, resolveLeaveQuotas } from "@/lib/performance/leave-quota-config";
import { LeaveQuotaConfigForm, type LeaveQuotaRow } from "./leave-quota-config-form";

export default async function LeaveQuotaSettingsPage() {
  await requireAdmin();
  const settings = await getAppSettings([LEAVE_QUOTA_KEY]);
  const config = parseLeaveQuotaConfig(settings[LEAVE_QUOTA_KEY]);
  const quotas = resolveLeaveQuotas(config);

  const rows: LeaveQuotaRow[] = LEAVE_TYPES.map((type) => ({ type, label: LEAVE_LABELS[type], current: quotas[type] ?? LEAVE_QUOTAS[type], def: LEAVE_QUOTAS[type] }));

  return (
    <PageShell title="โควตาวันลา" subtitle="กำหนดจำนวนวันลามาตรฐานต่อปี ต่อประเภท — ใช้แสดงผลในหน้า IT Performance Board">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <LeaveQuotaConfigForm rows={rows} />
        </div>
      </div>
    </PageShell>
  );
}
