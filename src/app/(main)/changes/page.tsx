import { PageShell } from "@/components/layout/page-shell";
import { NxFx } from "@/components/nx/nx-fx";
import { nxFontVars } from "@/styles/nx-fonts";
import { hasCap, requireCap } from "@/lib/actions/_session";
import { loadChangeApprovers, loadChangeFormOptions, loadChangeViewer, loadChangesPage } from "@/lib/changes-server";
import { ChangesView } from "@/components/changes/changes-view";

export const dynamic = "force-dynamic";

/** แยกออกจาก component เพื่อเลี่ยง lint กัน new Date() ตรง ๆ ใน render (react-hooks/purity) */
const currentTime = () => new Date();

/**
 * การเปลี่ยนแปลงระบบ (change management) — ขอ → สายอนุมัติ → ลงมือ → บันทึกผล
 * หน้าจอ: components/changes/changes-view.tsx · สูตร: lib/changes.ts · ข้อมูล: lib/changes-server.ts (ไม่แคช)
 */
export default async function ChangesPage() {
  const op = await requireCap("change:view");
  const now = currentTime();
  const [page, options, approvers, viewer, canCreate] = await Promise.all([
    loadChangesPage(now), loadChangeFormOptions(), loadChangeApprovers(), loadChangeViewer(op.email), hasCap("change:create"),
  ]);
  return (
    <PageShell title="การเปลี่ยนแปลงระบบ" subtitle="ขอ · อนุมัติ · ลงมือ · บันทึกผล">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <ChangesView
            rows={page.rows} systems={page.systems} days={page.days} businessHoursText={page.businessHoursText}
            viewer={{ ...viewer, isAdmin: op.isSystemAdmin }} canCreate={canCreate} canAdmin={op.isSystemAdmin}
            nowMs={now.getTime()} capped={page.capped}
            options={{ implementers: options.implementers, employees: options.employees, requests: options.requests, ...approvers }}
          />
        </div>
      </div>
    </PageShell>
  );
}
