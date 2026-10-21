import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { MovementsNxView, type MoveRef, type MoveRow } from "@/components/movements/movements-nx-view";
import { MOVEMENT_TYPE_LABEL_SHORT } from "@/lib/movement-type";
import { STOCK_TXN_LABEL, kindOf, resolveMoveRange } from "@/lib/movements/movement-view.pure";
import { requireAuth } from "@/lib/actions/_session";
import { TH_TIME_ZONE, todayISOInThailand } from "@/lib/utils";
import { viewGate } from "@/components/layout/require-view";

export const dynamic = "force-dynamic";

/** เพดานกันช่วงกำหนดเองที่กว้างมากดึงทั้งตาราง — ชนเมื่อไหร่หน้าบอกผู้ใช้ให้เลือกช่วงที่แคบลง */
const ROW_CAP = 3000;
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TH_TIME_ZONE });
const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/**
 * ประวัติเบิก-จ่าย — หน้าจอ: components/movements/movements-nx-view.tsx
 * รวมความเคลื่อนไหวของอุปกรณ์ในทะเบียน (ไม่รวมส่งซ่อม ซึ่งอยู่ที่หมวดซ่อม และไม่รวมรายการที่ถูกยกเลิก) กับรับ-จ่ายของคลังสิ้นเปลือง
 * ดึงตามช่วงวันที่ของ query (?range=&from=&to= — ค่าเริ่มต้น 90 วันล่าสุด) กรองที่ createdAt ตามเวลาไทย
 */
export default async function MovementsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const denied = await viewGate("stock:view");
  if (denied) return denied;
  // หน้านี้มีฟิลด์ recipientOrg/dataCategory ที่ schema ระบุว่าเป็น "PDPA log" (ข้อมูลลูกค้า) — ตรวจสิทธิ์ที่นี่ด้วย ไม่พึ่ง proxy อย่างเดียว
  await requireAuth();
  const range = resolveMoveRange(await searchParams);
  const createdAt = { gte: range.from, lte: range.to };

  const [assetMoves, stockTxns] = await Promise.all([
    prisma.assetMovement.findMany({
      where: { movementType: { in: ["assign", "return", "receive", "transfer", "relocate", "lost"] }, voidedAt: null, createdAt },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, series: true, category: { select: { nameTh: true } } } },
        toEmployee: { select: { fullName: true } }, fromEmployee: { select: { fullName: true } },
        toDepartment: { select: { name: true } }, fromDepartment: { select: { name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROW_CAP,
    }),
    prisma.stockTransaction.findMany({
      where: { createdAt },
      include: {
        stockItem: { select: { id: true, name: true, unit: true } },
        employee: { select: { fullName: true } }, department: { select: { name: true } },
        approver: { select: { fullName: true } }, vendor: { select: { name: true } },
        repairTicket: { select: { ticketNo: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROW_CAP,
    }),
  ]);

  // เลขที่คำขอเบิก — StockTransaction เก็บแค่ id ของรายการ (ไม่มี Prisma relation) ต้องดึงตามทีหลัง แบบเดียวกับ stock/report/page.tsx
  const procItemIds = [...new Set(stockTxns.map((t) => t.procurementRequestItemId).filter((id): id is number => id != null))];
  const procItems = procItemIds.length
    ? await prisma.procurementRequestItem.findMany({ where: { id: { in: procItemIds } }, select: { id: true, request: { select: { requestNo: true } } } })
    : [];
  const requestNoOf = new Map(procItems.map((i) => [i.id, i.request.requestNo]));

  const rows: MoveRow[] = [
    ...assetMoves.map((m) => ({
      order: m.createdAt.getTime(),
      key: `a${m.id}`, src: "a" as const, type: m.movementType, kind: kindOf("a", m.movementType),
      label: MOVEMENT_TYPE_LABEL_SHORT[m.movementType] ?? m.movementType,
      day: todayISOInThailand(m.createdAt), time: TIME.format(m.createdAt),
      code: m.asset.assetId,
      name: m.asset.deviceName ?? join([m.asset.brand, m.asset.series, m.asset.category?.nameTh]),
      href: `/assets/item/${m.asset.assetId}`,
      qty: null, unit: "",
      from: join([m.fromEmployee?.fullName, m.fromDepartment?.name, m.fromLocation]),
      to: join([m.toEmployee?.fullName ?? m.recipientName, m.toDepartment?.name, m.toLocation]),
      note: m.notes ?? "",
      refs: m.documentNo ? [{ label: m.documentNo, href: null }] : [],
      who: m.performedByEmail ?? "",
    })),
    ...stockTxns.map((t) => {
      const requestNo = t.procurementRequestItemId != null ? requestNoOf.get(t.procurementRequestItemId) : undefined;
      const refs: MoveRef[] = [
        t.documentNo ? { label: t.documentNo, href: null } : null,
        requestNo ? { label: requestNo, href: `/procurement/${requestNo}` } : null,
        t.repairTicket ? { label: t.repairTicket.ticketNo, href: `/repairs/${t.repairTicket.ticketNo}` } : null,
      ].filter((r): r is MoveRef => r !== null);
      const person = join([t.employee?.fullName ?? t.recipientName, t.department?.name]);
      // ของเข้าคลัง (รับเข้า คืน ยกเลิกรายการเบิก) ปลายทางคือคลัง · ของออก ต้นทางคือคลัง · ปรับยอดไม่มีทิศ
      const incoming = t.txnType === "receive" || t.txnType === "return" || t.txnType === "cancel";
      const recipient = t.issueType === "customer"
        ? join([`ลูกค้า: ${t.recipientOrg ?? "-"}`, t.dataCategory, t.approver ? `อนุมัติ ${t.approver.fullName}` : null])
        : t.repairTicket ? "เข้าใบซ่อม" : person;
      return {
        order: t.createdAt.getTime(),
        key: `s${t.id}`, src: "s" as const, type: t.txnType, kind: kindOf("s", t.txnType),
        label: STOCK_TXN_LABEL[t.txnType] ?? t.txnType,
        day: todayISOInThailand(t.createdAt), time: TIME.format(t.createdAt),
        code: "", name: t.stockItem.name, href: `/stock/${t.stockItem.id}`,
        qty: t.quantity, unit: t.stockItem.unit,
        from: t.txnType === "adjust" ? "" : incoming ? (t.txnType === "receive" ? (t.vendor?.name ?? "") : person) : "คลัง",
        to: t.txnType === "adjust" ? "" : incoming ? "คลัง" : recipient,
        note: t.note ?? "", refs,
        who: t.performedByEmail ?? "",
      };
    }),
  ].sort((a, b) => b.order - a.order);

  return (
    <PageShell title="ประวัติเบิก-จ่าย" subtitle="รายการเบิก-จ่ายอุปกรณ์และของในคลัง · บันทึกระบบทั้งหมด (Audit Log) อยู่ที่ ตั้งค่า › บันทึกระบบ">
      <div className={nxFontVars}>
        <div className="nasx">
          <NxFx />
          <MovementsNxView rows={rows} rangeKey={range.key} fromDay={range.fromDay} toDay={range.toDay}
            capped={assetMoves.length >= ROW_CAP || stockTxns.length >= ROW_CAP} />
        </div>
      </div>
    </PageShell>
  );
}
