import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { BackLink } from "@/components/ui/back-link";
import { EventCalendar, type CalendarKindMeta } from "@/components/shared/event-calendar";
import { buildTodayCalendarEvents } from "@/lib/today-calendar";

export const dynamic = "force-dynamic";

const KIND_META: Record<string, CalendarKindMeta> = {
  visit: { cls: "border-l-4 border-l-violet-500 bg-violet-500/5 text-violet-600 dark:text-violet-400", dotCls: "bg-violet-500", legendLabel: "ช่างเข้าหน้างาน", icon: "visit" },
  pm: { cls: "border-l-4 border-l-sky-500 bg-sky-500/5 text-sky-600 dark:text-sky-400", dotCls: "bg-sky-500", legendLabel: "PM ครบกำหนด", icon: "pm" },
  repair: { cls: "border-l-4 border-l-amber-500 bg-amber-500/5 text-amber-600 dark:text-amber-400", dotCls: "bg-amber-500", legendLabel: "คาดว่าจะได้เครื่องคืน", icon: "repair" },
  loan: { cls: "border-l-4 border-l-emerald-500 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400", dotCls: "bg-emerald-500", legendLabel: "กำหนดคืนอุปกรณ์ยืม", icon: "loan" },
  contract: { cls: "border-l-4 border-l-red-500 bg-red-500/5 text-red-600 dark:text-red-400", dotCls: "bg-red-500", legendLabel: "สัญญาหมดอายุ", icon: "contract" },
};

/**
 * ปฏิทินรวมงานประจำวัน — ทุกอย่างที่มี "วันนัด" จริงในระบบ ไว้ที่เดียว แทนที่จะต้องเปิดหลายหน้า
 * ช่างเข้าหน้างาน + PM ครบกำหนด + วันคาดว่าจะได้เครื่องซ่อมคืน + กำหนดคืนอุปกรณ์ยืม + สัญญาหมดอายุ
 * ดึงช่วง ±2/+3 เดือนจากวันนี้พอ (เหมือน /repairs/calendar) — เลื่อนดูเดือนอื่นได้แต่ไม่โหลดทั้งประวัติ
 */
export default async function TodayCalendarPage() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 0);

  const [visits, pmSchedules, tickets, loans, contracts] = await Promise.all([
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: from, lte: to } },
      select: { id: true, visitNo: true, visitDate: true, technicianName: true, vendorName: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { gte: from, lte: to } },
      select: { id: true, pmNo: true, dueDate: true, deviceName: true },
    }),
    prisma.repairTicket.findMany({
      where: { status: { in: ["open", "in_progress"] }, deletedAt: null, expectedReturn: { gte: from, lte: to } },
      select: { id: true, ticketNo: true, expectedReturn: true, vendorName: true, asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    prisma.assetLoan.findMany({
      where: { status: { in: ["approved", "picked_up"] }, startDate: { lte: to }, endDate: { gte: from } },
      select: { id: true, loanNo: true, startDate: true, endDate: true, borrowerName: true, borrowerSurname: true, department: { select: { name: true } } },
    }),
    prisma.contract.findMany({
      where: { deletedAt: null, endDate: { gte: from, lte: to } },
      select: { id: true, contractNo: true, title: true, endDate: true, vendorId: true, vendor: { select: { name: true } } },
    }),
  ]);

  const events = buildTodayCalendarEvents({
    visits: visits.map((v) => ({
      id: v.id, visitNo: v.visitNo, visitDate: v.visitDate.toISOString(),
      assetId: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? v.asset.assetId,
      technicianName: v.technicianName, vendorName: v.vendorName,
    })),
    pm: pmSchedules.map((p) => ({ id: p.id, pmNo: p.pmNo, dueDate: p.dueDate.toISOString(), deviceName: p.deviceName })),
    repairs: tickets.map((t) => ({
      id: t.id, ticketNo: t.ticketNo, expectedReturn: t.expectedReturn!.toISOString(),
      assetId: t.asset.assetId,
      assetLabel: t.asset.deviceName ?? t.asset.brand ?? t.asset.assetId,
      vendorName: t.vendorName,
    })),
    loans: loans.map((l) => ({
      id: l.id, loanNo: l.loanNo, startDate: l.startDate.toISOString(), endDate: l.endDate.toISOString(),
      borrowerLabel: [l.borrowerName, l.borrowerSurname].filter(Boolean).join(" "),
      departmentName: l.department?.name ?? null,
    })),
    contracts: contracts.map((c) => ({ id: c.id, contractNo: c.contractNo, title: c.title, endDate: c.endDate.toISOString(), vendorId: c.vendorId, vendorName: c.vendor?.name ?? null })),
  });

  return (
    <PageShell title="ปฏิทินงานประจำวัน" subtitle="ช่างเข้าหน้างาน · PM · รับเครื่องซ่อมคืน · คืนอุปกรณ์ยืม · สัญญาหมดอายุ">
      <BackLink href="/today" label="กลับหน้างานประจำวัน" />
      {/* เดิม maxPerDay default = 3 พอดีชนกับเคสจริง (เพิ่ม PM 3 เครื่องวันเดียว) เลยไม่เคยพับเป็น
          "+N เพิ่มเติม" เลย ทำให้แถวปฏิทินยืดสูงเวลาวันไหนมีงานพอดี 3 ชิ้น ลดเพดานลงให้พับเร็วขึ้น */}
      <EventCalendar events={events} kindMeta={KIND_META} maxPerDay={2} />
    </PageShell>
  );
}
