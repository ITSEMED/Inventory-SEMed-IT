import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { AccessSubnav } from "@/components/layout/module-subnavs";
import { requireAuth, hasCap } from "@/lib/actions/_session";
import { AccessListView } from "@/components/access-requests/access-list-view";
import { ACCESS_LIST_SELECT, currentWaitStep, toAccessListRow } from "@/lib/access-request-view";
import { loadWaitNames } from "@/lib/access-request-wait-names";
import { getMyPendingAccessRequestIds } from "@/lib/access-request-queue";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { todayISOInThailand } from "@/lib/utils";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

// ไม่มีการกรองตามผู้ใช้ (ทุกคนที่ล็อกอินเห็นชุดเดียวกัน — requireAuth() ด้านล่างเช็คแค่ "ล็อกอินหรือยัง"
// ไม่ได้กรองแถวตามตัวตน) revalidate สั้น 20 วิ เพราะผู้อนุมัติเปิดหน้านี้ดูสถานะระหว่างวัน
// ค่าที่คืนเป็นข้อความ/ตัวเลขล้วน (toAccessListRow) — unstable_cache เก็บผลด้วย JSON
const getCachedAccessRequests = unstable_cache(
  async () => {
    const [requests, departments] = await Promise.all([
      prisma.accessRequest.findMany({
        where: { deletedAt: null },
        select: ACCESS_LIST_SELECT,
        orderBy: { createdAt: "desc" },
        take: 300,
      }),
      prisma.department.findMany({ select: { id: true, headEmployeeId: true } }),
    ]);
    const deptHead = new Map(departments.map((d) => [d.id, d.headEmployeeId]));
    const waitNames = await loadWaitNames(requests.map((r) => ({ id: r.id, supervisorEmployeeId: r.supervisorEmployeeId, departmentId: r.departmentId, step: currentWaitStep(r) })));
    return requests.map((r) => toAccessListRow(r, deptHead, waitNames));
  },
  ["access-requests-list-v3"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.accessRequests] }
);

export default async function AccessRequestsPage() {
  const denied = await viewGate("access:view");
  if (denied) return denied;
  // "ใบไหนรอฉัน" ผูกกับตัวผู้ใช้ จึงคิดนอกฟังก์ชัน cache เสมอ
  const op = await requireAuth();
  const [rows, mineIds, canCreate, canDelete] = await Promise.all([
    getCachedAccessRequests(),
    getMyPendingAccessRequestIds(op),
    hasCap("access:create"),
    hasCap("access:delete"),
  ]);

  return (
    <PageShell subnav={<AccessSubnav />} title="คำขอสิทธิ์ใช้งานระบบ" subtitle="ขอ/แก้ไข/ยกเลิกสิทธิ์การใช้งานระบบสารสนเทศและแอปพลิเคชัน (FM-IT-01 / FM-IT-09 / FM-IT-10)">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <AccessListView rows={rows} mineIds={mineIds} todayKey={todayISOInThailand()} canCreate={canCreate} canDelete={canDelete} />
        </div>
      </div>
    </PageShell>
  );
}
