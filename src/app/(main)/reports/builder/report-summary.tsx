"use client";

import { useMemo } from "react";
import { Select } from "@/components/ui/select";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { BarReport } from "@/components/reports/report-charts";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";
import { COLUMN_DEFS, GROUP_FIELDS, computeSummary, type Agg, type ColumnKey, type ReportRow } from "./report-columns";

const inputCls = "h-9 rounded-lg border border-border bg-muted/50 px-3 text-xs focus:border-primary/50 focus:outline-none";

interface Props {
  rows: ReportRow[];
  groupBy: ColumnKey;
  agg: Agg;
  onGroupByChange: (k: ColumnKey) => void;
  onAggChange: (a: Agg) => void;
  /** ผู้ใช้กดแถวของกลุ่มนี้ — field/operator/value เป็นเงื่อนไข eq ที่ตรงกับ testFilter พอดี */
  onDrill: (field: ColumnKey, rawValue: string) => void;
  filterSummary?: string;
}

/** มุมมองสรุป — กราฟ + ตารางที่กดเจาะแต่ละกลุ่มได้ (หัวใจของงานนี้: จากภาพรวมไปถึงรายชื่อที่ต้องจัดการใน 1 คลิก) */
export function ReportSummary({ rows, groupBy, agg, onGroupByChange, onAggChange, onDrill, filterSummary }: Props) {
  const summary = useMemo(() => computeSummary(rows, groupBy, agg), [rows, groupBy, agg]);
  const total = useMemo(() => ({ count: summary.reduce((s, g) => s + g.count, 0), sum: summary.reduce((s, g) => s + g.sum, 0) }), [summary]);

  const chartRows = summary.map((g) => ({ name: g.label, value: agg === "sumPrice" ? g.sum : g.count }));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-4 print:hidden">
        <h3 className="mb-2.5 font-manrope text-sm font-semibold text-foreground">การจัดกลุ่มสรุป</h3>
        <div className="grid grid-cols-2 gap-2 text-xs sm:max-w-md">
          <label className="space-y-1"><span className="text-muted-foreground">จัดกลุ่มตาม</span>
            <Select className={cn(inputCls, "w-full")} value={groupBy} onChange={(e) => onGroupByChange(e.target.value as ColumnKey)} aria-label="จัดกลุ่มตาม">
              {[...GROUP_FIELDS, "ram" as ColumnKey].map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
            </Select>
          </label>
          <label className="space-y-1"><span className="text-muted-foreground">แสดงค่า</span>
            <Select className={cn(inputCls, "w-full")} value={agg} onChange={(e) => onAggChange(e.target.value as Agg)} aria-label="ค่าที่แสดง">
              <option value="count">จำนวน (นับ)</option><option value="sumPrice">มูลค่ารวม (ราคา)</option>
            </Select>
          </label>
        </div>
        <p className="mt-2 text-2xs text-muted-foreground">คลิกแถวด้านล่างเพื่อดูรายชื่ออุปกรณ์ในกลุ่มนั้น</p>
      </div>

      <div className="min-w-0 rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3 print:hidden">
          <h3 className="font-manrope text-sm font-semibold text-foreground">สรุปแบบจัดกลุ่ม</h3>
          <span className="text-xs tabular-nums text-muted-foreground">{rows.length} รายการ · {summary.length} กลุ่ม</span>
        </div>
        <div className="rpt-brand hidden px-4 pt-4 print:block">
          <div className="mb-3 flex items-start justify-between border-b-2 border-primary/50 pb-2">
            <div>
              <p className="font-manrope text-base font-bold">รายงานทรัพย์สินสารสนเทศ (IT)</p>
              <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · SEMed IT Inventory</p>
            </div>
            <div className="text-right text-2xs text-muted-foreground">
              <p className="text-xs font-semibold text-foreground">สรุปตาม{COLUMN_DEFS[groupBy]}</p>
              <p>พิมพ์เมื่อ {formatDate(new Date().toISOString())}</p>
              <p>ทั้งหมด {rows.length.toLocaleString("th-TH")} รายการ{filterSummary ? ` · กรอง: ${filterSummary}` : ""}</p>
            </div>
          </div>
        </div>

        {summary.length === 0 ? (
          <p className="py-16 text-center text-xs text-muted-foreground">ไม่พบรายการ</p>
        ) : (
          <div className="space-y-4 p-4">
            <div className="print:hidden">
              <ChartDataToggle rows={chartRows} valueLabel={agg === "sumPrice" ? "มูลค่ารวม" : "จำนวน"}>
                <BarReport data={chartRows} colorful height={Math.max(160, summary.length * 28)} />
              </ChartDataToggle>
            </div>

            <div className="overflow-x-auto">
            <table className="rpt-print w-full min-w-[360px] text-xs">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="px-3 py-2 font-medium">{COLUMN_DEFS[groupBy]}</th>
                  <th className="px-3 py-2 text-right font-medium">จำนวน</th>
                  <th className="px-3 py-2 text-right font-medium">มูลค่ารวม</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((g) => {
                  const clickable = g.raw !== "";
                  return (
                    <tr key={g.label}
                      onClick={clickable ? () => onDrill(groupBy, g.raw) : undefined}
                      title={clickable ? `ดูรายชื่ออุปกรณ์ในกลุ่ม "${g.label}"` : undefined}
                      className={cn("avoid-break border-b border-border/50 text-foreground transition-colors print:hover:bg-transparent",
                        clickable && "cursor-pointer hover:bg-primary/[0.06] print:cursor-auto")}
                    >
                      <td className="px-3 py-2">{g.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{g.count.toLocaleString("th-TH")}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{g.sum ? formatCurrency(g.sum) : "-"}</td>
                    </tr>
                  );
                })}
                <tr className="border-t-2 border-border font-semibold text-foreground">
                  <td className="px-3 py-2">รวม</td>
                  <td className="px-3 py-2 text-right tabular-nums">{total.count.toLocaleString("th-TH")}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{total.sum ? formatCurrency(total.sum) : "-"}</td>
                </tr>
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
