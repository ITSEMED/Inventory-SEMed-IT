import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import {
  MaintenanceRiskTable,
  type RiskRow,
} from "@/components/reports/maintenance-risk-table";
import { MaintenanceForecastChart } from "@/components/reports/maintenance-forecast-chart";
import { formatCurrency } from "@/lib/utils";
import { getUsefulLife } from "@/lib/utils/depreciation";
import {
  calcRiskScore,
  forecastMaintenanceCost,
  historicalAnnualAvg,
  getMaintenanceRecommendation,
} from "@/lib/utils/maintenance";
import { ShieldAlert, Wrench, AlertTriangle, TrendingUp } from "lucide-react";
import { resolveRange } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";

export const dynamic = "force-dynamic";

const MS_PER_YEAR = 1000 * 60 * 60 * 24 * 365.25;

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: typeof Wrench;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/25 bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">
            {value}
          </p>
          {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

export default async function MaintenanceReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" });
  const tickets = await prisma.repairTicket.findMany({
    where: { createdAt: { gte: range.from, lte: range.to } },
    include: { asset: { include: { category: true } }, vendor: true },
    orderBy: { createdAt: "desc" },
  });
  const toolbar = <ReportToolbar basePath="/reports/maintenance" period={range.period} from={sp.from} to={sp.to} />;

  // ── Empty state: no repair history to analyse ──
  if (tickets.length === 0) {
    return (
      <div className="flex flex-col">
        <TopBar
          title="Predictive Maintenance"
          subtitle="วิเคราะห์ความเสี่ยง + พยากรณ์ค่าซ่อมบำรุง"
        />
        <div className="flex-1 space-y-6 p-6">
          {toolbar}
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <Wrench className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">
              ยังไม่มีข้อมูลประวัติการซ่อมในช่วงที่เลือก
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              ระบบจะวิเคราะห์ความเสี่ยงเมื่อมีข้อมูลการซ่อมสะสม
            </p>
          </Card>
        </div>
      </div>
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
        repairCount: 1,
        totalRepairCost: cost,
        lastRepairDate: t.createdAt,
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

  // ── Maintenance cost forecast ──
  const forecastInput = tickets.map((t) => ({ cost: t.cost != null ? Number(t.cost) : null, createdAt: t.createdAt }));
  const forecast = forecastMaintenanceCost(forecastInput, 3);
  const forecastChartData = forecast.map((f) => ({ year: f.year, cost: f.projectedCost }));
  const histAvg = historicalAnnualAvg(forecastInput);

  const excelRows = riskRows.map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? r.brand ?? "", "หมวด": r.category,
    "จำนวนซ่อม": r.repairCount, "ค่าซ่อมรวม": r.totalRepairCost, "อายุ(ปี)": Math.round(r.ageYears * 10) / 10,
    "คะแนนเสี่ยง": r.riskScore, "ระดับ": r.riskLevel, "คำแนะนำ": r.recommendation,
  }));

  return (
    <div className="flex flex-col">
      <TopBar
        title="Predictive Maintenance"
        subtitle="วิเคราะห์ความเสี่ยง + พยากรณ์ค่าซ่อมบำรุง"
      />
      <div className="flex-1 space-y-6 p-6">
        <ReportToolbar basePath="/reports/maintenance" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="predictive-maintenance" />
        <div className="print-root space-y-6">
        {/* ── Summary ── */}
        <section className="space-y-4">
          <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            สรุปภาพรวม
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              icon={Wrench}
              label="อุปกรณ์ที่เคยซ่อม"
              value={byAsset.size.toLocaleString("th-TH")}
              sub={`${tickets.length} ใบงาน`}
            />
            <Stat
              icon={ShieldAlert}
              label="ค่าซ่อมสะสม"
              value={formatCurrency(totalRepairCost)}
            />
            <Stat
              icon={AlertTriangle}
              label="เสี่ยงสูง (>=60)"
              value={highCount.toLocaleString("th-TH")}
              sub={`วิกฤต ${criticalCount} รายการ`}
            />
            <Stat
              icon={TrendingUp}
              label="ค่าซ่อมเฉลี่ยต่อปี"
              value={formatCurrency(histAvg)}
            />
          </div>
        </section>

        {/* ── Forecast ── */}
        <section className="space-y-4">
          <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            พยากรณ์ค่าซ่อมบำรุง
          </h2>
          <Card className="p-5">
            <p className="mb-1 font-manrope text-sm font-semibold text-foreground">
              ค่าซ่อมบำรุงที่คาดการณ์ (3 ปีข้างหน้า)
            </p>
            <p className="mb-4 text-[11px] text-muted-foreground">
              คำนวณจากแนวโน้มค่าซ่อมย้อนหลังเฉลี่ยต่อปี
            </p>
            <MaintenanceForecastChart data={forecastChartData} historicalAvg={histAvg} />
          </Card>
        </section>

        {/* ── Risk table ── */}
        <section className="space-y-4">
          <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            วิเคราะห์ความเสี่ยงรายชิ้น
          </h2>
          <MaintenanceRiskTable assets={riskRows} />
        </section>
        </div>
      </div>
    </div>
  );
}
