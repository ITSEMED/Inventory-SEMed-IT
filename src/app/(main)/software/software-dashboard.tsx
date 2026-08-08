"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Wallet, CalendarClock, PackageX, Building2 } from "lucide-react";
import type { SamLicenseRow, FilterMode } from "./sam-table";

const BAHT = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
// lazy recharts → ตัดออกจาก initial JS ของหน้า /software
const SoftwareCharts = dynamic(() => import("./software-charts").then((m) => m.SoftwareCharts), {
  ssr: false, loading: () => <div className="grid grid-cols-1 gap-4 lg:grid-cols-3"><div className="h-64 animate-pulse rounded-xl bg-muted/30 lg:col-span-2" /><div className="h-64 animate-pulse rounded-xl bg-muted/30" /></div>,
});

export function SoftwareDashboard({ licenses: allLicenses, filter, onFilter }: {
  licenses: SamLicenseRow[];
  /** โหมดกรองที่ตารางใช้อยู่ — ให้การ์ดรู้ว่าตัวเองถูกเลือกอยู่หรือเปล่า */
  filter?: FilterMode;
  /** กดการ์ด → สั่งตารางกรอง (โหมดมีอยู่ใน SamTable แล้ว การ์ดแค่ต่อสาย) */
  onFilter?: (mode: FilterMode) => void;
}) {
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

  /**
   * `mode` = โหมดกรองที่การ์ดสั่งได้จริง — มีเฉพาะสองใบที่ SamTable รองรับ
   * "ค่าใช้จ่ายรวม" กับ "จำนวนผู้ผลิต" ไม่มีโหมดกรองรองรับ จึงคงเป็นตัวเลขเฉย ๆ
   * (ไม่ทำปุ่มหลอกที่กดแล้วไม่เกิดอะไร — ดู DESIGN.md เรื่อง affordance)
   */
  const cards: { label: string; value: string; icon: typeof Wallet; accent: string; mode?: FilterMode }[] = [
    { label: "ค่าใช้จ่ายรวม", value: BAHT(stats.totalSpend), icon: Wallet, accent: "text-primary" },
    { label: "ใกล้หมดอายุ (90 วัน)", value: `${stats.expiring90.length}`, icon: CalendarClock, accent: stats.expiring90.length > 0 ? "text-amber-400" : "text-foreground", mode: "expiring" },
    { label: "หมดอายุแล้ว", value: `${stats.expired}`, icon: PackageX, accent: stats.expired > 0 ? "text-destructive" : "text-foreground", mode: "expired" },
    { label: "จำนวนผู้ผลิต", value: `${stats.publisherCount}`, icon: Building2, accent: "text-foreground" },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const body = (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{c.label}</p>
                <c.icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <p className={`mt-1 font-manrope text-2xl font-bold tabular-nums ${c.accent}`}>{c.value}</p>
            </>
          );
          if (!c.mode || !onFilter) {
            return <Card key={c.label} className="relative overflow-hidden p-4">{body}</Card>;
          }
          const active = filter === c.mode;
          return (
            <Card key={c.label} className={cn("relative overflow-hidden p-0", active && "ring-2 ring-primary/40")}>
              <button
                type="button"
                aria-pressed={active}
                title={active ? "กดอีกครั้งเพื่อเลิกกรอง" : `กรองเฉพาะ${c.label}`}
                onClick={() => onFilter(active ? "all" : c.mode!)}
                className="w-full p-4 text-left transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40"
              >
                {body}
              </button>
            </Card>
          );
        })}
      </div>

      <SoftwareCharts publisherData={stats.publisherData} typeData={stats.typeData} />

      {/* Expiring soon list */}
      {stats.expiring90.length > 0 && (
        <Card className="p-4">
          <h3 className="mb-3 flex items-center gap-1.5 font-manrope text-sm font-semibold text-amber-500">
            <CalendarClock className="h-4 w-4" /> ใกล้หมดอายุภายใน 90 วัน
          </h3>
          <div className="flex flex-wrap gap-2">
            {/* ชิปแต่ละอันพาไปหน้ารายละเอียดของลิขสิทธิ์นั้น — เดิมเป็น div เฉย ๆ เห็นชื่อแล้วไปต่อไม่ได้ */}
            {stats.expiring90.sort((a, b) => (a.daysToExpiry ?? 0) - (b.daysToExpiry ?? 0)).map((l) => (
              <Link key={l.id} href={`/software/${l.id}`}
                className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-1.5 transition-colors hover:bg-amber-500/15">
                <span className="text-xs font-medium text-foreground">{l.softwareName ?? "—"}</span>
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-2xs font-semibold text-amber-500">{l.daysToExpiry} วัน</span>
              </Link>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
