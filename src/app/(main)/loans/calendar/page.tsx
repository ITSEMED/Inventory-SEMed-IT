import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { LoanSubnav } from "@/components/layout/module-subnavs";
import { EventCalendar, type CalendarEvent, type CalendarKindMeta } from "@/components/shared/event-calendar";

const KIND_META: Record<string, CalendarKindMeta> = {
  approved: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "อนุมัติแล้ว รอรับเครื่อง", icon: "loan" },
  picked_up: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "กำลังยืม", icon: "loan" },
};

export const dynamic = "force-dynamic";

/**
 * ปฏิทินการจองอุปกรณ์ยืม — แยกออกจากหน้า /loans หลัก เพราะตอบคำถามคนละคำถาม:
 * ปฏิทิน = "เครื่องว่างช่วงไหน" (วางแผน/จอง) ส่วนหน้าหลัก = "วันนี้ต้องอนุมัติ/ส่งมอบ/ทวงคืนใบไหน" (งานประจำวัน)
 * ดึงเฉพาะใบที่ยัง active (approved/picked_up) ในช่วง ±2/+3 เดือนจากวันนี้ — ปฏิทินเลื่อนดูเดือนอื่นได้เอง
 */
export default async function LoansCalendarPage() {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 0);

  const loans = await prisma.assetLoan.findMany({
    where: {
      status: { in: ["approved", "picked_up"] },
      startDate: { lte: to },
      endDate: { gte: from },
    },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
    orderBy: { startDate: "asc" },
  });

  const events: CalendarEvent[] = loans.map((l): CalendarEvent => ({
    key: `l${l.id}`,
    date: l.startDate.toISOString(),
    endDate: l.endDate.toISOString(),
    kind: l.status,
    label: `${l.asset.assetId} · ${[l.borrowerName, l.borrowerSurname].filter(Boolean).join(" ")}`,
    href: `/loans/${l.loanNo}`,
  }));

  return (
    <PageShell subnav={<LoanSubnav />} title="ปฏิทินการจองยืม" subtitle="ใบที่อนุมัติแล้วและกำลังยืมอยู่ — เครื่องไหนว่างช่วงไหน">
      <BackLink href="/loans" label="กลับหน้ายืม-คืน" />
      <EventCalendar events={events} kindMeta={KIND_META} />
    </PageShell>
  );
}
