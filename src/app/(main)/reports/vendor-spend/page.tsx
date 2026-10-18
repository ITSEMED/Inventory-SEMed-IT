import { prisma } from "@/lib/prisma";
import { ReportPage } from "@/components/reports/nx-report-page";
import { resolveRange } from "@/lib/report-range";
import { getOperator } from "@/lib/actions/_session";
import { VendorSpendReport, type OverviewRow, type ItemRow } from "./vendor-spend-report";
import { previousRange } from "@/lib/report-compare";

export const dynamic = "force-dynamic";

/**
 * รายงาน "ค่าใช้จ่ายตามร้านค้า" — รวมยอดซื้อครุภัณฑ์ (Asset.purchasePrice) และของคลังสิ้นเปลือง
 * (StockTransaction txnType=receive) เข้าด้วยกันต่อร้าน ให้ตอบคำถาม "ซื้อของร้าน X มากี่ชิ้น
 * มีอะไรบ้าง ราคาเท่าไร รวมกี่บาท" ได้จากหน้าเดียว — เดิมมีแค่ /vendors/[vendorId] ที่โชว์
 * ครุภัณฑ์อย่างเดียว (ไม่รวมคลัง) และ /reports/vendors ที่เป็นคะแนนร้าน "ซ่อม" คนละเรื่องกัน
 *
 * ไม่รวมยอดเข้าเป็นตัวเลขเดียวแบบไม่แยกที่มา (ดู VendorSpendCard) — ตารางรวมรายการจริง
 * ต่อชิ้น ความเสี่ยง double-count จึงไม่มี (asset กับ stock transaction คนละแถวคนละที่มาอยู่แล้ว)
 */
export default async function VendorSpendReportPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; from?: string; to?: string; vendor?: string }>;
}) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  const prev = previousRange(range); // หน้าสรุป PDF เทียบงวดก่อนที่ยาวเท่ากัน
  const vendorId = sp.vendor ? Number(sp.vendor) : null;

  const [assets, stockTxns, vendors, selectedVendor, operator, prevAssets, prevStock] = await Promise.all([
    prisma.asset.findMany({
      where: {
        vendorId: vendorId != null ? vendorId : { not: null },
        dateAdded: { gte: range.from, lte: range.to },
      },
      select: {
        assetId: true, deviceName: true, brand: true, series: true,
        purchasePrice: true, dateAdded: true, vendorId: true,
        vendor: { select: { name: true } },
      },
      orderBy: { dateAdded: "desc" },
    }),
    prisma.stockTransaction.findMany({
      where: {
        txnType: "receive",
        vendorId: vendorId != null ? vendorId : { not: null },
        txnDate: { gte: range.from, lte: range.to },
      },
      select: {
        id: true, quantity: true, unitPrice: true, txnDate: true, vendorId: true,
        vendor: { select: { name: true } },
        stockItem: { select: { id: true, name: true, unit: true } },
      },
      orderBy: { txnDate: "desc" },
    }),
    prisma.vendor.findMany({ where: { status: "active" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    vendorId != null ? prisma.vendor.findUnique({ where: { id: vendorId }, select: { id: true, name: true } }) : Promise.resolve(null),
    getOperator(),
    // งวดก่อน: เงื่อนไขเดียวกัน (ร้านที่เลือกด้วย) ต่างแค่ช่วงวัน — ใช้แค่ยอดรวม จำนวนรายการ จำนวนร้าน
    prisma.asset.findMany({ where: { vendorId: vendorId != null ? vendorId : { not: null }, dateAdded: { gte: prev.from, lte: prev.to } }, select: { vendorId: true, purchasePrice: true } }),
    prisma.stockTransaction.findMany({ where: { txnType: "receive", vendorId: vendorId != null ? vendorId : { not: null }, txnDate: { gte: prev.from, lte: prev.to } }, select: { vendorId: true, quantity: true, unitPrice: true } }),
  ]);
  const prevSummary = {
    word: prev.word, label: prev.label,
    total: prevAssets.reduce((x, a) => x + (a.purchasePrice != null ? Number(a.purchasePrice) : 0), 0) + prevStock.reduce((x, t) => x + (t.unitPrice != null ? Number(t.unitPrice) * t.quantity : 0), 0),
    lines: prevAssets.length + prevStock.length,
    vendors: new Set([...prevAssets.map((a) => a.vendorId), ...prevStock.map((t) => t.vendorId)]).size,
  };

  // แถวรายชิ้นรวมสองแหล่ง — asset นับ 1 ชิ้นต่อแถวเสมอ (ครุภัณฑ์ทะเบียนเดี่ยว) ส่วนคลังมี quantity จริง
  const itemRows: ItemRow[] = [
    ...assets.map((a) => ({
      kind: "asset" as const,
      key: `asset-${a.assetId}`,
      vendorId: a.vendorId!,
      vendorName: a.vendor?.name ?? "ไม่ระบุร้าน",
      label: a.deviceName ?? ([a.brand, a.series].filter(Boolean).join(" ") || a.assetId),
      qty: 1,
      unit: "ชิ้น",
      unitPrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
      lineTotal: a.purchasePrice != null ? Number(a.purchasePrice) : 0,
      date: a.dateAdded!.toISOString(),
      href: `/assets/item/${a.assetId}`,
      refLabel: a.assetId,
    })),
    ...stockTxns.map((t) => ({
      kind: "stock" as const,
      key: `stock-${t.id}`,
      vendorId: t.vendorId!,
      vendorName: t.vendor?.name ?? "ไม่ระบุร้าน",
      label: t.stockItem.name,
      qty: t.quantity,
      unit: t.stockItem.unit,
      unitPrice: t.unitPrice != null ? Number(t.unitPrice) : null,
      lineTotal: t.unitPrice != null ? Number(t.unitPrice) * t.quantity : 0,
      date: t.txnDate.toISOString(),
      href: `/stock/${t.stockItem.id}`,
      refLabel: `รับเข้า #${t.id}`,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  // ภาพรวมทุกร้าน (โหมดไม่ได้เลือกร้านใดร้านหนึ่ง) — จัดกลุ่มจาก itemRows ชุดเดียวกัน ไม่ query ซ้ำ
  const overviewMap = new Map<number, OverviewRow>();
  for (const r of itemRows) {
    const cur = overviewMap.get(r.vendorId) ?? { vendorId: r.vendorId, vendorName: r.vendorName, itemCount: 0, lineCount: 0, total: 0 };
    cur.itemCount += r.qty;
    cur.lineCount += 1;
    cur.total += r.lineTotal;
    overviewMap.set(r.vendorId, cur);
  }
  const overviewRows = [...overviewMap.values()].sort((a, b) => b.total - a.total);

  return (
    <ReportPage
      className="nxfn"
      title="ค่าใช้จ่ายตามร้านค้า"
      subtitle={selectedVendor ? `รายการที่ซื้อจาก ${selectedVendor.name}` : "รวมยอดซื้อครุภัณฑ์ + คลังสิ้นเปลือง แยกตามร้านค้า"}
      sub={`${selectedVendor ? `รายการที่ซื้อจาก ${selectedVendor.name}` : "รวมยอดซื้อครุภัณฑ์ + คลังสิ้นเปลือง แยกตามร้านค้า"} · ${range.label}`}
    >
      <VendorSpendReport
        vendors={vendors}
        selectedVendorId={vendorId}
        selectedVendorName={selectedVendor?.name ?? null}
        overviewRows={overviewRows}
        itemRows={vendorId != null ? itemRows.filter((r) => r.vendorId === vendorId) : []}
        period={range.period}
        from={sp.from}
        to={sp.to}
        rangeLabel={range.label}
        prev={prevSummary}
        preparedBy={operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined}
      />
    </ReportPage>
  );
}
