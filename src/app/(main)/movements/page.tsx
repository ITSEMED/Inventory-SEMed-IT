import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { MovementsView, type MovEntry } from "@/components/movements/movements-view";
import { MOVEMENT_TYPE_LABEL_SHORT } from "@/lib/movement-type";
import { requireAuth } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

const ASSET_LABEL: Record<string, string> = MOVEMENT_TYPE_LABEL_SHORT;
const STOCK_LABEL: Record<string, string> = { receive: "รับเข้า", issue: "เบิก", return: "คืน", adjust: "ปรับยอด", issue_cancelled: "เบิก (ยกเลิกแล้ว)", cancel: "ยกเลิกรายการเบิก" };
const ROW_CAP = 200;

export default async function MovementsPage() {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  // ทั้งที่มีฟิลด์ recipientOrg/dataCategory ที่ schema เองระบุว่าเป็น "PDPA log" (ข้อมูลลูกค้า)
  await requireAuth();
  const [assetMoves, stockTxns] = await Promise.all([
    prisma.assetMovement.findMany({
      where: { movementType: { in: ["assign", "return", "receive", "transfer", "lost"] }, voidedAt: null }, // ไม่รวมซ่อม (อยู่แท็บซ่อม) · ไม่รวมรายการที่ยกเลิก
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        toEmployee: { select: { fullName: true } }, fromEmployee: { select: { fullName: true } },
        toDepartment: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" }, take: ROW_CAP,
    }),
    prisma.stockTransaction.findMany({
      include: {
        stockItem: { select: { id: true, name: true, unit: true } },
        employee: { select: { fullName: true } }, department: { select: { name: true } },
        approver: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" }, take: ROW_CAP,
    }),
  ]);
  // เดิมไม่มี indicator ว่าตัดข้อมูลไว้ — filter/search ในหน้านี้ทำงานบนแค่ 400 แถวล่าสุดเท่านั้น
  // ค้นช่วงวันที่เก่ากว่านั้นจะเจอ "ไม่มีรายการ" ทั้งที่ข้อมูลมีจริง แค่ไม่เคยถูกดึงมา
  const truncated = assetMoves.length >= ROW_CAP || stockTxns.length >= ROW_CAP;

  const entries: MovEntry[] = [
    // ── เบิก-จ่าย: asset ──
    ...assetMoves.map((m): MovEntry => ({
      key: `a${m.id}`, ts: m.createdAt.toISOString(), group: "issue",
      type: ASSET_LABEL[m.movementType] ?? m.movementType, typeKey: m.movementType,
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
      type: `${STOCK_LABEL[t.txnType] ?? t.txnType} (สต๊อก)`, typeKey: `stock-${t.txnType}`,
      title: `${t.stockItem.name} · ${t.quantity} ${t.stockItem.unit}`,
      href: `/stock/${t.stockItem.id}`,
      detail: t.issueType === "customer"
        ? `ให้ลูกค้า: ${t.recipientOrg ?? "-"}${t.dataCategory ? ` (${t.dataCategory})` : ""}${t.approver ? ` · อนุมัติ ${t.approver.fullName}` : ""}`
        : [t.employee?.fullName ?? t.recipientName ?? "", t.department?.name ?? "", t.note ?? ""].filter(Boolean).join(" · "),
      documentNo: t.documentNo, who: t.performedByEmail,
    })),
  ].sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());

  return (
    <PageShell title="ประวัติเบิก-จ่าย" subtitle="รายการเบิก-จ่ายอุปกรณ์และสต๊อกเท่านั้น · บันทึกระบบทั้งหมด (Audit Log) อยู่ที่ ตั้งค่า › บันทึกระบบ">
      {truncated && (
        <p className="mb-3 text-2xs text-muted-foreground">
          แสดง {ROW_CAP.toLocaleString("th-TH")} รายการล่าสุดต่อประเภทเท่านั้น — ถ้าค้นหาช่วงวันที่เก่ากว่านี้แล้วไม่เจอ อาจเป็นเพราะยังไม่ได้ดึงข้อมูลถึงช่วงนั้น ไม่ใช่ว่าไม่มีรายการ
        </p>
      )}
      <MovementsView entries={entries} hideTabs showSummary />
    </PageShell>
  );
}
