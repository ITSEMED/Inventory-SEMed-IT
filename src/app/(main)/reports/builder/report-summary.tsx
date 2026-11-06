"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { seriesSlots, slotOf } from "@/lib/chart-colors";
import { COLUMN_DEFS, GROUP_FIELDS, computeSummary, type Agg, type ColumnKey, type ReportRow } from "./report-columns";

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

const fmt0 = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(n);

/** มุมมองสรุป — กราฟ + ตารางที่กดเจาะแต่ละกลุ่มได้ (หัวใจของงานนี้: จากภาพรวมไปถึงรายชื่อที่ต้องจัดการใน 1 คลิก)
 *  กราฟเป็นแถบ CSS ในธีม nx (ตัวเลขกำกับทุกแถบ ไม่ต้องชี้เมาส์) สลับเป็นตารางสัดส่วนได้เหมือน ChartDataToggle เดิม */
export function ReportSummary({ rows, groupBy, agg, onGroupByChange, onAggChange, onDrill, filterSummary }: Props) {
  const summary = useMemo(() => computeSummary(rows, groupBy, agg), [rows, groupBy, agg]);
  const total = useMemo(() => ({ count: summary.reduce((s, g) => s + g.count, 0), sum: summary.reduce((s, g) => s + g.sum, 0) }), [summary]);
  const [asTable, setAsTable] = useState(false);

  const chartRows = summary.map((g) => ({ key: g.label, value: agg === "sumPrice" ? g.sum : g.count }));
  const chartSlots = seriesSlots(chartRows.map((r) => r.key));
  const chartMax = Math.max(1, ...chartRows.map((r) => r.value));
  const chartTotal = chartRows.reduce((s, r) => s + r.value, 0);
  const valueLabel = agg === "sumPrice" ? "มูลค่ารวม" : "จำนวน";

  return (
    <div className="nxbd-sum">
      <section className="nx-card nx-still nxrt-pad no-print">
        <h2>การจัดกลุ่มสรุป</h2>
        <div className="nxbd-group">
          <label>จัดกลุ่มตาม
            <Select className="nxdm-in" value={groupBy} onChange={(e) => onGroupByChange(e.target.value as ColumnKey)} aria-label="จัดกลุ่มตาม">
              {[...GROUP_FIELDS, "ram" as ColumnKey].map((k) => <option key={k} value={k}>{COLUMN_DEFS[k]}</option>)}
            </Select>
          </label>
          <label>แสดงค่า
            <Select className="nxdm-in" value={agg} onChange={(e) => onAggChange(e.target.value as Agg)} aria-label="ค่าที่แสดง">
              <option value="count">จำนวน (นับ)</option><option value="sumPrice">มูลค่ารวม (ราคา)</option>
            </Select>
          </label>
        </div>
        <p className="nxdm-note">คลิกแถวด้านล่างเพื่อดูรายชื่ออุปกรณ์ในกลุ่มนั้น</p>
      </section>

      <section className="nx-card nx-still nxrt-tblc">
        <div className="nxbd-head">
          <h2>สรุปแบบจัดกลุ่ม</h2>
          <div>
            <span>{rows.length} รายการ · {summary.length} กลุ่ม</span>
            {summary.length > 0 && (
              <button type="button" className="nxr-btn" aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
                {asTable ? <><BarChart3 aria-hidden="true" />ดูเป็นกราฟ</> : <><Table2 aria-hidden="true" />ดูเป็นตาราง</>}
              </button>
            )}
          </div>
        </div>
        <div className="rpt-brand hidden px-4 pt-4 print:block">
          <div className="mb-3 flex items-start justify-between border-b-2 border-primary/50 pb-2">
            <div>
              <p className="font-manrope text-base font-bold">รายงานทรัพย์สินสารสนเทศ (IT)</p>
              <p className="text-xs text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · Nexus</p>
            </div>
            <div className="text-right text-2xs text-muted-foreground">
              <p className="text-xs font-semibold text-foreground">สรุปตาม{COLUMN_DEFS[groupBy]}</p>
              <p>พิมพ์เมื่อ {formatDate(new Date().toISOString())}</p>
              <p>ทั้งหมด {rows.length.toLocaleString("th-TH")} รายการ{filterSummary ? ` · กรอง: ${filterSummary}` : ""}</p>
            </div>
          </div>
        </div>

        {summary.length === 0 ? (
          <div className="nxdm-empty"><b>ไม่พบรายการ</b></div>
        ) : (
          <div className="nxbd-body">
            {asTable ? (
              <div className="nxbd-gwrap no-print">
                <table className="nxbd-gtbl">
                  <thead>
                    <tr><th>รายการ</th><th className="r">{valueLabel}</th><th className="r">สัดส่วน</th></tr>
                  </thead>
                  <tbody>
                    {chartRows.map((r) => (
                      <tr key={r.key}>
                        <td>{r.key}</td>
                        <td className="r">{r.value.toLocaleString("th-TH")}</td>
                        <td className="r">{chartTotal > 0 ? `${((r.value / chartTotal) * 100).toFixed(1)}%` : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td>รวม</td><td className="r">{chartTotal.toLocaleString("th-TH")}</td><td /></tr>
                  </tfoot>
                </table>
              </div>
            ) : (
              <ul className="nxbd-bars" aria-label={`กราฟ${valueLabel}ตาม${COLUMN_DEFS[groupBy]}`}>
                {chartRows.map((r) => (
                  <li key={r.key} data-c={slotOf(chartSlots, r.key)}>
                    <span>{r.key}</span>
                    <i aria-hidden="true"><i style={{ "--p": `${(r.value / chartMax) * 100}%` } as CSSProperties} /></i>
                    <b>{fmt0(r.value)}</b>
                  </li>
                ))}
              </ul>
            )}

            <div className="nxbd-gwrap">
              <table className="rpt-print nxbd-gtbl">
                <thead>
                  <tr>
                    <th>{COLUMN_DEFS[groupBy]}</th>
                    <th className="r">จำนวน</th>
                    <th className="r">มูลค่ารวม</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((g) => {
                    const clickable = g.raw !== "";
                    return (
                      <tr key={g.label}
                        className={clickable ? "avoid-break click" : "avoid-break"}
                        tabIndex={clickable ? 0 : undefined}
                        onClick={clickable ? () => onDrill(groupBy, g.raw) : undefined}
                        onKeyDown={clickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onDrill(groupBy, g.raw); } } : undefined}
                        title={clickable ? `ดูรายชื่ออุปกรณ์ในกลุ่ม "${g.label}"` : undefined}
                      >
                        <td>{g.label}</td>
                        <td className="r">{g.count.toLocaleString("th-TH")}</td>
                        <td className="r">{g.sum ? formatCurrency(g.sum) : "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>รวม</td>
                    <td className="r">{total.count.toLocaleString("th-TH")}</td>
                    <td className="r">{total.sum ? formatCurrency(total.sum) : "-"}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
