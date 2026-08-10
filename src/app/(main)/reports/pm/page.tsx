import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { Card } from "@/components/ui/card";
import { DataTable, type Column } from "@/components/ui/data-table";
import { BarReport, PieReport } from "@/components/reports/lazy-charts";
import { formatDate, formatDateTime, cn } from "@/lib/utils";
import { ClipboardCheck, CheckCircle2, XCircle, ClipboardX } from "lucide-react";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";

export const dynamic = "force-dynamic";

type InspectionRow = {
  id: number;
  assetId: string;
  deviceName: string | null;
  departmentName: string | null;
  inspectionDate: Date | null;
  inspectorName: string | null;
  result: string | null;
  notes: string | null;
};

function Stat({
  icon: Icon, label, value, sub, tone = "primary",
}: {
  icon: typeof ClipboardCheck; label: string; value: string; sub?: string; tone?: "primary" | "destructive";
}) {
  return (
    <Card className="surface-interactive p-5">
      <div className="flex items-center gap-3">
        <div className={cn(
          "flex h-10 w-10 items-center justify-center rounded-xl border",
          tone === "destructive" ? "border-destructive/25 bg-destructive/10" : "border-primary/25 bg-primary/10"
        )}>
          <Icon className={cn("h-5 w-5", tone === "destructive" ? "text-destructive" : "text-primary")} />
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
    </Card>
  );
}

export default async function PmReportPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "fiscal" });
  const toolbar = <ReportToolbar basePath="/reports/pm" period={range.period} from={sp.from} to={sp.to} />;

  const [inspections, activeAssetCount] = await Promise.all([
    prisma.assetInspection.findMany({
      where: { inspectionDate: { gte: range.from, lte: range.to } },
      include: {
        asset: { select: { assetId: true, deviceName: true, department: { select: { name: true } } } },
        inspector: { select: { fullName: true } },
      },
      orderBy: { inspectionDate: "desc" },
    }),
    prisma.asset.count({ where: { status: "active" } }),
  ]);

  if (inspections.length === 0) {
    return (
      <div className="flex flex-col">
        <TopBar title="ผลตรวจ PM ประจำปี" subtitle="สรุปผลตรวจอุปกรณ์ให้ผู้บริหารรับทราบ" />
        <div className="flex-1 space-y-6 p-6">
          {toolbar}
          <Card className="flex flex-col items-center justify-center gap-3 p-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
              <ClipboardCheck className="h-6 w-6 text-primary" />
            </div>
            <p className="font-manrope text-sm font-semibold text-foreground">ยังไม่มีผลตรวจ PM ในช่วงที่เลือก</p>
            <p className="max-w-md text-xs text-muted-foreground">
              ผลตรวจจะถูกบันทึกอัตโนมัติทุกครั้งที่ปิดงาน PM ในหน้า &ldquo;งาน PM&rdquo;
            </p>
          </Card>
        </div>
      </div>
    );
  }

  const rows: InspectionRow[] = inspections.map((i) => ({
    id: i.id,
    assetId: i.asset.assetId,
    deviceName: i.asset.deviceName,
    departmentName: i.asset.department?.name ?? null,
    inspectionDate: i.inspectionDate,
    inspectorName: i.inspector?.fullName ?? null,
    result: i.result,
    notes: i.notes,
  }));

  const passCount = rows.filter((r) => r.result === "ผ่าน").length;
  const failCount = rows.filter((r) => r.result === "ไม่ผ่าน").length;
  const inspectedAssetCount = new Set(rows.map((r) => r.assetId)).size;
  // เทียบกับอุปกรณ์ active ทั้งหมด — ไม่ใช่แค่ในช่วงที่กรอง เพราะ "ยังไม่ตรวจ" ต้องมองทั้งระบบ
  const notInspectedCount = Math.max(0, activeAssetCount - inspectedAssetCount);

  const resultDonut = [
    { name: "ผ่าน", value: passCount },
    { name: "ไม่ผ่าน", value: failCount },
  ].filter((d) => d.value > 0);

  // จำนวนตรวจแยกตามแผนก (top 10) — ให้เห็นว่าแผนกไหนยังตรวจไม่ครบ
  const byDept = new Map<string, number>();
  for (const r of rows) {
    const key = r.departmentName ?? "ไม่ระบุแผนก";
    byDept.set(key, (byDept.get(key) ?? 0) + 1);
  }
  const deptBarData = [...byDept.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  // ผ่าน/ไม่ผ่านแยกตามแผนก (top 10 ตามจำนวนตรวจรวม) — สำหรับ StackedBar ใน PDF
  const deptResultMap = new Map<string, { pass: number; fail: number }>();
  for (const r of rows) {
    const key = r.departmentName ?? "ไม่ระบุแผนก";
    const cur = deptResultMap.get(key) ?? { pass: 0, fail: 0 };
    if (r.result === "ผ่าน") cur.pass++; else if (r.result === "ไม่ผ่าน") cur.fail++;
    deptResultMap.set(key, cur);
  }
  const deptStackedData = deptBarData.map((d) => {
    const r = deptResultMap.get(d.name) ?? { pass: 0, fail: 0 };
    return { name: d.name, segments: [{ label: "ผ่าน", count: r.pass }, { label: "ไม่ผ่าน", count: r.fail }] };
  });

  const excelRows = rows.map((r) => ({
    "Asset ID": r.assetId, "อุปกรณ์": r.deviceName ?? "", "แผนก": r.departmentName ?? "ไม่ระบุแผนก",
    "วันที่ตรวจ": r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-",
    "ผู้ตรวจ": r.inspectorName ?? "-", "ผลตรวจ": r.result ?? "-", "หมายเหตุ": r.notes ?? "",
  }));

  const pdfCols = excelRows.length ? Object.keys(excelRows[0]) : [];
  const pdfSpec = {
    title: "รายงานผลตรวจ PM ประจำปี",
    org: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ · ระบบทรัพย์สิน IT",
    generatedAt: formatDateTime(new Date()),
    filterSummary: `ช่วงเวลา: ${PERIOD_LABEL[range.period] ?? "กำหนดเอง"} · ${range.label}`,
    logo: true,
    kpis: [
      { label: "ตรวจแล้ว (อุปกรณ์)", value: `${inspectedAssetCount}` },
      { label: "ผ่าน", value: `${passCount}` },
      { label: "ไม่ผ่าน", value: `${failCount}` },
      { label: "ยังไม่ตรวจ", value: `${notInspectedCount}` },
    ],
    charts: [
      { type: "gauge" as const, heading: "ตรวจครบแล้ว", value: activeAssetCount > 0 ? Math.round((inspectedAssetCount / activeAssetCount) * 100) : 0 },
      ...(deptStackedData.length ? [{ type: "stacked" as const, heading: "ผ่าน/ไม่ผ่านแยกตามแผนก (Top 10)", rows: deptStackedData, seriesLabels: ["ผ่าน", "ไม่ผ่าน"] }] : []),
    ],
    appendix: true,
    table: {
      heading: `รายการผลตรวจ (${excelRows.length})`,
      columns: pdfCols,
      rows: excelRows.map((r) => pdfCols.map((c) => String((r as Record<string, unknown>)[c] ?? ""))),
    },
  };

  const columns: Column<InspectionRow>[] = [
    {
      key: "assetId", label: "Asset ID", fixed: true, sortable: true, sortValue: (r) => r.assetId, filterText: (r) => r.assetId,
      render: (r) => <a href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</a>,
    },
    {
      key: "deviceName", label: "อุปกรณ์", sortable: true, sortValue: (r) => r.deviceName ?? "", filterText: (r) => r.deviceName ?? "",
      render: (r) => <span className="text-foreground">{r.deviceName ?? "-"}</span>,
    },
    {
      key: "departmentName", label: "แผนก", sortable: true, sortValue: (r) => r.departmentName ?? "", filterText: (r) => r.departmentName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.departmentName ?? "ไม่ระบุแผนก"}</span>,
    },
    {
      key: "inspectionDate", label: "วันที่ตรวจ", sortable: true, sortValue: (r) => r.inspectionDate?.getTime() ?? 0,
      render: (r) => <span className="text-xs text-muted-foreground">{r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-"}</span>,
    },
    {
      key: "inspectorName", label: "ผู้ตรวจ", sortable: true, sortValue: (r) => r.inspectorName ?? "", filterText: (r) => r.inspectorName ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.inspectorName ?? "-"}</span>,
    },
    {
      key: "result", label: "ผลตรวจ", sortable: true, sortValue: (r) => r.result ?? "",
      filterText: (r) => r.result ?? "",
      render: (r) => (
        <span className={cn(
          "rounded-md px-1.5 py-0.5 text-2xs font-medium",
          r.result === "ไม่ผ่าน" ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        )}>
          {r.result ?? "-"}
        </span>
      ),
    },
    {
      key: "notes", label: "หมายเหตุ", defaultHidden: true, filterText: (r) => r.notes ?? "",
      render: (r) => <span className="text-xs text-muted-foreground">{r.notes ?? "-"}</span>,
    },
  ];

  return (
    <div className="flex flex-col">
      <div className="no-print"><TopBar title="ผลตรวจ PM ประจำปี" subtitle="สรุปผลตรวจอุปกรณ์ให้ผู้บริหารรับทราบ" /></div>
      <div className="flex-1 space-y-6 p-6">
        <ReportToolbar basePath="/reports/pm" period={range.period} from={sp.from} to={sp.to} excelRows={excelRows} excelName="pm-inspections" pdfSpec={pdfSpec} pdfName="pm-inspections" />
        <div className="screen-only space-y-6">
          {/* ── Summary ── */}
          <section className="space-y-4">
            <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">สรุปภาพรวม</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat icon={ClipboardCheck} label="ตรวจแล้ว (อุปกรณ์)" value={inspectedAssetCount.toLocaleString("th-TH")} sub={`${rows.length} ครั้ง`} />
              <Stat icon={CheckCircle2} label="ผ่าน" value={passCount.toLocaleString("th-TH")} />
              <Stat icon={XCircle} label="ไม่ผ่าน" value={failCount.toLocaleString("th-TH")} tone="destructive" />
              <Stat icon={ClipboardX} label="ยังไม่ตรวจ" value={notInspectedCount.toLocaleString("th-TH")} sub={`จาก ${activeAssetCount} เครื่องที่ใช้งานอยู่`} />
            </div>
          </section>

          {/* ── Charts ── */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <p className="mb-1 font-manrope text-sm font-semibold text-foreground">สัดส่วนผลตรวจ</p>
              <p className="mb-4 text-xs text-muted-foreground">ผ่าน / ไม่ผ่าน ในช่วงที่เลือก</p>
              {resultDonut.length > 0 ? <PieReport data={resultDonut} height={240} /> : <p className="py-10 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>}
            </Card>
            <Card className="p-5">
              <p className="mb-1 font-manrope text-sm font-semibold text-foreground">จำนวนตรวจแยกตามแผนก</p>
              <p className="mb-4 text-xs text-muted-foreground">Top 10 แผนกที่ตรวจมากที่สุด</p>
              {deptBarData.length > 0 ? <BarReport data={deptBarData} height={240} /> : <p className="py-10 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>}
            </Card>
          </section>

          {/* ── รายละเอียดเชิงลึก ── */}
          <section className="space-y-4">
            <h2 className="font-manrope text-sm font-semibold uppercase tracking-wider text-muted-foreground">รายการผลตรวจรายเครื่อง</h2>
            <DataTable
              data={rows}
              columns={columns}
              getRowKey={(r) => r.id}
              searchText={(r) => [r.assetId, r.deviceName, r.departmentName, r.inspectorName].filter(Boolean).join(" ")}
              searchPlaceholder="ค้นหา Asset ID / อุปกรณ์ / แผนก / ผู้ตรวจ…"
              statusOf={(r) => r.result ?? "unknown"}
              statusFilters={[
                { key: "ผ่าน", label: "ผ่าน", count: passCount },
                { key: "ไม่ผ่าน", label: "ไม่ผ่าน", count: failCount },
              ]}
              tableId="reports-pm-inspections"
              perPage={25}
              emptyText="ไม่มีผลตรวจในช่วงที่เลือก"
            />
          </section>
        </div>

        {/* ── เวอร์ชันพิมพ์ PDF ── */}
        <div className="print-only print-root">
          <div className="mb-4 border-b-2 border-primary/50 pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงานผลตรวจ PM ประจำปี</h1>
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
              { l: "ตรวจแล้ว (อุปกรณ์)", v: `${inspectedAssetCount} (${rows.length} ครั้ง)` },
              { l: "ผ่าน", v: `${passCount}` },
              { l: "ไม่ผ่าน", v: `${failCount}` },
              { l: "ยังไม่ตรวจ", v: `${notInspectedCount}` },
            ].map((s) => (
              <div key={s.l} className="rounded-lg border border-border p-2">
                <p className="text-2xs text-muted-foreground">{s.l}</p>
                <p className="font-manrope text-sm font-bold">{s.v}</p>
              </div>
            ))}
          </div>

          <h2 className="mb-2 text-sm font-semibold">รายการผลตรวจ ({rows.length})</h2>
          <table className="w-full text-2xs">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1">Asset ID</th><th className="py-1">อุปกรณ์</th><th className="py-1">แผนก</th>
              <th className="py-1">วันที่ตรวจ</th><th className="py-1">ผู้ตรวจ</th><th className="py-1">ผลตรวจ</th><th className="py-1">หมายเหตุ</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/50">
                  <td className="py-1 font-mono text-primary">{r.assetId}</td>
                  <td className="py-1">{r.deviceName ?? "-"}</td>
                  <td className="py-1">{r.departmentName ?? "ไม่ระบุแผนก"}</td>
                  <td className="py-1">{r.inspectionDate ? formatDate(r.inspectionDate.toISOString()) : "-"}</td>
                  <td className="py-1">{r.inspectorName ?? "-"}</td>
                  <td className="py-1">{r.result ?? "-"}</td>
                  <td className="py-1">{r.notes ?? "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
