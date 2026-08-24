export const dynamic = "force-dynamic";

import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { resolveRange, PERIOD_LABEL, trailingMonthsRangeTh, trailingMonthKeysTh, monthKeyTh } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { ReportStatCard } from "@/components/reports/report-stat-card";
import { RepairSubnav } from "@/components/layout/module-subnavs";
import { formatDate, formatCurrency, formatDateTime } from "@/lib/utils";
import { REPAIR_TYPE_LABEL_SHORT } from "@/lib/repair-type";
import { REPAIR_STATUS_LABEL as STATUS_TH } from "@/lib/repair-status";
import { REPAIR_OUTCOME_LABEL } from "@/lib/repair-outcome";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export default async function RepairsReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange(sp);

  // ช่วง 12 เดือนย้อนหลังสำหรับกราฟ sparkline ในการ์ดสรุป — แยกจาก range ที่ผู้ใช้เลือกบนหน้า
  // (เลือก "วันนี้" แล้วกราฟไม่ควรเหลือจุดเดียว) ดู trailingMonthsRangeTh()
  const trendWindow = trailingMonthsRangeTh(12);

  // tickets กับ visits คนละตาราง ไม่ขึ้นต่อกัน — ยิงคู่ขนาน
  const [tickets, visits, trendTickets, trendVisits, operator] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { deletedAt: null, OR: [{ sentDate: { gte: range.from, lte: range.to } }, { createdAt: { gte: range.from, lte: range.to } }] },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } },
      orderBy: [{ sentDate: "desc" }, { createdAt: "desc" }],
    }),
    prisma.maintenanceVisit.findMany({
      where: {
        deletedAt: null,
        status: { not: "cancelled" },
        OR: [
          { visitDate: { gte: range.from, lte: range.to } },
          { createdAt: { gte: range.from, lte: range.to } },
        ],
      },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } } },
      orderBy: { visitDate: "desc" },
    }),
    prisma.repairTicket.findMany({
      where: { deletedAt: null, sentDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { sentDate: true, type: true, status: true, outcome: true, cost: true },
    }),
    prisma.maintenanceVisit.findMany({
      where: { deletedAt: null, status: { not: "cancelled" }, visitDate: { gte: trendWindow.from, lte: trendWindow.to } },
      select: { visitDate: true, totalCost: true },
    }),
    getOperator(),
  ]);

  type UnifiedRow = {
    no: string; href: string; asset: string; typeLabel: string; detail: string;
    vendor: string; startDate: Date | null; endDate: Date | null;
    cost: number | null; statusLabel: string; category: string; outcomeLabel: string;
  };
  const ticketRows: UnifiedRow[] = tickets.map((t) => ({
    no: t.ticketNo,
    href: `/repairs/${t.ticketNo}`,
    asset: `${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    typeLabel: REPAIR_TYPE_LABEL_SHORT[t.type],
    detail: t.symptom ?? "-",
    vendor: t.vendorName ?? "-",
    startDate: t.sentDate ?? null,
    endDate: t.returnedDate ?? null,
    cost: t.cost != null ? Number(t.cost) : null,
    statusLabel: STATUS_TH[t.status] ?? t.status,
    category: t.asset.category.nameTh,
    outcomeLabel: t.outcome ? REPAIR_OUTCOME_LABEL[t.outcome] : "-",
  }));
  // งาน on-site (MaintenanceVisit) ไม่มี concept ผลการซ่อมแบบมีโครงสร้าง (คนละโมเดลกับ RepairTicket)
  const visitRows: UnifiedRow[] = visits.map((v) => ({
    no: v.visitNo,
    href: `/maintenance/${v.visitNo}`,
    asset: `${v.asset.assetId} ${v.asset.deviceName ?? v.asset.brand ?? ""}`.trim(),
    typeLabel: v.kind === "corrective" ? "on-site ซ่อมเสีย" : "on-site บำรุงรักษา",
    detail: v.workSummary ?? "-",
    vendor: v.vendorName ?? v.technicianName ?? "-",
    startDate: v.visitDate,
    endDate: v.status === "completed" ? v.visitDate : null,
    cost: v.totalCost != null ? Number(v.totalCost) : null,
    statusLabel: v.status === "completed" ? "เสร็จสิ้น" : "กำลังดำเนินการ",
    category: v.asset.category.nameTh,
    outcomeLabel: "-",
  }));
  const rows = [...ticketRows, ...visitRows];

  const totalCost = rows.reduce((s, r) => s + (r.cost ?? 0), 0);
  const claims = rows.filter((r) => r.typeLabel === "เคลม").length;
  const returned = tickets.filter((t) => t.status === "returned").length;
  const catMap = new Map<string, { n: number; cost: number }>();
  for (const r of rows) {
    const k = r.category;
    const c = catMap.get(k) ?? { n: 0, cost: 0 };
    c.n++; c.cost += r.cost ?? 0;
    catMap.set(k, c);
  }
  const byCat = Array.from(catMap.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.n - a.n);

  const monthMap = new Map<string, number>();
  for (const r of rows) {
    if (!r.startDate) continue;
    const d = new Date(r.startDate);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    monthMap.set(k, (monthMap.get(k) ?? 0) + 1);
  }
  const byMonth = Array.from(monthMap.entries())
    .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
    .sort((a, b) => a.sort - b.sort);

  const unrepairable = tickets.filter((t) => t.outcome === "unrepairable").length;

  // แนวโน้มรายเดือน 12 เดือนล่าสุด (สำหรับ sparkline การ์ดสรุป) — bucket ตาม sentDate/visitDate เดียวกับ byMonth ด้านบน
  const trendMonths = trailingMonthKeysTh(12);
  const monthIndex = new Map(trendMonths.map((m, i) => [m.key, i]));
  const zeroSeries = () => trendMonths.map(() => 0);
  const totalSeries = zeroSeries(), repairSeries = zeroSeries(), claimSeries = zeroSeries();
  const returnedSeries = zeroSeries(), unrepairableSeries = zeroSeries(), costSeries = zeroSeries();
  for (const t of trendTickets) {
    if (!t.sentDate) continue;
    const idx = monthIndex.get(monthKeyTh(t.sentDate).key);
    if (idx === undefined) continue;
    totalSeries[idx]++;
    if (REPAIR_TYPE_LABEL_SHORT[t.type] === "เคลม") claimSeries[idx]++; else repairSeries[idx]++;
    if (t.status === "returned") returnedSeries[idx]++;
    if (t.outcome === "unrepairable") unrepairableSeries[idx]++;
    costSeries[idx] += t.cost != null ? Number(t.cost) : 0;
  }
  for (const v of trendVisits) {
    const idx = monthIndex.get(monthKeyTh(v.visitDate).key);
    if (idx === undefined) continue;
    totalSeries[idx]++; repairSeries[idx]++;
    costSeries[idx] += v.totalCost != null ? Number(v.totalCost) : 0;
  }
  const toTrend = (series: number[]) => trendMonths.map((m, i) => ({ key: m.key, label: m.label, value: series[i] }));

  const summary = [
    { label: "งานทั้งหมด", value: `${rows.length}`, accent: "hsl(var(--violet))", trend: toTrend(totalSeries), direction: "neutral" as const },
    { label: "ซ่อม", value: `${rows.length - claims}`, accent: "hsl(var(--primary))", trend: toTrend(repairSeries), direction: "neutral" as const },
    { label: "เคลมประกัน", value: `${claims}`, accent: "hsl(var(--violet))", trend: toTrend(claimSeries), direction: "neutral" as const },
    { label: "รับคืนแล้ว", value: `${returned}`, accent: "hsl(var(--primary))", trend: toTrend(returnedSeries), direction: "goodUp" as const },
    { label: "ซ่อมไม่ได้", value: `${unrepairable}`, accent: "hsl(var(--destructive))", trend: toTrend(unrepairableSeries), direction: "goodDown" as const },
    { label: "ค่าซ่อมรวม", value: formatCurrency(totalCost), accent: "hsl(var(--warm))", trend: toTrend(costSeries), direction: "goodDown" as const },
  ];

  const pdfSpec = {
    title: "รายงานงานซ่อม / บำรุงรักษา",
    org: ORG,
    docSlug: "repairs",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
    callouts: topOutlierInsight(
      byCat.map((c) => ({ name: c.name, value: c.cost })),
      { subject: "หมวดที่มีค่าซ่อมสูงสุด", unit: "บาท" }
    ),
    charts: [
      ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนงานซ่อมรายเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
      ...(byCat.length ? [{ type: "ranked" as const, heading: "จำนวนงานแยกตามประเภทอุปกรณ์", items: byCat.slice(0, 10).map((c) => ({ name: c.name, count: c.n })) }] : []),
    ],
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการงานซ่อม (${rows.length})`,
      columns: ["เลขที่", "อุปกรณ์", "ประเภท", "รายละเอียด", "ร้าน/ช่าง", "เริ่ม", "เสร็จ", "ค่าใช้จ่าย", "สถานะ", "ผลการซ่อม"],
      colFlex: [1.1, 1.5, 0.9, 1.7, 1.1, 1, 1, 1, 0.9, 1.2],
      rows: rows.map((r) => [
        r.no,
        r.asset,
        r.typeLabel,
        r.detail,
        r.vendor,
        r.startDate ? formatDate(r.startDate) : "-",
        r.endDate ? formatDate(r.endDate) : "-",
        r.cost != null ? formatCurrency(r.cost) : "-",
        r.statusLabel,
        r.outcomeLabel,
      ]),
    },
  };

  return (
    <div className="flex flex-col p-6">
      <div className="no-print mb-3"><RepairSubnav /></div>
      <ReportToolbar basePath="/repairs/report" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="repairs-report" />

      <div className="print-root mt-4 rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
        {/* หัวรายงาน */}
        <div className="mb-4 border-b border-border pb-3">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="font-manrope text-lg font-bold">รายงานงานซ่อม / บำรุงรักษา</h1>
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
            <ReportStatCard key={s.label} label={s.label} value={s.value} accent={s.accent} trend={s.trend} direction={s.direction} />
          ))}
        </div>

        {/* ตามประเภท */}
        {byCat.length > 0 && (
          <div className="mb-4">
            <h2 className="mb-2 text-sm font-semibold">แยกตามประเภทอุปกรณ์</h2>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[360px] text-xs">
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
          </div>
        )}

        {/* รายการ */}
        <h2 className="mb-2 text-sm font-semibold">รายการงานซ่อม ({rows.length})</h2>
        {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); 9 คอลัมน์ไม่มี wrapper เลยเดิม
            ล้นจอมือถือแน่นอน — .print-root [class*="overflow-"] ใน globals.css คลาย overflow
            กลับเป็น visible ตอนพิมพ์ให้เองแล้ว ไม่กระทบการพิมพ์ */}
        <div className="hidden overflow-x-auto sm:block print:block">
        <table className="w-full min-w-[680px] text-xs">
          <thead><tr className="border-b border-border text-left text-muted-foreground">
            <th className="py-1.5">เลขที่</th><th className="py-1.5">อุปกรณ์</th><th className="py-1.5">ประเภท</th>
            <th className="py-1.5">รายละเอียด</th><th className="py-1.5">ร้าน/ช่าง</th><th className="py-1.5">เริ่ม</th>
            <th className="py-1.5">เสร็จ</th><th className="py-1.5 text-right">ค่าใช้จ่าย</th><th className="py-1.5">สถานะ</th>
            <th className="py-1.5">ผลการซ่อม</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.no}-${i}`} className="border-b border-border/60 align-top">
                <td className="py-1.5 font-mono text-primary">
                  <Link href={r.href} className="hover:underline">{r.no}</Link>
                </td>
                <td className="py-1.5">{r.asset}</td>
                <td className="py-1.5">{r.typeLabel}</td>
                <td className="py-1.5 max-w-[160px]">{r.detail}</td>
                <td className="py-1.5">{r.vendor}</td>
                <td className="py-1.5">{r.startDate ? formatDate(r.startDate) : "-"}</td>
                <td className="py-1.5">{r.endDate ? formatDate(r.endDate) : "-"}</td>
                <td className="py-1.5 text-right tabular-nums">{r.cost != null ? formatCurrency(r.cost) : "-"}</td>
                <td className="py-1.5">{r.statusLabel}</td>
                <td className="py-1.5">{r.outcomeLabel}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-muted-foreground">ไม่มีงานซ่อมในช่วงนี้</td></tr>}
          </tbody>
        </table>
        </div>

        {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
        <div className="no-print space-y-2 sm:hidden">
          {rows.length === 0 ? (
            <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีงานซ่อมในช่วงนี้</p>
          ) : (
            rows.map((r, i) => (
              <div key={`${r.no}-${i}`} className="space-y-1.5 rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Link href={r.href} className="font-mono text-xs text-primary hover:underline">{r.no}</Link>
                  <span className="shrink-0 text-2xs text-muted-foreground">{r.statusLabel}</span>
                </div>
                <p className="text-sm text-foreground">{r.asset}</p>
                <p className="text-2xs text-muted-foreground">{r.typeLabel} · {r.vendor}</p>
                <p className="text-2xs text-muted-foreground">{r.detail}</p>
                <p className="flex items-center justify-between border-t border-border/60 pt-1.5 text-2xs text-muted-foreground">
                  <span>{r.startDate ? formatDate(r.startDate) : "-"} – {r.endDate ? formatDate(r.endDate) : "-"}</span>
                  <span className="font-semibold tabular-nums text-foreground">{r.cost != null ? formatCurrency(r.cost) : "-"}</span>
                </p>
                {r.outcomeLabel !== "-" && <p className="text-2xs text-muted-foreground">ผลการซ่อม: {r.outcomeLabel}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
