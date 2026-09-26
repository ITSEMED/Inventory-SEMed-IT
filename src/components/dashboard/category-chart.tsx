"use client";

import { useEffect, useState } from "react";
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

// ตัดชื่อยาวเป็นบรรทัดสั้นๆ แบบเต็มคำมากขึ้น (ไม่จมหาย) — ใช้กับแกนล่างของกราฟแท่งตั้งเท่านั้น
function AngledTick({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value: string }; fill?: string }) {
  const text = payload?.value ?? "";
  const short = text.length > 12 ? text.slice(0, 11) + "…" : text;
  return (
    <text x={x} y={y} dy={4} dx={-4} textAnchor="end" transform={`rotate(-35, ${x}, ${y})`} fontSize={10} fill={fill}>
      {short}
    </text>
  );
}

/** ชื่อหมวดของกราฟแท่งนอน — แนวนอนตรง ๆ ไม่ต้องเอียง อ่านได้เต็มคำกว่าเดิม */
function CategoryTick({ x, y, payload, fill }: { x?: number; y?: number; payload?: { value: string }; fill?: string }) {
  const text = payload?.value ?? "";
  const short = text.length > 16 ? text.slice(0, 15) + "…" : text;
  return (
    <text x={x} y={y} dy={3} dx={-4} textAnchor="end" fontSize={10} fill={fill}>
      {short}
    </text>
  );
}

/**
 * จอแคบ → สลับเป็นกราฟแท่งนอน
 *
 * ชื่อหมวดภาษาไทยยาว 10 อันบนการ์ดกว้าง ~300px ทำให้ป้ายเอียงทับกันจนอ่านไม่ออก (ของเดิมเป็นแบบนี้
 * มาตลอด) แท่งนอนให้ชื่ออ่านซ้าย→ขวาทีละบรรทัด ไม่ต้องเอียง ไม่ต้องตัดคำทิ้งเยอะ
 *
 * เริ่มที่ false เสมอแล้วค่อยสลับใน useEffect หลัง mount ตามกติกาของโปรเจกต์ (ห้ามอ่าน
 * window.matchMedia ใน useState initializer — มีเทสต์ใน ui-conventions.test.ts คุมไว้ เพราะเคย
 * ทำหน้าปฏิทินพังด้วย hydration mismatch จริงเมื่อ ส.ค. 2569) จอแคบจึงเห็นแท่งตั้งหนึ่งเฟรม
 * ก่อนสลับเป็นแท่งนอน — ยอมแลกกับการไม่มีข้อยกเว้นในกฎที่ใช้ทั้งโปรเจกต์
 */
const NARROW_QUERY = "(max-width: 639px)";

function useNarrowLayout(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return narrow;
}

export function CategoryChart({ data }: Props) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const narrow = useNarrowLayout();
  const tick = resolvedTheme === "light" ? "#5b6b90" : "#8ea6d8"; // tint น้ำเงินอ่อนให้เข้าโทน nebula

  const display = data.slice(0, 10);
  const go = (row?: Row) => { const r = row?.code ? CODE_ROUTE[row.code] : null; if (r) router.push(r); };

  return (
    <div className="surface hairline-top relative flex flex-col overflow-hidden lg:col-span-2">
      <div className="border-b border-border px-5 py-4">
        <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">อุปกรณ์ตามประเภท</h2>
        <p className="text-xs tracking-tight text-muted-foreground">จำนวนอุปกรณ์แยกตาม category (top 10) · คลิกที่แท่งเพื่อดูรายการ</p>
      </div>

      <div className="flex min-h-0 flex-1 flex-col p-5">
        {data.length === 0 ? (
          <div className="flex h-48 items-center justify-center">
            <p className="text-xs text-muted-foreground">ยังไม่มีข้อมูล</p>
          </div>
        ) : (
          <ChartDataToggle fill rows={display.map((d, i) => ({ name: d.name, value: d.value, color: COLORS[i % COLORS.length] }))} valueLabel="เครื่อง">
          {/* ยืดเต็มความสูงที่การ์ดได้รับ — การ์ดนี้อยู่กริดเดียวกับ StatusChart ที่สูงกว่า (โดนัท +
              legend + รายการสถานะ) จึงถูกยืดตามความสูงแถว เดิมกราฟล็อกไว้ 280px ส่วนเกินเกือบ 150px
              ไปกองเป็นที่ว่างใต้แท่งกราฟ · minHeight กันกรณีจอแคบที่กริดเป็นคอลัมน์เดียว (ไม่มีอะไร
              มายืดให้ ความสูงของบรรพบุรุษเป็น auto ทั้งสาย → height:100% จะได้ 0 แล้วกราฟไม่เรนเดอร์เลย)
              ตั้งเป็น inline style ไม่ใช่คลาส Tailwind โดยเจตนา: ค่านี้เป็นเงื่อนไข "กราฟจะโผล่ไหม"
              ไม่ใช่การตกแต่ง จึงไม่ควรขึ้นกับการ purge/แคชของ Tailwind (เจอจริงตอนทดสอบ — dev server
              ที่ค้างอยู่ไม่ได้คอมไพล์คลาส min-h-[320px] ใหม่ให้ กราฟจึงหายไปทั้งใบบนจอมือถือ) */}
          <div style={{ height: "100%", minHeight: 320, filter: "drop-shadow(0 4px 18px rgba(79,139,255,0.42))" }}>
          <ResponsiveContainer width="100%" height="100%">
            {/* bottom: 0 — พื้นที่ของป้ายชื่อหมวดนับจาก XAxis height อยู่แล้ว (Recharts บวกทั้ง
                margin.bottom และความสูงแกนเข้าด้วยกัน) เดิมใส่ 64 คู่กับ height 70 = จองไว้ 134px
                ให้ป้ายเอียงที่ใช้จริงแค่ ~45px แท่งกราฟจึงเตี้ยกว่าที่ควรเป็นเกือบครึ่ง */}
            <BarChart
              aria-hidden="true" accessibilityLayer={false} data={display}
              layout={narrow ? "vertical" : "horizontal"}
              barCategoryGap={narrow ? "22%" : "30%"} maxBarSize={narrow ? 20 : 48}
              margin={narrow ? { top: 4, right: 16, left: 0, bottom: 4 } : { top: 4, right: 8, left: -18, bottom: 0 }}
            >
              <defs>
                {COLORS.map((c, i) => (
                  // ไล่เฉดตามทิศของแท่ง: ตั้ง = บน→ล่าง · นอน = ซ้าย→ขวา (ไล่ผิดทิศแล้วแท่งนอนจะดู
                  // จางหมดทั้งแท่งเพราะปลายเข้มโดนตัดอยู่นอกแท่ง)
                  <linearGradient key={i} id={`catGrad${i}`} x1="0" y1="0" x2={narrow ? "1" : "0"} y2={narrow ? "0" : "1"}>
                    <stop offset="0%" stopColor={c} stopOpacity={0.98} />
                    <stop offset="55%" stopColor={c} stopOpacity={0.72} />
                    <stop offset="100%" stopColor={c} stopOpacity={0.32} />
                  </linearGradient>
                ))}
              </defs>
              {/* แกนสองตัวนี้ต้องเป็นลูกตรงของ BarChart เสมอ (Recharts หาลูกตามชนิด) จึงสลับ "props"
                  ตามทิศทาง แทนที่จะสลับทั้ง element ใน fragment */}
              <XAxis
                {...(narrow
                  ? { type: "number" as const, allowDecimals: false, tick: { fontSize: 12, fill: tick } }
                  : {
                      dataKey: "name", interval: 0 as const, height: 52,
                      tick: (props: object) => <AngledTick {...props} fill={tick} />,
                    })}
                axisLine={false} tickLine={false}
              />
              <YAxis
                {...(narrow
                  ? {
                      type: "category" as const, dataKey: "name", width: 104, interval: 0 as const,
                      tick: (props: object) => <CategoryTick {...props} fill={tick} />,
                    }
                  : { tick: { fontSize: 12, fill: tick }, allowDecimals: false })}
                axisLine={false} tickLine={false}
              />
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
              <Bar dataKey="value" radius={narrow ? [2, 8, 8, 2] : [8, 8, 2, 2]} className="cursor-pointer" onClick={(d) => go(d as unknown as Row)}>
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
