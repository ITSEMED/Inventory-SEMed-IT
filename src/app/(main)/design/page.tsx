import { PageShell } from "@/components/layout/page-shell";
import { getCachedDesignRequests } from "@/lib/design-requests-query";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { prisma } from "@/lib/prisma";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { todayISOInThailand } from "@/lib/utils";
import { toDesignRow } from "@/lib/design/view";
import { DesignListView } from "@/components/design/design-list-view";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";

export const dynamic = "force-dynamic";

export default async function DesignBoardPage() {
  // requireCap ที่นี่คือด่านตรวจสิทธิ์จริง (ฟังก์ชัน cache ด้านล่างไม่เช็คสิทธิ์เอง — ดูคอมเมนต์ใน
  // design-requests-query.ts) · operator ผูกกับผู้ใช้ จึงอยู่นอกฟังก์ชัน cache เสมอ
  const operator = await requireCap("design:view");
  const [cached, staffRows, bh, canEdit] = await Promise.all([
    getCachedDesignRequests(),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true } }),
    loadBusinessHours(),
    hasCap("design:update"),
  ]);
  const staff = staffRows.map((s) => ({ email: s.email, fullName: s.fullName ?? s.email }));
  const names = new Map(staff.map((s) => [s.email, s.fullName]));
  const now = new Date();
  // unstable_cache คืน Date เป็นข้อความเมื่อ cache hit — toDesignRow รับได้ทั้งสองแบบและคืนแถวที่เป็นข้อความ/ตัวเลขล้วน
  // กำหนดส่งจริงคิดที่นี่ (นอก cache) เพราะขึ้นกับ "ตอนนี้" และเวลาทำการ
  const rows = cached.map((r) => toDesignRow(r, { now, cfg: bh.config, nameOf: (e) => names.get(e) }));

  return (
    <PageShell title="งานสั่งทำกราฟิก" subtitle="คำร้องที่แจ้งเข้ามาผ่านแบบฟอร์มขอสั่งทำกราฟิก">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RealtimeRefresh topics={["design-requests"]} />
          <DesignListView rows={rows} staff={staff} currentEmail={operator.email} todayKey={todayISOInThailand(now)} canEdit={canEdit} />
        </div>
      </div>
    </PageShell>
  );
}
