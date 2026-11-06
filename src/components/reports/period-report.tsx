"use client";

import { Select } from "@/components/ui/select";
import { useMemo, useState, type CSSProperties } from "react";
import { NxBars } from "./nx-executive-charts";
import { CHART_TONE } from "@/lib/chart-colors";
import { formatCurrency } from "@/lib/utils";
import "./nx-report-executive.css";

export type PeriodEvent = { y: number; m: number; kind: "buy" | "issue" | "receive" | "broken"; label: string; value: number };

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** นิยามระดับโมดูล (ไม่ซ้อนใน PeriodReport) — เปลี่ยนตัวกรองแล้ว React ไม่ remount การ์ด
 *  กล่องรายการจึงไม่เสียตำแหน่งที่เลื่อนค้างไว้ */
function Tile({ label, main, sub }: { label: string; main: string; sub: string }) {
  return (
    <section className="nx-card nx-still nxdm-tile">
      <h3>{label}</h3>
      <strong className="md">{main}</strong>
      <small>{sub}</small>
    </section>
  );
}

function PeriodList({ title, items }: { title: string; items: PeriodEvent[] }) {
  return (
    <section className="nx-card nx-still nxex-c">
      <h3>{title} ({items.length.toLocaleString("th-TH")})</h3>
      {/* กล่องเลื่อนต้องรับโฟกัสได้ ไม่งั้นคนใช้คีย์บอร์ดเลื่อนดูรายการที่ล้นออกไปไม่ได้เลย (axe: scrollable-region-focusable) */}
      <div className="nxex-plist" tabIndex={0} role="group" aria-label={title}>
        {items.length === 0 && <p>— ไม่มี —</p>}
        {items.map((e, i) => (
          <div key={i}>
            <span>{e.label}</span>
            {e.value > 0 && <b>{formatCurrency(e.value)}</b>}
          </div>
        ))}
      </div>
    </section>
  );
}

export function PeriodReport({ events, years }: { events: PeriodEvent[]; years: number[] }) {
  const [year, setYear] = useState(years[0] ?? new Date().getFullYear() + 543);
  const [month, setMonth] = useState<number | "all">("all");

  const inPeriod = useMemo(
    () => events.filter((e) => e.y === year && (month === "all" || e.m === month)),
    [events, year, month]
  );

  const sum = (k: PeriodEvent["kind"]) => inPeriod.filter((e) => e.kind === k);
  const buy = sum("buy"), issue = sum("issue"), receive = sum("receive"), broken = sum("broken");
  const buyValue = buy.reduce((s, e) => s + e.value, 0);

  // monthly buy-value chart for the selected year
  const monthly = MONTHS.map((label, i) => ({
    name: label,
    value: events.filter((e) => e.y === year && e.m === i + 1 && e.kind === "buy").reduce((s, e) => s + e.value, 0),
  }));

  return (
    <div className="nxdm-sec">
      <h2>วิเคราะห์ตามช่วงเวลา</h2>
      <div className="nxex-pick">
        <label>
          ปี พ.ศ.
          <Select className="nxrp-sel nxex-sel" aria-label="ปี พ.ศ." value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </label>
        <label>
          เดือน
          <Select className="nxrp-sel nxex-sel" aria-label="เดือน" value={String(month)} onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))}>
            <option value="all">ทั้งปี</option>
            {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </Select>
        </label>
      </div>

      <div className="nxdm-tiles n4" style={{ "--n": 4 } as CSSProperties}>
        <Tile label="ซื้อเข้า" main={formatCurrency(buyValue)} sub={`${buy.length.toLocaleString("th-TH")} รายการ`} />
        <Tile label="จ่ายออก / เบิก" main={issue.length.toLocaleString("th-TH")} sub="ครั้ง" />
        <Tile label="รับเข้าคลัง" main={receive.length.toLocaleString("th-TH")} sub="ครั้ง" />
        <Tile label="เสีย / ส่งซ่อม" main={broken.length.toLocaleString("th-TH")} sub="รายการ" />
      </div>

      <section className="nx-card nx-still nxex-c">
        <h3>มูลค่าซื้อเข้ารายเดือน · ปี {year}</h3>
        <NxBars data={monthly} money months tone={CHART_TONE.actual} />
      </section>

      <div className="nxex-lists">
        <PeriodList title="ซื้อเข้า" items={buy} />
        <PeriodList title="จ่ายออก / เบิก" items={issue} />
        <PeriodList title="รับเข้าคลัง" items={receive} />
        <PeriodList title="เสีย / ส่งซ่อม" items={broken} />
      </div>
    </div>
  );
}
