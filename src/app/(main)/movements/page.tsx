import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import { MovementsNxView, type MoveDetail, type MoveRef, type MoveRow } from "@/components/movements/movements-nx-view";
import { MOVEMENT_TYPE_LABEL_SHORT } from "@/lib/movement-type";
import { STOCK_TXN_LABEL, kindOf, resolveMoveRange } from "@/lib/movements/movement-view.pure";
import { requireAuth } from "@/lib/actions/_session";
import { TH_TIME_ZONE, formatCurrency, formatDate, todayISOInThailand } from "@/lib/utils";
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
        createdAsset: { select: { assetId: true } }, site: { select: { name: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROW_CAP,
    }),
  ]);
  /** แถวรายละเอียดในแผงที่กดขยาย — ค่าว่างไม่แสดง */
  const details = (xs: (MoveDetail | null | false | undefined)[]): MoveDetail[] => xs.filter((x): x is MoveDetail => !!x && !!x.value);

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
      details: details([
        { label: "ผู้รับ", value: m.toEmployee?.fullName ?? m.recipientName ?? "" },
        { label: "แผนกที่รับ", value: m.toDepartment?.name ?? "" },
        { label: "ที่ตั้งใหม่", value: m.toLocation ?? "" },
        { label: "ผู้ส่งคืน / เจ้าของเดิม", value: m.fromEmployee?.fullName ?? "" },
        { label: "แผนกเดิม", value: m.fromDepartment?.name ?? "" },
        { label: "ที่ตั้งเดิม", value: m.fromLocation ?? "" },
      ]),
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
      const approverName = t.approver?.fullName ?? t.approverName ?? null;
      const requester = t.employee?.fullName ?? t.recipientName ?? "";
      // ส่งมอบให้ลูกค้า: เดิมแสดงแค่ลูกค้า/ผู้อนุมัติ ชื่อผู้เบิกหาย (ผู้ใช้แจ้ง 2569-11-11) — ใส่ผู้เบิกนำหน้าเสมอ
      const recipient = t.issueType === "customer"
        ? join([person, t.recipientOrg ? `ลูกค้า: ${t.recipientOrg}` : null])
        : t.repairTicket ? join(["เข้าใบซ่อม", person]) : person;
      const isIssue = t.txnType === "issue" || t.txnType === "issue_cancelled";
      const price = t.unitPrice != null ? Number(t.unitPrice) : null;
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
        details: details([
          isIssue && { label: "ผู้เบิก", value: requester },
          isIssue && { label: "แผนกที่เบิก", value: t.department?.name ?? "" },
          isIssue && t.issueType && { label: "ประเภทการเบิก", value: t.issueType === "customer" ? "ส่งมอบให้ลูกค้า" : "ใช้ในองค์กร" },
          // S/N รายชิ้นที่กรอกตอนจ่ายแบบของสิ้นเปลือง/ส่งมอบให้ลูกค้า (src/lib/stock-serials.ts) — ไม่ได้กรอก = ไม่แสดง
          t.serialNos.length > 0 && { label: `S/N (${t.serialNos.length} ชิ้น)`, value: t.serialNos.join(", ") },
          { label: "ลูกค้า / หน่วยงานที่รับ", value: t.recipientOrg ?? "" },
          { label: "ประเภทข้อมูลที่ส่ง", value: t.dataCategory ?? "" },
          { label: "ผู้อนุมัติ", value: approverName ?? "" },
          t.createdAsset && { label: "เลขครุภัณฑ์ที่ออกให้", value: t.createdAsset.assetId, href: `/assets/item/${t.createdAsset.assetId}` },
          { label: "สาขา / อาคาร", value: t.site?.name ?? "" },
          t.txnType === "return" && { label: "ผู้คืน", value: requester },
          t.txnType === "receive" && { label: "ร้านที่ซื้อ", value: t.vendor?.name ?? "" },
          price != null && { label: "ราคาต่อหน่วย", value: `${formatCurrency(price)} · รวม ${formatCurrency(price * t.quantity)}` },
          t.warrantyEnd && { label: "ประกันถึง", value: formatDate(t.warrantyEnd) },
          t.partWarrantyEnd && { label: "ประกันอะไหล่ถึง", value: formatDate(t.partWarrantyEnd) },
          { label: "จำนวน", value: `${t.quantity.toLocaleString("en-US")} ${t.stockItem.unit} · คงเหลือหลังรายการ ${t.balanceAfter.toLocaleString("en-US")} ${t.stockItem.unit}` },
          todayISOInThailand(t.createdAt) !== t.txnDate.toISOString().slice(0, 10) && { label: "วันที่ของรายการ (ลงย้อนหลัง)", value: formatDate(t.txnDate) },
        ]),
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
