import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { MovementsView, type MovEntry } from "@/components/movements/movements-view";

export const dynamic = "force-dynamic";

const REPAIR_STATUS: Record<string, string> = { open: "รอส่ง", in_progress: "กำลังซ่อม", returned: "รับคืนแล้ว", cancelled: "ยกเลิก" };

export default async function RepairHistoryPage() {
  const [repairs, repairAudit] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { createdAt: "desc" }, take: 300,
    }),
    prisma.auditLog.findMany({ where: { entity: "repair" }, orderBy: { createdAt: "desc" }, take: 150 }),
  ]);

  const entries: MovEntry[] = [
    ...repairs.map((r): MovEntry => ({
      key: `r${r.id}`, ts: r.createdAt.toISOString(), group: "repair",
      type: `${r.type === "claim" ? "เคลม" : "ซ่อม"} · ${REPAIR_STATUS[r.status] ?? r.status}`,
      title: `${r.ticketNo} · ${r.asset.assetId} ${r.asset.deviceName ?? r.asset.brand ?? ""}`,
      href: `/repairs`,
      detail: [
        r.symptom ?? "",
        r.vendorName ? `ร้าน: ${r.vendorName}` : "",
        r.cost ? `ค่าซ่อม ${Number(r.cost).toLocaleString("th-TH")}฿` : "",
        r.claimRef ? `RMA: ${r.claimRef}` : "",
        r.resolution ?? "",
      ].filter(Boolean).join(" · "),
      documentNo: r.ticketNo, who: r.createdByEmail,
    })),
    ...repairAudit.map((l): MovEntry => ({
      key: `l${l.id}`, ts: l.createdAt.toISOString(), group: "audit",
      type: l.action === "create" ? "เปิดใบงาน" : l.action === "delete" ? "ลบ" : "อัปเดต",
      title: l.summary ?? "ใบงานซ่อม", href: "#", detail: l.entityRef ?? "", documentNo: null, who: l.byEmail,
    })),
  ].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติซ่อม / เคลม" subtitle="บันทึกงานซ่อมและการเคลมทั้งหมด · สำหรับตรวจสอบ (Audit)" />
      <div className="flex-1 p-6">
        <MovementsView entries={entries} hideTabs showSummary />
      </div>
    </div>
  );
}
