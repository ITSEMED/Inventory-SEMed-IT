import { prisma } from "@/lib/prisma";
import type { ProgrammerStreamCode } from "@/lib/programmer-workflow";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { RealtimeRefresh } from "@/components/realtime/realtime-refresh";
import { PageShell } from "@/components/layout/page-shell";
import { BusinessHoursProvider } from "@/components/business-hours-provider";
import { getOperator } from "@/lib/actions/_session";
import { loadProgrammerRequests } from "@/lib/programmer-requests";
import { RequestsInbox } from "@/app/(main)/repairs/requests/requests-inbox";
import { PROGRAMMER_REQUEST_WORKFLOW } from "@/app/(main)/repairs/requests/workflow";

/**
 * กระดานคำร้องของโปรแกรมเมอร์ (/his, /crm) — ใช้ <RequestsInbox> ตัวเดียวกับบอร์ด IT ทั้งดุ้น
 * (toolbar + ค้นหา + "งานของฉัน" + ตัวกรองด่วน + บอร์ดคัมบัง + โหมดรายการ/ตาราง + สั่งงานหลายใบ +
 * แบ่งหน้า + ลบ) ต่างกันแค่ชุดขั้นตอนงานที่ส่งผ่าน workflow — ตามที่ผู้ใช้สั่ง 2569-09-05 ว่าให้
 * "เหมือนหน้า ticket ของไอทีเป๊ะๆ"
 *
 * ⚠️ ห้ามแตกหน้าจอของตัวเองขึ้นมาใหม่อีก — เดิม /his,/crm มีคอมโพเนนต์ชุดของตัวเอง (ProgrammerInbox/
 * ProgrammerBoard/ProgrammerCard) ที่ตัดสโคปเหลือแค่บอร์ด+ช่องค้นหา แล้วไม่เคยตามการแก้บอร์ด IT ทัน
 */
export async function ProgrammerRequestBoard({ streamCode, title, subtitle }: {
  streamCode: ProgrammerStreamCode; title: string; subtitle: string;
}) {
  // หน้าประวัติของแต่ละ stream (/his/history, /crm/history) — คนละหน้ากับของ IT เพราะตัวเลขสรุป
  // (เวลาตอบรับ/คะแนนความพึงพอใจ) เป็นของทีมนั้นโดยนิยาม
  const historyHref = `/${streamCode}/history`;
  const [{ rows, now, cfg, businessHoursDto }, staff, operator] = await Promise.all([
    loadProgrammerRequests(streamCode),
    prisma.appUser.findMany({ where: { isActive: true }, orderBy: { fullName: "asc" }, select: { email: true, fullName: true, team: true, level: true } }),
    getOperator(),
  ]);

  return (
    <PageShell title={title} subtitle={subtitle}>
      <BusinessHoursProvider value={businessHoursDto}>
        <div className={nxFontVars}>
          <div className="nasx">
            <NxFx />
            <RealtimeRefresh topics={["repair-requests"]} />
        <RequestsInbox
          requests={rows}
          staff={staff}
          serverNow={now}
          labels={{ priority: cfg.priorityLabels, status: cfg.statusLabels }}
          currentEmail={operator.email}
          workflow={PROGRAMMER_REQUEST_WORKFLOW}
          historyHref={historyHref}
        />
          </div>
        </div>
      </BusinessHoursProvider>
    </PageShell>
  );
}
