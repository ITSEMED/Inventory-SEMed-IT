export const dynamic = "force-dynamic";

import { prisma } from "@/lib/prisma";
import { TopBar } from "@/components/layout/topbar";
import { resolveRange, PERIOD_LABEL } from "@/lib/report-range";
import { ReportToolbar } from "@/components/reports/report-toolbar";
import { ReportDefectDialog } from "@/components/defects/report-defect-dialog";
import { formatDate, formatDateTime } from "@/lib/utils";

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export default async function DefectsPage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const sp = await searchParams;
  const range = resolveRange({ ...sp, period: sp.period ?? "year" }); // ค่าเริ่มต้น = ทั้งปี

  const events = await prisma.assetMovement.findMany({
    where: { movementType: { in: ["retire", "lost"] }, movementDate: { gte: range.from, lte: range.to } },
    include: {
      asset: { select: { assetId: true, deviceName: true, brand: true, category: { select: { nameTh: true } } } },
      fromDepartment: { select: { name: true } },
      fromEmployee: { select: { fullName: true } },
    },
    orderBy: { movementDate: "desc" },
  });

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

  const summary = [
    { label: "อุปกรณ์เสีย/สูญหายรวม", value: `${events.length}` },
    { label: "ชำรุด (retired)", value: `${retired}` },
    { label: "สูญหาย (lost)", value: `${lost}` },
    { label: "ประเภทที่พบมากสุด", value: byCat[0]?.name ?? "-" },
  ];

  return (
    <div className="flex flex-col">
      <TopBar title="อุปกรณ์ชำรุด / สูญหาย" subtitle="บันทึก & รายงานอุปกรณ์ที่เสีย — ออกสรุปรายเดือน/ปีได้" />
      <div className="flex-1 space-y-4 p-6">
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <ReportToolbar basePath="/defects" period={range.period} from={sp.from} to={sp.to} />
          <ReportDefectDialog />
        </div>

        <div className="print-root rounded-xl border border-border bg-card p-6 text-foreground print:border-0">
          <div className="mb-4 border-b border-border pb-3">
            <div className="flex items-start justify-between">
              <div>
                <h1 className="font-manrope text-lg font-bold">รายงานอุปกรณ์ชำรุด / สูญหาย</h1>
                <p className="text-sm text-muted-foreground">บริษัท เซเมด จำกัด · ระบบทรัพย์สิน IT</p>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <p>ช่วง: <b className="text-foreground">{PERIOD_LABEL[range.period] ?? "กำหนดเอง"}</b></p>
                <p>{range.label}</p>
                <p className="mt-1">พิมพ์เมื่อ {formatDateTime(new Date())}</p>
              </div>
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {summary.map((s) => (
              <div key={s.label} className="rounded-lg border border-border p-3">
                <p className="text-[11px] text-muted-foreground">{s.label}</p>
                <p className="font-manrope text-lg font-bold">{s.value}</p>
              </div>
            ))}
          </div>

          <div className="mb-4 grid gap-4 md:grid-cols-2">
            {/* รายเดือน */}
            <div>
              <h2 className="mb-2 text-sm font-semibold">จำนวนที่เสียแยกตามเดือน</h2>
              {byMonth.length === 0 ? <p className="text-xs text-muted-foreground">ไม่มีข้อมูล</p> : (
                <div className="space-y-1.5">
                  {byMonth.map((m) => (
                    <div key={m.label} className="flex items-center gap-2 text-xs">
                      <span className="w-24 shrink-0 text-muted-foreground">{m.label}</span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/40"><div className="h-full rounded-full bg-red-500" style={{ width: `${(m.n / maxMonth) * 100}%` }} /></div>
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
                <table className="w-full text-xs">
                  <tbody>
                    {byCat.map((c) => (
                      <tr key={c.name} className="border-b border-border/60"><td className="py-1.5">{c.name}</td><td className="py-1.5 text-right font-semibold tabular-nums">{c.n}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <h2 className="mb-2 text-sm font-semibold">รายการ ({events.length})</h2>
          <table className="w-full text-[11px]">
            <thead><tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-1.5">วันที่</th><th className="py-1.5">Asset ID</th><th className="py-1.5">อุปกรณ์</th>
              <th className="py-1.5">ประเภท</th><th className="py-1.5">สถานะ</th><th className="py-1.5">แผนก/ผู้ใช้เดิม</th><th className="py-1.5">สาเหตุ</th>
            </tr></thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className="border-b border-border/60 align-top">
                  <td className="py-1.5">{formatDate(e.movementDate)}</td>
                  <td className="py-1.5 font-mono text-primary">{e.asset.assetId}</td>
                  <td className="py-1.5">{e.asset.deviceName ?? e.asset.brand ?? "-"}</td>
                  <td className="py-1.5">{e.asset.category.nameTh}</td>
                  <td className="py-1.5">{e.movementType === "lost" ? "สูญหาย" : "ชำรุด"}</td>
                  <td className="py-1.5">{[e.fromDepartment?.name, e.fromEmployee?.fullName].filter(Boolean).join(" · ") || "-"}</td>
                  <td className="py-1.5 max-w-[180px]">{e.notes ?? "-"}</td>
                </tr>
              ))}
              {events.length === 0 && <tr><td colSpan={7} className="py-6 text-center text-muted-foreground">ไม่มีอุปกรณ์เสียในช่วงนี้</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
