import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { RepairHistoryTable, type RepairHistoryRow } from "@/components/repairs/repair-history-table";

export const dynamic = "force-dynamic";

/**
 * ประวัติซ่อม/เคลม — ตาราง ไม่ใช่ไทม์ไลน์ (คำถามที่ 7 ในแผนยกเครื่อง)
 * รวม RepairTicket (ส่งซ่อมนอก/เคลม/ซ่อมภายใน) + MaintenanceVisit (ช่างเข้าหน้างาน) เป็นตารางเดียว
 * เพื่อให้ "ซ่อมกี่ครั้ง" ตรงกับตัวเลขในตารางอุปกรณ์ (ทั้งสองแหล่งเดียวกับ getAssetRepairAggregates)
 * AuditLog ย้ายไปอยู่แท็บ "ประวัติ" ในหน้ารายละเอียดใบซ่อมแต่ละใบแทน (ไม่ปนกับแถวงานซ่อมอีกต่อไป)
 */
export default async function RepairHistoryPage() {
  const [tickets, visits] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" }, deletedAt: null },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, assignedEmployee: { select: { fullName: true } } } } },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, assignedEmployee: { select: { fullName: true } } } } },
      orderBy: { visitDate: "desc" },
      take: 500,
    }),
  ]);

  const rows: RepairHistoryRow[] = [
    ...tickets.map((t): RepairHistoryRow => ({
      key: `t${t.id}`,
      no: t.ticketNo,
      href: `/repairs/${t.ticketNo}`,
      date: t.createdAt,
      assetId: t.asset.assetId,
      assetLabel: t.asset.deviceName ?? t.asset.brand ?? "-",
      assignedUser: t.asset.assignedEmployee?.fullName ?? null,
      kind: t.type,
      detail: t.symptom,
      vendorName: t.vendorName,
      cost: t.cost != null ? Number(t.cost) : null,
      status: t.status,
    })),
    ...visits.map((v): RepairHistoryRow => ({
      key: `v${v.id}`,
      no: v.visitNo,
      href: `/maintenance?visit=${v.id}`,
      date: v.visitDate,
      assetId: v.asset.assetId,
      assetLabel: v.asset.deviceName ?? v.asset.brand ?? "-",
      assignedUser: v.asset.assignedEmployee?.fullName ?? null,
      kind: "visit",
      detail: v.workSummary,
      vendorName: v.vendorName,
      cost: v.totalCost != null ? Number(v.totalCost) : null,
      status: v.status,
    })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติซ่อม / เคลม" subtitle="งานซ่อม เคลม และช่างเข้าหน้างานทั้งหมด — เปรียบเทียบ เรียง กรอง ส่งออก CSV ได้" />
      <div className="flex-1 p-6">
        <RepairHistoryTable data={rows} />
      </div>
    </div>
  );
}
