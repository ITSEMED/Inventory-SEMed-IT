import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { getOperator, hasCap } from "@/lib/actions/_session";
import { AccessListView } from "@/components/access-requests/access-list-view";
import { ACCESS_LIST_SELECT, currentWaitStep, toAccessListRow } from "@/lib/access-request-view";
import { loadWaitNames } from "@/lib/access-request-wait-names";
import { getMyPendingAccessRequestIds } from "@/lib/access-request-queue";
import { todayISOInThailand } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

export default async function AccessRequestQueuePage() {
  const denied = await viewGate("access:view");
  if (denied) return denied;
  const op = await getOperator();
  if (!op.isActive) {
    return (
      <PageShell subnav={<AccessSubnav />} title="รอฉันอนุมัติ" subtitle="คำขอสิทธิ์ที่รอการตัดสินใจของคุณ">
        <p className="text-sm text-muted-foreground">คุณไม่มีสิทธิ์เข้าถึงหน้านี้</p>
      </PageShell>
    );
  }

  const mineIds = await getMyPendingAccessRequestIds(op);
  const [requests, departments, canCreate] = await Promise.all([
    mineIds.length > 0
      ? prisma.accessRequest.findMany({ where: { id: { in: mineIds }, deletedAt: null }, select: ACCESS_LIST_SELECT })
      : Promise.resolve([]),
    prisma.department.findMany({ select: { id: true, headEmployeeId: true } }),
    hasCap("access:create"),
  ]);
  const deptHead = new Map(departments.map((d) => [d.id, d.headEmployeeId]));
  const waitNames = await loadWaitNames(requests.map((r) => ({ id: r.id, supervisorEmployeeId: r.supervisorEmployeeId, departmentId: r.departmentId, step: currentWaitStep(r) })));
  const rows = requests.map((r) => toAccessListRow(r, deptHead, waitNames));

  return (
    <PageShell subnav={<AccessSubnav />} title="รอฉันอนุมัติ" subtitle={rows.length > 0 ? `${rows.length} รายการรอการตัดสินใจของคุณ` : "ไม่มีคำขอรอการอนุมัติของคุณ"}>
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AccessListView rows={rows} mineIds={mineIds} todayKey={todayISOInThailand()} canCreate={canCreate} queue />
        </div>
      </div>
    </PageShell>
  );
}
