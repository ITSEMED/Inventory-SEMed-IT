import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RepairCalendar, type RepairCalendarEvent } from "@/components/repairs/repair-calendar";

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
      where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: from, lte: to } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { visitDate: "asc" },
    }),
    prisma.repairTicket.findMany({
      where: { status: { in: ["open", "in_progress"] }, deletedAt: null, expectedReturn: { gte: from, lte: to } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
  ]);

  const events: RepairCalendarEvent[] = [
    ...visits.map((v): RepairCalendarEvent => ({
      key: `v${v.id}`,
      date: v.visitDate.toISOString(),
      kind: "visit",
      label: `${v.asset.deviceName ?? v.asset.brand ?? v.asset.assetId}`,
      href: `/assets/item/${v.asset.assetId}`,
    })),
    ...tickets.map((t): RepairCalendarEvent => ({
      key: `t${t.id}`,
      date: t.expectedReturn!.toISOString(),
      kind: "expected",
      label: `${t.ticketNo} · ${t.asset.deviceName ?? t.asset.brand ?? t.asset.assetId}`,
      href: `/repairs/${t.ticketNo}`,
    })),
  ];

  return (
    <div className="flex flex-col">
      <TopBar title="ปฏิทินนัดซ่อม" subtitle="ช่างเข้าหน้างาน และวันคาดว่าจะได้เครื่องคืนจากร้าน" />
      <div className="flex-1 space-y-4 p-6">
        <Link href="/repairs" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> กลับหน้างานซ่อม
        </Link>
        <RepairCalendar events={events} />
      </div>
    </div>
  );
}
