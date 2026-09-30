"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
// ไอคอนของแต่ละหมวดมาจาก registry แล้ว — ที่เหลือคือไอคอนของตัวหน้าเอง
import { ShieldAlert, ClipboardCheck, SlidersHorizontal, ChevronDown, CheckCircle2, ArrowRight, BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { AlertItem, SuppressedAlert } from "@/lib/alerts";
import { categoriesFor, ALERT_CATEGORY_BY_KEY, type AlertCategoryKey } from "@/lib/alerts/registry";
import { AckDialog, type AckTarget } from "./ack-dialog";
import { unackAlert } from "@/lib/actions/alert-acks";

export type AlertsData = {
  warranty: AlertItem[];
  warrantyExpired: AlertItem[];
  upsBattery: AlertItem[];
  sim: AlertItem[];
  software: AlertItem[];
  softwareRegister: AlertItem[];
  lowStock: AlertItem[];
  outOfStock: AlertItem[];
  noOwner: AlertItem[];
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: AlertItem[];
  hisPendingRequests: AlertItem[];
  crmPendingRequests: AlertItem[];
  ackOverdue: AlertItem[];
  waitingPartsLong: AlertItem[];
  reporterConfirmed: AlertItem[];
  reporterReplied: AlertItem[];
  pendingAccessRequests: AlertItem[];
  designPendingRequests: AlertItem[];
  designOverdue: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  ispContract: AlertItem[];
  contractExpiring: AlertItem[];
  componentWarranty: AlertItem[];
  overdueLoan: AlertItem[];
  agentOffline: AlertItem[];
  agentEdrMissing: AlertItem[];
  agentCriticalChange: AlertItem[];
  m365OrphanLicense: AlertItem[];
  m365VanishedAccount: AlertItem[];
  kpiPending: AlertItem[];
  projectOverdue: AlertItem[];
  projectChangeRequestPending: AlertItem[];
  pendingProcurementRequests: AlertItem[];
  pendingLoanRequests: AlertItem[];
  procurementStockArrived: AlertItem[];
  notInspected: number;
  suppressed: SuppressedAlert[];
};

type ListKey = keyof Omit<AlertsData, "notInspected" | "suppressed">;
type ModuleKey = ListKey | "pm";
type Severity = "critical" | "warning" | "info";

type ModuleMeta = { key: ListKey; title: string; icon: typeof ShieldAlert; empty: string; severity: Severity };

// ── มาจาก registry ที่เดียว (src/lib/alerts/registry.ts) ──
// เดิมลิสต์นี้ถูกเขียนซ้ำที่นี่ แล้วก็ไม่ตรงกับ /today, dashboard, กระดิ่ง และ digest ที่มีลิสต์ของตัวเอง
// กระดานคือที่ที่ต้องครบที่สุด — registry การันตีด้วยเทสต์ว่าทุกหมวดมี surface "board"
const LIST_MODULES: ModuleMeta[] = categoriesFor("board").map((c) => ({
  key: c.key as ListKey, title: c.title, icon: c.icon, severity: c.severity, empty: c.empty,
}));

const ALL_MODULES: { key: ModuleKey; title: string }[] = [
  ...LIST_MODULES.map((m) => ({ key: m.key as ModuleKey, title: m.title })),
  { key: "pm", title: "ยังไม่ตรวจ PM ปีนี้" },
];

const SEV_META: Record<Severity, { label: string; dot: string; text: string; ring: string; bar: string; chipBg: string }> = {
  critical: { label: "เร่งด่วน", dot: "bg-destructive", text: "text-destructive", ring: "border-destructive/25", bar: "bg-destructive", chipBg: "bg-destructive/10 text-destructive border-destructive/25" },
  warning: { label: "เตือน", dot: "bg-warm", text: "text-warm", ring: "border-warm/25", bar: "bg-warm", chipBg: "bg-warm/10 text-warm border-warm/25" },
  info: { label: "งานค้าง", dot: "bg-violet", text: "text-violet", ring: "border-violet/25", bar: "bg-violet", chipBg: "bg-violet/10 text-violet border-violet/25" },
};

const STORAGE_KEY = "alerts:hidden";
const WIDE_KEY = "alerts:wide";
const TOP = 5;

// ── row: ชื่อ … วันคงเหลือ (แดงถ้าใกล้ครบ/เกิน) + ปุ่มพักการแจ้งเตือน ──
// ปุ่มอยู่นอก <Link> (ห้ามซ้อนปุ่มในลิงก์) และโผล่ตอน hover/โฟกัสเหมือนปุ่มลบในหน้าคำร้อง
function AlertRow({ it, category, onAck }: { it: AlertItem; category: AlertCategoryKey; onAck?: (t: AckTarget) => void }) {
  const urgent = it.days != null && it.days <= 7;
  const canAck = onAck && it.ackKey && it.condHash;
  return (
    <div className="group/row flex items-center rounded-lg transition-colors hover:bg-foreground/[0.04]">
      <Link
        href={it.href}
        className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex-row sm:items-center sm:gap-3"
      >
        {/* คำอธิบายเป็น shrink-0 พอจอแคบมันกินที่หมดจนชื่อ/รหัสอุปกรณ์เหลือ 0px
            จอเล็กจึงวางสองบรรทัด (รหัสอยู่บน) จอกว้างค่อยกลับมาเรียงบรรทัดเดียวเหมือนเดิม */}
        <span className="min-w-0 flex-1 truncate text-xs text-foreground">{it.name}</span>
        <span className={`shrink-0 whitespace-nowrap text-xs tabular-nums sm:text-right ${urgent ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
          {it.sub}
        </span>
      </Link>
      {canAck && (
        <button
          type="button"
          onClick={() => onAck({ alertKey: it.ackKey!, condHash: it.condHash!, category, name: it.name })}
          aria-label={`พักการแจ้งเตือน ${it.name}`}
          title="พักการแจ้งเตือน"
          className={cn(
            // เดิม opacity-0 โผล่แค่ตอน hover/focus — บนมือถือไม่มี hover ปุ่มเลยล่องหนถาวร กดไม่ได้เลย
            // (audit มือถือ 2569-08-22) [@media(hover:none)] คุมเฉพาะอุปกรณ์ไม่มี hover ให้โชว์เสมอ
            "mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-all hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover/row:opacity-100",
            "[@media(hover:none)]:opacity-100"
          )}
        >
          <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// ── one alert module card (compound-ish: header + rows + expander) ──
function AlertCard({ m, items, onAck }: { m: ModuleMeta; items: AlertItem[]; onAck?: (t: AckTarget) => void }) {
  const [showAll, setShowAll] = useState(false);
  const sev = SEV_META[m.severity];
  const shown = showAll ? items : items.slice(0, TOP);
  const rest = items.length - shown.length;
  const Icon = m.icon;
  return (
    <Card className="relative overflow-hidden p-0">
      <span className={`absolute inset-y-0 left-0 w-1 ${sev.bar}`} aria-hidden="true" />
      <div className="p-4 pl-5">
        <div className="mb-2.5 flex items-center gap-2.5">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${sev.ring} bg-foreground/[0.03]`}>
            <Icon className={`h-4 w-4 ${sev.text}`} aria-hidden="true" />
          </span>
          <h3 className="min-w-0 flex-1 truncate font-manrope text-sm font-semibold text-foreground">{m.title}</h3>
          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold tabular-nums ${sev.chipBg}`}>{items.length}</span>
        </div>
        <div className="-mx-2 divide-y divide-border/60">
          {shown.map((it, i) => <AlertRow key={`${it.ackKey ?? it.href}-${i}`} it={it} category={m.key as AlertCategoryKey} onAck={onAck} />)}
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
    </Card>
  );
}

// ── severity group: heading + grid of cards ──
function SeverityGroup({ severity, children, count }: { severity: Severity; children: React.ReactNode; count: number }) {
  const sev = SEV_META[severity];
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${sev.dot}`} aria-hidden="true" />
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{sev.label}</h2>
        <span className="text-xs tabular-nums text-muted-foreground">{count} รายการ</span>
        <span className="ml-1 h-px flex-1 bg-border/60" aria-hidden="true" />
      </div>
      {/* track ต้องเป็น minmax(0,…) ไม่ใช่ 1fr เปล่า ไม่งั้นพื้นล่างเป็น min-content
          การ์ดจะดันกว้างเกินจอจนข้อความในแถวถูกตัดหายที่ขอบขวา (truncate ไม่ทำงาน) */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[repeat(2,minmax(0,1fr))]">{children}</div>
    </section>
  );
}

/** รายการที่ถูกพักไว้ — ต้องเห็นได้เสมอ ไม่งั้น "ปิดเตือน" จะกลายเป็น "ลืมไปเลย" */
function SuppressedPanel({ items, canAck }: { items: SuppressedAlert[]; canAck: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();

  async function restore(alertKey: string) {
    setBusy(alertKey);
    const res = await unackAlert(alertKey);
    setBusy(null);
    if (!res.success) { toast.error(res.error ?? "ยกเลิกไม่สำเร็จ"); return; }
    toast.success("กลับมาแจ้งเตือนแล้ว");
    router.refresh();
  }

  if (items.length === 0) return null;
  return (
    <Card className="p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
        แสดงรายการที่พักไว้ ({items.length})
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="mt-3 divide-y divide-border/60">
          {items.map((s) => (
            <li key={s.alertKey} className="flex items-center gap-3 py-2">
              <Link href={s.href} className="min-w-0 flex-1 truncate text-xs text-foreground hover:underline">
                {s.name}
                <span className="ml-2 text-muted-foreground">
                  {ALERT_CATEGORY_BY_KEY[s.category]?.title}
                  {s.snoozeUntil ? ` · กลับมาเตือน ${s.snoozeUntil.slice(0, 10)}` : " · รับทราบแล้ว"}
                  {s.reason ? ` · ${s.reason}` : ""}
                  {s.ackedByEmail ? ` · โดย ${s.ackedByEmail}` : ""}
                </span>
              </Link>
              {canAck && (
                <button
                  type="button"
                  onClick={() => restore(s.alertKey)}
                  disabled={busy === s.alertKey}
                  aria-label={`กลับมาแจ้งเตือน ${s.name}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" /> เตือนอีกครั้ง
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function AlertsBoard({ data, canAck = false }: { data: AlertsData; canAck?: boolean }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [wide, setWide] = useState<Set<string>>(new Set());
  const [customizing, setCustomizing] = useState(false);
  const [ackTarget, setAckTarget] = useState<AckTarget | null>(null);
  const router = useRouter();
  const onAck = canAck ? setAckTarget : undefined;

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

  // ── derived (memoized) ──
  const { groups, groupCounts, clearNames, pmHasWork, totals, nothingVisible } = useMemo(() => {
    const visible = LIST_MODULES.filter((m) => !hidden.has(m.key));
    const active = visible.filter((m) => data[m.key].length > 0).sort((a, b) => data[b.key].length - data[a.key].length);
    const empties = visible.filter((m) => data[m.key].length === 0);
    const pmVisible = !hidden.has("pm");
    const pmWork = pmVisible && data.notInspected > 0;

    const g: Record<Severity, ModuleMeta[]> = { critical: [], warning: [], info: [] };
    for (const m of active) g[m.severity].push(m);

    const count = (arr: ModuleMeta[]) => arr.reduce((s, m) => s + data[m.key].length, 0);
    const gc: Record<Severity, number> = {
      critical: count(g.critical),
      warning: count(g.warning),
      info: count(g.info) + (pmWork ? data.notInspected : 0),
    };
    const names = [
      ...empties.map((m) => m.title.replace(/\s*\(.*\)/, "")),
      ...(pmVisible && data.notInspected === 0 ? ["ตรวจ PM ปีนี้"] : []),
    ];
    return {
      groups: g,
      groupCounts: gc,
      clearNames: names,
      pmHasWork: pmWork,
      totals: { critical: gc.critical, warning: gc.warning, info: gc.info, all: gc.critical + gc.warning + gc.info },
      nothingVisible: active.length === 0 && !pmWork,
    };
  }, [data, hidden]);

  const hiddenCount = ALL_MODULES.filter((m) => hidden.has(m.key)).length;
  const ORDER: Severity[] = ["critical", "warning", "info"];

  return (
    <div className="space-y-6">
      {/* ── summary bar ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5" aria-live="polite">
          <span className="font-manrope text-sm font-semibold text-foreground">
            {totals.all > 0 ? <>ต้องจัดการ <span className="tabular-nums text-primary">{totals.all}</span> รายการ</> : "ไม่มีรายการต้องจัดการ"}
          </span>
          {ORDER.map((s) => totals[s] > 0 && (
            <span key={s} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${SEV_META[s].chipBg}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${SEV_META[s].dot}`} aria-hidden="true" />
              {SEV_META[s].label} {totals[s]}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCustomizing((v) => !v)}
          aria-expanded={customizing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card/70 px-3.5 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" /> ปรับแต่ง
          {hiddenCount > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-2xs text-primary">ซ่อน {hiddenCount}</span>}
        </button>
      </div>

      {/* ── customize panel ── */}
      {customizing && (
        <Card className="p-4">
          <p className="mb-3 text-xs font-semibold text-foreground">เลือกหมวดที่แสดง · ติ๊ก “กว้าง” เพื่อขยายเต็มแถว</p>
          {/* ต้นเหตุจริงของ overflow ทั้งหมดใน panel นี้: ไม่มี grid-cols ฐานต่ำกว่า sm เลย —
              display:grid ที่ไม่ได้กำหนด grid-template-columns จะสร้าง track เดียวแบบ auto-size
              ตามเนื้อหา (เหมือน max-content) ไม่ยอมหดตามจอ แถวข้างในเลยกว้างเกิน parent ได้
              (min-w-0 ที่ใส่ในแถวไม่ช่วยอะไรเพราะปัญหาอยู่ที่ grid track ไม่ใช่ flex item) */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {ALL_MODULES.map((m) => (
              <div key={m.key} className="flex items-center gap-2.5 rounded-lg border border-border p-2.5 text-xs">
                {/* min-w-0: flex item ค่าเริ่มต้นคือ min-width:auto (หดไม่ได้ต่ำกว่าความยาวข้อความ)
                    truncate เฉย ๆ ไม่พอ — ชื่อโมดูลยาวจึงดันปุ่ม "กว้าง" ข้าง ๆ ล้นขอบจอ 320px */}
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]" checked={!hidden.has(m.key)} onChange={() => toggle(m.key)} />
                  <span className="min-w-0 truncate text-foreground">{m.title}</span>
                </label>
                {m.key !== "pm" && (
                  <label className={`flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs ${wide.has(m.key) ? "bg-primary/15 text-primary" : "text-muted-foreground"}`}>
                    <input type="checkbox" className="h-3 w-3 accent-[hsl(var(--primary))]" checked={wide.has(m.key)} onChange={() => toggleWide(m.key as ListKey)} disabled={hidden.has(m.key)} />
                    กว้าง
                  </label>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* ── nothing to do ── */}
      {nothingVisible ? (
        <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
          <CheckCircle2 className="h-9 w-9 text-primary" aria-hidden="true" />
          <p className="text-sm font-semibold text-foreground">ทุกอย่างปกติ</p>
          <p className="text-xs text-muted-foreground">ไม่มีรายการที่ต้องจัดการในตอนนี้</p>
        </Card>
      ) : (
        <div className="space-y-7">
          {ORDER.map((s) =>
            groups[s].length > 0 || (s === "info" && pmHasWork) ? (
              <SeverityGroup key={s} severity={s} count={groupCounts[s]}>
                {groups[s].map((m) => (
                  <div key={m.key} className={wide.has(m.key) ? "lg:col-span-2" : ""}>
                    <AlertCard m={m} items={data[m.key]} onAck={onAck} />
                  </div>
                ))}
                {s === "info" && pmHasWork && (
                  <Card className="relative flex items-center justify-between gap-3 overflow-hidden p-4 pl-5">
                    <span className={`absolute inset-y-0 left-0 w-1 ${SEV_META.info.bar}`} aria-hidden="true" />
                    <div className="flex items-center gap-2.5">
                      <span className={`flex h-8 w-8 items-center justify-center rounded-lg border ${SEV_META.info.ring} bg-foreground/[0.03]`}>
                        <ClipboardCheck className={`h-4 w-4 ${SEV_META.info.text}`} aria-hidden="true" />
                      </span>
                      <span className="text-sm font-medium text-foreground">ยังไม่ตรวจ PM ปีนี้ <span className="tabular-nums text-muted-foreground">· {data.notInspected} เครื่อง</span></span>
                    </div>
                    <Link href="/pm" className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                      ไปตรวจ PM <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </Card>
                )}
              </SeverityGroup>
            ) : null
          )}

          {/* ── normal strip ── */}
          {clearNames.length > 0 && (
            <Card className="flex flex-wrap items-center gap-2 p-3.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> ปกติ
              </span>
              {clearNames.map((n, i) => (
                <span key={i} className="rounded-full border border-primary/20 bg-primary/[0.06] px-2 py-0.5 text-xs text-muted-foreground">{n}</span>
              ))}
            </Card>
          )}
        </div>
      )}

      {/* อยู่นอกเงื่อนไข "ทุกอย่างปกติ" โดยตั้งใจ — ถ้ารายการทั้งหมดถูกพักไว้ หน้าจะขึ้นว่าปกติ
          ซึ่งจริงแค่ครึ่งเดียว ต้องเห็นเสมอว่ามีของถูกกลบอยู่กี่รายการ */}
      <SuppressedPanel items={data.suppressed} canAck={canAck} />

      <AckDialog target={ackTarget} onOpenChange={(v) => { if (!v) setAckTarget(null); }} onDone={() => router.refresh()} />
    </div>
  );
}
