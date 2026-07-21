export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";

const STATUS_TH: Record<string, string> = { open: "รอส่ง", in_progress: "กำลังซ่อม", returned: "คืนแล้ว", cancelled: "ยกเลิก" };

export default async function RepairsReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  const tickets = await prisma.repairTicket.findMany({
    where: { OR: [{ sentDate: { gte: range.from, lte: range.to } }, { createdAt: { gte: range.from, lte: range.to } }] },
    include: { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } },
    orderBy: [{ sentDate: "desc" }, { createdAt: "desc" }],
  });

  const totalCost = tickets.reduce((s, t) => s + (t.cost ? Number(t.cost) : 0), 0);
  const claims = tickets.filter((t) => t.type === "claim").length;
  const returned = tickets.filter((t) => t.status === "returned").length;
  const catMap = new Map<string, { n: number; cost: number }>();
  for (const t of tickets) {
    const k = t.asset.category.nameTh;
    const c = catMap.get(k) ?? { n: 0, cost: 0 };
    c.n++; c.cost += t.cost ? Number(t.cost) : 0;
    catMap.set(k, c);
  }
  const byCat = Array.from(catMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.n - a.n);

  const summary = [
    { label: "งานทั้งหมด", value: `${tickets.length}` },
    { label: "ซ่อม", value: `${tickets.length - claims}` },
    { label: "เคลมประกัน", value: `${claims}` },
    { label: "รับคืนแล้ว", value: `${returned}` },
    { label: "ค่าซ่อมรวม", value: formatCurrency(totalCost) },
  ];

  const pdfSpec = {
    title: "รายงานงานซ่อม / เคลม",
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT",
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
    barGroups: byCat.length ? [{ heading: "จำนวนงานแยกตามประเภท", items: byCat.slice(0, 10).map((c) => ({ name: c.name, count: c.n })) }] : undefined,
    table: {
      heading: `รายการงานซ่อม (${tickets.length})`,
      columns: ["เลขที่", "อุปกรณ์", "ประเภทงาน", "อาการ", "ร้าน", "ส่งซ่อม", "รับคืน", "ค่าซ่อม", "สถานะ"],
      colFlex: [1.1, 1.5, 0.9, 1.7, 1.1, 1, 1, 1, 0.9],
      rows: tickets.map((t) => [
        t.ticketNo,
        `${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
        t.type === "claim" ? "เคลม" : "ซ่อม",
        t.symptom ?? "-",
        t.vendorName ?? "-",
        t.sentDate ? formatDate(t.sentDate) : "-",
        t.returnedDate ? formatDate(t.returnedDate) : "-",
        t.cost != null ? formatCurrency(Number(t.cost)) : "-",
        STATUS_TH[t.status] ?? t.status,
      ]),
    },
  };

  return (
    <div className="flex flex-col p-6">
      <Link href="/repairs" className="no-print mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> กลับหน้างานซ่อม
      </Link>
      <ReportToolbar basePath="/repairs/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="repairs-report" />

      <div className="print-root mt-4 rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
        {/* หัวรายงาน */}
        <div className="mb-4 border-b border-border pb-3">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-manrope text-lg font-bold">รายงานงานซ่อม / เคลม</h1>
              <p className="text-sm text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b></p>
              <p>{range.label}</p>
              <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
            </div>
          </div>
        </div>

        {/* สรุป */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {summary.map((s) => (
            <div key={s.label} className="rounded-lg border border-border p-3">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className="font-manrope text-lg font-bold tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {/* ตามประเภท */}
        {byCat.length > 0 && (
          <div className="mb-4">
            <h2 className="mb-2 text-sm font-semibold">แยกตามประเภทอุปกรณ์</h2>
            <table className="w-full text-xs">
              <thead><tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-1.5">ประเภท</th><th className="py-1.5 text-right">จำนวนงาน</th><th className="py-1.5 text-right">ค่าซ่อมรวม</th>
              </tr></thead>
              <tbody>
                {byCat.map((c) => (
                  <tr key={c.name} className="border-b border-border/60">
                    <td className="py-1.5">{c.name}</td>
                    <td className="py-1.5 text-right tabular-nums">{c.n}</td>
                    <td className="py-1.5 text-right tabular-nums">{c.cost > 0 ? formatCurrency(c.cost) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* รายการ */}
        <h2 className="mb-2 text-sm font-semibold">รายการงานซ่อม ({tickets.length})</h2>
        <table className="w-full text-xs">
          <thead><tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-1.5">เลขที่</th><th className="py-1.5">อุปกรณ์</th><th className="py-1.5">ประเภทงาน</th>
            <th className="py-1.5">อาการ</th><th className="py-1.5">ร้าน</th><th className="py-1.5">ส่งซ่อม</th>
            <th className="py-1.5">รับคืน</th><th className="py-1.5 text-right">ค่าซ่อม</th><th className="py-1.5">สถานะ</th>
          </tr></thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id} className="border-b border-border/60 align-top">
                <td className="py-1.5 font-mono text-primary">{t.ticketNo}</td>
                <td className="py-1.5">{t.asset.assetId}<br /><span className="text-muted-foreground">{t.asset.deviceName ?? t.asset.brand ?? ""}</span></td>
                <td className="py-1.5">{t.type === "claim" ? "เคลม" : "ซ่อม"}</td>
                <td className="py-1.5 max-w-[160px]">{t.symptom ?? "-"}</td>
                <td className="py-1.5">{t.vendorName ?? "-"}</td>
                <td className="py-1.5">{t.sentDate ? formatDate(t.sentDate) : "-"}</td>
                <td className="py-1.5">{t.returnedDate ? formatDate(t.returnedDate) : "-"}</td>
                <td className="py-1.5 text-right tabular-nums">{t.cost != null ? formatCurrency(Number(t.cost)) : "-"}</td>
                <td className="py-1.5">{STATUS_TH[t.status] ?? t.status}</td>
              </tr>
            ))}
            {tickets.length === 0 && <tr><td colSpan={9} className="py-6 text-center text-muted-foreground">ไม่มีงานซ่อมในช่วงนี้</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
