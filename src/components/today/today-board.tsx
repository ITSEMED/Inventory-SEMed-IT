"use client";

import { useState } from "react";
import Link from "next/link";
import { Wrench, CalendarClock, Inbox, PackageX, Boxes, UserX, CheckCircle2, ChevronRight, ChevronDown, Flame, Sun, Layers, KeyRound, Target, GanttChartSquare, FileClock, Palette, AlarmClock, ThumbsUp, MessageSquare, BellRing, ShoppingCart, CalendarPlus, PackageCheck, Hourglass } from "lucide-react";
import type { AlertItem, NoOwnerAlertItem, StockAlertItem, PendingRequestAlertItem, PendingAccessRequestAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
import { QuickReceiveStockRow } from "@/components/today/quick-receive-stock-row";
import { PENDING_REQUEST_STALE_DAYS } from "@/lib/utils/pending-request-age";
import { cn } from "@/lib/utils";

export type TodayData = {
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: PendingRequestAlertItem[];
  hisPendingRequests: AlertItem[];
  crmPendingRequests: AlertItem[];
  ackOverdue: AlertItem[];
  waitingPartsLong: AlertItem[];
  reporterConfirmed: AlertItem[];
  reporterReplied: AlertItem[];
  pendingAccessRequests: PendingAccessRequestAlertItem[];
  designPendingRequests: AlertItem[];
  designOverdue: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  outOfStock: StockAlertItem[];
  lowStock: StockAlertItem[];
  noOwner: NoOwnerAlertItem[];
  kpiPending: AlertItem[];
  projectOverdue: AlertItem[];
  projectChangeRequestPending: AlertItem[];
  pendingProcurementRequests: AlertItem[];
  pendingLoanRequests: AlertItem[];
  procurementStockArrived: AlertItem[];
};

type Key = keyof TodayData;
type Urgency = "overdue" | "today" | "backlog";

const MODULES: { key: Key; title: string; icon: typeof Wrench; urgency: Urgency; empty: string }[] = [
  { key: "overdueRepair", title: "ส่งซ่อมเกินกำหนดคืน", icon: Wrench, urgency: "overdue", empty: "ไม่มีงานซ่อมเกินกำหนด" },
  { key: "pmOverdue", title: "PM เกินกำหนด", icon: CalendarClock, urgency: "overdue", empty: "ไม่มี PM เกินกำหนด" },
  { key: "dueTodayRepair", title: "ส่งซ่อมครบกำหนดคืนวันนี้", icon: Wrench, urgency: "today", empty: "ไม่มีงานซ่อมครบกำหนดวันนี้" },
  { key: "pmDueToday", title: "PM ครบกำหนดวันนี้", icon: CalendarClock, urgency: "today", empty: "ไม่มี PM ครบกำหนดวันนี้" },
  { key: "pendingRequests", title: "ใบแจ้งซ่อมรอรับเข้า", icon: Inbox, urgency: "backlog", empty: "ไม่มีใบแจ้งซ่อมค้าง" },
  { key: "hisPendingRequests", title: "คำร้องระบบ HIS รอรับเข้า", icon: Inbox, urgency: "backlog", empty: "ไม่มีคำร้อง HIS ค้าง" },
  { key: "crmPendingRequests", title: "คำร้องระบบ CRM รอรับเข้า", icon: Inbox, urgency: "backlog", empty: "ไม่มีคำร้อง CRM ค้าง" },
  { key: "ackOverdue", title: "เกิน SLA ตอบรับ ยังไม่มีใครรับ", icon: BellRing, urgency: "overdue", empty: "ทุกใบถูกกดรับเรื่องในเวลา" },
  { key: "waitingPartsLong", title: "รออะไหล่นานเกิน 30 วัน", icon: Hourglass, urgency: "backlog", empty: "ไม่มีใบที่รออะไหล่ค้างนาน" },
  { key: "reporterConfirmed", title: "ผู้แจ้งยืนยันแล้ว รอปิดงาน", icon: ThumbsUp, urgency: "backlog", empty: "ไม่มีใบที่ผู้แจ้งยืนยันค้างอยู่" },
  { key: "reporterReplied", title: "ผู้แจ้งตอบกลับ รอทีมตอบ", icon: MessageSquare, urgency: "backlog", empty: "ไม่มีข้อความใหม่จากผู้แจ้ง" },
  { key: "pendingAccessRequests", title: "คำขอสิทธิ์รออนุมัติ", icon: KeyRound, urgency: "backlog", empty: "ไม่มีคำขอสิทธิ์รออนุมัติ" },
  { key: "designPendingRequests", title: "งานกราฟิกรอรับงาน", icon: Palette, urgency: "backlog", empty: "ไม่มีงานกราฟิกรอรับ" },
  { key: "designOverdue", title: "งานกราฟิกเลยกำหนดส่ง", icon: AlarmClock, urgency: "overdue", empty: "ไม่มีงานกราฟิกเลยกำหนด" },
  { key: "noOwner", title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", icon: UserX, urgency: "backlog", empty: "ทุกเครื่องที่ใช้งานมีผู้ถือครอง" },
  { key: "outOfStock", title: "ของสิ้นเปลืองหมด (0)", icon: PackageX, urgency: "backlog", empty: "ไม่มีของที่หมด" },
  { key: "lowStock", title: "ของสิ้นเปลืองใกล้หมด", icon: Boxes, urgency: "backlog", empty: "สต๊อกเพียงพอ" },
  { key: "kpiPending", title: "งวด KPI ยังไม่ได้กรอก", icon: Target, urgency: "backlog", empty: "กรอก KPI ครบทุกงวดแล้ว" },
  { key: "projectOverdue", title: "โครงการเลยกำหนดแต่ยังไม่เสร็จ", icon: GanttChartSquare, urgency: "overdue", empty: "ไม่มีโครงการเลยกำหนด" },
  { key: "projectChangeRequestPending", title: "คำขอแก้ไขโครงการรออนุมัติ", icon: FileClock, urgency: "backlog", empty: "ไม่มีคำขอแก้ไขโครงการค้าง" },
  { key: "pendingProcurementRequests", title: "คำขอเบิกของรอตรวจสอบ", icon: ShoppingCart, urgency: "backlog", empty: "ไม่มีคำขอเบิกของค้าง" },
  { key: "pendingLoanRequests", title: "คำขอยืมของรออนุมัติ", icon: CalendarPlus, urgency: "backlog", empty: "ไม่มีคำขอยืมของค้าง" },
  { key: "procurementStockArrived", title: "ของเข้าแล้ว รอจ่ายตามคำขอ", icon: PackageCheck, urgency: "backlog", empty: "ไม่มีคำขอที่ของเข้าแล้วแต่ยังไม่จ่าย" },
];

// สีอิงภาษาคัดแยกอาการฉุกเฉินของ รพ. (แดง/เหลือง/เขียว) แทนฟ้าที่ไม่มีความหมายเชิงคัดแยกในบริบทนี้ —
// เขียวยังสอดคล้องกับสี "ปกติ/ใช้งานอยู่" ที่ใช้ทั่วแอปอยู่แล้ว (เช่น PortPanel, IPAM)
const URGENCY_META: Record<Urgency, { label: string; icon: typeof Flame; text: string; ring: string; bar: string; chipBg: string; glow: string }> = {
  overdue: { label: "เกินกำหนด", icon: Flame, text: "text-destructive", ring: "border-destructive/25", bar: "bg-destructive", chipBg: "bg-destructive/10 text-destructive border-destructive/25", glow: "hsl(var(--destructive))" },
  today: { label: "วันนี้", icon: Sun, text: "text-warm", ring: "border-warm/25", bar: "bg-warm", chipBg: "bg-warm/10 text-warm border-warm/25", glow: "hsl(var(--warm))" },
  backlog: { label: "งานค้าง", icon: Layers, text: "text-primary", ring: "border-primary/25", bar: "bg-primary", chipBg: "bg-primary/10 text-primary border-primary/25", glow: "hsl(var(--primary))" },
};

/** ระยะหน่วง reveal ต่อการ์ด/แถว ให้เข้าจอไล่กันเป็นจังหวะเดียว ไม่ใช่กระพริบพร้อมกันหมด */
function stagger(i: number, base = 0): React.CSSProperties {
  return { animationDelay: `${base + i * 45}ms`, animationFillMode: "both" };
}

// จำนวนแถวที่โชว์ก่อนกด "ดูทั้งหมด" — เดิมไม่มีเพดาน หมวดที่มีรายการเป็นร้อย (เช่น "ไม่มีผู้ถือครอง")
// ทำให้การ์ดสูงเป็นพันพิกเซล ทั้งหน้ายาวลงไปเรื่อยๆ (ตามรูปแบบเดียวกับ AlertCard ใน alerts-board.tsx)
const TOP = 5;

function TodayCard({ m, items, cardIndex, dense }: { m: (typeof MODULES)[number]; items: AlertItem[]; cardIndex: number; dense?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const meta = URGENCY_META[m.urgency];
  const Icon = m.icon;
  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, TOP);
  const rest = items.length - shown.length;
  return (
    <div
      className="surface surface-interactive relative animate-in fade-in slide-in-from-bottom-2 overflow-hidden p-0 duration-500"
      style={stagger(cardIndex, 80)}
    >
      <span className={`absolute inset-y-0 left-0 w-[3px] ${meta.bar} ${m.urgency === "overdue" ? "shadow-[0_0_12px_currentColor]" : ""}`} aria-hidden="true" style={m.urgency === "overdue" ? { color: meta.glow, animation: "neb-pulseGlow 2.2s ease-in-out infinite" } : undefined} />
      <div className={dense ? "p-4 pl-5" : "p-5 pl-6"}>
        <div className="mb-3 flex items-center gap-2.5">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${meta.ring} bg-foreground/[0.03]`}>
            <Icon className={`h-4 w-4 ${meta.text}`} aria-hidden="true" />
          </span>
          <h3 className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground">{m.title}</h3>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${meta.chipBg}`}>{items.length}</span>
        </div>
        {/* rows-flat = ตัด backdrop-filter ของคอนโทรลทุกอันข้างในแถว (ดูนิยามใน globals.css)
            จำเป็นสำหรับ AssignOwnerRow / QuickReceiveStockRow ที่มี <Input>/<Button> ซ้ำทุกแถว —
            กด "ดูทั้งหมด" แล้วหน้าจอเคยกระพริบเพี้ยนทั้งการ์ดเพราะ blur กระโดดเป็นหลักสิบชั้นในเฟรมเดียว */}
        <div className="rows-flat -mx-2 divide-y divide-border/60">
          {shown.map((it, i) => {
            if (m.key === "noOwner") {
              return <AssignOwnerRow key={`${it.href}-${i}`} item={it as NoOwnerAlertItem} />;
            }
            if (m.key === "outOfStock" || m.key === "lowStock") {
              return <QuickReceiveStockRow key={`${it.href}-${i}`} item={it as StockAlertItem} />;
            }
            const stale = m.key === "pendingRequests" && (it as PendingRequestAlertItem).ageDays > PENDING_REQUEST_STALE_DAYS;
            return (
              <Link
                key={`${it.href}-${i}`}
                href={it.href}
                className={cn(
                  // min-h-11 = 44px เฉพาะมือถือ (แถวพวกนี้คือเป้ากดหลักของหน้านี้) แล้วคืนความสูงตามเนื้อหาที่ sm:
                  "group/row flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0",
                  stale && "bg-destructive/[0.06]"
                )}
              >
                <span className="hidden shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground sm:inline">{String(i + 1).padStart(2, "0")}</span>
                {/* มือถือ: ชื่อ (เลขใบ+ผู้แจ้ง = ตัวระบุงาน) อยู่บรรทัดบน sub ตกลงบรรทัดล่าง — เดิม sub เป็น
                    shrink-0 whitespace-nowrap ยึดความกว้างทั้งแถวจน name เหลือ 2-3 ตัวอักษร (sub เป็น free text
                    เช่น location ที่คนพิมพ์เอง หรือ UNTRACEABLE_ASSET_REASON 48 ตัวอักษร) · sm: ขึ้นไปกลับเป็น
                    แถวเดียวเหมือนเดิม แต่ sub ถูกจำกัดส่วนแบ่งและ truncate ได้แล้ว ไม่ดันชื่อออกอีก */}
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <span className={cn("min-w-0 truncate text-xs sm:flex-1", stale ? "font-semibold text-destructive" : "text-foreground")}>{it.name}</span>
                  <span className={cn("min-w-0 truncate text-xs tabular-nums sm:max-w-[45%] sm:text-right", stale ? "text-destructive" : "text-muted-foreground")}>
                    {stale ? `${it.sub} · ค้าง ${(it as PendingRequestAlertItem).ageDays} วัน` : it.sub}
                  </span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 -translate-x-1 text-muted-foreground/0 transition-[transform,color] group-hover/row:translate-x-0 group-hover/row:text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
        {items.length > TOP && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="tap-target mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            {showAll ? "ย่อ" : `ดูทั้งหมด (+${rest})`}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAll ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function HeroStrip({ total, groups }: { total: number; groups: Record<Urgency, (typeof MODULES[number] & { count: number })[]> }) {
  const ORDER: Urgency[] = ["overdue", "today", "backlog"];
  const countOf = (u: Urgency) => groups[u].reduce((s, m) => s + m.count, 0);
  return (
    <div className="surface relative flex flex-wrap items-center gap-5 overflow-hidden p-5">
      <div className="flex items-baseline gap-3">
        <span className="text-gradient-primary font-manrope text-4xl font-bold tabular-nums leading-none">{total}</span>
        <span className="text-xs leading-tight text-muted-foreground">
          รายการที่ทีม
          <br />
          ต้องลงมือทำ
        </span>
      </div>
      <span className="hidden h-10 w-px bg-border/60 sm:block" aria-hidden="true" />
      <div className="flex flex-1 flex-wrap gap-2">
        {ORDER.map((u) => {
          const meta = URGENCY_META[u];
          const Icon = meta.icon;
          const count = countOf(u);
          if (count === 0) return null;
          return (
            <a
              key={u}
              href={`#section-${u}`}
              className={`neb-pill flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${meta.text}`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {meta.label}
              <span className="tabular-nums font-semibold">{count}</span>
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function TodayBoard({ data }: { data: TodayData }) {
  const total = MODULES.reduce((s, m) => s + data[m.key].length, 0);
  const groupsRaw: Record<Urgency, typeof MODULES> = { overdue: [], today: [], backlog: [] };
  for (const m of MODULES) if (data[m.key].length > 0) groupsRaw[m.urgency].push(m);
  // แนบจำนวนไว้กับแต่ละกลุ่มให้ HeroStrip ใช้นับรวมโดยไม่ต้อง query data ซ้ำ
  const groups = Object.fromEntries(
    Object.entries(groupsRaw).map(([u, ms]) => [u, ms.map((m) => ({ ...m, count: data[m.key].length }))])
  ) as Record<Urgency, (typeof MODULES[number] & { count: number })[]>;

  if (total === 0) {
    return (
      <div className="surface flex flex-col items-center justify-center gap-3 p-14 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-primary/15" style={{ animation: "neb-pulseGlow 2.4s ease-in-out infinite" }} aria-hidden="true" />
          <CheckCircle2 className="relative h-10 w-10 text-primary" aria-hidden="true" />
        </div>
        <p className="font-manrope text-base font-semibold text-foreground">ไม่มีงานค้างวันนี้ 🎉</p>
        <p className="text-xs text-muted-foreground">งานของทีมทั้งหมดอยู่ในเกณฑ์ปกติ — เช็คอีกครั้งพรุ่งนี้</p>
      </div>
    );
  }

  const ORDER: Urgency[] = ["overdue", "today", "backlog"];
  let cardIndex = 0;
  return (
    <div className="space-y-8">
      <HeroStrip total={total} groups={groups} />
      {ORDER.map((u) => {
        if (groups[u].length === 0) return null;
        const meta = URGENCY_META[u];
        const overdue = u === "overdue";
        return (
          <section key={u} id={`section-${u}`} className="scroll-mt-20 space-y-3">
            <div className="flex items-center gap-2">
              <h2 className={`section-title font-manrope text-xs font-semibold uppercase tracking-wider ${meta.text}`}>{meta.label}</h2>
              <span className="ml-1 h-px flex-1 bg-border/60" aria-hidden="true" />
            </div>
            <div className={overdue ? "grid gap-4" : "grid grid-cols-1 gap-4 lg:grid-cols-2"}>
              {groups[u].map((m) => {
                const el = <TodayCard key={m.key} m={m} items={data[m.key]} cardIndex={cardIndex} dense={!overdue} />;
                cardIndex += 1;
                return el;
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
