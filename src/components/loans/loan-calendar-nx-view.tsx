"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "@/components/ui/link";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import {
  addDays, agendaEvents, barKind, busyDays, coversDay, mondayOf, monthDays, rangeDays, shortDate, shortRange, spanBar, TH_MONTHS_FULL,
  type AnyLoanStatus, type BoardBarKind, type OpenLoanStatus,
} from "@/lib/loans/loan-view.pure";
import type { LoanDeviceRow } from "@/lib/loans/loanable-options";
import { buildIcs } from "@/lib/utils/ics";
import { triggerDownload } from "@/lib/export/csv";
import type { LoanableAsset } from "@/app/loan-request/loan-device-picker";
import { CreateLoanDialog } from "./create-loan-dialog";
import "@/styles/nx-theme.css";
import "./nx-loans.css";

export type CalendarLoan = {
  id: number;
  loanNo: string;
  status: AnyLoanStatus;
  /** id ของแถว Asset — จับคู่กับ LoanDeviceRow.id */
  assetDbId: number;
  deviceName: string;
  borrowerFullName: string;
  /** yyyy-mm-dd */
  start: string;
  end: string;
  returnedAt: string | null;
};

type View = "dev" | "week" | "grid" | "day";
const KIND_LABEL: Record<BoardBarKind, string> = { out: "กำลังยืม", late: "เกินกำหนดคืน", ok: "อนุมัติแล้ว รอมารับ", req: "รออนุมัติ", done: "คืนแล้ว" };
const DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const firstName = (full: string) => full.split(" ")[0];
const isOpen = (s: AnyLoanStatus): s is OpenLoanStatus => s === "requested" || s === "approved" || s === "picked_up";

export function LoanCalendarNxView({ loans, devices, today, firstMonth, lastMonth, loanableAssets, departments }: {
  /** ใบยืมทุกสถานะยกเว้นยกเลิก ในช่วงเดือนที่โหลดมา */
  loans: CalendarLoan[];
  devices: LoanDeviceRow[];
  /** yyyy-mm-dd ตามเวลาไทย จาก server */
  today: string;
  /** ขอบของช่วงที่โหลดมา "yyyy-mm" — เลื่อนเดือนได้ไม่เกินช่วงนี้ */
  firstMonth: string;
  lastMonth: string;
  loanableAssets: LoanableAsset[];
  departments: { id: number; name: string }[];
}) {
  const [ym, setYm] = useState(today.slice(0, 7));
  const [view, setView] = useState<View>("dev");
  const [weekStart, setWeekStart] = useState(mondayOf(today));
  const [createKey, setCreateKey] = useState<number | null>(null);

  const year = Number(ym.slice(0, 4)), month0 = Number(ym.slice(5, 7)) - 1;
  const isWeek = view === "week";
  // มุมมองรายสัปดาห์ใช้ช่วง 7 วันของ weekStart · มุมมองอื่นใช้ทั้งเดือนของ ym — ตัวแปร days/first/last/n เป็นของช่วงที่กำลังดู
  const days = useMemo(() => (isWeek ? rangeDays(weekStart, 7, today) : monthDays(year, month0, today)), [isWeek, weekStart, year, month0, today]);
  const first = days[0].iso, last = days[days.length - 1].iso, n = days.length;
  const windowFirst = `${firstMonth}-01`, windowLast = addDays(`${new Date(Date.UTC(Number(lastMonth.slice(0, 4)), Number(lastMonth.slice(5, 7)), 1)).toISOString().slice(0, 7)}-01`, -1);
  const shift = (d: number) => {
    if (isWeek) { const w = addDays(weekStart, d * 7); setWeekStart(w); setYm(w.slice(0, 7)); return; }
    const x = new Date(Date.UTC(year, month0 + d, 1)).toISOString().slice(0, 7);
    setYm(x); setWeekStart(mondayOf(x === today.slice(0, 7) ? today : `${x}-01`));
  };
  const goToday = () => { setYm(today.slice(0, 7)); setWeekStart(mondayOf(today)); };
  const prevOff = isWeek ? addDays(weekStart, -1) < windowFirst : ym <= firstMonth;
  const nextOff = isWeek ? addDays(weekStart, 7) > windowLast : ym >= lastMonth;
  const atToday = isWeek ? weekStart === mondayOf(today) : ym === today.slice(0, 7);
  const periodLabel = isWeek ? `${shortRange(first, last)} ${Number(last.slice(0, 4)) + 543}` : `${TH_MONTHS_FULL[month0]} ${year + 543}`;

  const inMonth = useMemo(() => loans.filter((l) => spanBar(l, today, first, n)), [loans, today, first, n]);
  const events = useMemo(
    () => agendaEvents(loans.filter((l): l is CalendarLoan & { status: OpenLoanStatus } => isOpen(l.status))).filter((e) => e.date >= first && e.date <= last),
    [loans, first, last],
  );

  function exportIcs() {
    const ics = buildIcs(
      loans.filter((l) => isOpen(l.status)).map((l) => ({
        key: `loan-${l.id}`, date: l.start, endDate: l.end,
        label: `ยืม ${l.deviceName} · ${l.borrowerFullName}`, href: `/loans/${l.loanNo}`, statusLabel: KIND_LABEL[barKind(l, today)],
      })),
      { origin: window.location.origin, calName: "ปฏิทินยืม-คืนอุปกรณ์" },
    );
    triggerDownload(new Blob([ics], { type: "text/calendar;charset=utf-8" }), "ปฏิทินยืม-คืน.ics");
  }

  const legend = (
    <div className="nxln-lgd">
      {(["out", "late", "ok", "req", "done"] as const).map((k) => <span key={k}><i className={`nxln-bk ${k}`} />{KIND_LABEL[k]}</span>)}
    </div>
  );
  const padStart = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const padEnd = (7 - ((padStart + n) % 7)) % 7;

  return (
    <div className="nxln">
      <div className="nxln-page nx-enter">
        <header className="nxln-head">
          <div>
            <Link className="nxln-back" href="/loans"><ChevronLeft aria-hidden="true" />ยืม-คืนอุปกรณ์</Link>
            <h1>ปฏิทินการจองยืม</h1>
            <p>เครื่องไหนว่างช่วงไหน · {devices.length.toLocaleString()} เครื่องที่เปิดให้ยืม</p>
          </div>
          <div className="nxln-acts">
            <button type="button" className="nxln-btn" onClick={exportIcs}><Download aria-hidden="true" />ส่งออก .ics</button>
            <button type="button" className="nxln-btn solid" onClick={() => setCreateKey(Date.now())}><Plus aria-hidden="true" />สร้างรายการยืม</button>
          </div>
        </header>

        <div className="nxln-tools">
          <div className="nxln-nav" style={isWeek ? ({ "--navw": "190px" } as React.CSSProperties) : undefined}>
            <button type="button" className="nxln-btn ic" aria-label={isWeek ? "สัปดาห์ก่อน" : "เดือนก่อน"} disabled={prevOff} onClick={() => shift(-1)}><ChevronLeft aria-hidden="true" /></button>
            <b aria-live="polite">{periodLabel}</b>
            <button type="button" className="nxln-btn ic" aria-label={isWeek ? "สัปดาห์ถัดไป" : "เดือนถัดไป"} disabled={nextOff} onClick={() => shift(1)}><ChevronRight aria-hidden="true" /></button>
            <button type="button" className="nxln-btn sm" disabled={atToday} onClick={goToday}>วันนี้</button>
          </div>
          <div className="nx-seg" role="group" aria-label="มุมมอง">
            {([["dev", "ตามเครื่อง"], ["week", "รายสัปดาห์"], ["grid", "ตารางเดือน"], ["day", "รายวัน"]] as const).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>
            ))}
          </div>
        </div>

        {(view === "dev" || isWeek) && (
          <section className={`nxln-pool nxln-month${isWeek ? " wk" : ""}`} style={{ "--n": n } as React.CSSProperties} aria-label={isWeek ? "ตารางจองรายสัปดาห์" : "ตารางจองทั้งเดือน"}>
            {devices.length === 0 ? (
              <div className="nxln-empty"><b>ยังไม่มีเครื่องที่เปิดให้ยืม</b>เปิดสวิตช์ “ให้ยืมได้” ที่หน้าของอุปกรณ์ แล้วเครื่องจะขึ้นที่นี่</div>
            ) : (
              <div>
                <div className="nxln-brow hd">
                  <div />
                  <div className="nxln-days" aria-hidden="true">
                    {days.map((d) => <span key={d.iso} className={d.isToday ? "now" : d.isSunday ? "off" : undefined}><span>{d.dow}</span>{d.day}</span>)}
                  </div>
                </div>
                {devices.map((d) => {
                  const mine = inMonth.filter((l) => l.assetDbId === d.id);
                  return (
                    <div className="nxln-brow" key={d.id}>
                      <div className="nxln-bl">
                        <b><Link href={`/assets/item/${d.assetId}`}>{d.name}</Link></b>
                        <small>{d.sublabel}</small>
                        <small>ถูกจอง {busyDays(mine, first, n, today)} จาก {n} วันของ{isWeek ? "สัปดาห์นี้" : "เดือนนี้"}</small>
                      </div>
                      <div className="nxln-track">
                        {days.map((x) => <i key={x.iso} className={x.isToday ? "now" : undefined} />)}
                        {mine.map((l) => {
                          const bar = spanBar(l, today, first, n);
                          return bar && (
                            <Link key={l.id} href={`/loans/${l.loanNo}`} className={`nxln-bk ${bar.kind}`} style={{ left: `${bar.leftPct}%`, width: `${bar.widthPct}%` }}
                              title={`${l.borrowerFullName} · ${shortRange(l.start, l.end)} · ${KIND_LABEL[bar.kind]}`} aria-label={`${l.loanNo} ${l.borrowerFullName} ${shortRange(l.start, l.end)} ${KIND_LABEL[bar.kind]}`}>
                              {isWeek ? l.borrowerFullName : firstName(l.borrowerFullName)}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="nxln-bfoot">{legend}<span className="nxln-lbl">กดแท่งเพื่อเปิดใบยืม</span></div>
          </section>
        )}

        {view === "grid" && (
          <section className="nxln-box" aria-label="ตารางเดือน">
            <div className="nxln-wk" aria-hidden="true">{DOW.map((d) => <span key={d}>{d}</span>)}</div>
            <div className="nxln-grid7">
              {Array.from({ length: padStart }, (_, k) => <div key={`a${k}`} className="nxln-cell pad" />)}
              {days.map((d) => {
                const on = inMonth.filter((l) => coversDay(l, d.iso, today));
                return (
                  <div key={d.iso} className={`nxln-cell${d.isToday ? " now" : ""}`}>
                    <b>{d.day}</b>
                    {on.slice(0, 3).map((l) => (
                      <Link key={l.id} href={`/loans/${l.loanNo}`} className={`nxln-chip ${barKind(l, today)}`} title={`${l.borrowerFullName} · ${l.deviceName} · ${KIND_LABEL[barKind(l, today)]}`}>
                        <span>{firstName(l.borrowerFullName)} · {l.deviceName}</span>
                      </Link>
                    ))}
                    {on.length > 3 && <span className="nxln-lbl">+{on.length - 3}</span>}
                  </div>
                );
              })}
              {Array.from({ length: padEnd }, (_, k) => <div key={`z${k}`} className="nxln-cell pad" />)}
            </div>
            <div className="nxln-bfoot" style={{ padding: "12px 16px" }}>{legend}</div>
          </section>
        )}

        {view === "day" && (
          <section className="nxln-q" aria-label="นัดรับและกำหนดคืนรายวัน">
            {events.length === 0 ? (
              <div className="nxln-empty"><b>เดือนนี้ไม่มีนัดรับหรือกำหนดคืน</b>ใบยืมที่ยังเปิดอยู่จะขึ้นที่นี่ตามวันนัดรับและวันครบกำหนดคืน</div>
            ) : events.map((e, idx) => {
              const l = e.loan, head = idx === 0 || events[idx - 1].date !== e.date;
              const late = l.status === "picked_up" && l.end < today;
              const tone = e.type === "pickup" ? (l.status === "approved" ? "info" : "plain") : l.status === "picked_up" ? (late ? "crit" : "warn") : "plain";
              const note = e.type === "pickup" && l.status === "requested" ? "ยังไม่อนุมัติ" : e.type === "due" && late ? "ยังไม่คืน" : e.type === "due" && l.status !== "picked_up" ? "ยังไม่ได้รับเครื่อง" : null;
              const dow = DOW[new Date(`${e.date}T00:00:00.000Z`).getUTCDay()];
              return (
                <Fragment key={`${e.type}-${l.id}`}>
                  {head && (
                    <div className={`nxln-gh${e.date === today ? " info" : e.date < today ? " crit" : ""}`} role="heading" aria-level={2}>
                      {dow} {shortDate(e.date)}{e.date === today ? " · วันนี้" : e.date < today ? " · ผ่านมาแล้ว" : ""}
                    </div>
                  )}
                  <div className="nxln-ev">
                    <b className={`nxln-t ${tone}`}>{e.type === "pickup" ? "มารับเครื่อง" : "ครบกำหนดคืน"}</b>
                    <div className="nxln-who"><Link href={`/loans/${l.loanNo}`}>{l.borrowerFullName}<code>{l.loanNo}</code></Link></div>
                    <span>{[l.deviceName, note].filter(Boolean).join(" · ")}</span>
                    <span>{shortRange(l.start, l.end)}</span>
                  </div>
                </Fragment>
              );
            })}
          </section>
        )}
      </div>

      {createKey !== null && (
        <CreateLoanDialog key={createKey} assets={loanableAssets} departments={departments} controlled={{ open: true, onOpenChange: (o) => { if (!o) setCreateKey(null); } }} />
      )}
    </div>
  );
}
