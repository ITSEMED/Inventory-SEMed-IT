import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { MovementsView, type MovEntry } from "@/components/movements/movements-view";

export const dynamic = "force-dynamic";

const ASSET_LABEL: Record<string, string> = {
  receive: "รับเข้าคลัง", assign: "เบิก", return: "คืน", transfer: "โอนย้าย", lost: "สูญหาย",
  repair_out: "ส่งซ่อม", repair_in: "รับกลับจากซ่อม", retire: "จำหน่าย",
};
const STOCK_LABEL: Record<string, string> = { receive: "รับเข้า", issue: "เบิก", return: "คืน", adjust: "ปรับยอด" };
const REPAIR_STATUS: Record<string, string> = { open: "รอส่ง", in_progress: "กำลังซ่อม", returned: "รับคืนแล้ว", cancelled: "ยกเลิก" };

export default async function MovementsPage() {
  const [assetMoves, stockTxns, repairs, auditLogs] = await Promise.all([
    prisma.assetMovement.findMany({
      where: { movementType: { in: ["assign", "return", "receive", "transfer", "lost"] } }, // ไม่รวมซ่อม (อยู่แท็บซ่อม)
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        toEmployee: { select: { fullName: true } }, fromEmployee: { select: { fullName: true } },
        toDepartment: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" }, take: 200,
    }),
    prisma.stockTransaction.findMany({
      include: {
        stockItem: { select: { id: true, name: true, unit: true } },
        employee: { select: { fullName: true } }, department: { select: { name: true } },
        approver: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" }, take: 200,
    }),
    prisma.repairTicket.findMany({
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { createdAt: "desc" }, take: 150,
    }),
    prisma.auditLog.findMany({ where: { entity: { not: "repair" } }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  const entries: MovEntry[] = [
    // ── เบิก-จ่าย: asset ──
    ...assetMoves.map((m): MovEntry => ({
      key: `a${m.id}`, ts: m.createdAt.toISOString(), group: "issue",
      type: ASSET_LABEL[m.movementType] ?? m.movementType,
      title: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? ""}`,
      href: `/assets/item/${m.asset.assetId}`,
      detail: [
        m.movementType === "assign" ? `→ ${m.toEmployee?.fullName ?? m.recipientName ?? "-"}` : "",
        m.movementType === "return" ? `คืนจาก ${m.fromEmployee?.fullName ?? "-"}` : "",
        m.toDepartment?.name ?? "", m.toLocation ?? "", m.notes ?? "",
      ].filter(Boolean).join(" · "),
      documentNo: m.documentNo, who: m.performedByEmail,
    })),
    // ── เบิก-จ่าย: stock ──
    ...stockTxns.map((t): MovEntry => ({
      key: `s${t.id}`, ts: t.createdAt.toISOString(), group: "issue",
      type: `${STOCK_LABEL[t.txnType] ?? t.txnType} (สต๊อก)`,
      title: `${t.stockItem.name} · ${t.quantity} ${t.stockItem.unit}`,
      href: `/stock/${t.stockItem.id}`,
      detail: t.issueType === "customer"
        ? `ให้ลูกค้า: ${t.recipientOrg ?? "-"}${t.dataCategory ? ` (${t.dataCategory})` : ""}${t.approver ? ` · อนุมัติ ${t.approver.fullName}` : ""}`
        : [t.employee?.fullName ?? t.recipientName ?? "", t.department?.name ?? "", t.note ?? ""].filter(Boolean).join(" · "),
      documentNo: t.documentNo, who: t.performedByEmail,
    })),
    // ── ซ่อม / เคลม: จาก RepairTicket (รายละเอียดครบ) ──
    ...repairs.map((r): MovEntry => ({
      key: `r${r.id}`, ts: r.createdAt.toISOString(), group: "repair",
      type: `${r.type === "claim" ? "เคลม" : "ซ่อม"} · ${REPAIR_STATUS[r.status] ?? r.status}`,
      title: `${r.ticketNo} · ${r.asset.assetId} ${r.asset.deviceName ?? r.asset.brand ?? ""}`,
      href: `/assets/item/${r.asset.assetId}`,
      detail: [r.symptom ?? "", r.vendorName ? `ร้าน: ${r.vendorName}` : "", r.cost ? `ค่าซ่อม ${Number(r.cost).toLocaleString("th-TH")}฿` : "", r.resolution ?? ""].filter(Boolean).join(" · "),
      documentNo: r.ticketNo, who: r.createdByEmail,
    })),
    // ── audit (แก้ไข/เพิ่ม/ลบ) → แท็บทั้งหมด ──
    ...auditLogs.map((l): MovEntry => ({
      key: `l${l.id}`, ts: l.createdAt.toISOString(), group: "audit",
      type: l.action === "create" ? "เพิ่ม" : l.action === "delete" ? "ลบ" : "แก้ไข",
      title: l.summary ?? `${l.entity}`, href: "#", detail: l.entityRef ?? "", documentNo: null, who: l.byEmail,
    })),
  ].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติเบิก-จ่าย / ซ่อม" subtitle="แยกหมวด เบิก-จ่าย และ ซ่อม/เคลม · กรองได้" />
      <div className="flex-1 p-6">
        <MovementsView entries={entries} />
      </div>
    </div>
  );
}
