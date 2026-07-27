"use client";

import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Wrench, CalendarClock, Inbox, PackageX, Boxes, UserX, CheckCircle2 } from "lucide-react";
import type { AlertItem } from "@/lib/alerts";

export type TodayData = {
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  outOfStock: AlertItem[];
  lowStock: AlertItem[];
  noOwner: AlertItem[];
};

type Key = keyof TodayData;
type Urgency = "overdue" | "today" | "backlog";

const MODULES: { key: Key; title: string; icon: typeof Wrench; urgency: Urgency; empty: string }[] = [
  { key: "overdueRepair", title: "ส่งซ่อมเกินกำหนดคืน", icon: Wrench, urgency: "overdue", empty: "ไม่มีงานซ่อมเกินกำหนด" },
  { key: "pmOverdue", title: "PM เกินกำหนด", icon: CalendarClock, urgency: "overdue", empty: "ไม่มี PM เกินกำหนด" },
  { key: "dueTodayRepair", title: "ส่งซ่อมครบกำหนดคืนวันนี้", icon: Wrench, urgency: "today", empty: "ไม่มีงานซ่อมครบกำหนดวันนี้" },
  { key: "pmDueToday", title: "PM ครบกำหนดวันนี้", icon: CalendarClock, urgency: "today", empty: "ไม่มี PM ครบกำหนดวันนี้" },
  { key: "pendingRequests", title: "ใบแจ้งซ่อมรอรับเข้า", icon: Inbox, urgency: "backlog", empty: "ไม่มีใบแจ้งซ่อมค้าง" },
  { key: "noOwner", title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", icon: UserX, urgency: "backlog", empty: "ทุกเครื่องที่ใช้งานมีผู้ถือครอง" },
  { key: "outOfStock", title: "ของสิ้นเปลืองหมด (0)", icon: PackageX, urgency: "backlog", empty: "ไม่มีของที่หมด" },
  { key: "lowStock", title: "ของสิ้นเปลืองใกล้หมด", icon: Boxes, urgency: "backlog", empty: "สต๊อกเพียงพอ" },
];

const URGENCY_META: Record<Urgency, { label: string; text: string; ring: string; bar: string; chipBg: string }> = {
  overdue: { label: "เกินกำหนด", text: "text-rose-400", ring: "border-rose-500/25", bar: "bg-rose-500", chipBg: "bg-rose-500/10 text-rose-400 border-rose-500/25" },
  today: { label: "วันนี้", text: "text-amber-400", ring: "border-amber-500/25", bar: "bg-amber-500", chipBg: "bg-amber-500/10 text-amber-300 border-amber-500/25" },
  backlog: { label: "งานค้าง", text: "text-sky-400", ring: "border-sky-500/25", bar: "bg-sky-500", chipBg: "bg-sky-500/10 text-sky-400 border-sky-500/25" },
};

function TodayCard({ m, items }: { m: (typeof MODULES)[number]; items: AlertItem[] }) {
  const meta = URGENCY_META[m.urgency];
  const Icon = m.icon;
  if (items.length === 0) return null;
  return (
    <Card className="relative overflow-hidden p-0">
      <span className={`absolute inset-y-0 left-0 w-1 ${meta.bar}`} aria-hidden="true" />
      <div className="p-4 pl-5">
        <div className="mb-2.5 flex items-center gap-2.5">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${meta.ring} bg-foreground/[0.03]`}>
            <Icon className={`h-4 w-4 ${meta.text}`} aria-hidden="true" />
          </span>
          <h3 className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground">{m.title}</h3>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${meta.chipBg}`}>{items.length}</span>
        </div>
        <div className="-mx-2 divide-y divide-border/60">
          {items.map((it, i) => (
            <Link
              key={`${it.href}-${i}`}
              href={it.href}
              className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
              <span className="shrink-0 whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground">{it.sub}</span>
            </Link>
          ))}
        </div>
      </div>
    </Card>
  );
}

export function TodayBoard({ data }: { data: TodayData }) {
  const total = MODULES.reduce((s, m) => s + data[m.key].length, 0);
  const groups: Record<Urgency, typeof MODULES> = { overdue: [], today: [], backlog: [] };
  for (const m of MODULES) if (data[m.key].length > 0) groups[m.urgency].push(m);

  if (total === 0) {
    return (
      <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
        <CheckCircle2 className="h-9 w-9 text-emerald-500" aria-hidden="true" />
        <p className="text-sm font-semibold text-foreground">ไม่มีงานค้างวันนี้</p>
        <p className="text-xs text-muted-foreground">งานของทีมทั้งหมดอยู่ในเกณฑ์ปกติ</p>
      </Card>
    );
  }

  const ORDER: Urgency[] = ["overdue", "today", "backlog"];
  return (
    <div className="space-y-7">
      {ORDER.map((u) =>
        groups[u].length > 0 ? (
          <section key={u} className="space-y-3">
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${URGENCY_META[u].bar}`} aria-hidden="true" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{URGENCY_META[u].label}</h2>
              <span className="ml-1 h-px flex-1 bg-border/60" aria-hidden="true" />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {groups[u].map((m) => <TodayCard key={m.key} m={m} items={data[m.key]} />)}
            </div>
          </section>
        ) : null
      )}
    </div>
  );
}
