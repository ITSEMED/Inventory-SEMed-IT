import { pdfCellText } from "@/lib/export/pdf-cell";
import { prisma } from "@/lib/prisma";
import {
  MaintenanceRiskTable,
  type RiskRow,
} from "@/components/reports/maintenance-risk-table";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { CHART_TONE } from "@/lib/chart-colors";
import { getUsefulLife } from "@/lib/utils/depreciation";
import {
  calcRiskScore,
  forecastMaintenanceCost,
  historicalAnnualAvg,
  getMaintenanceRecommendation,
} from "@/lib/utils/maintenance";
import { pendingShareInsight } from "@/lib/export/report-insights";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { NxReportToolbar } from "@/components/reports/nx-report-toolbar";
import { ReportPage } from "@/components/reports/nx-report-page";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator } from "@/lib/actions/_session";

export const dynamic = "force-dynamic";

const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;

export default async function MaintenanceReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  // tickets กับ visits คนละตาราง ไม่ขึ้นต่อกัน — ยิงคู่ขนาน
  const [tickets, visits, operator] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { status: { not: "cancelled" }, deletedAt: null, createdAt: { gte: range.from, lte: range.to } },
      include: { asset: { include: { category: true, networkDetails: { select: { ipAddress: true } } } }, vendor: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.maintenanceVisit.findMany({
      where: {
        deletedAt: null,
        status: { not: "cancelled" },
        visitDate: { gte: range.from, lte: range.to },
      },
      include: { asset: { include: { category: true, networkDetails: { select: { ipAddress: true } } } } },
      orderBy: { visitDate: "desc" },
    }),
    getOperator(),
  ]);
  const TITLE = "Predictive Maintenance";
  const SUBTITLE = "วิเคราะห์ความเสี่ยง + พยากรณ์ค่าซ่อมบำรุง";
  const rangeLabel = `${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`;

  // ── Empty state: no repair history to analyse ──
  if (tickets.length === 0 && visits.length === 0) {
    return (
      <ReportPage className="nxmn" title={TITLE} subtitle={SUBTITLE} sub={rangeLabel}>
        <NxReportToolbar basePath="/reports/maintenance" period={range.period} from={sp.from} to={sp.to} />
        <section className="nx-card nx-still nxrt-pad">
          <div className="nxdm-empty">
            <b>ยังไม่มีข้อมูลประวัติการซ่อมในช่วงที่เลือก</b>
            ระบบจะวิเคราะห์ความเสี่ยงเมื่อมีข้อมูลการซ่อมสะสม
          </div>
        </section>
      </ReportPage>
    );
  }

  // ── Aggregate per asset ──
  interface Agg {
    assetId: string;
    deviceName: string | null;
    brand: string | null;
    category: string;
    categoryCode: string;
    itemType: string | null;
    purchasePrice: number | null;
    warrantyEnd: Date | null;
    status: string;
    dateAdded: Date | null;
    serialNo: string | null;
    ip: string | null;
    repairCount: number;
    totalRepairCost: number;
    lastRepairDate: Date | null;
  }

  const byAsset = new Map<number, Agg>();
  let totalRepairCost = 0;

  for (const t of tickets) {
    const cost = t.cost != null ? Number(t.cost) : 0;
    totalRepairCost += cost;
    const a = t.asset;
    const existing = byAsset.get(t.assetId);
    if (existing) {
      existing.repairCount += 1;
      existing.totalRepairCost += cost;
      if (!existing.lastRepairDate || t.createdAt > existing.lastRepairDate) {
        existing.lastRepairDate = t.createdAt;
      }
    } else {
      byAsset.set(t.assetId, {
        assetId: a.assetId,
        deviceName: a.deviceName,
        brand: a.brand,
        category: a.category.nameTh,
        categoryCode: a.category.code,
        itemType: a.itemType,
        purchasePrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
        warrantyEnd: a.warrantyEnd,
        status: a.status,
        dateAdded: a.dateAdded,
        serialNo: a.serialNo,
        ip: a.networkDetails?.ipAddress ?? null,
        repairCount: 1,
        totalRepairCost: cost,
        lastRepairDate: t.createdAt,
      });
    }
  }

  // Fold period-scoped maintenance visits into per-asset cost + frequency.
  // Cost counts both kinds; only corrective adds to repair frequency. Assets with
  // visits but no repair tickets get a fresh entry so they are still risk-scored.
  for (const v of visits) {
    const cost = v.totalCost != null ? Number(v.totalCost) : 0;
    totalRepairCost += cost;
    const isCorrective = v.kind === "corrective";
    const a = v.asset;
    const existing = byAsset.get(v.assetId);
    if (existing) {
      existing.totalRepairCost += cost;
      if (isCorrective) existing.repairCount += 1;
      if (!existing.lastRepairDate || v.visitDate > existing.lastRepairDate) {
        existing.lastRepairDate = v.visitDate;
      }
    } else {
      byAsset.set(v.assetId, {
        assetId: a.assetId,
        deviceName: a.deviceName,
        brand: a.brand,
        category: a.category.nameTh,
        categoryCode: a.category.code,
        itemType: a.itemType,
        purchasePrice: a.purchasePrice != null ? Number(a.purchasePrice) : null,
        warrantyEnd: a.warrantyEnd,
        status: a.status,
        dateAdded: a.dateAdded,
        serialNo: a.serialNo,
        ip: a.networkDetails?.ipAddress ?? null,
        repairCount: isCorrective ? 1 : 0,
        totalRepairCost: cost,
        lastRepairDate: v.visitDate,
      });
    }
  }

  // ── Compute risk scores ──
  const now = Date.now();
  const riskRows: RiskRow[] = [];

  for (const agg of byAsset.values()) {
    const usefulLife = getUsefulLife(agg.categoryCode, agg.itemType);
    const ageYears = agg.dateAdded
      ? (now - agg.dateAdded.getTime()) / MS_PER_YEAR
      : 0;
    const ageRatio = usefulLife > 0 ? ageYears / usefulLife : 0;

    const risk = calcRiskScore(
      {
        purchasePrice: agg.purchasePrice,
        warrantyEnd: agg.warrantyEnd,
        status: agg.status,
      },
      agg.repairCount,
      agg.totalRepairCost,
      ageYears,
      usefulLife,
    );

    riskRows.push({
      assetId: agg.assetId,
      deviceName: agg.deviceName,
      brand: agg.brand,
      category: agg.category,
      serialNo: agg.serialNo,
      ip: agg.ip,
      repairCount: agg.repairCount,
      totalRepairCost: agg.totalRepairCost,
      ageYears,
      riskScore: risk.score,
      riskLevel: risk.level,
      recommendation: getMaintenanceRecommendation(
        risk.level,
        ageRatio,
        agg.repairCount,
      ),
    });
  }

  const criticalCount = riskRows.filter((r) => r.riskLevel === "critical").length;
  const highCount = riskRows.filter((r) => r.riskScore >= 60).length;
  const RISK_LEVEL_TH: Record<string, string> = { critical: "วิกฤต", high: "สูง", medium: "ปานกลาง", low: "ต่ำ" };
  const riskTone: "ok" | "warn" | "critical" = criticalCount > 0 ? "critical" : highCount > 0 ? "warn" : "ok";
  const byRiskLevel = (["critical", "high", "medium", "low"] as const)
    .map((lv) => ({ name: RISK_LEVEL_TH[lv], count: riskRows.filter((r) => r.riskLevel === lv).length }));

  // ── Maintenance cost forecast ──
  const forecastInput = [
    ...tickets.map((t) => ({ cost: t.cost != null ? Number(t.cost) : null, createdAt: t.createdAt })),
    ...visits.map((v) => ({ cost: v.totalCost != null ? Number(v.totalCost) : null, createdAt: v.visitDate })),
  ];
  const forecast = forecastMaintenanceCost(forecastInput, 3);
  const forecastChartData = forecast.map((f) => ({ year: f.year, cost: f.projectedCost }));
  const histAvg = historicalAnnualAvg(forecastInput);

  const excelRows = riskRows.map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? r.brand ?? "", "หมวด": r.category,
    "จำนวนซ่อม": r.repairCount, "ค่าซ่อมรวม": r.totalRepairCost, "อายุ(ปี)": Math.round(r.ageYears * 10) / 10,
    "คะแนนเสี่ยง": r.riskScore, "ระดับ": r.riskLevel, "คำแนะนำ": r.recommendation,
  }));

  const riskSorted = [...riskRows].sort((a, b) => b.riskScore - a.riskScore);

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  // Asset ID / อุปกรณ์ / หมวด / จำนวนซ่อม / ค่าซ่อมรวม / อายุ(ปี) / คะแนนเสี่ยง / ระดับ / คำแนะนำ
  const pdfColFlex = [1, 1.7, 1.1, 0.9, 1.1, 0.8, 1, 0.9, 2.2];
  const pdfSpec = {
    title: "รายงาน Predictive Maintenance · วิเคราะห์ความเสี่ยง",
    org: ORG,
    docSlug: "maintenance",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: [
      { label: "อุปกรณ์ที่เคยซ่อม", value: `${riskRows.length}` },
      { label: "ค่าซ่อมสะสม", value: formatCurrency(totalRepairCost) },
      { label: "เสี่ยงสูง (≥60)", value: `${highCount} · วิกฤต ${criticalCount}`, tone: riskTone },
      { label: "ค่าซ่อมเฉลี่ย/ปี", value: formatCurrency(histAvg) },
    ],
    callouts: pendingShareInsight(criticalCount, riskRows.length, { subject: "อุปกรณ์ที่มีความเสี่ยงวิกฤต" }),
    charts: [
      ...(riskSorted.length ? [{ type: "ranked" as const, heading: "อุปกรณ์เสี่ยงสูงสุด (คะแนน)", items: riskSorted.slice(0, 10).map((r) => ({ name: r.assetId, count: r.riskScore })) }] : []),
      { type: "donut" as const, heading: "สัดส่วนระดับความเสี่ยง", items: byRiskLevel },
    ],
    appendix: true,
    appendixOrientation: "landscape" as const,
    table: {
      heading: `รายการความเสี่ยง (${excelRows.length})`,
      columns: pdfCols,
      colFlex: pdfColFlex,
      rows: excelRows.map((r) => pdfCols.map((c) => pdfCellText((r as Record<string, unknown>)[c]))),
    },
  };

  // สเกลของแถบพยากรณ์ — ค่ามากสุดระหว่างค่าที่คาดการณ์กับค่าเฉลี่ยย้อนหลัง (เส้นประ) เต็มความกว้าง
  const forecastMax = Math.max(1, histAvg, ...forecast.map((f) => f.projectedCost));

  return (
    <ReportPage className="nxmn" title={TITLE} subtitle={SUBTITLE}
      sub={`${rangeLabel} · ${riskRows.length.toLocaleString("th-TH")} เครื่อง`}>
      <NxReportToolbar basePath="/reports/maintenance" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="predictive-maintenance" pdfSpec={pdfSpec} pdfName="predictive-maintenance" />
      <div className="screen-only nxmn-screen">
        <MaintenanceRiskTable
          assets={riskRows}
          summary={{ assetCount: byAsset.size, ticketCount: tickets.length, totalRepairCost, historicalAvg: histAvg }}
          forecast={
            /* ── Forecast ── */
            <div className="nxdm-sec">
              <h2>พยากรณ์ค่าซ่อมบำรุง</h2>
              <section className="nx-card nx-still nxmn-fc">
                <h3>
                  ค่าซ่อมบำรุงที่คาดการณ์ (3 ปีข้างหน้า)
                  <small>คำนวณจากแนวโน้มค่าซ่อมย้อนหลังเฉลี่ยต่อปี</small>
                </h3>
                {forecastChartData.length === 0 ? (
                  <div className="nxdm-empty">ไม่มีข้อมูลพยากรณ์ค่าซ่อมบำรุง</div>
                ) : (
                  <>
                    <ul className="nxmn-bars" data-c={CHART_TONE.forecast}>
                      {forecastChartData.map((f) => (
                        <li key={f.year}>
                          <span>พ.ศ. {f.year + 543}</span>
                          <div className="nxmn-track" aria-hidden="true">
                            <i style={{ ["--p" as string]: `${Math.min(100, (f.cost / forecastMax) * 100)}%` }} />
                            {histAvg > 0 && <em style={{ ["--avg" as string]: `${Math.min(100, (histAvg / forecastMax) * 100)}%` }} />}
                          </div>
                          <b>{formatCurrency(f.cost)}</b>
                        </li>
                      ))}
                    </ul>
                    {histAvg > 0 && <p className="nxmn-key"><i aria-hidden="true" />เส้นประ = เฉลี่ยย้อนหลัง {formatCurrency(histAvg)} ต่อปี</p>}
                  </>
                )}
              </section>
            </div>
          }
        />
      </div>

        {/* ── เวอร์ชันพิมพ์ PDF (ตารางล้วน ไม่มีกราฟ) ── */}
        <div className="print-only print-root">
          <div className="mb-4 border-b-2 border-primary/50 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงาน Predictive Maintenance · วิเคราะห์ความเสี่ยง</h1>
                <p className="text-sm text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b> · {range.label}</p>
                <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-4 gap-2 text-center text-xs">
            {[
              { l: "อุปกรณ์ที่เคยซ่อม", v: `${byAsset.size} (${tickets.length} ใบงาน)` },
              { l: "ค่าซ่อมสะสม", v: formatCurrency(totalRepairCost) },
              { l: "เสี่ยงสูง (≥60)", v: `${highCount} · วิกฤต ${criticalCount}` },
              { l: "ค่าซ่อมเฉลี่ย/ปี", v: formatCurrency(histAvg) },
            ].map((s) => (
              <div key={s.l} className="rounded-lg border border-border p-2">
                <p className="text-2xs text-muted-foreground">{s.l}</p>
                <p className="font-manrope text-sm font-bold">{s.v}</p>
              </div>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold">พยากรณ์ค่าซ่อมบำรุง (3 ปีข้างหน้า)</h2>
          <table className="mb-4 w-1/2 text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground"><th className="py-1">ปี</th><th className="py-1 text-right">ค่าซ่อมที่คาดการณ์</th></tr></thead>
            <tbody>
              {forecast.map((f) => (
                <tr key={f.year} className="border-b border-border/50">
                  <td className="py-1">{f.year}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(f.projectedCost)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="mb-2 text-sm font-semibold">วิเคราะห์ความเสี่ยงรายชิ้น ({riskSorted.length})</h2>
          <table className="w-full text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1">Asset ID</th><th className="py-1">อุปกรณ์</th><th className="py-1">SN / IP</th><th className="py-1">หมวด</th>
              <th className="py-1 text-right">ซ่อม</th><th className="py-1 text-right">ค่าซ่อม</th><th className="py-1 text-right">อายุ(ปี)</th><th className="py-1 text-right">คะแนน</th><th className="py-1">ระดับ</th><th className="py-1">คำแนะนำ</th>
            </tr></thead>
            <tbody>
              {riskSorted.map((r) => (
                <tr key={r.assetId} className="border-b border-border/50">
                  <td className="py-1 font-mono text-primary">{r.assetId}</td>
                  <td className="py-1">{r.deviceName ?? r.brand ?? "-"}</td>
                  <td className="py-1">{r.serialNo ?? r.ip ?? "-"}</td>
                  <td className="py-1">{r.category}</td>
                  <td className="py-1 text-right tabular-nums">{r.repairCount}</td>
                  <td className="py-1 text-right tabular-nums">{formatCurrency(r.totalRepairCost)}</td>
                  <td className="py-1 text-right tabular-nums">{Math.round(r.ageYears * 10) / 10}</td>
                  <td className="py-1 text-right tabular-nums">{r.riskScore}</td>
                  <td className="py-1">{r.riskLevel}</td>
                  <td className="py-1">{r.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
    </ReportPage>
  );
}
