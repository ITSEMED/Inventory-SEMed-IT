"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShieldAlert, BatteryWarning, Signal, Boxes, ClipboardCheck, AppWindow, SlidersHorizontal, UserX, ShieldOff, Wrench, Inbox, CalendarClock, Wifi, PackageX } from "lucide-react";
import type { AlertItem } from "@/lib/alerts";

export type AlertsData = {
  warranty: AlertItem[];
  warrantyExpired: AlertItem[];
  upsBattery: AlertItem[];
  sim: AlertItem[];
  software: AlertItem[];
  lowStock: AlertItem[];
  outOfStock: AlertItem[];
  noOwner: AlertItem[];
  overdueRepair: AlertItem[];
  pendingRequests: AlertItem[];
  pmOverdue: AlertItem[];
  ispContract: AlertItem[];
  notInspected: number;
};

type ListKey = "warranty" | "warrantyExpired" | "upsBattery" | "sim" | "software" | "lowStock" | "outOfStock" | "noOwner" | "overdueRepair" | "pendingRequests" | "pmOverdue" | "ispContract";
type ModuleKey = ListKey | "pm";

const LIST_MODULES: { key: ListKey; title: string; icon: typeof ShieldAlert; color: string; empty: string }[] = [
  { key: "warranty", title: "ประกันใกล้หมด (90 วัน)", icon: ShieldAlert, color: "text-amber-500", empty: "ไม่มีอุปกรณ์ประกันใกล้หมด" },
  { key: "warrantyExpired", title: "ประกันหมดแล้ว", icon: ShieldOff, color: "text-rose-500", empty: "ไม่มีอุปกรณ์ประกันหมด" },
  { key: "upsBattery", title: "UPS ต้องเปลี่ยนแบต (30 วัน)", icon: BatteryWarning, color: "text-red-500", empty: "ยังไม่มี UPS ที่ต้องเปลี่ยนแบต" },
  { key: "sim", title: "SIM ใกล้หมดอายุ (30 วัน)", icon: Signal, color: "text-sky-500", empty: "ไม่มี SIM ใกล้หมด" },
  { key: "ispContract", title: "สัญญา ISP ใกล้หมด (90 วัน)", icon: Wifi, color: "text-cyan-500", empty: "ไม่มีสัญญา ISP ใกล้หมด" },
  { key: "software", title: "ลิขสิทธิ์ซอฟต์แวร์ใกล้หมด (90 วัน)", icon: AppWindow, color: "text-fuchsia-500", empty: "ไม่มีซอฟต์แวร์ใกล้หมดอายุ" },
  { key: "lowStock", title: "ของสิ้นเปลืองใกล้หมด", icon: Boxes, color: "text-violet-500", empty: "สต๊อกเพียงพอ" },
  { key: "outOfStock", title: "ของสิ้นเปลืองหมด (0)", icon: PackageX, color: "text-red-500", empty: "ไม่มีของที่หมด" },
  { key: "noOwner", title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", icon: UserX, color: "text-orange-500", empty: "ทุกเครื่องที่ใช้งานมีผู้ถือครอง" },
  { key: "overdueRepair", title: "ส่งซ่อมเกินกำหนดคืน", icon: Wrench, color: "text-amber-600", empty: "ไม่มีงานซ่อมเกินกำหนด" },
  { key: "pendingRequests", title: "ใบแจ้งซ่อมรอรับเข้า", icon: Inbox, color: "text-blue-500", empty: "ไม่มีใบแจ้งซ่อมค้าง" },
  { key: "pmOverdue", title: "PM เกินกำหนด", icon: CalendarClock, color: "text-emerald-600", empty: "ไม่มี PM เกินกำหนด" },
];

const ALL_MODULES: { key: ModuleKey; title: string }[] = [
  ...LIST_MODULES.map((m) => ({ key: m.key as ModuleKey, title: m.title })),
  { key: "pm", title: "ยังไม่ตรวจ PM ปีนี้" },
];

const STORAGE_KEY = "alerts:hidden";
const WIDE_KEY = "alerts:wide";

function Section({ icon: Icon, title, items, color }: { icon: typeof ShieldAlert; title: string; items: AlertItem[]; color: string }) {
  return (
    <Card className="p-5">
      <h2 className="mb-3 flex items-center gap-2 font-manrope text-sm font-semibold">
        <Icon className={`h-4 w-4 ${color}`} /> {title} <Badge variant="secondary">{items.length}</Badge>
      </h2>
      <div className="divide-y divide-border">
        {items.map((it, i) => (
          <Link key={i} href={it.href} className="flex items-center gap-3 py-2 hover:bg-foreground/[0.02]">
            <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
            <span className={`shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums ${it.days != null && it.days <= 30 ? "font-medium text-amber-500" : "text-muted-foreground"}`}>{it.sub}</span>
          </Link>
        ))}
      </div>
    </Card>
  );
}

export function AlertsBoard({ data }: { data: AlertsData }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [wide, setWide] = useState<Set<string>>(new Set());
  const [customizing, setCustomizing] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setHidden(new Set(JSON.parse(raw) as string[]));
      const rw = localStorage.getItem(WIDE_KEY);
      if (rw) setWide(new Set(JSON.parse(rw) as string[]));
    } catch {}
  }, []);

  function toggle(key: ModuleKey) {
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...next])); } catch {}
      return next;
    });
  }
  function toggleWide(key: ListKey) {
    setWide((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      try { localStorage.setItem(WIDE_KEY, JSON.stringify([...next])); } catch {}
      return next;
    });
  }

  const visibleLists = LIST_MODULES.filter((m) => !hidden.has(m.key));
  const nonEmpty = visibleLists.filter((m) => data[m.key].length > 0);
  const emptyOnes = visibleLists.filter((m) => data[m.key].length === 0);
  const pmVisible = !hidden.has("pm");
  const pmHasWork = pmVisible && data.notInspected > 0;
  const hiddenCount = ALL_MODULES.filter((m) => hidden.has(m.key)).length;

  // แถบ "ปกติ" รวมหมวดที่ว่าง + PM ที่ครบแล้ว (ไม่กินพื้นที่เป็นการ์ดใหญ่)
  const clearNames = [
    ...emptyOnes.map((m) => m.title.replace(/\s*\(.*\)/, "")),
    ...(pmVisible && data.notInspected === 0 ? ["ตรวจ PM ปีนี้"] : []),
  ];
  const nothingVisible = nonEmpty.length === 0 && !pmHasWork && clearNames.length === 0;

  return (
    <div className="space-y-5">
      {/* customize bar */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setCustomizing((v) => !v)}
          aria-expanded={customizing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" /> ปรับแต่ง
          {hiddenCount > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">ซ่อน {hiddenCount}</span>}
        </button>
      </div>

      {customizing && (
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold text-foreground">เลือกการ์ดที่แสดง · ติ๊ก “กว้าง” เพื่อขยายเต็มแถว</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ALL_MODULES.map((m) => (
              <div key={m.key} className="flex items-center gap-2.5 rounded-lg border border-border p-2.5 text-xs">
                <label className="flex flex-1 cursor-pointer items-center gap-2.5 truncate">
                  <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={!hidden.has(m.key)} onChange={() => toggle(m.key)} />
                  <span className="truncate text-foreground">{m.title}</span>
                </label>
                {m.key !== "pm" && (
                  <label className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] ${wide.has(m.key) ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
                    <input type="checkbox" className="h-3 w-3 accent-[hsl(var(--primary))]" checked={wide.has(m.key)} onChange={() => toggleWide(m.key as ListKey)} disabled={hidden.has(m.key)} />
                    กว้าง
                  </label>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {nothingVisible ? (
        <Card className="p-8 text-center text-xs text-muted-foreground">ไม่มีการแจ้งเตือน — ทุกอย่างปกติ ✓</Card>
      ) : (
        <>
          {nonEmpty.length > 0 && (
            <div className="grid gap-5 lg:grid-cols-2">
              {nonEmpty.map((m) => (
                <div key={m.key} className={wide.has(m.key) ? "lg:col-span-2" : ""}>
                  <Section icon={m.icon} title={m.title} items={data[m.key]} color={m.color} />
                </div>
              ))}
            </div>
          )}
          {pmHasWork && (
            <Card className="flex items-center justify-between p-5">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-emerald-500" />
                <span className="text-sm text-foreground">ยังไม่ตรวจ PM ปีนี้</span>
              </div>
              <Link href="/pm" className="text-xs text-primary hover:underline">{data.notInspected} เครื่อง — ไปหน้าตรวจ PM →</Link>
            </Card>
          )}
          {clearNames.length > 0 && (
            <Card className="flex flex-wrap items-center gap-x-2 gap-y-1 p-3.5 text-[11px] text-muted-foreground">
              <span className="font-medium text-emerald-500">✓ ปกติ:</span>
              {clearNames.map((n, i) => (
                <span key={i}>{n}{i < clearNames.length - 1 ? " ·" : ""}</span>
              ))}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
