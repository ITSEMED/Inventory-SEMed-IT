"use client";

import type { CSSProperties } from "react";
import { formatCurrency } from "@/lib/utils";
import type { DepreciationStatus } from "@/lib/utils/depreciation";
import { slotOf, type ChartSlots } from "@/lib/chart-colors";
import { DEPRECIATION_LIST_ID, useDepreciationFilter } from "./asset-depreciation-table";
import "./nx-report-executive.css";

interface CategoryStat {
  name: string;
  count: number;
  nbv: number;
}

interface DepreciationSummaryProps {
  totalNBV: number;
  refreshCount: number;
  warnCount: number;
  totalAssets: number;
  byCategory: CategoryStat[];
  /** สีตามหมวด — ชุดเดียวกับกราฟหมวดอื่นในหน้า */
  slots?: ChartSlots;
}

/**
 * การ์ดจำนวนเครื่องตามสถานะค่าเสื่อม — อยู่ใต้ <DepreciationFilterProvider> จะเป็นปุ่ม:
 * กดแล้วกรองตาราง "รายละเอียดค่าเสื่อมรายชิ้น" ตามสถานะนั้นและเลื่อนลงไปให้ (กดซ้ำ = เลิกกรอง)
 */
function CountTile({ target, label, value, sub, tone }: {
  target: DepreciationStatus; label: string; value: number; sub: string; tone: "nxrt-crit" | "nxrt-warn";
}) {
  const filter = useDepreciationFilter();
  const number = <strong className={value > 0 ? tone : undefined}>{value.toLocaleString("th-TH")}<span>ชิ้น</span></strong>;
  if (!filter) {
    return (
      <section className="nx-card nx-still nxdm-tile">
        <h3>{label}</h3>
        {number}
        <small>{sub}</small>
      </section>
    );
  }
  const pressed = filter.value === target;
  function pick() {
    filter!.set(pressed ? "all" : target);
    if (pressed) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(DEPRECIATION_LIST_ID)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }
  return (
    <button type="button" className="nx-card nx-still nxdm-tile nxex-tb" aria-pressed={pressed} onClick={pick}>
      <span className="nxex-k">{label}</span>
      {number}
      <small>{sub} · {pressed ? "กำลังกรองตารางรายชิ้น" : "กดเพื่อดูรายการ"}</small>
    </button>
  );
}

export function DepreciationSummary({
  totalNBV,
  refreshCount,
  warnCount,
  totalAssets,
  byCategory,
  slots,
}: DepreciationSummaryProps) {
  const maxNbv = byCategory.reduce((m, c) => Math.max(m, c.nbv), 0);
  return (
    <>
      <div className="nxdm-tiles">
        <section className="nx-card nx-still nxdm-tile">
          <h3>มูลค่าปัจจุบันสุทธิ (NBV)</h3>
          <strong className="md">{formatCurrency(totalNBV)}</strong>
          <small>จาก {totalAssets.toLocaleString("th-TH")} ชิ้นที่มีราคาซื้อ</small>
        </section>
        <CountTile target="refresh" label="อุปกรณ์ต้องเปลี่ยน" value={refreshCount} sub="อายุใช้ไป 100% ขึ้นไป" tone="nxrt-crit" />
        <CountTile target="warn" label="อุปกรณ์เตือน" value={warnCount} sub="อายุใช้ไป 80–99%" tone="nxrt-warn" />
      </div>

      {byCategory.length > 0 && (
        <section className="nx-card nx-still nxex-c">
          <h3>NBV แยกตามประเภทอุปกรณ์</h3>
          <div className="nxex-rows">
            {byCategory.map((cat) => (
              <div key={cat.name} className="nxdm-row" data-c={slots ? slotOf(slots, cat.name) : undefined}>
                <div className="nxdm-main">
                  <b>{cat.name}</b>
                  <div className="nxdm-bar" aria-hidden="true"><i style={{ "--p": `${maxNbv > 0 ? Math.max(0, (cat.nbv / maxNbv) * 100) : 0}%` } as CSSProperties} /></div>
                </div>
                <div className="nxdm-size">
                  {formatCurrency(cat.nbv)}
                  <small>{cat.count.toLocaleString("th-TH")} ชิ้น</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
