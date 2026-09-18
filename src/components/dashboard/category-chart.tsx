"use client";

import { useRouter } from "next/navigation";
import { ChartDataToggle } from "@/components/ui/chart-data-toggle";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { useTheme } from "next-themes";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

// พาเลตต์ Nebula (น้ำเงิน→ม่วง→cyan→ส้ม→ชมพู) — เข้าชุดกับธีมอวกาศ
const COLORS = ["#3c78ff","#7c6bff","#22d3ee","#a06bff","#ff7a2d","#4f8bff","#c084fc","#38bdf8","#fb923c","#818cf8","#f472b6","#60a5fa","#a78bfa","#2dd4bf","#f59e0b"];

// code หมวด → หน้ารายการอุปกรณ์
const CODE_ROUTE: Record<string, string> = {
  "01": "/assets/computers", "02": "/assets/monitors", "03": "/assets/peripherals",
  "04": "/assets/accessories", "05": "/assets/ups", "06": "/assets/phones",
  "07": "/assets/tablets", "08": "/assets/tv", "09": "/assets/mobiles",
  "10": "/assets/access-control", "11": "/assets/ap", "12": "/assets/cctv",
  "13": "/assets/network", "14": "/assets/printers", "15": "/software",
};

interface Props {
  data: { name: string; nameEn: string; code?: string; value: number }[];
}

type Row = { name: string; nameEn: string; code?: string; value: number };

// ตัดชื่อยาวเป็นบรรทัดสั้นๆ แบบเต็มคำมากขึ้น (ไม่จมหาย)
function AngledTick({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value: string }; fill?: string }) {
  const text = payload?.value ?? "";
  const short = text.length > 12 ? text.slice(0, 11) + "…" : text;
  return (
    <text x={x} y={y} dy={4} dx={-4} textAnchor="end" transform={`rotate(-35, ${x}, ${y})`} fontSize={10} fill={fill}>
      {short}
    </text>
  );
}

export function CategoryChart({ data }: Props) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const tick = resolvedTheme === "light" ? "#5b6b90" : "#8ea6d8"; // tint น้ำเงินอ่อนให้เข้าโทน nebula

  const display = data.slice(0, 10);
  const go = (row?: Row) => { const r = row?.code ? CODE_ROUTE[row.code] : null; if (r) router.push(r); };

  return (
    <div className="surface hairline-top relative overflow-hidden lg:col-span-2">
      <div className="border-b border-border px-5 py-4">
        <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">อุปกรณ์ตามประเภท</h2>
        <p className="text-xs tracking-tight text-muted-foreground">จำนวนอุปกรณ์แยกตาม category (top 10) · คลิกที่แท่งเพื่อดูรายการ</p>
      </div>

      <div className="p-5">
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
          </div>
        ) : (
          <ChartDataToggle rows={display.map((d, i) => ({ name: d.name, value: d.value, color: COLORS[i % COLORS.length] }))} valueLabel="เครื่อง">
          <div style={{ filter: "drop-shadow(0 4px 18px rgba(79,139,255,0.42))" }}>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart aria-hidden="true" accessibilityLayer={false} data={display} barCategoryGap="30%" maxBarSize={48} margin={{ top: 4, right: 8, left: -18, bottom: 64 }}>
              <defs>
                {COLORS.map((c, i) => (
                  <linearGradient key={i} id={`catGrad${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c} stopOpacity={0.98} />
                    <stop offset="55%" stopColor={c} stopOpacity={0.72} />
                    <stop offset="100%" stopColor={c} stopOpacity={0.32} />
                  </linearGradient>
                ))}
              </defs>
              <XAxis
                dataKey="name" interval={0} height={70} axisLine={false} tickLine={false}
                tick={(props) => <AngledTick {...props} fill={tick} />}
              />
              <YAxis tick={{ fontSize: 10, fill: tick }} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip
                content={
                  <ChartTooltip
                    hideLabel
                    renderLabel={(first) => {
                      const r = first.payload as unknown as Row | undefined;
                      return r ? (
                        <>
                          <p className="text-xs font-semibold tracking-tight text-foreground">{r.name}</p>
                          {r.nameEn && r.nameEn !== "-" && <p className="text-2xs tracking-tight text-muted-foreground">{r.nameEn}</p>}
                        </>
                      ) : null;
                    }}
                    formatter={(e) => [
                      <span key="v" className="text-xl">{e.value} <span className="text-xs font-normal text-muted-foreground">ชิ้น</span></span>,
                      null,
                    ]}
                  />
                }
                cursor={{ fill: "hsl(var(--muted-foreground) / 0.08)", radius: 6 }}
              />
              <Bar dataKey="value" radius={[8, 8, 2, 2]} className="cursor-pointer" onClick={(d) => go(d as unknown as Row)}>
                {display.map((_, i) => <Cell key={i} fill={`url(#catGrad${i % COLORS.length})`} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          </div>
          </ChartDataToggle>
        )}
      </div>
    </div>
  );
}
