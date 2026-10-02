export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { PageShell } from "@/components/layout/page-shell";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { ReportDefectDialog } from "@/components/defects/report-defect-dialog";
import { DefectRowActions } from "@/components/defects/defect-row-actions";
import { formatDate, formatDateTime } from "@/lib/utils";
import { topOutlierInsight } from "@/lib/export/report-insights";
import { ORG } from "@/lib/export/pdf-theme";
import { getOperator, requireAuth, hasCap } from "@/lib/actions/_session";
import { getAssetCategories } from "@/lib/lookups";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export default async function DefectsPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  // เดิมหน้านี้ไม่มี auth guard เลย พึ่ง middleware อย่างเดียว (bypassable — CVE-2025-29927)
  await requireAuth();
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" }); // ค่าเริ่มต้น = ทั้งปี

  // operator/canReport/categories/events ไม่ขึ้นต่อกันเลย — เดิมรอทีละตัว ยิงคู่ขนานแทน
  const [operator, canReport, categories, events] = await Promise.all([
    getOperator(),
    hasCap("asset:update"),
    getAssetCategories(),
    prisma.assetMovement.findMany({
      where: { movementType: { in: ["retire", "lost"] }, movementDate: { gte: range.from, lte: range.to }, voidedAt: null },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } },
        fromDepartment: { select: { name: true } },
        fromEmployee: { select: { fullName: true } },
      },
      orderBy: { movementDate: "desc" },
    }),
  ]);

  const retired = events.filter((e) => e.movementType === "retire").length;
  const lost = events.filter((e) => e.movementType === "lost").length;

  const catMap = new Map<string, number>();
  for (const e of events) { const k = e.asset.category.nameTh; catMap.set(k, (catMap.get(k) ?? 0) + 1); }
  const byCat = Array.from(catMap.entries()).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);

  const monthMap = new Map<string, number>();
  for (const e of events) {
    const d = new Date(e.movementDate);
    const k = `${d.getFullYear()}-${d.getMonth()}`;
    monthMap.set(k, (monthMap.get(k) ?? 0) + 1);
  }
  const byMonth = Array.from(monthMap.entries())
    .map(([k, n]) => { const [y, m] = k.split("-").map(Number); return { label: `${TH_MONTHS[m]} ${y + 543}`, n, sort: y * 12 + m }; })
    .sort((a, b) => a.sort - b.sort);
  const maxMonth = Math.max(1, ...byMonth.map((m) => m.n));

  const summary: { label: string; value: string; accent: string }[] = [
    { label: "อุปกรณ์เสีย/สูญหายรวม", value: `${events.length}`, accent: "hsl(var(--violet))" },
    { label: "ชำรุด (retired)", value: `${retired}`, accent: "hsl(var(--warm))" },
    { label: "สูญหาย (lost)", value: `${lost}`, accent: "hsl(var(--destructive))" },
    { label: "ประเภทที่พบมากสุด", value: byCat[0]?.name ?? "-", accent: "hsl(var(--primary))" },
  ];

  const pdfSpec = {
    title: "รายงานอุปกรณ์ชำรุด / สูญหาย",
    org: ORG,
    docSlug: "defects",
    preparedBy: operator.name ? { name: operator.name, jobTitle: operator.jobTitle } : undefined,
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: summary.map((s) => ({ label: s.label, value: s.value })),
    callouts: topOutlierInsight(byCat.map((c) => ({ name: c.name, value: c.n })), { subject: "ประเภทที่ชำรุด/สูญหายบ่อยที่สุด" }),
    charts: [
      ...(byMonth.length ? [{ type: "column" as const, heading: "จำนวนที่เสียแยกตามเดือน", items: byMonth.map((m) => ({ name: m.label, count: m.n })) }] : []),
      ...(byCat.length ? [{ type: "donut" as const, heading: "แยกตามประเภทอุปกรณ์", items: byCat.map((c) => ({ name: c.name, count: c.n })) }] : []),
    ],
    appendix: true,
    table: {
      heading: `รายการ (${events.length})`,
      columns: ["วันที่", "Asset ID", "อุปกรณ์", "ประเภท", "สถานะ", "แผนก/ผู้ใช้เดิม", "สาเหตุ"],
      colFlex: [1.1, 1.2, 1.5, 1.2, 0.9, 1.6, 1.8],
      rows: events.map((e) => [
        formatDate(e.movementDate),
        e.asset.assetId,
        e.asset.deviceName ?? e.asset.brand ?? "-",
        e.asset.category.nameTh,
        e.movementType === "lost" ? "สูญหาย" : "ชำรุด",
        [e.fromDepartment?.name, e.fromEmployee?.fullName].filter(Boolean).join(" · ") || "-",
        e.notes ?? "-",
      ]),
    },
  };

  return (
    <PageShell title="อุปกรณ์ชำรุด / สูญหาย" subtitle="บันทึก & รายงานอุปกรณ์ที่เสีย — ออกสรุปรายเดือน/ปีได้">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <ReportToolbar basePath="/defects" period={range.period} from={sp.from} to={sp.to} pdfSpec={pdfSpec} pdfName="defects-report" />
          {canReport && <ReportDefectDialog categories={categories} />}
        </div>

        <div className="print-root overflow-hidden rounded-xl border border-border bg-card text-foreground print:border-0">
          {/* Header band */}
          <div className="relative overflow-hidden border-b-4 border-destructive/70 bg-gradient-to-r from-destructive/10 via-card to-card px-6 py-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/15 text-destructive print:border print:border-destructive/40">
                  <span className="text-xl">⚠️</span>
                </div>
                <div>
                  <h1 className="font-manrope text-xl font-bold tracking-tight">รายงานอุปกรณ์ชำรุด / สูญหาย</h1>
                  <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT</p>
                </div>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p className="inline-block rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs font-medium text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</p>
                <p className="mt-1">{range.label}</p>
                <p className="mt-0.5">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>

          <div className="p-6">
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {summary.map((s) => (
              <div key={s.label} className="relative overflow-hidden rounded-xl border border-border bg-foreground/[0.02] p-3.5 pl-4">
                <span className="absolute left-0 top-0 h-full w-1.5" style={{ background: s.accent }} />
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="mt-0.5 font-manrope text-xl font-bold tabular-nums" style={{ color: s.accent }}>{s.value}</p>
              </div>
            ))}
          </div>

          <div className="mb-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* รายเดือน */}
            <div>
              <h2 className="mb-2 text-sm font-semibold">จำนวนที่เสียแยกตามเดือน</h2>
              {byMonth.length === 0 ? <p className="text-xs text-muted-foreground">ไม่มีข้อมูล</p> : (
                <div className="space-y-1.5">
                  {byMonth.map((m) => (
                    <div key={m.label} className="flex items-center gap-2 text-xs">
                      <span className="w-24 shrink-0 text-muted-foreground">{m.label}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40"><div className="h-full rounded-full bg-destructive" style={{ width: `${(m.n / maxMonth) * 100}%` }} /></div>
                      <span className="w-6 text-right font-semibold tabular-nums">{m.n}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            {/* ตามประเภท */}
            <div>
              <h2 className="mb-2 text-sm font-semibold">แยกตามประเภทอุปกรณ์</h2>
              {byCat.length === 0 ? <p className="text-xs text-muted-foreground">ไม่มีข้อมูล</p> : (
                <div className="overflow-x-auto">
                <table className="w-full min-w-[280px] text-xs">
                  <tbody>
                    {byCat.map((c) => (
                      <tr key={c.name} className="border-b border-border/60"><td className="py-1.5">{c.name}</td><td className="py-1.5 text-right font-semibold tabular-nums">{c.n}</td></tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </div>

          <h2 className="mb-2 text-sm font-semibold">รายการ ({events.length})</h2>
          {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); เดิมไม่มี overflow-x-auto เลย
              (ปลอดภัยกับตอนพิมพ์ เพราะ globals.css บังคับ .print-root [class*="overflow-"]
              เป็น visible ตอน print อยู่แล้ว) */}
          <div className="hidden overflow-x-auto rounded-xl border border-border sm:block print:block">
            <table className="w-full min-w-[640px] text-xs">
              <thead><tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2">วันที่</th><th className="px-3 py-2">Asset ID</th><th className="px-3 py-2">อุปกรณ์</th>
                <th className="px-3 py-2">ประเภท</th><th className="px-3 py-2">สถานะ</th><th className="px-3 py-2">แผนก/ผู้ใช้เดิม</th><th className="px-3 py-2">สาเหตุ</th>
                <th className="px-3 py-2 no-print">จัดการ</th>
              </tr></thead>
              <tbody>
                {events.map((e, i) => (
                  <tr key={e.id} className={`align-top ${i % 2 ? "bg-foreground/[0.015]" : ""}`}>
                    <td className="px-3 py-2 whitespace-nowrap">{formatDate(e.movementDate)}</td>
                    <td className="px-3 py-2 font-mono text-primary">{e.asset.assetId}</td>
                    <td className="px-3 py-2">{e.asset.deviceName ?? e.asset.brand ?? "-"}</td>
                    <td className="px-3 py-2">{e.asset.category.nameTh}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${e.movementType === "lost" ? "bg-destructive/15 text-destructive" : "bg-warm/15 text-warm"}`}>
                        {e.movementType === "lost" ? "สูญหาย" : "ชำรุด"}
                      </span>
                    </td>
                    <td className="px-3 py-2">{[e.fromDepartment?.name, e.fromEmployee?.fullName].filter(Boolean).join(" · ") || "-"}</td>
                    <td className="px-3 py-2 max-w-[180px]">{e.notes ?? "-"}</td>
                    <td className="px-3 py-2 no-print">
                      <DefectRowActions id={e.id} assetTag={e.asset.assetId} notes={e.notes} movementDate={e.movementDate.toISOString()} movementType={e.movementType as "retire" | "lost"} />
                    </td>
                  </tr>
                ))}
                {events.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-muted-foreground">ไม่มีอุปกรณ์เสียในช่วงนี้</td></tr>}
              </tbody>
            </table>
          </div>

          {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน) */}
          <div className="no-print space-y-2 sm:hidden">
            {events.length === 0 ? (
              <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีอุปกรณ์เสียในช่วงนี้</p>
            ) : (
              events.map((e) => (
                <div key={e.id} className="space-y-1.5 rounded-xl border border-border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-primary">{e.asset.assetId}</span>
                    <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-2xs font-semibold ${e.movementType === "lost" ? "bg-destructive/15 text-destructive" : "bg-warm/15 text-warm"}`}>
                      {e.movementType === "lost" ? "สูญหาย" : "ชำรุด"}
                    </span>
                  </div>
                  <p className="text-sm text-foreground">{e.asset.deviceName ?? e.asset.brand ?? "-"}</p>
                  <p className="text-2xs text-muted-foreground">{e.asset.category.nameTh} · {formatDate(e.movementDate)}</p>
                  <p className="text-2xs text-muted-foreground">{[e.fromDepartment?.name, e.fromEmployee?.fullName].filter(Boolean).join(" · ") || "-"}</p>
                  {e.notes && <p className="text-2xs text-muted-foreground">{e.notes}</p>}
                  <div className="border-t border-border/60 pt-1.5">
                    <DefectRowActions id={e.id} assetTag={e.asset.assetId} notes={e.notes} movementDate={e.movementDate.toISOString()} movementType={e.movementType as "retire" | "lost"} />
                  </div>
                </div>
              ))
            )}
          </div>
          </div>
        </div>
    </PageShell>
  );
}
