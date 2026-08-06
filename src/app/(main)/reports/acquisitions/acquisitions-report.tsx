"use client";

import { useMemo, useState } from "react";
import { Download, FileText, PackagePlus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { buildAcquisitionsSpec } from "@/lib/export/report-specs";

type Row = {
  assetId: string; name: string; categoryLabel: string;
  dateAdded: string; price: number | null; source: string | null;
  vendorName: string | null; departmentName: string | null;
};

const SOURCE_TH: Record<string, string> = {
  purchase: "ซื้อ (จัดซื้อ)", from_stock: "แปลงจากคลัง", donation: "รับบริจาค", transfer: "โอนย้าย",
};
const SOURCE_ORDER = ["purchase", "from_stock", "donation", "transfer", "unknown"];
const SOURCE_TONE: Record<string, string> = {
  purchase: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  from_stock: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  donation: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  transfer: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  unknown: "bg-muted text-muted-foreground",
};
const SOURCE_DOT: Record<string, string> = {
  purchase: "bg-sky-500", from_stock: "bg-amber-500", donation: "bg-emerald-500",
  transfer: "bg-violet-500", unknown: "bg-muted-foreground/50",
};
const be = (iso: string) => new Date(iso).getFullYear() + 543;
const monthOf = (iso: string) => new Date(iso).getMonth() + 1;
const TH_MONTHS = ["", "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

export function AcquisitionsReport({ rows }: { rows: Row[] }) {
  const years = useMemo(() => Array.from(new Set(rows.map((r) => be(r.dateAdded)))).sort((a, b) => b - a), [rows]);
  const [year, setYear] = useState<number | "all">(years[0] ?? "all");
  const [month, setMonth] = useState<number | "all">("all");
  const [pdfLoading, setPdfLoading] = useState(false);

  const filtered = useMemo(() => rows.filter((r) =>
    (year === "all" || be(r.dateAdded) === year) && (month === "all" || monthOf(r.dateAdded) === month)
  ), [rows, year, month]);

  // สรุปต่อวิธีได้มา
  const summary = useMemo(() => {
    const m = new Map<string, { count: number; value: number }>();
    for (const r of filtered) {
      const k = r.source ?? "unknown";
      const cur = m.get(k) ?? { count: 0, value: 0 };
      cur.count++; cur.value += r.price ?? 0;
      m.set(k, cur);
    }
    return SOURCE_ORDER.filter((k) => m.has(k)).map((k) => ({ key: k, ...m.get(k)! }));
  }, [filtered]);
  const totalCount = filtered.length;
  const totalValue = filtered.reduce((s, r) => s + (r.price ?? 0), 0);

  async function exportXlsx() {
    const { downloadXlsxSingle } = await import("@/lib/export/xlsx");
    const objRows = filtered.map((r) => ({
      "Asset ID": r.assetId, "ชื่อ/รุ่น": r.name, "หมวด": r.categoryLabel,
      "วิธีได้มา": r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
      "วันที่รับเข้า": formatDate(r.dateAdded), "ราคา": r.price ?? "",
      "ผู้ขาย": r.vendorName ?? "", "แผนก": r.departmentName ?? "",
    }));
    const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month]}${year}`;
    downloadXlsxSingle(`acquisitions-${label}`, "ครุภัณฑ์รับเข้า", objRows);
  }

  async function exportPdf() {
    setPdfLoading(true);
    try {
      const label = year === "all" ? "ทั้งหมด" : `${month === "all" ? "" : TH_MONTHS[month] + " "}${year}`;
      const spec = buildAcquisitionsSpec({
        rows: filtered.map((r) => ({
          assetId: r.assetId, name: r.name, categoryLabel: r.categoryLabel,
          sourceLabel: r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ",
          dateDisplay: formatDate(r.dateAdded), price: r.price,
        })),
        totalCount, totalValue, filterLabel: `ครุภัณฑ์รับเข้า · ${label}`,
        generatedAt: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date()),
      });
      const { downloadReportPdf } = await import("@/lib/export/report-document");
      await downloadReportPdf(spec, `acquisitions-${label}.pdf`);
    } catch (e) {
      console.error("acquisitions pdf failed", e);
      alert("สร้าง PDF ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setPdfLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* ตัวกรอง */}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={String(year)} onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-40" aria-label="ปี">
          <option value="all">ทุกปี</option>
          {years.map((y) => <option key={y} value={y}>ปี {y}</option>)}
        </Select>
        <Select value={String(month)} onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-36" aria-label="เดือน">
          <option value="all">ทั้งปี</option>
          {TH_MONTHS.slice(1).map((mo, i) => <option key={i + 1} value={i + 1}>{mo}</option>)}
        </Select>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={exportXlsx} disabled={filtered.length === 0}
            className="neb-toolbar-btn flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs transition-colors disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Export Excel
          </button>
          <button onClick={exportPdf} disabled={pdfLoading || filtered.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
            <FileText className="h-3.5 w-3.5" aria-hidden /> {pdfLoading ? "กำลังสร้าง…" : "PDF"}
          </button>
        </div>
      </div>

      {/* สรุปต่อวิธีได้มา */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {summary.map((s) => {
          const pct = totalValue > 0 ? (s.value / totalValue) * 100 : 0;
          return (
            <Card key={s.key} className="relative overflow-hidden p-4">
              <span className={cn("absolute left-0 top-0 h-full w-1", SOURCE_DOT[s.key])} />
              <div className="flex items-center gap-1.5">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", SOURCE_DOT[s.key])} />
                <span className="text-xs font-medium text-foreground">{s.key === "unknown" ? "ไม่ระบุ" : SOURCE_TH[s.key]}</span>
              </div>
              <p className="mt-2 font-manrope text-2xl font-bold leading-none tabular-nums text-foreground">
                {s.count.toLocaleString("th-TH")}<span className="ml-1 text-xs font-normal text-muted-foreground">ตัว</span>
              </p>
              <p className="mt-1.5 text-sm font-semibold tabular-nums text-foreground/80">{formatCurrency(s.value)}</p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", SOURCE_DOT[s.key])} style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1 text-2xs tabular-nums text-muted-foreground">{pct.toFixed(0)}% ของมูลค่ารวม</p>
            </Card>
          );
        })}
        {summary.length === 0 && <p className="col-span-full py-8 text-center text-sm text-muted-foreground">ไม่มีครุภัณฑ์รับเข้าในช่วงที่เลือก</p>}
      </div>

      {/* รวม */}
      {totalCount > 0 && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm">
          <span className="flex items-center gap-1.5 font-medium text-primary"><PackagePlus className="h-4 w-4" /> รวมรับเข้า</span>
          <span className="tabular-nums text-foreground">{totalCount} ตัว</span>
          <span className="tabular-nums text-foreground">มูลค่า {formatCurrency(totalValue)}</span>
        </div>
      )}

      {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
      {totalCount > 0 && (
        <Card className="hidden overflow-hidden sm:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2.5 font-medium">Asset ID</th>
                  <th className="px-3 py-2.5 font-medium">ชื่อ / รุ่น</th>
                  <th className="px-3 py-2.5 font-medium">หมวด</th>
                  <th className="px-3 py-2.5 font-medium">วิธีได้มา</th>
                  <th className="px-3 py-2.5 font-medium">วันที่รับเข้า</th>
                  <th className="px-3 py-2.5 text-right font-medium">ราคา</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.assetId} className="border-b border-border last:border-0 hover:bg-foreground/[0.03]">
                    <td className="px-3 py-2"><a href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</a></td>
                    <td className="px-3 py-2 text-foreground">{r.name || "-"}</td>
                    <td className="px-3 py-2 text-2xs text-muted-foreground">{r.categoryLabel}</td>
                    <td className="px-3 py-2">
                      <span className={cn("rounded-md px-1.5 py-0.5 text-2xs font-medium", SOURCE_TONE[r.source ?? "unknown"])}>
                        {r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{formatDate(r.dateAdded)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-foreground">{r.price != null ? formatCurrency(r.price) : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* การ์ด (<sm) — ข้อมูลชุดเดียวกับตาราง */}
      {totalCount > 0 && (
        <div className="space-y-2 sm:hidden">
          {filtered.map((r) => (
            <Card key={r.assetId} className="space-y-1.5 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <a href={`/assets/item/${r.assetId}`} className="font-mono text-xs text-primary hover:underline">{r.assetId}</a>
                <span className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium", SOURCE_TONE[r.source ?? "unknown"])}>
                  {r.source ? SOURCE_TH[r.source] ?? r.source : "ไม่ระบุ"}
                </span>
              </div>
              <p className="text-sm font-medium text-foreground">{r.name || "-"}</p>
              <p className="text-2xs text-muted-foreground">{r.categoryLabel}</p>
              <div className="flex items-center justify-between border-t border-border/60 pt-1.5 text-xs">
                <span className="text-muted-foreground">{formatDate(r.dateAdded)}</span>
                <span className="font-semibold tabular-nums text-foreground">{r.price != null ? formatCurrency(r.price) : "-"}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
