import type { CSSProperties } from "react";
import { formatCurrency } from "@/lib/utils";
import { slotOf, type ChartSlots } from "@/lib/chart-colors";
import "./nx-report-executive.css";

/**
 * กราฟของหน้า /reports/executive ในธีม nx — วาดด้วย CSS ล้วน (ไม่มี state ไม่มี recharts)
 * ไฟล์นี้ไม่มี "use client" ตั้งใจ: ใช้ได้ทั้งจาก page.tsx (server) และ period-report.tsx (client)
 * ทุกแท่งมีตัวเลขกำกับเสมอ จึงไม่ต้องมี tooltip
 * สี: `slots` = สีตามชื่อของแต่ละแท่ง (ของคนละอย่าง) · `tone` = สีเดียวทั้งกราฟ (ตามเวลา) — ดู lib/chart-colors.ts
 */
const NUM = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 });

/** แท่งแนวนอนเรียงตามลำดับที่ส่งมา — แทน BarReport (layout แนวนอน) ของหน้าเดิม */
export function NxBars({ data, money, months, slots, tone }: {
  data: { name: string; value: number }[];
  /** ค่าเป็นจำนวนเงิน (แสดงสกุลเงิน) */
  money?: boolean;
  /** ป้ายชื่อสั้น (ชื่อเดือน) — คอลัมน์ชื่อแคบเท่าข้อความ และไม่พับขึ้นบรรทัดใหม่บนจอแคบ */
  months?: boolean;
  slots?: ChartSlots;
  tone?: number;
}) {
  const max = data.reduce((m, d) => Math.max(m, d.value), 0);
  return (
    <div className={`nxex-bars${months ? " mo" : ""}`} role="list" data-c={tone}>
      {data.map((d, i) => (
        <div key={i} role="listitem" className={`nxex-bar${d.value > 0 ? "" : " zero"}`} data-c={slots ? slotOf(slots, d.name) : undefined}>
          <span>{d.name}</span>
          <span className="t" aria-hidden="true"><i style={{ "--p": `${max > 0 ? Math.max(0, (d.value / max) * 100) : 0}%` } as CSSProperties} /></span>
          <b>{money ? formatCurrency(Math.round(d.value)) : NUM.format(d.value)}</b>
        </div>
      ))}
    </div>
  );
}

/** แท่งแนวตั้ง (จำนวนเงินต่อปี) — แทน BudgetForecastChart ของหน้าเดิม */
export function NxCols({ data, tone }: { data: { name: string; value: number }[]; tone?: number }) {
  const max = data.reduce((m, d) => Math.max(m, d.value), 0);
  return (
    <div className="nxex-cols" role="list" data-c={tone} style={{ "--n": data.length } as CSSProperties}>
      {data.map((d, i) => (
        <div key={i} role="listitem" className="nxex-col">
          <b>{formatCurrency(Math.round(d.value))}</b>
          <span className="bar" aria-hidden="true" style={{ "--h": `${max > 0 ? Math.max(0, (d.value / max) * 100) : 0}%` } as CSSProperties} />
          <span>{d.name}</span>
        </div>
      ))}
    </div>
  );
}
