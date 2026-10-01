"use client";

import { LineChart, Line, ComposedChart, Bar, Legend, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine, Dot } from "recharts";
import { ChartTooltip, CHART_CURSOR_LINE } from "@/components/ui/chart-tooltip";
import { CHART_COLOR } from "@/lib/chart-palette";
import { formatKpiValue, type KpiStatus } from "@/lib/kpi/compute";
import type { KpiUnit } from "@/lib/kpi/definitions";

/**
 * กราฟแนวโน้มค่า KPI รายงวด — เส้นเดียว (ไม่ต้องมี legend ตาม dataviz skill: "a single series
 * needs no legend box — the title names it") จุดแต่ละงวดลงสีตามสถานะผ่าน/ไม่ผ่าน (status color,
 * ไม่ใช่สีตามลำดับซีรีส์) เพื่อเห็นแนวโน้มพร้อมจุดที่ตกเป้าในภาพเดียว
 *
 * ไม่มี <ChartDataToggle> เพราะตารางกรอกผล 12 เดือนที่อยู่ในหน้าเดียวกัน "เป็น" มุมมองตารางอยู่แล้ว
 * ไม่ต้องทำซ้ำ (ต่างจากกราฟวงกลม/สัดส่วนที่ไม่มีตารางคู่กันในหน้า)
 */
export type TrendPoint = {
  month: number;
  label: string;
  value: number | null;
  status: KpiStatus;
  effective: boolean;
  /** ตัวเศษ/ตัวหารของงวด (เฉพาะ KPI แบบ ratio) — ใช้วาดแท่งคู่เส้น % (K3) */
  num?: number | null;
  den?: number | null;
};

/** รูปแบบกราฟ: ratio = แท่งตัวเศษ/ตัวหาร + เส้น % · bars = จำนวนนับ (แท่งอย่างเดียว) · line = ค่าเดี่ยวอื่น ๆ */
export type TrendKind = "ratio" | "bars" | "line";

const DOT_COLOR: Record<KpiStatus, string> = {
  pass: CHART_COLOR.primary,
  fail: CHART_COLOR.danger,
  no_target: CHART_COLOR.violet,
  annual_target: CHART_COLOR.sky,
  empty: CHART_COLOR.tick,
  unavailable: CHART_COLOR.tick,
  future: CHART_COLOR.tick,
  not_effective: CHART_COLOR.tick,
};

function StatusDot(props: { cx?: number; cy?: number; payload?: TrendPoint }) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload || payload.value == null) return null;
  return <Dot cx={cx} cy={cy} r={4} fill={DOT_COLOR[payload.status]} stroke="hsl(var(--card))" strokeWidth={1.5} />;
}

export function KpiTrendChart({ points, unit, targetValue, kind = "line" }: {
  kind?: TrendKind;
  points: TrendPoint[];
  unit: KpiUnit;
  targetValue: number | null;
}) {
  // เส้นวาดเฉพาะงวดที่มีค่าจริง (ตัดงวดอนาคต/ไม่บังคับใช้ทิ้งไป) — ค่า null คั่นกลางทำให้เส้นขาดช่วง
  // ตรงกับความจริงที่ยังไม่มีข้อมูล แทนที่จะลากเส้นผ่านเหมือนมีข้อมูลต่อเนื่อง
  const hasAnyValue = points.some((p) => p.value != null);
  if (!hasAnyValue) {
    return <p className="py-8 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูลพอจะวาดกราฟแนวโน้ม</p>;
  }

  if (kind === "bars" || kind === "ratio") {
    return <BarsChart points={points} unit={unit} targetValue={targetValue} kind={kind} />;
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 8, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} />
          <YAxis tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} width={48} />
          {targetValue != null && (
            <ReferenceLine
              y={targetValue}
              stroke={CHART_COLOR.subtle}
              strokeDasharray="4 4"
              label={{ value: `เป้า ${formatKpiValue(targetValue, unit)}`, fontSize: 12, fill: CHART_COLOR.tick, position: "insideTopRight" }}
            />
          )}
          <Tooltip
            content={
              <ChartTooltip
                formatter={(e) => {
                  const p = e.payload as TrendPoint | undefined;
                  const val = p?.value == null ? "ยังไม่มีข้อมูล" : formatKpiValue(p.value, unit);
                  return [val, "ค่า KPI"];
                }}
              />
            }
            cursor={CHART_CURSOR_LINE}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke={CHART_COLOR.primary}
            strokeWidth={2}
            dot={<StatusDot />}
            activeDot={{ r: 5 }}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** แท่ง: ratio → ตัวหาร(จาง)+ตัวเศษ(เข้ม) แกนซ้าย พร้อมเส้น % แกนขวา · bars → ค่าต่องวดอย่างเดียว (G3, Y1) */
function BarsChart({ points, unit, targetValue, kind }: { points: TrendPoint[]; unit: KpiUnit; targetValue: number | null; kind: "ratio" | "bars" }) {
  const ratio = kind === "ratio";
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 8, right: ratio ? 8 : 12, bottom: 8, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLOR.grid} vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} />
          <YAxis yAxisId="n" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} width={40} allowDecimals={false} />
          {ratio && <YAxis yAxisId="p" orientation="right" tick={{ fontSize: 12 }} stroke={CHART_COLOR.tick} width={44} domain={[0, 100]} unit="%" />}
          {targetValue != null && (
            <ReferenceLine
              yAxisId={ratio ? "p" : "n"}
              y={targetValue}
              stroke={CHART_COLOR.subtle}
              strokeDasharray="4 4"
              label={{ value: `เป้า ${formatKpiValue(targetValue, unit)}`, fontSize: 12, fill: CHART_COLOR.tick, position: "insideTopLeft" }}
            />
          )}
          <Tooltip
            content={
              <ChartTooltip
                formatter={(e) => {
                  const v = typeof e.value === "number" ? e.value : null;
                  // series ค่า KPI ตั้งชื่อว่า "ค่า KPI" — ที่เหลือ (ตัวเศษ/ตัวหาร) เป็นจำนวนนับตรง ๆ
                  if (e.name === "ค่า KPI") return [v == null ? "ยังไม่มีข้อมูล" : formatKpiValue(v, unit), "ค่า KPI"];
                  return [v == null ? "—" : String(v), e.name ?? ""];
                }}
              />
            }
            cursor={{ fill: "hsl(var(--foreground) / 0.04)" }}
          />
          {ratio && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
          {/* ห้ามห่อด้วย <>...</> — Recharts ไม่เดินเข้า Fragment ทำให้ซีรีส์หายทั้งหมดโดยไม่มี error */}
          {ratio && <Bar yAxisId="n" name="ตัวหาร" dataKey="den" fill={CHART_COLOR.grid} radius={[3, 3, 0, 0]} />}
          {ratio && <Bar yAxisId="n" name="ตัวเศษ" dataKey="num" fill={CHART_COLOR.primary} fillOpacity={0.65} radius={[3, 3, 0, 0]} />}
          {ratio && <Line yAxisId="p" name="ค่า KPI" type="monotone" dataKey="value" stroke={CHART_COLOR.violet} strokeWidth={2} dot={<StatusDot />} connectNulls={false} />}
          {!ratio && <Bar yAxisId="n" name="ค่า KPI" dataKey="value" fill={CHART_COLOR.primary} radius={[3, 3, 0, 0]} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
