"use client";

import type { ReactNode } from "react";

/**
 * Tooltip กราฟ — แหล่งเดียว ห้ามใช้ `contentStyle` ของ Recharts อีก (DESIGN.md)
 *
 * เหตุผล: `DefaultTooltipContent` ของ Recharts ฮาร์ดโค้ด `color: entry.color || '#000'`
 * ให้กับตัวเลขแต่ละแถว — แท่งที่ลงสีผ่าน `<Cell fill="url(#grad)">` (ไล่สี/gradient) จะได้
 * `entry.color` เป็น `undefined` เพราะ `<Bar>` เองไม่มี prop `fill` ให้ Recharts อ่าน
 * → ตัวเลขในกล่อง tooltip กลายเป็น `#000` (ดำสนิท) บนพื้นการ์ดที่มืดในโหมดมืด อ่านไม่ออก
 *
 * `content={<ChartTooltip />}` ข้าม `DefaultTooltipContent` ไปเลย — ตัวหนังสือทั้งหมดใช้
 * token ของธีม (`text-foreground`/`text-muted-foreground`) ส่วนสีของแต่ละ series ไปอยู่ที่
 * "จุดกลม" หน้าชื่อแทน ไม่ใช่สีตัวอักษร — จึงไม่มีทางย้อนกลับไปเป็น `#000` อีก
 */

type TooltipPayloadEntry = {
  name?: string | number;
  value?: number | string;
  /** สีของ series — Recharts เติมให้เมื่อ series มี fill/stroke ตรง ๆ, undefined เมื่อมาจาก <Cell> */
  color?: string;
  payload?: Record<string, unknown>;
};

export type ChartTooltipProps = {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string | number;
  /** true = ไม่แสดงหัวข้อ label (เช่นกราฟวงกลมที่ไม่มีแกน x) */
  hideLabel?: boolean;
  /** จัดรูปแบบ label แถวบนสุด */
  labelFormatter?: (label: string | number | undefined) => ReactNode;
  /** จัดรูปแบบแต่ละแถว — คืนค่า [ข้อความค่า, ชื่อ] หรือสตริงเดียว (ใช้ชื่อเดิม) */
  formatter?: (entry: TooltipPayloadEntry) => [ReactNode, ReactNode] | ReactNode;
  /** override เนื้อหาทั้งหมดของแถวบนสุด (label) — ใช้ตอนต้องโชว์บรรทัดรอง เช่น nameEn */
  renderLabel?: (first: TooltipPayloadEntry) => ReactNode;
};

/** สีจุดหน้าชื่อ — ใช้สีจาก Recharts ถ้ามี, ไม่งั้นลองมองใน payload ดิบ (เช่น <Cell> ที่ผูก color เข้า data),
    สุดท้ายจริง ๆ ค่อย fallback เป็น primary — "จุด" ผิดสีได้ไม่กระทบการอ่าน แต่ "ตัวอักษร" ต้องไม่ผิดสีเด็ดขาด */
function dotColor(entry: TooltipPayloadEntry): string {
  const raw = entry.color ?? (entry.payload?.color as string | undefined) ?? (entry.payload?.fill as string | undefined);
  if (raw && !raw.startsWith("url(")) return raw;
  return "hsl(var(--primary))";
}

export function ChartTooltip({
  active, payload, label, hideLabel, labelFormatter, formatter, renderLabel,
}: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="surface rounded-xl px-3 py-2">
      {renderLabel ? (
        renderLabel(payload[0])
      ) : (
        !hideLabel && label !== undefined && (
          <p className="text-xs font-medium tracking-tight text-muted-foreground">
            {labelFormatter ? labelFormatter(label) : label}
          </p>
        )
      )}
      <div className={renderLabel || (!hideLabel && label !== undefined) ? "mt-1 space-y-0.5" : "space-y-0.5"}>
        {payload.map((entry, i) => {
          const out = formatter ? formatter(entry) : entry.value;
          const [value, name] = Array.isArray(out) ? out : [out, entry.name];
          return (
            <div key={`${entry.name}-${i}`} className="flex items-center gap-1.5 text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor(entry) }} />
              {name !== undefined && name !== null && <span className="text-muted-foreground">{name}</span>}
              <span className="font-manrope font-bold tabular-nums text-foreground">{value}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** cursor มาตรฐาน — ไม่ส่ง = Recharts วาดสี่เหลี่ยมเทา (#ccc) เต็มความสูงกราฟทับตอนชี้เมาส์ */
export const CHART_CURSOR = { fill: "hsl(var(--muted-foreground) / 0.08)", radius: 6 } as const;
/** cursor สำหรับกราฟเส้น (LineChart/AreaChart) — เส้นแนวตั้งบาง ๆ แทนพื้นเทาเต็มความสูง */
export const CHART_CURSOR_LINE = { stroke: "hsl(var(--muted-foreground) / 0.25)", strokeWidth: 1 } as const;
