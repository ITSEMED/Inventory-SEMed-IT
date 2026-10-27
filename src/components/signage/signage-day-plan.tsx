"use client";

import { useMemo, useState } from "react";
import { mediaForScreen } from "@/lib/signage/signage.pure";
import { type DaySeg, dayPlan, dowOf, hm, thaiClock, toMin } from "@/lib/signage/schedule.pure";
import type { SignagePageData, SignageScreenRow } from "@/lib/signage/signage-load";
import { toLite } from "@/lib/signage/signage-view.pure";
import { mediaColors, thumbVar } from "./signage-shared";

const TH_DAY = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** ผังรายชั่วโมงของจอหนึ่งวัน (หน้าต่างจอ) — ตรรกะเดียวกับหน้าเล่น (schedule.pure.ts) จึงตรงกับที่ทีวีเล่นจริง */
export function SignageDayPlan({ screen, data }: { screen: SignageScreenRow; data: SignagePageData }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysISO(data.todayISO, i)), [data.todayISO]);
  const [day, setDay] = useState(data.todayISO);
  const lite = useMemo(() => data.media.map(toLite), [data.media]);
  const byId = useMemo(() => new Map(data.media.map((m) => [m.id, m])), [data.media]);

  const holiday = data.holidays.includes(day);
  const h = screen.hours;
  const open = !holiday && h.days.includes(dowOf(day)) ? { from: toMin(h.open), to: toMin(h.close) } : null;
  const items = mediaForScreen(lite, screen, day).map((x) => ({ id: x.id, schedule: byId.get(x.id)?.schedule ?? null }));
  const segs = dayPlan(items, day, open);

  // แกนเวลา: ชั่วโมงเต็มที่ครอบเวลาเปิดจอ + ช่วงตั้งเวลาทั้งหมด (จอปิดทั้งวันใช้ 07–17)
  const inner = segs.filter((s) => s.kind !== "off");
  const a0 = Math.floor(Math.min(open?.from ?? 420, ...inner.map((s) => s.from)) / 60);
  const a1 = Math.ceil(Math.max(open?.to ?? 1020, ...inner.map((s) => s.to)) / 60);
  const H = Math.max(1, a1 - a0);
  const pos = (m: number) => `${((Math.min(Math.max(m, a0 * 60), a1 * 60) - a0 * 60) / (H * 60)) * 100}%`;
  const width = (s: DaySeg) => `calc(${pos(s.to)} - ${pos(s.from)})`;
  const now = thaiClock(Date.parse(data.nowISO));

  const label = (s: DaySeg) => (s.kind === "off" ? "ปิดจอ" : s.kind === "empty" ? "จอพัก (โลโก้)" : s.kind === "general" ? "สื่อทั่วไป"
    : s.ids.map((id) => byId.get(id)?.name ?? `สื่อ #${id}`).join(" · "));
  const timed = segs.filter((s) => s.kind === "timed");
  const general = items.filter((i) => !i.schedule).length;

  return (
    <div className="nxsn-day">
      <div className="nxsn-head">
        <h2>ผังของจอ</h2>
        <div className="nxsn-tgt" role="group" aria-label="เลือกวัน">
          {days.map((d, i) => (
            <button key={d} type="button" className="nxsn-pick" aria-pressed={day === d} onClick={() => setDay(d)}>
              {i === 0 ? "วันนี้" : i === 1 ? "พรุ่งนี้" : `${TH_DAY[dowOf(d)]} ${Number(d.slice(8))}`}
            </button>
          ))}
        </div>
      </div>
      <div className="nxsn-hours" style={{ "--h": H } as React.CSSProperties} aria-hidden="true">
        {Array.from({ length: H }, (_, i) => <span key={i}>{String(a0 + i).padStart(2, "0")}</span>)}
      </div>
      <div className="nxsn-lane" role="img" aria-label={`ผังของจอวันที่ ${day}: ${segs.filter((s) => s.kind !== "off").map((s) => `${hm(s.from)}–${hm(s.to)} ${label(s)}`).join(", ") || "ปิดทั้งวัน"}`}>
        {segs.filter((s) => s.to > a0 * 60 && s.from < a1 * 60).map((s) => {
          const one = s.kind === "timed" && s.ids.length === 1 ? byId.get(s.ids[0]) : undefined;
          const tv = one ? thumbVar(one) : null;
          const style = { left: pos(s.from), width: width(s), ...(s.kind === "timed" ? (tv ?? mediaColors(s.ids[0])) : {}) } as React.CSSProperties;
          const cls = s.kind === "timed" ? `${tv ? "img" : ""}${s.outside ? " out" : ""}` : s.kind === "general" ? "gen" : "off";
          return <i key={s.from} className={cls.trim()} style={style} title={`${hm(s.from)}–${hm(s.to)} ${label(s)}${s.outside ? " (นอกเวลาเปิดจอ)" : ""}`}>{label(s)}</i>;
        })}
        {day === data.todayISO && now.minute >= a0 * 60 && now.minute <= a1 * 60 && <span className="nxsn-now" style={{ left: pos(now.minute) }} title={`ตอนนี้ ${hm(now.minute)}`} />}
      </div>
      <ul className="nxsn-sched">
        {holiday && <li>วันหยุดองค์กร — จอปิดทั้งวัน</li>}
        {!holiday && !open && <li>จอนี้ไม่เปิดวันนี้ตามเวลาเปิดจอ</li>}
        {timed.map((s) => (
          <li key={s.from}>
            <i className="nxsn-clock">⏱ {hm(s.from)}–{hm(s.to)}</i> {label(s)}
            {s.outside && <span className="nxsn-warnl"> · นอกเวลาเปิดจอ — เล่นเฉพาะเมื่อทีวียังเปิดอยู่</span>}
          </li>
        ))}
        {open && <li className="nxsn-hint">ช่วงอื่นในเวลาเปิดจอ ({h.open}–{h.close}): {general ? `วนสื่อทั่วไป ${general} ชิ้น` : "จอพัก (โลโก้สาขา) เพราะไม่มีสื่อทั่วไป"}</li>}
      </ul>
    </div>
  );
}
