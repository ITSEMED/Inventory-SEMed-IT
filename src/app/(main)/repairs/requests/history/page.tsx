import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { getTicketConfig } from "@/lib/ticket-config";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { minutesPerDay } from "@/lib/business-hours";
import { IT_SUPPORT_STREAM_ID } from "@/lib/stream-config";
import { toHistoryRow, thaiDayParts } from "@/lib/request-history";
import { RequestHistoryView } from "@/components/service-desk/request-history-view";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

const MAX_ROWS = 500;

/**
 * ประวัติคำร้องแจ้งปัญหาที่ปิดแล้วทั้งหมด — แยกจาก /repairs/requests หลักซึ่งเป็นคิวงานที่ยังเปิดอยู่
 * บวกคำร้องปิดแล้วแค่ retentionDays ล่าสุด หน้านี้ไม่มี cutoff (จำกัด 500 แถวล่าสุดกันหน้าค้าง)
 * หน้าจอใช้ร่วมกับ /his/history และ /crm/history (components/service-desk/request-history-view.tsx)
 */
export default async function RepairRequestsHistoryPage() {
  const denied = await viewGate("repair:view");
  if (denied) return denied;
  const [cfg, bh, requests] = await Promise.all([
    getTicketConfig(),
    loadBusinessHours(),
    // เฉพาะ IT support — คะแนนในหน้านี้คือ "ความพึงพอใจของ IT" ต้องไม่ปนคะแนนงาน HIS/CRM
    prisma.repairRequest.findMany({
      where: { deletedAt: null, status: "closed", streamId: IT_SUPPORT_STREAM_ID },
      include: { department: { select: { name: true } }, convertedTicket: { select: { ticketNo: true } } },
      orderBy: [{ closedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
      take: MAX_ROWS,
    }),
  ]);
  const rows = requests.map((r) => toHistoryRow(r, { priorityLabels: cfg.priorityLabels, businessHours: bh.config, streamCode: "it_support" }));
  const now = new Date();

  return (
    <PageShell title="ประวัติคำร้องแจ้งปัญหา" subtitle="คำร้องที่ปิดแล้วทั้งหมด ไม่จำกัดช่วงเวลา">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <RequestHistoryView
            rows={rows} variant="it" showRating
            backHref="/repairs/requests" backLabel="กลับกระดาน" scope="เฉพาะงาน IT support"
            perDay={minutesPerDay(bh.config)} nowYm={thaiDayParts(now).ym} nowMs={now.getTime()}
            capped={rows.length >= MAX_ROWS} exportName="repair-request-history"
          />
        </div>
      </div>
    </PageShell>
  );
}
