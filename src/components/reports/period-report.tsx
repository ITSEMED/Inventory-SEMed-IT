"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { BarReport } from "./lazy-charts";
import { formatCurrency } from "@/lib/utils";
import { ShoppingCart, ArrowUpFromLine, ArrowDownToLine, AlertTriangle } from "lucide-react";

export type PeriodEvent = { y: number; m: number; kind: "buy" | "issue" | "receive" | "broken"; label: string; value: number };

const MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

/** เดิมนิยามซ้อนในตัว PeriodReport ที่มี useState(year)/useState(month) — เปลี่ยนตัวกรองทีไร
 * React remount การ์ดทั้ง 8 ใบใหม่หมด (List เสีย scroll position ของ overflow-y-auto ไปด้วย)
 * ย้ายออกมาเป็น component ระดับโมดูล */
function Tile({ icon: Icon, label, main, sub, color }: { icon: typeof ShoppingCart; label: string; main: string; sub: string; color: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2.5">
        <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${color}`}><Icon className="h-4 w-4" /></div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{main}</p>
          <p className="text-xs text-muted-foreground">{sub}</p>
        </div>
      </div>
    </Card>
  );
}

function PeriodList({ title, items }: { title: string; items: PeriodEvent[] }) {
  return (
    <Card className="p-4">
      <h3 className="mb-2 text-xs font-semibold text-foreground">{title} ({items.length})</h3>
      {/* กล่องเลื่อนต้องรับโฟกัสได้ ไม่งั้นคนใช้คีย์บอร์ดเลื่อนดูรายการที่ล้นออกไปไม่ได้เลย (axe: scrollable-region-focusable) */}
      <div className="max-h-56 space-y-1 overflow-y-auto" tabIndex={0} role="group" aria-label={title}>
        {items.length === 0 && <p className="text-xs text-muted-foreground">— ไม่มี —</p>}
        {items.map((e, i) => (
          <div key={i} className="flex items-center justify-between border-b border-border/50 py-1 text-xs last:border-0">
            <span className="truncate text-muted-foreground">{e.label}</span>
            {e.value > 0 && <span className="ml-2 shrink-0 tabular-nums text-foreground">{formatCurrency(e.value)}</span>}
          </div>
        ))}
      </div>
    </Card>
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
  const monthly = MONTHS.map((name, i) => ({
    name,
    value: events.filter((e) => e.y === year && e.m === i + 1 && e.kind === "buy").reduce((s, e) => s + e.value, 0),
  }));

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-4 p-4">
        <span className="font-manrope text-sm font-semibold">วิเคราะห์ตามช่วงเวลา</span>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">ปี พ.ศ.</span>
          <Select aria-label="ปี พ.ศ." value={String(year)} onChange={(e) => setYear(Number(e.target.value))} className="w-28">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">เดือน</span>
          <Select aria-label="เดือน" value={String(month)} onChange={(e) => setMonth(e.target.value === "all" ? "all" : Number(e.target.value))} className="w-32">
            <option value="all">ทั้งปี</option>
            {MONTHS.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
          </Select>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icon={ShoppingCart} label="ซื้อเข้า" main={formatCurrency(buyValue)} sub={`${buy.length} รายการ`} color="border border-violet/25 bg-violet/10 text-violet" />
        <Tile icon={ArrowUpFromLine} label="จ่ายออก / เบิก" main={String(issue.length)} sub="ครั้ง" color="border border-primary/25 bg-primary/10 text-primary" />
        <Tile icon={ArrowDownToLine} label="รับเข้าคลัง" main={String(receive.length)} sub="ครั้ง" color="border border-violet/25 bg-violet/10 text-violet" />
        <Tile icon={AlertTriangle} label="เสีย / ส่งซ่อม" main={String(broken.length)} sub="รายการ" color="border border-warm/25 bg-warm/10 text-warm" />
      </div>

      <Card className="p-5">
        <h3 className="mb-3 text-sm font-semibold">มูลค่าซื้อเข้ารายเดือน · ปี {year}</h3>
        <BarReport data={monthly} height={220} />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <PeriodList title="ซื้อเข้า" items={buy} />
        <PeriodList title="จ่ายออก / เบิก" items={issue} />
        <PeriodList title="รับเข้าคลัง" items={receive} />
        <PeriodList title="เสีย / ส่งซ่อม" items={broken} />
      </div>
    </div>
  );
}
