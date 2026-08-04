"use client";

import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, PieChart, Pie } from "recharts";
import { Card } from "@/components/ui/card";

const BAHT = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
const COLORS = ["#3c78ff", "#7c6bff", "#22d3ee", "#a06bff", "#ff7a2d", "#60a5fa", "#f472b6", "#818cf8"];

type Datum = { name: string; value: number };

export function SoftwareCharts({ publisherData, typeData }: { publisherData: Datum[]; typeData: Datum[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Spend by publisher */}
      <Card className="p-4 lg:col-span-2">
        <h3 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายตามผู้ผลิต</h3>
        {publisherData.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูลราคา</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={publisherData} layout="vertical" margin={{ left: 8, right: 16 }}>
              <defs>
                {COLORS.map((c, i) => (
                  <linearGradient key={i} id={`swGradH${i}`} x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor={c} stopOpacity={0.95} />
                    <stop offset="100%" stopColor={c} stopOpacity={0.4} />
                  </linearGradient>
                ))}
              </defs>
              <XAxis type="number" tick={{ fontSize: 11, fill: "currentColor" }} tickFormatter={BAHT} className="text-muted-foreground" />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: "currentColor" }} className="text-muted-foreground" />
              <Tooltip
                cursor={{ fill: "rgba(60,120,255,0.08)" }}
                contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                formatter={(v: number) => [BAHT(v), "ค่าใช้จ่าย"]}
              />
              <Bar dataKey="value" radius={[0, 6, 6, 0]}>
                {publisherData.map((_, i) => <Cell key={i} fill={`url(#swGradH${i % COLORS.length})`} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>

      {/* By license type */}
      <Card className="p-4">
        <h3 className="mb-3 font-manrope text-sm font-semibold">แยกตามประเภทลิขสิทธิ์</h3>
        {typeData.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">ไม่มีข้อมูล</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <defs>
                {COLORS.map((c, i) => (
                  <linearGradient key={i} id={`swGradV${i}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c} stopOpacity={1} />
                    <stop offset="100%" stopColor={c} stopOpacity={0.55} />
                  </linearGradient>
                ))}
              </defs>
              <Pie data={typeData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={80} paddingAngle={3} cornerRadius={6}>
                {typeData.map((_, i) => <Cell key={i} fill={`url(#swGradV${i % COLORS.length})`} />)}
              </Pie>
              <Tooltip
                contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                formatter={(v: number, n: string) => [`${v} รายการ`, n]}
              />
            </PieChart>
          </ResponsiveContainer>
        )}
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {typeData.map((t, i) => (
            <span key={t.name} className="flex items-center gap-1 text-2xs text-muted-foreground">
              <span className="inline-block h-2 w-2 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
              {t.name} ({t.value})
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}
