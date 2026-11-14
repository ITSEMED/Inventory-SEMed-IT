"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellOff, BellRing, CheckCircle2, ClipboardCheck, ArrowRight } from "lucide-react";
import type { AlertItem, SuppressedAlert } from "@/lib/alerts";
import { categoriesFor, ALERT_CATEGORY_BY_KEY, type AlertCategoryKey, type AlertCategoryMeta, type AlertSeverity, alertTitle } from "@/lib/alerts/registry";
import { todayItems, todayCountOf, ageBuckets, dayGroups, daysSince, kpiMonthCounts } from "@/lib/alerts/board-view";
import { unackAlert } from "@/lib/actions/alert-acks";
import { AckDialog, type AckTarget } from "./ack-dialog";
import { NxFx } from "@/components/nx/nx-fx";
import "@/styles/nx-theme.css";
import "./nx-alerts.css";
import { usePolicy } from "@/components/policy-provider";

/**
 * กระดาน /alerts ในธีม nx (ADR 0025) — แบบที่อนุมัติ: docs/mockups/alerts-nx-minimal-c.html
 *  - ตัวเลขพระเอก = "ต้องลงมือวันนี้" ชุดเดียวกับเลขแดงบนกระดิ่ง (todayItems ↔ countRedTier)
 *  - การ์ดระดับ 3 ช่องเป็นตัวกรองของรายการหมวดด้านล่าง
 *  - รายการหมวดซ้าย / รายละเอียด + กราฟของหมวดนั้นขวา (จอแคบ: รายละเอียดกางใต้หมวดที่กด)
 * รายชื่อหมวดมาจาก registry ที่เดียว (categoriesFor("board")) เหมือนกระดานเดิม
 */

export type AlertsData = {
  warranty: AlertItem[]; warrantyExpired: AlertItem[]; upsBattery: AlertItem[]; sim: AlertItem[];
  software: AlertItem[]; softwareRegister: AlertItem[]; lowStock: AlertItem[]; outOfStock: AlertItem[];
  noOwner: AlertItem[]; overdueRepair: AlertItem[]; dueTodayRepair: AlertItem[]; pendingRequests: AlertItem[];
  hisPendingRequests: AlertItem[]; crmPendingRequests: AlertItem[]; facilityPendingRequests: AlertItem[]; ackOverdue: AlertItem[]; waitingPartsLong: AlertItem[];
  reporterConfirmed: AlertItem[]; reporterReplied: AlertItem[]; pendingAccessRequests: AlertItem[];
  designPendingRequests: AlertItem[]; designOverdue: AlertItem[]; pmOverdue: AlertItem[]; pmDueToday: AlertItem[];
  ispContract: AlertItem[]; contractExpiring: AlertItem[]; componentWarranty: AlertItem[]; overdueLoan: AlertItem[];
  agentOffline: AlertItem[]; agentEdrMissing: AlertItem[]; agentCriticalChange: AlertItem[]; ipScanNewUnknown: AlertItem[];
  m365OrphanLicense: AlertItem[]; m365VanishedAccount: AlertItem[]; kpiPending: AlertItem[];
  projectOverdue: AlertItem[]; projectChangeRequestPending: AlertItem[]; pendingProcurementRequests: AlertItem[];
  pendingLoanRequests: AlertItem[]; procurementStockArrived: AlertItem[];
  nasDegraded: AlertItem[]; nasOffline: AlertItem[]; nasLowSpace: AlertItem[]; resignedHolding: AlertItem[];
  pdpaBreachUnreported: AlertItem[]; pdpaRequestDue: AlertItem[]; screenOffline: AlertItem[]; restoreDrillDue: AlertItem[]; onboardingNotReady: AlertItem[];
  serviceDown: AlertItem[]; domainExpiring: AlertItem[];
  notInspected: number;
  suppressed: SuppressedAlert[];
};
type ListKey = keyof Omit<AlertsData, "notInspected" | "suppressed">;

const SEV: Record<AlertSeverity, { label: string; c: string }> = {
  critical: { label: "เร่งด่วน", c: "var(--nx-crit)" },
  warning: { label: "เตือน", c: "var(--nx-warn)" },
  info: { label: "งานค้าง", c: "var(--nx-info)" },
};
const SEV_ORDER: AlertSeverity[] = ["critical", "warning", "info"];
const MS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const STORAGE_KEY = "alerts:hidden";
const TODAY_CAP = 6;
const DETAIL_CAP = 8;
const PM_KEY = "pm";
const cssVar = (c: string) => ({ "--c": c }) as React.CSSProperties;
const shortTitle = (t: string) => t.replace(/\s*\(.*\)/, "");

/** หมวดที่ซ่อนไว้ (เก็บในเครื่อง) — อ่านผ่าน useSyncExternalStore ให้ server/client ตรงกันตอน hydrate */
const HIDE_EVENT = "alerts:hidden-change";
function subscribeHidden(cb: () => void) {
  window.addEventListener(HIDE_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(HIDE_EVENT, cb); window.removeEventListener("storage", cb); };
}
function readHidden(): string {
  try { return localStorage.getItem(STORAGE_KEY) ?? "[]"; } catch { return "[]"; }
}

type Cat = {
  key: string; title: string; icon: typeof ClipboardCheck; severity: AlertSeverity; href: string;
  count: number; today: number; items: AlertItem[]; meta?: AlertCategoryMeta;
};

/** จุดบนแกนเวลา: จุด = วันที่มีรายการ ตัวเลข = จำนวน · zones = เขต 7/30 วัน (เฉพาะหมวดนับถอยหลัง) */
function DotAxis({ groups, max, zones, label }: { groups: [number, number][]; max: number; zones: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(520);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setW(Math.max(260, Math.round(e.contentRect.width))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 160, ml = 10, pw = w - 20, y = 104;
  const X = (d: number) => ml + (Math.min(d, max) / max) * pw;
  const color = (d: number) => (!zones ? "var(--nx-warn)" : d <= 7 ? "var(--nx-crit)" : d <= 30 ? "var(--nx-warn)" : "var(--nx-text)");
  const ticks = [0, 1, 2, 3].map((i) => Math.round((max / 3) * i));
  // จุดที่ห่างกันไม่ถึง 18px ป้ายตัวเลขจะซ้อนกัน (33 กับ 34 วัน อ่านเป็น "11") → รวมเป็นจุดเดียว วางที่วันแรกของกลุ่ม
  const merged: [number, number][] = [];
  for (const [d, n] of groups) {
    const last = merged[merged.length - 1];
    if (last && X(d) - X(last[0]) < 18) last[1] += n;
    else merged.push([d, n]);
  }
  return (
    <div ref={ref}>
      <svg className="nx-chart" viewBox={`0 0 ${w} ${H}`} style={{ height: H }} role="img" aria-label={label}>
        {zones && max >= 30 && (
          <>
            <rect x={X(0)} y={18} width={X(7) - X(0)} height={y - 18} rx={8} style={{ fill: "var(--nx-crit)", opacity: 0.13 }} />
            <rect x={X(7)} y={18} width={X(30) - X(7)} height={y - 18} rx={8} style={{ fill: "var(--nx-warn)", opacity: 0.11 }} />
            <text className="nx-ax" x={X(0) + 6} y={36} style={{ fill: "var(--nx-crit)" }}>7 วัน</text>
            <text className="nx-ax" x={X(7) + 8} y={36} style={{ fill: "var(--nx-warn)" }}>ภายใน 30 วัน</text>
          </>
        )}
        <path d={`M${ml} ${y}H${ml + pw}`} style={{ stroke: "var(--nx-line-hi)" }} />
        {merged.map(([d, n]) => {
          const x = X(d), c = color(d), r = 4 + Math.min(n, 6) * 1.1, yy = y - 26;
          return (
            <g key={d}>
              <path d={`M${x} ${yy}V${y}`} style={{ stroke: c, strokeDasharray: "2 4" }} />
              <circle cx={x} cy={yy} r={r + 7} style={{ fill: c, opacity: 0.18 }} />
              <circle cx={x} cy={yy} r={r} style={{ fill: c }} />
              <text className="nx-crosst" x={x} y={yy - r - 10} textAnchor="middle">{n}</text>
            </g>
          );
        })}
        {ticks.map((d, i) => (
          <text key={i} className="nx-ax" x={X(d)} y={H - 22} textAnchor={i === 0 ? "start" : i === 3 ? "end" : "middle"} style={i === 0 ? { fill: "var(--nx-text)" } : undefined}>
            {i === 0 ? "วันนี้" : `${d} วัน`}
          </text>
        ))}
      </svg>
    </div>
  );
}

const roundMax = (m: number, floor: number) => Math.max(floor, Math.ceil(m / 30) * 30);

/** กราฟ + ตัวเลขใหญ่ + คำอธิบาย ของหมวดหนึ่ง (null = หมวดนี้ไม่มีกราฟ) */
function useCatSummary(cat: Cat, todayKey: string) {
  return useMemo(() => {
    const n = cat.count;
    let big: React.ReactNode = <>{n}<small>รายการ</small></>;
    let note = "";
    let chart: React.ReactNode = null;
    if (cat.key === PM_KEY) {
      big = <>{n}<small>เครื่อง</small></>;
      note = "นับจำนวนอย่างเดียว เปิดดูรายเครื่องได้ที่หน้า PM";
    } else if (cat.key === "warrantyExpired") {
      const b = ageBuckets(cat.items);
      const old = b[2].count + b[3].count;
      const colors = ["var(--nx-warn)", "color-mix(in srgb, var(--nx-crit) 55%, var(--nx-surface))", "var(--nx-crit)", "var(--nx-inv)"];
      big = <>{n}<small>เครื่อง{old ? ` · ${old} เครื่องเกิน 3 เดือน` : ""}</small></>;
      note = "หนึ่งช่องคือหนึ่งเครื่อง เรียงจากเพิ่งหมดไปหาค้างนาน";
      chart = (
        <>
          <div className="nxa-cells" role="img" aria-label={b.map((x) => `${x.label} ${x.count} เครื่อง`).join(" ")}>
            {b.flatMap((x, bi) => Array.from({ length: x.count }, (_, i) => <i key={`${bi}-${i}`} className="nxa-cell" style={cssVar(colors[bi])} />))}
          </div>
          <p className="nx-lgd">{b.map((x, bi) => <span key={x.key}><i style={{ background: colors[bi] }} />{x.label} · {x.count}</span>)}</p>
        </>
      );
    } else if (cat.key === "kpiPending") {
      const k = kpiMonthCounts(cat.items);
      if (k) {
        const months = k.counts.slice(0, k.lastMonth);
        const top = Math.max(1, ...months);
        big = <>{n}<small>งวด · ปี {k.year + 543}</small></>;
        note = "แท่งสว่างคือจำนวนตัวชี้วัดที่ยังไม่ได้กรอกในเดือนนั้น";
        chart = (
          <div className="nxa-caps" role="img" aria-label={months.map((c, i) => `${MS[i]} ${c} ตัว`).join(" ")}>
            {months.map((c, i) => (
              <div key={i} className="nxa-capcol">
                <div className="nxa-capsule">{Array.from({ length: top }, (_, s) => <i key={s} className={`nxa-seg${top - 1 - s < c ? " on" : ""}`} />)}</div>
                <span>{MS[i]}</span>
              </div>
            ))}
          </div>
        );
      }
    } else if (cat.key === "agentOffline") {
      const silent = cat.items.map((i) => { const m = i.sub.match(/(\d+)\s*วันก่อน/); return m ? +m[1] : daysSince(i.conditionParts, todayKey); });
      const g = dayGroups(silent);
      if (g.length) {
        const max = g[g.length - 1][0];
        big = <>{max}<small>วัน · เงียบนานสุด</small></>;
        note = "จุดคือจำนวนวันที่เครื่องไม่ส่งสัญญาณ ตัวเลขคือจำนวนเครื่อง";
        chart = <DotAxis groups={g} max={roundMax(max, 30)} zones={false} label={g.map(([d, c]) => `เงียบ ${d} วัน ${c} เครื่อง`).join(" ")} />;
      }
    } else if (cat.meta?.kind === "countdown") {
      const g = dayGroups(cat.items.map((i) => i.days));
      if (g.length) {
        big = <>{g[0][0]}<small>วัน · ชุดแรก {g[0][1]} รายการ</small></>;
        note = "จุดหนึ่งจุดคือหนึ่งวันที่มีรายการครบกำหนด ตัวเลขคือจำนวนรายการ";
        chart = <DotAxis groups={g} max={roundMax(g[g.length - 1][0], 30)} zones label={g.map(([d, c]) => `อีก ${d} วัน ${c} รายการ`).join(" ")} />;
      }
    }
    return { big, note, chart };
  }, [cat, todayKey]);
}

function SnoozeBtn({ it, category, onAck }: { it: AlertItem; category: AlertCategoryKey; onAck?: (t: AckTarget) => void }) {
  if (!onAck || !it.ackKey || !it.condHash) return null;
  return (
    <button type="button" className="nxa-snz" title="พักการแจ้งเตือน" aria-label={`พักการแจ้งเตือน ${it.name}`}
      onClick={() => onAck({ alertKey: it.ackKey!, condHash: it.condHash!, category, name: it.name })}>
      <BellOff aria-hidden="true" />
    </button>
  );
}

function CatDetail({ cat, todayKey, onAck }: { cat: Cat; todayKey: string; onAck?: (t: AckTarget) => void }) {
  const { big, note, chart } = useCatSummary(cat, todayKey);
  const [all, setAll] = useState(false);
  const rows = all ? cat.items : cat.items.slice(0, DETAIL_CAP);
  return (
    <>
      <div className="nxa-h">
        <h2>{cat.title} · {SEV[cat.severity].label}</h2>
        {cat.today > 0 && <span className="nx-pill" style={{ "--nx-tone": "var(--nx-warn)", padding: "4px 12px" } as React.CSSProperties}>อยู่ในวันนี้ {cat.today}</span>}
      </div>
      <p className="nx-big">{big}</p>
      {note && <p className="nx-note">{note}</p>}
      {chart}
      {rows.length > 0 && (
        <ul className={`nxa-list${all ? " nxa-scroll" : ""}`}>
          {rows.map((it, i) => (
            <li key={`${it.ackKey ?? it.href}-${i}`} className="nxa-row plain">
              <Link href={it.href}><b>{it.name}</b><span className={`wh${it.days != null && it.days >= 0 && it.days <= 7 ? " hot" : ""}`} title={it.sub}>{it.sub}</span></Link>
              <SnoozeBtn it={it} category={cat.key as AlertCategoryKey} onAck={onAck} />
            </li>
          ))}
        </ul>
      )}
      <div className="nxa-acts">
        {cat.items.length > DETAIL_CAP && (
          <button type="button" className="nx-chip" aria-expanded={all} onClick={() => setAll((v) => !v)}>{all ? "ย่อรายการ" : `ดูทั้งหมด ${cat.items.length} รายการ`}</button>
        )}
        {cat.href !== "/alerts" && <Link href={cat.href} className="nx-chip">{cat.key === PM_KEY ? "ไปตรวจ PM" : "ไปที่หน้าของหมวดนี้"} <ArrowRight aria-hidden="true" style={{ width: 16, height: 16, marginLeft: 6 }} /></Link>}
      </div>
    </>
  );
}

function FeaturedChart({ cat, todayKey }: { cat: Cat; todayKey: string }) {
  const { big, note, chart } = useCatSummary(cat, todayKey);
  return (
    <article className="nx-card" aria-labelledby="nxa-feat">
      <h2 id="nxa-feat">{shortTitle(cat.title)} · ที่กำลังจะถึง</h2>
      <p className="nx-big">{big}</p>
      {note && <p className="nx-note">{note}</p>}
      {chart}
    </article>
  );
}

function SuppressedCard({ items, canAck }: { items: SuppressedAlert[]; canAck: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();
  if (items.length === 0) return null;
  async function restore(alertKey: string) {
    setBusy(alertKey);
    const res = await unackAlert(alertKey);
    setBusy(null);
    if (!res.success) { toast.error(res.error ?? "ยกเลิกไม่สำเร็จ"); return; }
    toast.success("กลับมาแจ้งเตือนแล้ว");
    router.refresh();
  }
  return (
    <article className="nx-card" aria-labelledby="nxa-sup">
      <div className="nxa-foot">
        <h2 id="nxa-sup">พักการแจ้งเตือนไว้ {items.length} รายการ</h2>
        <button type="button" className="nx-chip" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? "ซ่อนรายการ" : "ดูรายการที่พักไว้"}</button>
      </div>
      {open && (
        <ul className="nxa-list nxa-sup">
          {items.map((s) => (
            <li key={s.alertKey}>
              <Link href={s.href}>
                <b style={{ fontWeight: 500 }}>{s.name}</b>
                <small>
                  {ALERT_CATEGORY_BY_KEY[s.category]?.title}
                  {s.snoozeUntil ? ` · กลับมาเตือน ${s.snoozeUntil.slice(0, 10)}` : " · รับทราบแล้ว"}
                  {s.reason ? ` · ${s.reason}` : ""}{s.ackedByEmail ? ` · โดย ${s.ackedByEmail}` : ""}
                </small>
              </Link>
              {canAck && (
                <button type="button" className="nx-chip" disabled={busy === s.alertKey} onClick={() => restore(s.alertKey)} aria-label={`กลับมาแจ้งเตือน ${s.name}`}>
                  <BellRing aria-hidden="true" style={{ width: 16, height: 16, marginRight: 6, display: "inline" }} />เตือนอีกครั้ง
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function NxAlerts({ data, canAck = false, todayKey }: { data: AlertsData; canAck?: boolean; /** วันนี้ตามเวลาไทย "yyyy-mm-dd" (คิดฝั่ง server) */ todayKey: string }) {
  const policy = usePolicy();
  const hiddenRaw = useSyncExternalStore(subscribeHidden, readHidden, () => "[]");
  const hidden = useMemo(() => { try { return new Set(JSON.parse(hiddenRaw) as string[]); } catch { return new Set<string>(); } }, [hiddenRaw]);
  const [sevF, setSevF] = useState<AlertSeverity | null>(null);
  const [selKey, setSelKey] = useState<string | null>(null);
  const [todayAll, setTodayAll] = useState(false);
  const [showOk, setShowOk] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [ackTarget, setAckTarget] = useState<AckTarget | null>(null);
  const router = useRouter();
  const mdRef = useRef<HTMLElement>(null);
  const onAck = canAck ? setAckTarget : undefined;

  const modules = useMemo(() => categoriesFor("board"), []);
  const allModuleNames: { key: string; title: string }[] = useMemo(() => [...modules.map((m) => ({ key: m.key as string, title: m.title })), { key: PM_KEY, title: "ยังไม่ตรวจ PM ปีนี้" }], [modules]);

  function toggleHidden(key: string) {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key); else next.add(key);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...next])); } catch {}
    window.dispatchEvent(new Event(HIDE_EVENT));
  }

  const { cats, okNames, visibleData } = useMemo(() => {
    const list: Cat[] = [];
    const ok: string[] = [];
    const vis: Partial<Record<AlertCategoryKey, AlertItem[]>> = {};
    for (const m of modules) {
      if (hidden.has(m.key)) continue;
      const items = data[m.key as ListKey];
      vis[m.key] = items;
      if (items.length === 0) { ok.push(shortTitle(m.title)); continue; }
      list.push({ key: m.key, title: alertTitle(m, policy.alertWindows), icon: m.icon, severity: m.severity, href: m.href, count: items.length, today: todayCountOf(m, items, policy.redTierDays), items, meta: m });
    }
    if (!hidden.has(PM_KEY)) {
      if (data.notInspected > 0) list.push({ key: PM_KEY, title: "ยังไม่ตรวจ PM ปีนี้", icon: ClipboardCheck, severity: "info", href: "/pm", count: data.notInspected, today: 0, items: [] });
      else ok.push("ตรวจ PM ปีนี้");
    }
    list.sort((a, b) => b.count - a.count);
    return { cats: list, okNames: ok, visibleData: vis };
  }, [data, hidden, modules, policy]);

  const today = useMemo(() => todayItems(visibleData, policy.redTierDays), [visibleData, policy.redTierDays]);
  const totals = useMemo(() => {
    const t: Record<AlertSeverity, { n: number; cats: number }> = { critical: { n: 0, cats: 0 }, warning: { n: 0, cats: 0 }, info: { n: 0, cats: 0 } };
    for (const c of cats) { t[c.severity].n += c.count; t[c.severity].cats++; }
    return t;
  }, [cats]);
  const all = totals.critical.n + totals.warning.n + totals.info.n;

  const shownCats = sevF ? cats.filter((c) => c.severity === sevF) : cats;
  const sel = shownCats.find((c) => c.key === selKey) ?? shownCats.find((c) => c.key !== PM_KEY) ?? shownCats[0];
  const maxBar = Math.max(1, ...cats.filter((c) => c.key !== PM_KEY).map((c) => c.count));
  const pm = cats.find((c) => c.key === PM_KEY);
  const featured = cats.find((c) => c.key === "warranty" && c.items.some((i) => (i.days ?? -1) >= 0))
    ?? cats.find((c) => c.meta?.kind === "countdown" && c.items.some((i) => (i.days ?? -1) >= 0));

  const todayByCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of today) m.set(t.cat.key, (m.get(t.cat.key) ?? 0) + 1);
    return [...m].slice(0, 3).map(([k, n]) => ({ title: shortTitle(ALERT_CATEGORY_BY_KEY[k as AlertCategoryKey].title), n }));
  }, [today]);
  const todayCrit = today.some((t) => t.cat.severity === "critical");
  const pageTone = todayCrit ? "t-crit" : today.length ? "t-warn" : "t-ok";
  const todayShown = todayAll ? today : today.slice(0, TODAY_CAP);
  const hiddenCount = allModuleNames.filter((m) => hidden.has(m.key)).length;

  function pickSeverity(s: AlertSeverity) {
    setSevF((cur) => (cur === s ? null : s));
    requestAnimationFrame(() => mdRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <div className={`nasx nxa ${pageTone}`}>
      <NxFx />
      <div className="nx-wrap">
        <section className="nxa-hero">
          <div className="nxa-now" aria-live="polite">
            <p className="nx-k">ต้องลงมือวันนี้</p>
            <p className={`nx-num${today.length ? " watch" : ""}`}><b>{today.length}</b><span>รายการ</span></p>
            <p className="nx-sub">
              {all === 0 ? "ไม่มีรายการที่ต้องจัดการ" : <>จากทั้งหมด <b>{all}</b> รายการ{all - today.length > 0 && <> · อีก <b>{all - today.length}</b> เป็นงานค้างสะสม</>}</>}
            </p>
            {todayByCat.length > 0 && <p className="nx-note" style={{ marginTop: 0 }}>{todayByCat.map((t) => `${t.title} ${t.n}`).join(" · ")}</p>}
          </div>
          <article className="nx-card" aria-labelledby="nxa-all">
            <h2 id="nxa-all">ทั้งหมด {all} รายการ แบ่งตามระดับ</h2>
            {all > 0 && (
              <div className="nxa-stack" role="img" aria-label={SEV_ORDER.map((s) => `${SEV[s].label} ${totals[s].n}`).join(" ")}>
                {SEV_ORDER.map((s) => totals[s].n > 0 && <i key={s} style={{ flex: totals[s].n, ...cssVar(SEV[s].c) }} />)}
              </div>
            )}
            <div className="nxa-sev">
              {SEV_ORDER.map((s) => (
                <button key={s} type="button" style={cssVar(SEV[s].c)} aria-pressed={sevF === s} onClick={() => pickSeverity(s)} disabled={totals[s].n === 0}>
                  <span>{SEV[s].label}</span><b>{totals[s].n}</b><small>{totals[s].cats} หมวด</small>
                </button>
              ))}
            </div>
          </article>
        </section>

        {all === 0 ? (
          <article className="nx-card nxa-allok">
            <CheckCircle2 aria-hidden="true" />
            <p style={{ fontWeight: 500, fontSize: 17 }}>ทุกอย่างปกติ</p>
            <p className="nx-note" style={{ marginTop: 0 }}>ไม่มีรายการที่ต้องจัดการในตอนนี้</p>
          </article>
        ) : (
          <>
            {(today.length > 0 || featured || pm) && (
              <section className={`nxa-two${today.length > 0 && (featured || pm) ? "" : " one"}`}>
                {today.length > 0 && (
                  <article className="nx-card" aria-labelledby="nxa-today">
                    <div className="nxa-h"><h2 id="nxa-today">ต้องลงมือวันนี้ · {today.length} รายการ</h2>{/* เลขบนกระดิ่งเป็นแบบรายคน (กรองตามกลุ่มที่ตั้งไว้ที่ /settings/notify-scope + หักรายการที่กด "ล้าง") จึงน้อยกว่าเลขทั้งทีมนี้ได้
                        เดิมเขียน "ชุดเดียวกับเลขแดงบนกระดิ่ง" — ผู้ใช้เห็น 22 กับ 18 แล้วงง (2569-11-07) */}
                    <span className="nx-note" style={{ margin: 0 }}>ทั้งทีม · เลขบนกระดิ่งของคุณกรองตามกลุ่มที่ตั้งไว้</span></div>
                    <ul className="nxa-list">
                      {todayShown.map(({ cat, item }, i) => {
                        const Icon = cat.icon;
                        return (
                          <li key={`${item.ackKey ?? item.href}-${i}`} className="nxa-row" style={cssVar(SEV[cat.severity].c)}>
                            <Link href={item.href}>
                              <span className="ic"><Icon aria-hidden="true" /></span>
                              <span><b>{item.name}</b><small>{shortTitle(cat.title)}</small></span>
                              <span className="wh" title={item.sub}>{item.sub}</span>
                            </Link>
                            <SnoozeBtn it={item} category={cat.key} onAck={onAck} />
                          </li>
                        );
                      })}
                      {today.length > TODAY_CAP && (
                        <li className="nxa-row more">
                          <button type="button" className="nxa-link" aria-expanded={todayAll} onClick={() => setTodayAll((v) => !v)}>
                            {todayAll ? "ย่อรายการ" : `และอีก ${today.length - TODAY_CAP} รายการ`}
                          </button>
                        </li>
                      )}
                    </ul>
                  </article>
                )}
                {(featured || pm) && (
                  <div className="nxa-col">
                    {featured && <FeaturedChart cat={featured} todayKey={todayKey} />}
                    {pm && (
                      <article className="nx-card nxa-pm" aria-labelledby="nxa-pmh">
                        <div><h2 id="nxa-pmh">ยังไม่ตรวจ PM ปีนี้</h2><p className="nx-big" style={{ marginTop: 4 }}>{pm.count}<small>เครื่อง</small></p></div>
                        <Link href="/pm" className="nx-chip" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>ไปตรวจ PM <ArrowRight aria-hidden="true" style={{ width: 16, height: 16, marginLeft: 6 }} /></Link>
                      </article>
                    )}
                  </div>
                )}
              </section>
            )}

            {sel && (
              <section className="nxa-main" ref={mdRef}>
                <article className="nx-card" aria-labelledby="nxa-cats">
                  <div className="nxa-h">
                    <h2 id="nxa-cats">หมวดที่มีงาน · {shownCats.length} หมวด · {shownCats.reduce((a, c) => a + c.count, 0)} รายการ</h2>
                    <span className="nx-note" style={{ margin: 0 }}>เรียงจากมากไปน้อย</span>
                  </div>
                  <div className="nxa-filter">
                    <div className="nx-seg" role="group" aria-label="กรองตามระดับ">
                      <button type="button" aria-pressed={sevF === null} onClick={() => setSevF(null)}>ทั้งหมด</button>
                      {SEV_ORDER.map((s) => totals[s].n > 0 && <button key={s} type="button" aria-pressed={sevF === s} onClick={() => setSevF(s)}>{SEV[s].label}</button>)}
                    </div>
                  </div>
                  <div className="nxa-cats">
                    {shownCats.map((c) => {
                      const Icon = c.icon;
                      const on = c.key === sel.key;
                      return (
                        <div key={c.key}>
                          <button type="button" className="nxa-cat" aria-pressed={on} style={cssVar(SEV[c.severity].c)} onClick={() => setSelKey(c.key)}>
                            <span className="ic"><Icon aria-hidden="true" /></span>
                            <span className="nm"><b>{c.title}</b><small>{SEV[c.severity].label}{c.today > 0 ? ` · อยู่ในวันนี้ ${c.today}` : ""}</small></span>
                            <span className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (c.count / maxBar) * 100)}%` }} /></span>
                            <span className="n">{c.count}</span>
                          </button>
                          {on && <div className="nxa-inline"><CatDetail key={c.key} cat={c} todayKey={todayKey} onAck={onAck} /></div>}
                        </div>
                      );
                    })}
                  </div>
                </article>
                <article className="nx-card nxa-det" aria-live="polite"><CatDetail key={sel.key} cat={sel} todayKey={todayKey} onAck={onAck} /></article>
              </section>
            )}
          </>
        )}

        <article className="nx-card" aria-labelledby="nxa-ok">
          <div className="nxa-foot">
            <h2 id="nxa-ok">ปกติ {okNames.length} หมวด{hiddenCount > 0 ? ` · ซ่อนไว้ ${hiddenCount} หมวด` : ""}</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {okNames.length > 0 && <button type="button" className="nx-chip" aria-expanded={showOk} onClick={() => setShowOk((v) => !v)}>{showOk ? "ซ่อนชื่อหมวด" : "ดูชื่อหมวด"}</button>}
              <button type="button" className="nx-chip" aria-expanded={customizing} onClick={() => setCustomizing((v) => !v)}>ปรับแต่งหมวดที่แสดง</button>
            </div>
          </div>
          {showOk && <div className="nxa-ok">{okNames.map((n) => <span key={n}>{n}</span>)}</div>}
          {customizing && (
            <div className="nxa-custom" role="group" aria-label="เลือกหมวดที่แสดง">
              {allModuleNames.map((m) => (
                <label key={m.key}><input type="checkbox" checked={!hidden.has(m.key)} onChange={() => toggleHidden(m.key)} /><span>{m.title}</span></label>
              ))}
            </div>
          )}
        </article>

        {/* ต้องเห็นเสมอแม้ทุกอย่างปกติ — ไม่งั้น "พักเตือน" จะกลายเป็น "ลืมไปเลย" */}
        <SuppressedCard items={data.suppressed} canAck={canAck} />
      </div>

      <AckDialog target={ackTarget} onOpenChange={(v) => { if (!v) setAckTarget(null); }} onDone={() => router.refresh()} />
    </div>
  );
}
