"use client";

import { useMemo } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, PieChart, Pie } from "recharts";
import { Card } from "@/components/ui/card";
import { Wallet, CalendarClock, PackageX, Building2 } from "lucide-react";
import type { SamLicenseRow } from "./sam-table";

const BAHT = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
// พาเลตต์ Nebula (น้ำเงิน→ม่วง→cyan→ส้ม→ชมพู)
const COLORS = ["#3c78ff", "#7c6bff", "#22d3ee", "#a06bff", "#ff7a2d", "#60a5fa", "#f472b6", "#818cf8"];

export function SoftwareDashboard({ licenses: allLicenses }: { licenses: SamLicenseRow[] }) {
  const stats = useMemo(() => {
    // ไม่นับ license ที่ยกเลิกการใช้งานแล้วในค่าใช้จ่าย/สถิติ
    const licenses = allLicenses.filter((l) => l.cancelledAt == null);
    const totalSpend = licenses.reduce((s, l) => s + (l.purchasePrice ?? 0), 0);
    const expiring90 = licenses.filter((l) => l.daysToExpiry !== null && l.daysToExpiry >= 0 && l.daysToExpiry <= 90);
    const expired = licenses.filter((l) => l.daysToExpiry !== null && l.daysToExpiry < 0).length;

    // spend by publisher
    const byPub = new Map<string, number>();
    for (const l of licenses) {
      if (!l.purchasePrice) continue;
      const key = l.publisher?.trim() || "ไม่ระบุ";
      byPub.set(key, (byPub.get(key) ?? 0) + l.purchasePrice);
    }
    const publisherData = Array.from(byPub.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);

    // count by license type
    const byType = new Map<string, number>();
    for (const l of licenses) {
      const key = l.licenseType?.trim() || "ไม่ระบุ";
      byType.set(key, (byType.get(key) ?? 0) + 1);
    }
    const typeData = Array.from(byType.entries()).map(([name, value]) => ({ name, value }));

    const publisherCount = new Set(licenses.map((l) => l.publisher?.trim() || "ไม่ระบุ")).size;
    return { totalSpend, expiring90, expired, publisherData, typeData, publisherCount };
  }, [allLicenses]);

  const cards = [
    { label: "ค่าใช้จ่ายรวม", value: BAHT(stats.totalSpend), icon: Wallet, accent: "text-primary" },
    { label: "ใกล้หมดอายุ (90 วัน)", value: `${stats.expiring90.length}`, icon: CalendarClock, accent: stats.expiring90.length > 0 ? "text-amber-400" : "text-foreground" },
    { label: "หมดอายุแล้ว", value: `${stats.expired}`, icon: PackageX, accent: stats.expired > 0 ? "text-destructive" : "text-foreground" },
    { label: "จำนวนผู้ผลิต", value: `${stats.publisherCount}`, icon: Building2, accent: "text-foreground" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.label} className="relative overflow-hidden p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">{c.label}</p>
              <c.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className={`mt-1 font-manrope text-2xl font-bold tabular-nums ${c.accent}`}>{c.value}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Spend by publisher */}
        <Card className="p-4 lg:col-span-2">
          <h3 className="mb-3 font-manrope text-sm font-semibold">ค่าใช้จ่ายตามผู้ผลิต</h3>
          {stats.publisherData.length === 0 ? (
            <p className="py-10 text-center text-xs text-muted-foreground">ยังไม่มีข้อมูลราคา</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={stats.publisherData} layout="vertical" margin={{ left: 8, right: 16 }}>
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
                  {stats.publisherData.map((_, i) => <Cell key={i} fill={`url(#swGradH${i % COLORS.length})`} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Card>

        {/* By license type */}
        <Card className="p-4">
          <h3 className="mb-3 font-manrope text-sm font-semibold">แยกตามประเภทลิขสิทธิ์</h3>
          {stats.typeData.length === 0 ? (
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
                <Pie data={stats.typeData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={45} outerRadius={80} paddingAngle={3} cornerRadius={6}>
                  {stats.typeData.map((_, i) => <Cell key={i} fill={`url(#swGradV${i % COLORS.length})`} />)}
                </Pie>
                <Tooltip
                  contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 12, fontSize: 12 }}
                  formatter={(v: number, n: string) => [`${v} รายการ`, n]}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {stats.typeData.map((t, i) => (
              <span key={t.name} className="flex items-center gap-1 text-2xs text-muted-foreground">
                <span className="inline-block h-2 w-2 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />
                {t.name} ({t.value})
              </span>
            ))}
          </div>
        </Card>
      </div>

      {/* Expiring soon list */}
      {stats.expiring90.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-3 flex items-center gap-1.5 font-manrope text-sm font-semibold text-amber-500">
            <CalendarClock className="h-4 w-4" /> ใกล้หมดอายุภายใน 90 วัน
          </h3>
          <div className="flex flex-wrap gap-2">
            {stats.expiring90.sort((a, b) => (a.daysToExpiry ?? 0) - (b.daysToExpiry ?? 0)).map((l) => (
              <div key={l.id} className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-1.5">
                <span className="text-xs font-medium text-foreground">{l.softwareName ?? "—"}</span>
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-2xs font-semibold text-amber-500">{l.daysToExpiry} วัน</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
