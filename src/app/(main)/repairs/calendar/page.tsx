import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { EventCalendar, type CalendarEvent, type CalendarKindMeta } from "@/components/shared/event-calendar";
import { visitRoundEvents } from "@/lib/today-calendar";
import { OPEN_TICKET_WHERE } from "@/lib/repair-status";

const KIND_META: Record<string, CalendarKindMeta> = {
  visit: { cls: "border-l-4 border-l-violet bg-violet/5 text-violet", dotCls: "bg-violet", legendLabel: "ช่างเข้าหน้างาน", icon: "visit" },
  expected: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "คาดว่าจะได้คืนจากร้าน" },
};

export const dynamic = "force-dynamic";

/**
 * ปฏิทินนัดซ่อม — รวม 2 แหล่งที่มี "วันนัด" จริงในระบบ:
 * ช่างเข้าหน้างาน (MaintenanceVisit.visitDate) และวันที่คาดว่าจะได้เครื่องคืนจากร้าน (RepairTicket.expectedReturn)
 * ดึงช่วง ±2 เดือนจากวันนี้พอ — ปฏิทินเลื่อนดูเดือนอื่นได้ แต่ไม่จำเป็นต้องโหลดทั้งประวัติ
 */
export default async function RepairCalendarPage() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 0);

  const [visits, tickets] = await Promise.all([
    prisma.maintenanceVisit.findMany({
      // ⚠️ กรองด้วย "วันของรอบ" ไม่ใช่ visitDate หัวใบ — ใบที่นัดรอบแรกไว้เดือนก่อน
      // แต่ช่างมารอบ 2 เดือนนี้ ต้องยังโผล่ในเดือนนี้
      where: { deletedAt: null, status: { not: "cancelled" }, rounds: { some: { visitDate: { gte: from, lte: to } } } },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        rounds: {
          select: { id: true, roundNo: true, visitDate: true, scheduledTime: true, startTime: true, endTime: true, technicianName: true, outcome: true, holdReason: true, holdNote: true },
          orderBy: { roundNo: "asc" },
        },
      },
      orderBy: { visitDate: "asc" },
    }),
    prisma.repairTicket.findMany({
      where: { ...OPEN_TICKET_WHERE, expectedReturn: { gte: from, lte: to } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
  ]);

  const events: CalendarEvent[] = [
    // ใช้ตัวแปลงตัวเดียวกับ /today/calendar — สองปฏิทินต้องแสดงงานช่างเหมือนกันเป๊ะ
    // (เดิมหน้านี้ลิงก์ไปหน้าอุปกรณ์ ไม่ใช่ใบงาน ซึ่งไม่ตรงกับอีกหน้า)
    ...visits.flatMap((v) => visitRoundEvents({
      id: v.id, visitNo: v.visitNo, visitDate: v.visitDate.toISOString(),
      assetId: v.asset.assetId, assetKey: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? v.asset.assetId,
      kind: v.kind, status: v.status,
      technicianName: v.technicianName, vendorName: v.vendorName,
      workSummary: v.workSummary,
      completedDate: v.completedDate ? v.completedDate.toISOString() : null,
      rounds: v.rounds.map((r) => ({ ...r, visitDate: r.visitDate.toISOString() })),
    })),
    ...tickets.map((t): CalendarEvent => ({
      key: `t${t.id}`,
      date: t.expectedReturn!.toISOString(),
      kind: "expected",
      label: `${t.ticketNo} · ${t.asset.deviceName ?? t.asset.brand ?? t.asset.assetId}`,
      href: `/repairs/${t.ticketNo}`,
    })),
  ];

  return (
    <PageShell subnav={<RepairSubnav />} title="ปฏิทินนัดซ่อม" subtitle="ช่างเข้าหน้างาน และวันคาดว่าจะได้เครื่องคืนจากร้าน">
      <BackLink href="/repairs" label="กลับหน้างานซ่อม" />
      <EventCalendar events={events} kindMeta={KIND_META} />
    </PageShell>
  );
}
