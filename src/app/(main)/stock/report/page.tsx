export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { formatDate, formatDateTime } from "@/lib/utils";

const TXN_TH: Record<string, string> = { receive: "รับเข้า", issue: "เบิกออก", return: "คืน", adjust: "ปรับยอด" };

export default async function StockReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const txns = await prisma.stockTransaction.findMany({
    where: { txnDate: { gte: range.from, lte: range.to } },
    include: {
      stockItem: { select: { name: true, unit: true } },
      employee: { select: { fullName: true } },
      department: { select: { name: true } },
      createdAsset: { select: { assetId: true } },
    },
    orderBy: { txnDate: "desc" },
  });

  const issues = txns.filter((t) => t.txnType === "issue");
  const internal = issues.filter((t) => t.issueType !== "customer").length;
  const customer = issues.filter((t) => t.issueType === "customer").length;
  const received = txns.filter((t) => t.txnType === "receive").reduce((s, t) => s + t.quantity, 0);
  const issuedQty = issues.reduce((s, t) => s + t.quantity, 0);

  // เบิกออกแยกตามรายการ
  const itemMap = new Map<string, number>();
  for (const t of issues) { const k = t.stockItem?.name ?? "-"; itemMap.set(k, (itemMap.get(k) ?? 0) + t.quantity); }
  const byItem = Array.from(itemMap.entries()).map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty);

  const summary = [
    { label: "รายการเคลื่อนไหว", value: `${txns.length}` },
    { label: "เบิกออก (ครั้ง)", value: `${issues.length}` },
    { label: "ใช้ในองค์กร", value: `${internal}` },
    { label: "ให้ลูกค้า", value: `${customer}` },
    { label: "รับเข้า (หน่วย)", value: `${received}` },
  ];

  return (
    <div className="flex flex-col p-6">
      <Link href="/stock" className="no-print mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> กลับหน้าคลัง
      </Link>
      <ReportToolbar basePath="/stock/report" period={range.period} from={sp.from} to={sp.to} />

      <div className="print-root mt-4 rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
        <div className="mb-4 border-b border-border pb-3">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-manrope text-lg font-bold">รายงานคลังอุปกรณ์สิ้นเปลือง</h1>
              <p className="text-sm text-muted-foreground">บริษัท เซเมด จำกัด · ระบบทรัพย์สิน IT</p>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b></p>
              <p>{range.label}</p>
              <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
            </div>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {summary.map((s) => (
            <div key={s.label} className="rounded-lg border border-border p-3">
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className="font-manrope text-lg font-bold tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {byItem.length > 0 && (
          <div className="mb-4">
            <h2 className="mb-2 text-sm font-semibold">เบิกออกมากสุด (รวม {issuedQty} หน่วย)</h2>
            <table className="w-full text-xs">
              <thead><tr className="border-b border-border text-left text-muted-foreground"><th className="py-1.5">รายการ</th><th className="py-1.5 text-right">จำนวนเบิก</th></tr></thead>
              <tbody>
                {byItem.slice(0, 15).map((i) => (
                  <tr key={i.name} className="border-b border-border/60"><td className="py-1.5">{i.name}</td><td className="py-1.5 text-right tabular-nums">{i.qty}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h2 className="mb-2 text-sm font-semibold">รายการเคลื่อนไหว ({txns.length})</h2>
        <table className="w-full text-[11px]">
          <thead><tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-1.5">วันที่</th><th className="py-1.5">รายการ</th><th className="py-1.5">ประเภท</th>
            <th className="py-1.5 text-right">จำนวน</th><th className="py-1.5">ผู้รับ/ปลายทาง</th><th className="py-1.5">Asset ID</th>
          </tr></thead>
          <tbody>
            {txns.map((t) => (
              <tr key={t.id} className="border-b border-border/60">
                <td className="py-1.5">{formatDate(t.txnDate)}</td>
                <td className="py-1.5">{t.stockItem?.name ?? "-"}</td>
                <td className="py-1.5">{TXN_TH[t.txnType] ?? t.txnType}{t.txnType === "issue" ? (t.issueType === "customer" ? " (ลูกค้า)" : " (ในองค์กร)") : ""}</td>
                <td className="py-1.5 text-right tabular-nums">{t.quantity} {t.stockItem?.unit ?? ""}</td>
                <td className="py-1.5">{t.issueType === "customer" ? (t.recipientOrg ?? "-") : (t.employee?.fullName ?? t.recipientName ?? t.department?.name ?? "-")}</td>
                <td className="py-1.5 font-mono text-primary">{t.createdAsset?.assetId ?? "-"}</td>
              </tr>
            ))}
            {txns.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-muted-foreground">ไม่มีการเคลื่อนไหวในช่วงนี้</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
