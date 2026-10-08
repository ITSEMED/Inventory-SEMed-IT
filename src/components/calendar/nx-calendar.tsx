"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarPlus, Circle } from "lucide-react";
import { CALENDAR_WINDOW, isOutsideCalendarWindow } from "@/lib/calendar-window";
import { useUrlState } from "@/lib/use-url-state";
import { buildIcs } from "@/lib/utils/ics";
import { triggerDownload } from "@/lib/export/csv";
import { eventTiming } from "@/lib/utils/calendar-agenda";
import { layoutWeek } from "@/lib/utils/calendar-lanes";
import { EventDetailDialog, KIND_ICON, type CalendarEvent, type CalendarHoliday, type CalendarKindMeta } from "@/components/shared/event-calendar";
import { NxFx } from "@/components/nx/nx-fx";
import "@/styles/nx-theme.css";
import "./nx-calendar.css";

/**
 * หน้า /calendar ในธีม nx (ADR 0025) — แบบที่อนุมัติ: docs/mockups/calendar-nx-minimal-b.html
 * ใช้ที่ /calendar และ /repairs/calendar · ต่างจาก EventCalendar (ที่หน้า /loans/calendar, PM ยังใช้):
 *  - สีของงาน = ความเร่ง (เลยกำหนด / ภายใน 30 วัน / ยังไม่ถึง) · ชนิดงานแยกด้วยไอคอน
 *  - งานหลายวันเป็นแถบเดียวพาดข้ามช่อง (จัดบรรทัดด้วย layoutWeek) ไม่ใช่ป้ายซ้ำทุกวัน
 *  - กดวัน = เลือกวัน (รายละเอียดขึ้นที่การ์ดขวา) · กดงาน = ป๊อปอัปรายละเอียดตัวเดิม (EventDetailDialog)
 * สถานะที่อยู่ใน URL ใช้ชื่อเดียวกับ EventCalendar (?view= ?hide=) ลิงก์เดิมจึงยังใช้ได้
 */

const TM = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const TS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const DAY = 86400000;
const SOON_DAYS = 30;
const AGENDA_CAP = 4;

type View = "month" | "week" | "list";
type Tone = "od" | "soon" | "";

const sod = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const keyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromKey = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const startOf = (e: CalendarEvent) => sod(new Date(e.date));
const endOf = (e: CalendarEvent) => (e.endDate ? sod(new Date(e.endDate)) : startOf(e));
const diffDays = (a: Date, b: Date) => Math.round((sod(b).getTime() - sod(a).getTime()) / DAY);
const shortDate = (d: Date) => `${d.getDate()} ${TS[d.getMonth()]} ${String(d.getFullYear() + 543).slice(2)}`;
const weekStartOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());

function toneOf(e: CalendarEvent, today: Date): Tone {
  const t = eventTiming(e, today);
  if (t === "overdue") return "od";
  return diffDays(today, startOf(e)) <= SOON_DAYS ? "soon" : "";
}
function whenOf(e: CalendarEvent, today: Date): string {
  const t = eventTiming(e, today);
  if (t === "overdue") return `เลยมา ${diffDays(endOf(e), today)} วัน`;
  if (t === "today") return "วันนี้";
  return `อีก ${diffDays(today, startOf(e))} วัน`;
}
function dateLine(e: CalendarEvent): string {
  const s = startOf(e), en = endOf(e);
  return en.getTime() > s.getTime() ? `${shortDate(s)} – ${shortDate(en)}` : `${DOW[s.getDay()]}. ${shortDate(s)}`;
}

type Props = { events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta>; holidays: CalendarHoliday[]; /** วันนี้ตามเวลาไทย "yyyy-mm-dd" — คำนวณฝั่ง server ให้ server/client ตรงกัน (Vercel เป็น UTC) */ todayKey: string; /** ชื่อไฟล์ .ics ตอนส่งออก (ไม่ต้องใส่นามสกุล) — ไม่ใส่ = "ปฏิทินงาน" */ icsName?: string };

export function NxCalendar(props: Props) {
  // useSearchParams ต้องมี Suspense ครอบ (แบบเดียวกับ EventCalendar)
  return (
    <Suspense fallback={<div className="nasx nxc" aria-busy="true"><span className="nx-sk" style={{ height: "60vh" }} /></div>}>
      <NxCalendarInner {...props} />
    </Suspense>
  );
}

function KindIcon({ meta }: { meta?: CalendarKindMeta }) {
  const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
  return <Icon aria-hidden="true" />;
}

function NxCalendarInner({ events, kindMeta, holidays, todayKey, icsName = "ปฏิทินงาน" }: Props) {
  const { params, set } = useUrlState();
  const today = useMemo(() => fromKey(todayKey), [todayKey]);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  const [sel, setSel] = useState(todayKey);
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showOther, setShowOther] = useState(false);
  const dayRef = useRef<HTMLDivElement>(null);

  const urlView = params.get("view");
  const view: View = urlView === "list" || urlView === "week" ? urlView : "month";
  const hidden = useMemo(() => new Set((params.get("hide") ?? "").split(",").filter(Boolean)), [params]);
  const year = cursor.getFullYear(), month = cursor.getMonth();

  const visible = useMemo(() => events.filter((e) => !hidden.has(e.kind)), [events, hidden]);
  const holidayByKey = useMemo(() => new Map(holidays.map((h) => [h.date.slice(0, 10), h.name])), [holidays]);

  const kindCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) m.set(e.kind, (m.get(e.kind) ?? 0) + 1);
    return m;
  }, [events]);
  const activeKinds = Object.entries(kindMeta).filter(([k]) => (kindCounts.get(k) ?? 0) > 0);
  const emptyKinds = Object.entries(kindMeta).filter(([k]) => !kindCounts.get(k));

  const { overdue, upcoming } = useMemo(() => {
    const od: CalendarEvent[] = [], up: CalendarEvent[] = [];
    for (const e of visible) (eventTiming(e, today) === "overdue" ? od : up).push(e);
    od.sort((a, b) => endOf(a).getTime() - endOf(b).getTime());
    up.sort((a, b) => startOf(a).getTime() - startOf(b).getTime() || (a.sortTime ?? "99:99").localeCompare(b.sortTime ?? "99:99"));
    return { overdue: od, upcoming: up };
  }, [visible, today]);
  const todays = upcoming.filter((e) => eventTiming(e, today) === "today");
  const next = upcoming.find((e) => eventTiming(e, today) === "upcoming");
  const soonCount = upcoming.filter((e) => diffDays(today, startOf(e)) <= SOON_DAYS).length;
  const pageTone = overdue.length ? "t-crit" : soonCount ? "t-warn" : "t-ok";

  const inRange = (e: CalendarEvent, a: Date, b: Date) => endOf(e).getTime() >= a.getTime() && startOf(e).getTime() <= b.getTime();
  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const rangeEvents = useMemo(() => {
    const a = view === "week" ? weekStart : new Date(year, month, 1);
    const b = view === "week" ? weekEnd : new Date(year, month + 1, 0);
    return visible.filter((e) => inRange(e, a, b)).sort((x, y) => startOf(x).getTime() - startOf(y).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, view, year, month, weekStart]);

  const selDate = fromKey(sel);
  const selEvents = visible.filter((e) => inRange(e, selDate, selDate));

  function setView(v: View) {
    if (v === "week" && view !== "week") {
      const s = fromKey(sel);
      setWeekStart(weekStartOf(s.getFullYear() === year && s.getMonth() === month ? s : new Date(year, month, 1)));
    } else if (v !== "week" && view === "week") {
      // สัปดาห์คร่อมเดือนได้ (27 ก.ย. – 3 ต.ค.) — กลับไปเดือนของวันที่เลือกถ้าอยู่ในสัปดาห์นั้น ไม่งั้นใช้วันสุดท้ายของสัปดาห์
      const s = fromKey(sel);
      const d = s.getTime() >= weekStart.getTime() && s.getTime() <= weekEnd.getTime() ? s : weekEnd;
      setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    set({ view: v === "month" ? null : v }, "replace");
  }
  function toggleKind(k: string) {
    const n = new Set(hidden);
    if (n.has(k)) n.delete(k); else n.add(k);
    set({ hide: n.size ? [...n].join(",") : null }, "replace");
  }
  function step(dir: 1 | -1) {
    if (view === "week") setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7 * dir));
    else setCursor(new Date(year, month + dir, 1));
  }
  function goToday() { setCursor(new Date(today.getFullYear(), today.getMonth(), 1)); setWeekStart(weekStartOf(today)); setSel(todayKey); }
  function goTo(d: Date) { setSel(keyOf(d)); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setWeekStart(weekStartOf(d)); }
  function selectDay(k: string) {
    setSel(k);
    // จอแคบการ์ด "วันที่เลือก" อยู่เหนือตาราง — เลื่อนไปให้เห็นว่ากดแล้วเกิดอะไร
    if (window.matchMedia("(max-width: 1100px)").matches) requestAnimationFrame(() => dayRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  /* ตารางวันเป็น tab stop เดียว (roving tabindex) แล้วใช้ลูกศรเลื่อนวัน — ไม่งั้นต้องกด Tab ผ่าน 31 ช่องทุกครั้ง */
  function onGridKey(ev: React.KeyboardEvent<HTMLDivElement>) {
    const delta = ev.key === "ArrowLeft" ? -1 : ev.key === "ArrowRight" ? 1 : ev.key === "ArrowUp" ? -7 : ev.key === "ArrowDown" ? 7 : 0;
    const from = (ev.target as HTMLElement).dataset?.k;
    if (!delta || !from) return;
    ev.preventDefault();
    const d = fromKey(from);
    const n = new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta);
    goTo(n);
    const k = keyOf(n);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.nxc-hit[data-k="${k}"]`)?.focus());
  }
  function openFromList(e: CalendarEvent) { goTo(eventTiming(e, today) === "overdue" ? endOf(e) : startOf(e)); setOpenEvent(e); }
  function exportIcs() {
    const ics = buildIcs(
      visible.map((e) => ({ key: e.key, date: e.date, endDate: e.endDate, label: `[${kindMeta[e.kind]?.legendLabel ?? e.kind}] ${e.label}`, href: e.href, statusLabel: e.statusLabel, detail: e.detail })),
      { origin: window.location.origin },
    );
    triggerDownload(new Blob([ics], { type: "text/calendar;charset=utf-8" }), `${icsName}.ics`);
  }

  const outside = view === "week"
    ? isOutsideCalendarWindow(weekStart.getFullYear(), weekStart.getMonth(), today) || isOutsideCalendarWindow(weekEnd.getFullYear(), weekEnd.getMonth(), today)
    : isOutsideCalendarWindow(year, month, today);
  const title = view === "week"
    ? (weekStart.getMonth() === weekEnd.getMonth() ? `${weekStart.getDate()}–${weekEnd.getDate()} ${TS[weekEnd.getMonth()]}` : `${weekStart.getDate()} ${TS[weekStart.getMonth()]} – ${weekEnd.getDate()} ${TS[weekEnd.getMonth()]}`)
    : TM[month];
  const titleYear = (view === "week" ? weekEnd.getFullYear() : year) + 543;

  /* สัปดาห์ที่จะวาด: มุมมองเดือน = ทุกสัปดาห์ของเดือน (ช่องนอกเดือนเป็น null) · มุมมองสัปดาห์ = 7 วันเต็ม */
  const weeks: (Date | null)[][] = useMemo(() => {
    if (view === "week") return [Array.from({ length: 7 }, (_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i))];
    const first = new Date(year, month, 1).getDay(), n = new Date(year, month + 1, 0).getDate();
    const cells: (Date | null)[] = [...Array.from({ length: first }, () => null), ...Array.from({ length: n }, (_, i) => new Date(year, month, i + 1))];
    while (cells.length % 7) cells.push(null);
    return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  }, [view, year, month, weekStart]);

  /* ช่องที่รับ Tab: วันที่เลือกถ้าอยู่ในตารางที่แสดง ไม่งั้นช่องแรก */
  const shownKeys = weeks.flat().filter((d): d is Date => !!d).map(keyOf);
  const tabKey = shownKeys.includes(sel) ? sel : shownKeys[0];

  const row = (e: CalendarEvent, onClick: () => void) => {
    const meta = kindMeta[e.kind];
    return (
      <li key={e.key}>
        <button type="button" className={`nxc-row ${toneOf(e, today)}`} onClick={onClick} aria-label={`ดูรายละเอียด ${e.label} (${whenOf(e, today)})`}>
          <span className="ic"><KindIcon meta={meta} /></span>
          <span><b>{e.label}</b><small>{dateLine(e)} · {meta?.legendLabel ?? e.kind}</small></span>
          <span className="wh">{whenOf(e, today)}</span>
        </button>
      </li>
    );
  };

  // เลยกำหนด: นานสุดขึ้นก่อน (overdue เรียงวันจบเก่า→ใหม่อยู่แล้ว)
  const agendaOver = showAll ? overdue : overdue.slice(0, AGENDA_CAP);
  const agendaUp = showAll ? upcoming : upcoming.slice(0, AGENDA_CAP);
  const hasMore = overdue.length > AGENDA_CAP || upcoming.length > AGENDA_CAP;
  const worst = overdue[0];
  const windowMonths = CALENDAR_WINDOW.back + CALENDAR_WINDOW.ahead + 1;

  return (
    <div className={`nasx nxc ${pageTone}`}>
      <NxFx />
      <div className="nx-wrap">
        <section className="nxc-hero">
          <div className="nxc-next">
            {todays.length > 0 ? (
              <>
                <p className="nx-k">วันนี้มี</p>
                <p className="nx-num"><b>{todays.length}</b><span>งาน</span></p>
                <p className="nx-sub"><b>{todays[0].label}</b>{todays.length > 1 ? ` และอีก ${todays.length - 1} งาน` : ""}</p>
              </>
            ) : next ? (
              <>
                <p className="nx-k">งานถัดไปในอีก</p>
                <p className="nx-num"><b>{diffDays(today, startOf(next))}</b><span>วัน</span></p>
                <p className="nx-sub"><b>{next.label}</b> · {DOW[startOf(next).getDay()]}. {shortDate(startOf(next))}</p>
              </>
            ) : (
              <>
                <p className="nx-k">งานที่กำลังจะถึง</p>
                <p className="nx-num"><b>0</b><span>งาน</span></p>
                <p className="nx-sub">ไม่มีงานที่มีวันนัดใน {CALENDAR_WINDOW.ahead} เดือนข้างหน้า</p>
              </>
            )}
            <div className="nxc-pills">
              <span className="nx-pill" style={{ "--nx-tone": soonCount ? "var(--nx-warn)" : "var(--nx-ok)" } as React.CSSProperties}>ภายใน {SOON_DAYS} วัน {soonCount} รายการ</span>
            </div>
          </div>
          <article className="nx-card" aria-labelledby="nxc-st">
            <h2 id="nxc-st">{windowMonths} เดือนที่ดูได้ · กดเดือนเพื่อไปดู</h2>
            <Strip events={visible} holidays={holidays} today={today} year={year} month={month} onPick={(y, m) => { setCursor(new Date(y, m, 1)); if (view === "week") set({ view: null }, "replace"); }} />
            <p className="nx-lgd">
              <span><i className="nxc-dia" />เลยกำหนด (รูปข้าวหลามตัด)</span>
              <span><i style={{ background: "var(--nx-warn)" }} />ภายใน {SOON_DAYS} วัน</span>
              <span><i className="nx-dp" />ยังไม่ถึง</span>
              <span><i style={{ background: "none", borderTop: "2px solid var(--nx-crit)", height: 0, borderRadius: 0 }} />วันหยุดองค์กร</span>
            </p>
          </article>
        </section>

        {worst && (
          <div className="nx-banner nxc-ban" role="status" style={{ "--bc": "var(--nx-crit)" } as React.CSSProperties}>
            <span>เลยกำหนด {overdue.length} รายการ{overdue.length > 1 ? " · นานสุด" : ""}: <b style={{ fontWeight: 600 }}>{worst.label}</b> ({whenOf(worst, today)})</span>
            <button type="button" className="nx-chip" onClick={() => openFromList(worst)}>ไปดูรายการนี้</button>
          </div>
        )}

        <section className="nxc-main">
          <article className="nx-card nxc-cal">
            <div className="nxc-head">
              <div className="nxc-title"><b>{title}</b><span>{titleYear} · {rangeEvents.length} รายการ</span></div>
              <div className="nxc-nav">
                <button type="button" className="nx-chip ico" onClick={() => step(-1)} aria-label={view === "week" ? "สัปดาห์ก่อน" : "เดือนก่อน"}><ChevronLeft aria-hidden="true" /></button>
                <button type="button" className="nx-chip" onClick={goToday}>วันนี้</button>
                <button type="button" className="nx-chip ico" onClick={() => step(1)} aria-label={view === "week" ? "สัปดาห์ถัดไป" : "เดือนถัดไป"}><ChevronRight aria-hidden="true" /></button>
                <div className="nx-seg" role="group" aria-label="มุมมองปฏิทิน">
                  {([["month", "เดือน"], ["week", "สัปดาห์"], ["list", "รายการ"]] as const).map(([v, label]) => (
                    <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>
                  ))}
                </div>
                <button type="button" className="nx-chip" onClick={exportIcs} disabled={visible.length === 0} title="ดาวน์โหลดไฟล์ .ics เพื่อนำเข้า Outlook / Google Calendar (ตามชนิดงานที่เปิดอยู่)">
                  <CalendarPlus aria-hidden="true" /> ส่งออก .ics
                </button>
              </div>
            </div>

            <div className="nxc-filters">
              {activeKinds.map(([k, meta]) => (
                <button key={k} type="button" className="nx-chip nxc-f" aria-pressed={!hidden.has(k)} onClick={() => toggleKind(k)}>
                  <KindIcon meta={meta} />{meta.legendLabel} <em>{kindCounts.get(k)}</em>
                </button>
              ))}
              {emptyKinds.length > 0 && (
                <button type="button" className="nxc-morebtn" aria-expanded={showOther} onClick={() => setShowOther((v) => !v)}>
                  {activeKinds.length ? "อีก " : ""}{emptyKinds.length} ชนิดไม่มีรายการในช่วงนี้
                </button>
              )}
              {showOther && <span className="nxc-others">{emptyKinds.map(([, m]) => m.legendLabel).join(" · ")}</span>}
            </div>

            {outside && (
              <p role="status" className="nx-banner nxc-warn" style={{ "--bc": "var(--nx-warn)", fontWeight: 400, fontSize: 14 } as React.CSSProperties}>
                {view === "week" ? "สัปดาห์นี้" : "เดือนนี้"}อยู่นอกช่วงที่ปฏิทินดึงข้อมูล (ย้อนหลัง {CALENDAR_WINDOW.back} เดือน – ล่วงหน้า {CALENDAR_WINDOW.ahead} เดือน) จึงไม่แสดงรายการ ไม่ได้แปลว่าไม่มีงาน
              </p>
            )}

            {view === "list" ? (
              rangeEvents.length ? <ul className="nxc-list" style={{ marginTop: 18 }}>{rangeEvents.map((e) => row(e, () => setOpenEvent(e)))}</ul>
                : <p className="nxc-empty">เดือนนี้ไม่มีรายการ{hidden.size ? " (มีชนิดที่ปิดไว้)" : ""}</p>
            ) : (
              <>
                <div className="nxc-dow" aria-hidden="true">{DOW.map((x) => <span key={x}>{x}</span>)}</div>
                <div className={`nxc-month${view === "week" ? " wk" : ""}`} onKeyDown={onGridKey}>
                  {weeks.map((days, wi) => (
                    <WeekRow key={wi} days={days} events={rangeEvents} kindMeta={kindMeta} today={today} todayKey={todayKey} sel={sel} holidayByKey={holidayByKey}
                      maxRows={view === "week" ? 6 : 3} tabKey={tabKey} onSelect={selectDay} onOpen={setOpenEvent} />
                  ))}
                </div>
                {rangeEvents.length === 0 && !outside && <p className="nx-note" style={{ textAlign: "center", marginTop: 14 }}>{view === "week" ? "สัปดาห์นี้" : "เดือนนี้"}ไม่มีรายการ{hidden.size ? " (มีชนิดที่ปิดไว้)" : ""}</p>}
              </>
            )}
          </article>

          <article className="nx-card" aria-labelledby="nxc-ag">
            <h2>วันที่เลือก</h2>
            <div className="nxc-day" ref={dayRef} aria-live="polite">
              <b>{DOW[selDate.getDay()]}. {selDate.getDate()} {TM[selDate.getMonth()]} {selDate.getFullYear() + 543}{sel === todayKey ? " · วันนี้" : ""}</b>
              {holidayByKey.get(sel) && <p style={{ color: "var(--nx-crit)" }}>วันหยุดองค์กร · {holidayByKey.get(sel)}</p>}
              {selEvents.length ? <ul className="nxc-list">{selEvents.map((e) => row(e, () => setOpenEvent(e)))}</ul> : <p>ไม่มีงานในวันนี้</p>}
            </div>

            <h2 id="nxc-ag" style={{ marginTop: 26 }}>ถัดจากนี้</h2>
            <p className="nx-big">{visible.length}<small>รายการใน {windowMonths} เดือน</small></p>
            {overdue.length > 0 && (
              <>
                <p className="nxc-sect">เลยกำหนดแล้ว{overdue.length > agendaOver.length ? ` · แสดง ${agendaOver.length} จาก ${overdue.length}` : ""}</p>
                <ul className="nxc-list">{agendaOver.map((e) => row(e, () => openFromList(e)))}</ul>
              </>
            )}
            <p className="nxc-sect">กำลังจะถึง</p>
            {agendaUp.length ? <ul className="nxc-list">{agendaUp.map((e) => row(e, () => openFromList(e)))}</ul> : <p className="nxc-empty">ไม่มีรายการ</p>}
            {hasMore && (
              <button type="button" className="nx-chip nxc-all" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "ย่อรายการ" : `ดูทั้งหมด ${visible.length} รายการ`}
              </button>
            )}
          </article>
        </section>
      </div>

      <EventDetailDialog event={openEvent} kindMeta={kindMeta} today={today} onClose={() => setOpenEvent(null)} />
    </div>
  );
}

/** หนึ่งสัปดาห์: ช่องวัน 7 ช่อง + ชั้นแถบงานหลายวันวางทับ (จัดบรรทัดด้วย layoutWeek) */
function WeekRow({ days, events, kindMeta, today, todayKey, sel, holidayByKey, maxRows, tabKey, onSelect, onOpen }: {
  days: (Date | null)[]; events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta>; today: Date; todayKey: string; sel: string;
  holidayByKey: Map<string, string>; maxRows: number; tabKey: string; onSelect: (k: string) => void; onOpen: (e: CalendarEvent) => void;
}) {
  const lay = useMemo(() => layoutWeek(days.map((d) => (d ? d.getTime() : null)), events, 2), [days, events]);
  const todayT = today.getTime();
  return (
    <div className="nxc-week" style={{ "--lanes": lay.lanes } as React.CSSProperties}>
      {days.map((d, i) => {
        if (!d) return <span key={i} className="nxc-cell pad" />;
        const k = keyOf(d), singles = lay.singles[i], holiday = holidayByKey.get(k);
        const barsHere = lay.bars.filter((b) => i >= b.col && i < b.col + b.span).length;
        const room = Math.max(1, maxRows - lay.lanes);
        const shown = singles.slice(0, room);
        const more = singles.length - shown.length + lay.hiddenBars[i];
        const total = singles.length + barsHere + lay.hiddenBars[i];
        const cls = ["nxc-cell", k === todayKey ? "today" : d.getTime() < todayT ? "past" : "", d.getDay() === 0 || d.getDay() === 6 ? "we" : "", holiday ? "hol" : "", k === sel ? "sel" : ""].filter(Boolean).join(" ");
        return (
          <div key={i} className={cls}>
            <button type="button" className="nxc-hit" data-k={k} tabIndex={k === tabKey ? 0 : -1} onClick={() => onSelect(k)} aria-pressed={k === sel}
              aria-label={`${d.getDate()} ${TM[d.getMonth()]}${k === todayKey ? " วันนี้" : ""}${holiday ? ` วันหยุด ${holiday}` : ""} ${total ? `มี ${total} รายการ` : "ไม่มีรายการ"}`} />
            <span className="nxc-dn" aria-hidden="true">{d.getDate()}</span>
            {lay.lanes > 0 && <span className="nxc-lanes" aria-hidden="true" />}
            {holiday && <span className="nxc-hn">หยุด · {holiday}</span>}
            {shown.map((e) => {
              const tone = toneOf(e, today);
              return (
                <button key={e.key} type="button" className={`nxc-ev ${tone}`} onClick={() => onOpen(e)} title={e.label}
                  aria-label={`ดูรายละเอียด ${e.label}${tone === "od" ? " (เลยกำหนด)" : ""}`}>
                  <KindIcon meta={kindMeta[e.kind]} /><span>{e.label}</span>
                </button>
              );
            })}
            {more > 0 && <span className="nxc-plus">+{more} เพิ่มเติม</span>}
          </div>
        );
      })}
      {lay.bars.length > 0 && (
        <div className="nxc-bars">
          {lay.bars.map((b) => {
            const od = eventTiming(b.event, today) === "overdue";
            return (
              <button key={b.event.key} type="button" title={b.event.label} onClick={() => onOpen(b.event)}
                className={`nxc-bar${b.startsHere ? " s" : ""}${b.endsHere ? " e" : ""}${od ? " od" : ""}`}
                style={{ gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 1 }}
                aria-label={`ดูรายละเอียด ${b.event.label} (${dateLine(b.event)})${od ? " เลยกำหนด" : ""}`}>
                <KindIcon meta={kindMeta[b.event.kind]} /><span>{b.event.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** เส้นเวลาของช่วงที่โหลดข้อมูล: จุด = วันที่มีงาน (สีตามความเร่ง) · ขีดแดง = วันหยุด · กดเดือนเพื่อไปดู */
function Strip({ events, holidays, today, year, month, onPick }: { events: CalendarEvent[]; holidays: CalendarHoliday[]; today: Date; year: number; month: number; onPick: (y: number, m: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 150, ml = 10, pw = w - 20, y = 84;
  const months = Array.from({ length: CALENDAR_WINDOW.back + CALENDAR_WINDOW.ahead + 1 }, (_, i) => new Date(today.getFullYear(), today.getMonth() - CALENDAR_WINDOW.back + i, 1));
  const w0 = months[0], w1 = new Date(months[months.length - 1].getFullYear(), months[months.length - 1].getMonth() + 1, 1);
  const span = (w1.getTime() - w0.getTime()) / DAY;
  const X = (d: Date) => ml + Math.min(1, Math.max(0, (sod(d).getTime() - w0.getTime()) / DAY / span)) * pw;

  const groups = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const k = keyOf(startOf(e));
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const color = (t: Tone) => (t === "od" ? "var(--nx-crit)" : t === "soon" ? "var(--nx-warn)" : "var(--nx-text)");
  const withEvents = months.filter((a) => events.some((e) => startOf(e).getFullYear() === a.getFullYear() && startOf(e).getMonth() === a.getMonth())).length;

  return (
    <div ref={ref}>
      <svg className="nx-chart nxc-strip" viewBox={`0 0 ${w} ${H}`} style={{ height: H }} role="img"
        aria-label={`เส้นเวลา ${months.length} เดือน มีงาน ${events.length} รายการใน ${withEvents} เดือน`}>
        {months.map((a, i) => {
          const b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
          const on = a.getFullYear() === year && a.getMonth() === month;
          const cnt = events.filter((e) => startOf(e) >= a && startOf(e) < b).length;
          const x = X(a), x2 = i === months.length - 1 ? ml + pw : X(b);
          return (
            <g key={i}>
              <rect className={`band${on ? " on" : ""}`} x={x} y={8} width={x2 - x} height={H - 16} rx={12} onClick={() => onPick(a.getFullYear(), a.getMonth())} />
              {i > 0 && <path className="mdiv" d={`M${x} 20V${H - 34}`} />}
              <text className="nx-ax" x={x + 10} y={H - 16} style={on ? { fill: "var(--nx-text)" } : undefined} pointerEvents="none">
                {TS[a.getMonth()]}{cnt && w >= 520 ? ` · ${cnt}` : ""}
              </text>
            </g>
          );
        })}
        <path className="base" d={`M${ml} ${y}H${ml + pw}`} />
        {holidays.map((h) => { const x = X(fromKey(h.date.slice(0, 10))); return <path key={h.date} className="hol" d={`M${x} ${y - 5}V${y + 5}`} />; })}
        {[...groups].map(([k, list]) => {
          const d = fromKey(k), x = X(d), n = list.length;
          const tone: Tone = list.some((e) => toneOf(e, today) === "od") ? "od" : list.some((e) => toneOf(e, today) === "soon") ? "soon" : "";
          const c = color(tone), r = 4 + Math.min(n, 4) * 1.2, yy = y - 26;
          return (
            <g key={k} pointerEvents="none">
              <path className="stem" d={`M${x} ${yy}V${y}`} style={{ stroke: c }} />
              <circle cx={x} cy={yy} r={r + 7} style={{ fill: c, opacity: 0.18 }} />
              {tone === "od"
                ? <rect x={x - r} y={yy - r} width={2 * r} height={2 * r} rx={1.5} transform={`rotate(45 ${x} ${yy})`} style={{ fill: c }} />
                : <circle cx={x} cy={yy} r={r} style={{ fill: c }} />}
              {n > 1 && <text className="nx-ax" x={x} y={yy - r - 10} textAnchor="middle" style={{ fill: c }}>{n}</text>}
            </g>
          );
        })}
        <path className="now" d={`M${X(today)} 22V${y + 10}`} />
        <text className="nx-crosst" x={X(today) + 8} y={32} pointerEvents="none">วันนี้</text>
      </svg>
    </div>
  );
}
