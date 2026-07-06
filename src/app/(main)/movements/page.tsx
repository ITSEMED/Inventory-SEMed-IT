import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { MovementsView, type MovEntry } from "@/components/movements/movements-view";

export const dynamic = "force-dynamic";

const ASSET_LABEL: Record<string, string> = {
  receive: "รับเข้าคลัง", assign: "เบิก", return: "คืน", transfer: "โอนย้าย", lost: "สูญหาย",
  repair_out: "ส่งซ่อม", repair_in: "รับกลับจากซ่อม", retire: "จำหน่าย",
};
const STOCK_LABEL: Record<string, string> = { receive: "รับเข้า", issue: "เบิก", return: "คืน", adjust: "ปรับยอด" };

export default async function MovementsPage() {
  const [assetMoves, stockTxns, auditLogs] = await Promise.all([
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
    // ── audit (แก้ไข/เพิ่ม/ลบ) → แท็บทั้งหมด ──
    ...auditLogs.map((l): MovEntry => ({
      key: `l${l.id}`, ts: l.createdAt.toISOString(), group: "audit",
      type: l.action === "create" ? "เพิ่ม" : l.action === "delete" ? "ลบ" : "แก้ไข",
      title: l.summary ?? `${l.entity}`, href: "#", detail: l.entityRef ?? "", documentNo: null, who: l.byEmail,
    })),
  ].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <div className="flex flex-col">
      <TopBar title="ประวัติเบิก-จ่าย" subtitle="รายการเบิก-จ่ายอุปกรณ์และสต๊อก · กรองได้ (ประวัติซ่อม/เคลมอยู่ที่เมนูงานซ่อม)" />
      <div className="flex-1 p-6">
        <MovementsView entries={entries} />
      </div>
    </div>
  );
}
