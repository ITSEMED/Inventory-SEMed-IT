"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import type { SignageMediaRow, SignagePageData, SignageScreenRow } from "@/lib/signage/signage-load";
import { type CellItem, addDays, cellItems, dayState, monthWeeks, mondayOf, weekBars, weekDays, weekRuleRows, type PlanMedia } from "@/lib/signage/plan.pure";
import { ruleLabel } from "@/lib/signage/schedule.pure";
import { type CrossFit, isPortrait } from "@/lib/signage/signage.pure";
import { daysBetween, hoursLabel, parseMeta, playCount, shortBranch, targetScreens, thShortDate, toLite } from "@/lib/signage/signage-view.pure";
import { deleteMedia, getMediaPreviewUrls, stopMedia } from "@/lib/actions/signage";
import { SignagePreview, type PreviewFile } from "./signage-preview";

/** ป้ายสั้นของวิธีวาดไฟล์อีกแนว (ใต้ภาพจอในแผง) */
const FIT_SHORT: Record<CrossFit, string> = { contain: "มีขอบดำ", cw: "หมุนขวา", ccw: "หมุนซ้าย", cover: "เต็มจอ ตัดส่วนเกิน" };
import { useConfirm } from "@/components/ui/use-confirm";
import { nxFontVars } from "@/styles/nx-fonts";
import { slideFontClass } from "@/lib/signage/slide-fonts";
import { SlideThumb } from "./slide-canvas";
import { type SignageCan, kindLabel, mediaColors, targetText, thumbVar } from "./signage-shared";

/**
 * ผังออกอากาศแบบผสม A+B (docs/mockups/signage-calendar-ab.src.html — ผู้ใช้อนุมัติ 2569-10-28)
 * PlanWeek = จอ × 7 วัน (ช่องบอกช่วงเวลาฉายของวันนั้น) · PlanMonth = ปฏิทินเดือน · MediaPanel = แผงควบคุมสื่อด้านขวา (ใช้ร่วมสองแท็บ)
 * ตรรกะล้วน: lib/signage/plan.pure.ts · กติกาขึ้นจอ = targetsScreen ตัวเดียวกับ manifest
 */

const DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const dnum = (iso: string) => Number(iso.slice(8, 10));
const yBE = (iso: string) => Number(iso.slice(0, 4)) + 543;
const c1 = (id: number) => ({ "--c1": (mediaColors(id) as Record<string, string>)["--c1"] }) as React.CSSProperties;

export type PlanProps = {
  data: SignagePageData;
  /** สื่อเรียงตามลำดับการเล่น (รวมการลากที่ยังไม่บันทึก) */
  ordered: SignageMediaRow[];
  sel: number | null;
  q: string;
  can: SignageCan;
  onPick: (id: number) => void;
  /** ลงสื่อใหม่เริ่มวันนี้ (siteId = กดจากช่องว่างของจอในสาขานั้น) */
  onAdd: (startISO: string, siteId?: number) => void;
  onScreen: (id: number) => void;
};

const Ic = {
  prev: <svg className="nxpg-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>,
  next: <svg className="nxpg-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>,
  x: <svg className="nxpg-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
};

function usePlanMedia(ordered: SignageMediaRow[]): PlanMedia[] {
  return useMemo(() => ordered.map((m) => ({ ...toLite(m), schedule: m.schedule })), [ordered]);
}
const hit = (m: SignageMediaRow | undefined, q: string) => !q || !!m?.name.toLowerCase().includes(q.toLowerCase());

// ─────────────────────────── รายสัปดาห์ ───────────────────────────
export function PlanWeek({ data, ordered, sel, q, can, onPick, onAdd, onScreen }: PlanProps) {
  const thisMon = mondayOf(data.todayISO);
  const [mon, setMon] = useState(thisMon);
  const [day, setDay] = useState(data.todayISO);
  const days = weekDays(mon);
  useEffect(() => { if (!days.includes(day)) setDay(days[0]); }, [mon]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = usePlanMedia(ordered);
  const byId = useMemo(() => new Map(ordered.map((m) => [m.id, m])), [ordered]);
  const holidays = useMemo(() => new Set(data.holidays), [data.holidays]);
  const groups = data.branches.map((b) => ({ b, screens: data.screens.filter((s) => s.siteId === b.id) })).filter((g) => g.screens.length > 0);
  const inWeek = ordered.filter((m) => m.startsOn <= days[6] && (m.endsOn === null || m.endsOn >= days[0])).length;

  const item = (it: CellItem) => {
    const m = byId.get(it.id);
    if (!m) return null;
    return (
      <button
        key={it.id} type="button" className={`nxpg-it${it.timed ? " timed" : ""}${hit(m, q) ? "" : " dim"}`} style={c1(m.id)}
        aria-pressed={m.id === sel} aria-label={`${m.name} ${it.label} — ควบคุมสื่อ`} onClick={() => onPick(m.id)}
      ><b>{m.name}</b><em>{it.label}</em></button>
    );
  };
  const cell = (s: SignageScreenRow, d: string, list: boolean) => {
    const past = d < data.todayISO;
    const st = dayState(s.hours, d, holidays);
    const cls = `nxpg-c${d === data.todayISO ? " today" : ""}${past ? " past" : ""}`;
    if (st !== "open") return <div key={d} className={`${cls} closed`}>{st === "holiday" ? "วันหยุด" : "สาขาปิด"}</div>;
    const its = cellItems(plan, s, d);
    const body = its.length ? its.map(item)
      : past ? null
      : can.create ? <button type="button" className="nxpg-gap" aria-label={`${s.name} ${thShortDate(d)} ไม่มีสื่อ — ลงสื่อ`} onClick={() => onAdd(d, s.siteId)}>ว่าง — ลงสื่อ</button>
      : <span className="nxpg-none">ว่าง — จอขึ้นโลโก้</span>;
    if (list) return body ?? <span className="nxpg-none">—</span>;
    return <div key={d} className={`${cls}${its.length ? "" : " idle"}`}>{body}</div>;
  };

  return (
    <div className="nxpg-view">
      <div className="nxpg-bar">
        <button type="button" className="nxpg-ib" aria-label="สัปดาห์ก่อนหน้า" onClick={() => setMon(addDays(mon, -7))}>{Ic.prev}</button>
        <button type="button" className="nxpg-ib" aria-label="สัปดาห์ถัดไป" onClick={() => setMon(addDays(mon, 7))}>{Ic.next}</button>
        <h3>{thShortDate(days[0])} – {thShortDate(days[6])} {yBE(days[6])}<small>{data.screens.length} จอ ใน {groups.length} สาขา · {inWeek} สื่อในสัปดาห์นี้</small></h3>
        {mon !== thisMon && <button type="button" className="nx-chip" onClick={() => { setMon(thisMon); setDay(data.todayISO); }}>สัปดาห์นี้</button>}
      </div>
      {groups.length === 0 ? <p className="nxsn-foot">ยังไม่มีจอ — กด &quot;+ เพิ่มจอ&quot; ก่อน</p> : (
        <>
          <div className="nxpg-days" role="group" aria-label="เลือกวัน">
            {days.map((d) => (
              <button key={d} type="button" className="nxpg-day" aria-pressed={d === day} onClick={() => setDay(d)}>
                <span>{d === data.todayISO ? "วันนี้" : DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span><b>{dnum(d)}</b>
              </button>
            ))}
          </div>
          <div className="nxpg-scroll">
            <div className="nxpg-t" role="table" aria-label="ผังรายการออกอากาศ จอ × วัน">
              <div className="nxpg-h corner">จอ</div>
              {days.map((d) => (
                <div key={d} className={`nxpg-h${d === data.todayISO ? " today" : ""}`}>
                  <span>{DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]}{d === data.todayISO ? " · วันนี้" : ""}</span><b>{dnum(d)}</b>
                </div>
              ))}
              {groups.map(({ b, screens }) => (
                <Group key={b.id}>
                  <div className="nxpg-site"><b>{b.name}</b><span>เปิด {hoursLabel(b.hours)}</span></div>
                  {screens.map((s) => (
                    <Group key={s.id}>
                      <button type="button" className="nxpg-scr" aria-label={`จอ ${s.name} — ดูรายละเอียดจอ`} onClick={() => onScreen(s.id)}>
                        <span className={`tv${isPortrait(s.orientation) ? " p" : ""}`} aria-hidden="true" />
                        <b title={s.name}>{s.name}</b>
                        <em>{isPortrait(s.orientation) ? "แนวตั้ง" : "แนวนอน"}</em>
                      </button>
                      {days.map((d) => cell(s, d, false))}
                    </Group>
                  ))}
                </Group>
              ))}
            </div>
          </div>
          <div className="nxpg-list">
            {groups.map(({ b, screens }) => (
              <Group key={b.id}>
                <p className="nxpg-lsite">{shortBranch(b.name)}</p>
                {screens.map((s) => <div key={s.id} className="nxpg-lrow"><b>{s.name}</b>{cell(s, day, true)}</div>)}
              </Group>
            ))}
          </div>
        </>
      )}
      <div className="nxpg-foot">
        <span>เรียงในช่อง = ลำดับที่จอเล่น</span>
        <span><i className="t" />ขอบน้ำเงิน + เวลา = ตั้งเวลาฉาย (ในช่วงนั้นเล่นแทนสื่อทั่วไป)</span>
        <span><i className="g" />เปิดอยู่แต่ไม่มีสื่อ — ขึ้นโลโก้</span>
        <span><i className="o" />สาขาปิด</span>
      </div>
    </div>
  );
}
function Group({ children }: { children: React.ReactNode }) { return <>{children}</>; }

// ─────────────────────────── ปฏิทินเดือน ───────────────────────────
const MAX_LANES = 3;
export function PlanMonth({ data, ordered, sel, q, can, onPick, onAdd }: PlanProps) {
  const [ym, setYm] = useState(() => [Number(data.todayISO.slice(0, 4)), Number(data.todayISO.slice(5, 7)) - 1] as const);
  const weeks = monthWeeks(ym[0], ym[1]);
  const byId = useMemo(() => new Map(ordered.map((m) => [m.id, m])), [ordered]);
  const isThis = `${ym[0]}-${String(ym[1] + 1).padStart(2, "0")}` === data.todayISO.slice(0, 7);
  const shift = (n: number) => setYm(([y, m]) => { const d = new Date(Date.UTC(y, m + n, 1)); return [d.getUTCFullYear(), d.getUTCMonth()] as const; });

  const bar = (id: number, style: React.CSSProperties, cls: string, rng?: string) => {
    const m = byId.get(id)!;
    const tv = thumbVar(m);
    const sched = m.schedule ? m.schedule.map(ruleLabel).join(" · ") : null;
    return (
      <button
        key={id} type="button" className={`nxcal-bar${cls}${hit(m, q) ? "" : " dim"}`} style={{ ...mediaColors(m.id), ...style }}
        aria-pressed={m.id === sel} aria-label={`${m.name}${sched ? ` ฉาย ${sched}` : ""} — ควบคุมสื่อ`} onClick={() => onPick(m.id)}
      >
        <span className={`th${m.kind === "text" ? " slide" : tv ? " img" : ""}`} style={tv ?? undefined} aria-hidden="true">{m.kind === "text" ? "Aa" : tv ? "" : m.kind === "web" ? "www" : "▶"}</span>
        <span className="n"><span>{m.name}</span>{(sched || rng) && <small>{[rng, sched && `⏱ ${sched}`].filter(Boolean).join(" · ")}</small>}</span>
      </button>
    );
  };

  return (
    <div className="nxpg-view">
      <div className="nxpg-bar">
        <button type="button" className="nxpg-ib" aria-label="เดือนก่อนหน้า" onClick={() => shift(-1)}>{Ic.prev}</button>
        <button type="button" className="nxpg-ib" aria-label="เดือนถัดไป" onClick={() => shift(1)}>{Ic.next}</button>
        <h3>{MONTHS[ym[1]]} {ym[0] + 543}<small>แถบ = ช่วงวันที่ออกอากาศ · ⏱ = ฉายเฉพาะเวลาที่เขียนไว้</small></h3>
        {!isThis && <button type="button" className="nx-chip" onClick={() => setYm([Number(data.todayISO.slice(0, 4)), Number(data.todayISO.slice(5, 7)) - 1])}>เดือนนี้</button>}
      </div>
      <div className="nxcal-grid">
        <div className="nxcal-dow">{["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."].map((d) => <span key={d}>{d}</span>)}</div>
        {weeks.map((wk) => {
          const bars = weekBars(ordered, wk);
          const shown = bars.slice(0, MAX_LANES), hidden = bars.slice(MAX_LANES);
          const lanes = shown.length + (hidden.length ? 1 : 0);
          return (
            <div key={wk[0]} className="nxcal-wk" style={{ minHeight: Math.max(140, 48 + lanes * 50 + 10) }}>
              {wk.map((d) => {
                const out = Number(d.slice(5, 7)) - 1 !== ym[1], past = d < data.todayISO;
                const gap = !past && !ordered.some((m) => m.startsOn <= d && (m.endsOn === null || m.endsOn >= d));
                return (
                  <div key={d} className={`nxcal-d${out ? " out" : ""}${d === data.todayISO ? " today" : ""}${gap ? " gap" : ""}`}>
                    <span className="dn">{dnum(d)}</span>
                    {!past && can.create && <button type="button" className="nxcal-add" aria-label={`ลงสื่อเริ่ม ${thShortDate(d)}`} onClick={() => onAdd(d)}>+</button>}
                  </div>
                );
              })}
              <div className="nxcal-bars">
                {shown.map((b, lane) => bar(b.id, { gridColumn: `${b.a + 1} / ${b.b + 2}`, gridRow: lane + 1 }, `${b.cutLeft ? " cl" : ""}${b.cutRight ? " cr" : ""}`))}
                {hidden.length > 0 && (
                  <button type="button" className="nxcal-more" style={{ gridColumn: "1 / 8", gridRow: MAX_LANES + 1 }} onClick={() => onPick(hidden[0].id)}>
                    +{hidden.length} สื่อ: {hidden.map((b) => byId.get(b.id)!.name).join(" · ")}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="nxcal-agenda">
        {weeks.filter((wk) => wk[6] >= data.todayISO).map((wk) => {
          const bars = weekBars(ordered, wk);
          return (
            <div key={wk[0]} className="nxcal-ad">
              <div className="dt">สัปดาห์<b>{dnum(wk[0])}</b>{thShortDate(wk[0]).split(" ")[1]}</div>
              <div className="its">
                {bars.length ? bars.map((b) => bar(b.id, {}, "", `${thShortDate(wk[b.a])}–${thShortDate(wk[b.b])}`))
                  : can.create ? <button type="button" className="nxcal-more warn" onClick={() => onAdd(wk[0] < data.todayISO ? data.todayISO : wk[0])}>ว่างทั้งสัปดาห์ — ลงสื่อ</button>
                  : <span className="nxpg-none">ว่างทั้งสัปดาห์ — จอขึ้นโลโก้</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────── แผงควบคุมสื่อ ───────────────────────────
export function MediaPanel({
  media, data, can, order, onOrderLocal, onOrderCommit, onPick, onClose, onEdit, onDone,
}: {
  media: SignageMediaRow | null;
  data: SignagePageData;
  can: SignageCan;
  /** ลำดับการเล่นของสื่อที่ยังไม่หมดอายุ */
  order: SignageMediaRow[];
  onOrderLocal: (ids: number[]) => void;
  onOrderCommit: (next: number[], prev: number[]) => void;
  onPick: (id: number) => void;
  onClose: () => void;
  onEdit: (m: SignageMediaRow) => void;
  onDone: () => void;
}) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  /** กดภาพจอในแผง → ดูไฟล์จริงที่จอแนวนั้นเล่น (URL เซ็นขอตอนกด ไม่โหลดล่วงหน้าทุกสื่อ) */
  const [pv, setPv] = useState<{ ori: "land" | "port"; title: string; imageSec: number | null; files: Partial<Record<"land" | "port", PreviewFile>> } | null>(null);
  const [pvBusy, setPvBusy] = useState(false);  async function openPreview(x: SignageMediaRow, ori: "land" | "port") {
    setPvBusy(true);
    const r = await getMediaPreviewUrls(x.id);
    setPvBusy(false);
    if (!r.ok) { toast.error(r.error ?? "เปิดไฟล์ไม่สำเร็จ"); return; }
    const own = (o: "land" | "port"): PreviewFile | null => {
      const url = o === "land" ? r.land : r.port;
      const meta = parseMeta(o === "land" ? x.landMeta : x.portMeta);
      return url && meta ? { url, name: x.name, meta } : null;
    };
    const files: Partial<Record<"land" | "port", PreviewFile>> = {};
    for (const o of ["land", "port"] as const) {
      const f = own(o);
      if (f) files[o] = f;
      else if (x.letterbox) { const g = own(o === "land" ? "port" : "land"); if (g) files[o] = { ...g, fit: x.crossFit }; }
    }
    if (!files[ori]) { toast.error("เปิดไฟล์ไม่สำเร็จ"); return; }
    setPv({ ori, title: x.name, imageSec: x.durationSec, files });
  }
  // portal หลัง mount เท่านั้น (server ไม่มี document · ตอน hydrate ต้องได้ผลเหมือน server)
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const closeRef = useRef<HTMLButtonElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const openId = media?.id ?? null;
  useEffect(() => {
    if (openId === null) return;
    if (!back.current) back.current = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [openId]);
  useEffect(() => {
    if (openId !== null) return;
    back.current?.focus({ preventScroll: true });
    back.current = null;
  }, [openId]);
  useEffect(() => {
    if (openId === null) return;
    // หน้าต่าง Radix (ตัวอย่างไฟล์ ฯลฯ) ปิดตัวเองด้วย Esc ก่อนถึงตรงนี้ (capture) และ React วาดใหม่ไปแล้ว — DOM เช็กไม่ทัน
    // แต่ Radix เรียก preventDefault ตอนปิดด้วย Esc เสมอ → defaultPrevented = Esc นี้ใช้ไปแล้ว ไม่ต้องปิดแผงตาม
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !busy && !document.querySelector('[role="alertdialog"], [role="dialog"][data-state="open"]')) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openId, busy, onClose]);

  if (!mounted) return null;
  const m = media;
  const ended = !!m?.endsOn && m.endsOn < data.todayISO;
  const notStarted = !!m && m.startsOn > data.todayISO;

  async function stop() {
    if (!m) return;
    const ok = await confirm({
      title: `หยุดออกอากาศ "${m.name}"?`,
      description: notStarted
        ? "สื่อนี้ยังไม่ถึงวันเริ่ม — หยุดแล้วจะถูกลบถาวรพร้อมไฟล์ทันที ไม่ผ่านถังขยะ (ไม่ลงประวัติ)"
        : "จอทุกเครื่องเลิกเล่นสื่อนี้ในรอบถัดไป ชื่อสื่อเก็บในประวัติการออกอากาศ และไฟล์จะถูกลบในงานรายวัน",
      confirmLabel: "หยุดออกอากาศ", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await stopMedia(m.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "หยุดไม่สำเร็จ"); return; }
    toast.success("หยุดออกอากาศแล้ว");
    onDone();
  }
  async function remove() {
    if (!m) return;
    const ok = await confirm({
      title: `ลบสื่อ "${m.name}"?`,
      description: "ลบถาวรพร้อมไฟล์ทันที ไม่ผ่านถังขยะ กู้คืนไม่ได้ · สื่อหายจากผังและจอทุกเครื่องในรอบถัดไป ไม่ลงประวัติการออกอากาศ — ถ้าเคยขึ้นจอแล้วและอยากเก็บชื่อไว้ ให้ใช้ \"หยุดออกอากาศ\" แทน",
      confirmLabel: "ลบถาวร", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await deleteMedia(m.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบสื่อแล้ว");
    onDone();
  }

  let body: React.ReactNode = null;
  if (m) {
    const pc = playCount(toLite(m), data.screens);
    const raw = playCount(toLite({ ...m, letterbox: false }), data.screens);
    const boxed = m.letterbox ? raw.skipLand + raw.skipPort : 0;
    const tg = targetScreens(m, data.screens);
    const lite = toLite(m);
    const on = tg.filter((s) => (isPortrait(s.orientation) ? lite.hasPort : lite.hasLand));
    const skipped = tg.filter((s) => !on.includes(s));
    const total = m.endsOn ? daysBetween(m.startsOn, m.endsOn) + 1 : null;
    const dayN = daysBetween(m.startsOn, data.todayISO) + 1;
    const live = !ended && !notStarted;
    const st = pc.total > 0 && pc.plays === 0 ? { cls: " bad", t: "ไม่ขึ้นจอไหนเลย" }
      : live ? { cls: "", t: total ? `ออกอากาศอยู่ · วันที่ ${dayN} จาก ${total}` : `ออกอากาศอยู่ · วันที่ ${dayN}` }
      : notStarted ? { cls: " wait", t: `เริ่ม ${thShortDate(m.startsOn)}` } : { cls: " wait", t: "หยุดแล้ว" };
    // เส้นเวลา 6 สัปดาห์: 2 สัปดาห์ก่อนสัปดาห์นี้ ถึง 4 สัปดาห์ข้างหน้า
    const s0 = addDays(mondayOf(data.todayISO), -14), span = 42;
    const pos = (iso: string) => Math.max(0, Math.min(100, (daysBetween(s0, iso) / span) * 100));
    const tlEnd = m.endsOn ? addDays(m.endsOn, 1) : addDays(s0, span);
    const resolve = (s: { builtin: "semed-logo" } | { path: string }) => ("builtin" in s ? "/semed-logo.png" : m.docUrls[s.path] ?? null);
    const tv = thumbVar(m);
    // ขนาดภาพจอในแผง (px ของความสูง) — ผู้ใช้ขอให้ใหญ่ขึ้น 2569-10-29 · CSS ย่อตามจอแคบเอง
    const scr = (o: "land" | "port") => {
      if (m.kind === "text" && m.doc) return <SlideThumb doc={m.doc} ori={o} width={o === "land" ? 267 : 84} resolve={resolve} />;
      if (m.kind === "web") return <i className={`nxin-scr ${o} web`} />;
      const has = o === "land" ? m.landPath : m.portPath;
      const other = o === "land" ? m.portPath : m.landPath;
      // ไฟล์อีกแนวที่ตั้งให้เล่นบนจอนี้: วาดภาพย่อตามแบบที่เลือก (ขอบดำ/หมุน/เต็มจอ) เหมือนบนทีวีจริง
      if (!has && m.letterbox && other) {
        return (
          <i className={`nxin-scr ${o} lb`} data-f={m.crossFit}>
            <b className={tv ? "img" : ""} style={tv ?? mediaColors(m.id)} />
          </i>
        );
      }
      if (!has) return <i className={`nxin-scr ${o} miss`}>ไม่ขึ้นจอ{o === "land" ? "แนวนอน" : "แนวตั้ง"}<br />(ไม่มีไฟล์)</i>;
      return <i className={`nxin-scr ${o}${tv ? " img" : ""}`} style={tv ?? mediaColors(m.id)} />;
    };
    /** คำอธิบายใต้ภาพจอ — จอนี้เล่นไฟล์อะไร */
    const cap = (o: "land" | "port") => {
      const label = o === "land" ? "จอแนวนอน" : "จอแนวตั้ง";
      if (m.kind !== "file") return label;
      const has = o === "land" ? m.landPath : m.portPath;
      const other = o === "land" ? m.portPath : m.landPath;
      if (has) return <>{label}<small>ไฟล์{o === "land" ? "แนวนอน" : "แนวตั้ง"}</small></>;
      if (m.letterbox && other) return <>{label}<small>ไฟล์{o === "land" ? "แนวตั้ง" : "แนวนอน"} · {FIT_SHORT[m.crossFit]}</small></>;
      return label;
    };
    const canPreview = (o: "land" | "port") => m.kind === "file" && !!((o === "land" ? m.landPath : m.portPath) || (m.letterbox && (o === "land" ? m.portPath : m.landPath)));
    const dated = (m.schedule ?? []).filter((r) => r.date !== undefined);
    const weekly = (m.schedule ?? []).some((r) => r.date === undefined);
    const otherLabel = skipped[0] && isPortrait(skipped[0].orientation) ? "แนวตั้ง" : "แนวนอน";

    body = (
      <>
        <div className="nxin-hd">
          <div>
            <span className={`nxin-st${st.cls}`}><i />{st.t}</span>
            <h2 id="nxin-h">{m.name}</h2>
          </div>
          <button ref={closeRef} type="button" className="nxin-x" aria-label={`ปิดแผงควบคุม ${m.name}`} onClick={onClose}>{Ic.x}</button>
        </div>
        <div className={`nxin-stage ${slideFontClass}`}>
          {(["land", "port"] as const).map((o) => (
            <figure key={o}>
              {canPreview(o)
                ? <button type="button" className="nxin-scrb" disabled={pvBusy} aria-label={`ดูไฟล์ที่${o === "land" ? "จอแนวนอน" : "จอแนวตั้ง"}เล่น — ${m.name}`} onClick={() => void openPreview(m, o)}>{scr(o)}</button>
                : scr(o)}
              <figcaption>{cap(o)}</figcaption>
            </figure>
          ))}
        </div>
        {m.kind === "file" && <p className="nxin-scrh">กดภาพจอเพื่อดูไฟล์ที่จอนั้นเล่นจริง</p>}
        <div className="nxin-sec nxin-row" style={{ borderTop: 0 }}>
          <div><div className="nxin-k">ชนิด</div><div className="nxin-v">{kindLabel(m)}</div></div>
          <div><div className="nxin-k">ปลายทาง</div><div className="nxin-v">{targetText(m, data)}</div></div>
          {m.kind === "web" && m.url && <div style={{ gridColumn: "1 / -1" }}><div className="nxin-k">ลิงก์</div><div className="nxin-v">{m.url}</div></div>}
        </div>
        <div className="nxin-sec">
          {m.schedule ? (
            <>
              <div className="nxin-k">เวลาฉาย · {m.schedule.map(ruleLabel).join(" · ")}</div>
              {weekly && (
                <div className="nxin-wk">
                  {weekRuleRows(m.schedule).map((r) => <span key={r.day} className="r"><span>{DOW[r.day]}</span>{r.times ? <b>{r.times}</b> : <em>ไม่ฉาย</em>}</span>)}
                </div>
              )}
              {dated.map((r, i) => <div key={i} className="nxin-v">เฉพาะ {thShortDate(r.date!)} <b className="nxin-t">{r.from}–{r.to}</b></div>)}
              <div className="nxin-v"><small>ในช่วงเวลานี้จอเล่นสื่อตั้งเวลาแทนสื่อทั่วไป · นอกช่วงนี้สื่อนี้ไม่ขึ้นจอ</small></div>
            </>
          ) : (
            <><div className="nxin-k">เวลาฉาย</div><div className="nxin-v">ทั้งวันตามเวลาเปิดของจอ<small>ถ้ามีสื่อตั้งเวลาในช่วงไหน สื่อนี้หยุดให้ก่อน</small></div></>
          )}
        </div>
        <div className="nxin-sec">
          <div className="nxin-k">ช่วงออกอากาศ · {thShortDate(m.startsOn)} – {m.endsOn ? thShortDate(m.endsOn) : "ไม่มีวันหมดอายุ"}{total ? ` (${total} วัน)` : ""}</div>
          <div className="nxin-tl" role="img" aria-label="เส้นเวลา 6 สัปดาห์ แสดงช่วงออกอากาศเทียบวันนี้">
            <span className="run" style={{ ...mediaColors(m.id), left: `${pos(m.startsOn)}%`, width: `${Math.max(1, pos(tlEnd) - pos(m.startsOn))}%` }} />
            <span className="now" style={{ left: `${pos(data.todayISO)}%` }} />
          </div>
          <div className="nxin-tlx"><span>{thShortDate(s0)}</span><span>วันนี้ {thShortDate(data.todayISO)}</span><span>{thShortDate(addDays(s0, span - 1))}</span></div>
        </div>
        <div className="nxin-sec">
          <div className="nxin-k">เล่นบน {pc.plays} จอ{boxed > 0 ? ` · ${boxed} จอใช้ไฟล์อีกแนว (${FIT_SHORT[m.crossFit]})` : ""}</div>
          {on.length > 0 && <div className="nxin-chips">{on.map((s) => <span key={s.id}>{s.name}</span>)}</div>}
          {pc.total > 0 && pc.plays === 0 ? (
            <div className="nxin-crit"><b>สื่อนี้จะไม่ขึ้นจอไหนเลย</b>จอปลายทางทั้ง {skipped.length} จอเป็น{otherLabel} แต่สื่อนี้ไม่มีไฟล์{otherLabel} — กด &quot;แก้ไข&quot; เพื่อเพิ่มไฟล์ หรือเลือกให้เล่นบนจอ{otherLabel} (ขอบดำ/หมุน/เต็มจอ)</div>
          ) : skipped.length > 0 ? (
            <div className="nxin-warn">ข้าม {skipped.map((s) => s.name).join(", ")} — ไม่มีไฟล์{otherLabel}</div>
          ) : null}
          {pc.total === 0 && <div className="nxin-warn">ไม่มีจอในปลายทาง</div>}
        </div>
        {!ended && order.length > 0 && (
          <div className="nxin-sec">
            <div className="nxin-k">ลำดับการเล่น (ใช้ทุกจอ){can.update ? " · ลาก ⋮⋮ หรือโฟกัสแล้วกดลูกศรขึ้น/ลง" : ""}</div>
            <PlayOrder order={order} selId={m.id} can={can} onLocal={onOrderLocal} onCommit={onOrderCommit} onPick={onPick} />
          </div>
        )}
        <div className="nxin-ft">
          {can.remove && <button type="button" className="nxin-del" disabled={busy} onClick={remove}>ลบสื่อ</button>}
          <span className="sp" />
          {can.update && !ended && <button type="button" className="nx-chip" disabled={busy} onClick={stop}>หยุดออกอากาศ</button>}
          {can.update && <button type="button" className="nxin-edit" disabled={busy} onClick={() => onEdit(m)}>แก้ไข</button>}
        </div>
      </>
    );
  }

  return (
    <>
      {createPortal(
        <div className={`nasx nxin-root ${nxFontVars}`}>
          <aside className={`nxin${m ? " open" : ""}`} aria-labelledby={m ? "nxin-h" : undefined} aria-hidden={!m} inert={!m}>{body}</aside>
        </div>,
        document.body,
      )}
      {confirmDialog}
      <SignagePreview open={pv !== null} initial={pv?.ori ?? "land"} files={pv?.files ?? {}} title={pv?.title ?? ""} imageSec={pv?.imageSec ?? null} onClose={() => setPv(null)} />
    </>
  );
}

/** ลำดับการเล่นในแผง — ลาก ⋮⋮ (pointer) หรือโฟกัสแล้วกดลูกศรขึ้น/ลง · กดชื่อ = เปิดสื่อนั้น */
function PlayOrder({ order, selId, can, onLocal, onCommit, onPick }: {
  order: SignageMediaRow[]; selId: number; can: SignageCan;
  onLocal: (ids: number[]) => void; onCommit: (next: number[], prev: number[]) => void; onPick: (id: number) => void;
}) {
  const ids = order.map((m) => m.id);
  const listRef = useRef<HTMLOListElement>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  // ref คู่ state: pointerup อาจมาก่อน React render ลำดับใหม่ (ลากเร็ว) → อ่านจาก state จะได้ลำดับเก่าแล้วไม่บันทึก
  const drag = useRef<{ id: number; start: number[]; live: number[] } | null>(null);
  const keyPrev = useRef<number[] | null>(null);
  const keyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const keyPending = useRef<number[] | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const commitRef = useRef(onCommit);
  useEffect(() => { commitRef.current = onCommit; });
  const flush = () => {
    if (keyTimer.current) clearTimeout(keyTimer.current);
    const next = keyPending.current, prev = keyPrev.current ?? next;
    keyTimer.current = null; keyPending.current = null; keyPrev.current = null;
    if (next && prev) commitRef.current(next, prev);
  };
  const flushRef = useRef(flush);
  useEffect(() => { flushRef.current = flush; });
  useEffect(() => () => { if (keyTimer.current) flushRef.current(); }, []);
  useEffect(() => {
    if (focusId === null) return;
    listRef.current?.querySelector<HTMLButtonElement>(`[data-oid="${focusId}"] .grip`)?.focus();
    setFocusId(null);
  }, [ids.join(), focusId]); // eslint-disable-line react-hooks/exhaustive-deps

  function down(e: React.PointerEvent<HTMLButtonElement>, id: number) {
    if (!can.update || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, start: ids, live: ids };
    setDragId(id);
  }
  function move(e: React.PointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d || !listRef.current) return;
    const els = [...listRef.current.querySelectorAll<HTMLElement>("[data-oid]")];
    let idx = els.length - 1;
    for (let i = 0; i < els.length; i++) { const r = els[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { idx = i; break; } }
    const from = d.live.indexOf(d.id);
    if (from < 0 || from === idx) return;
    const n = d.live.filter((x) => x !== d.id);
    n.splice(idx, 0, d.id);
    d.live = n;
    onLocal(n);
  }
  function up() {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragId(null);
    onCommit(d.live, d.start);
  }
  function key(e: React.KeyboardEvent<HTMLButtonElement>, id: number) {
    if (!can.update || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const from = ids.indexOf(id), to = e.key === "ArrowUp" ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= ids.length) return;
    const n = [...ids];
    [n[from], n[to]] = [n[to], n[from]];
    // กดรัว ๆ = ส่งครั้งเดียวหลังหยุดกด ~600ms (เทียบกับลำดับก่อนเริ่มกดชุดนั้น)
    if (keyPrev.current === null) keyPrev.current = ids;
    onLocal(n);
    setFocusId(id);
    if (keyTimer.current) clearTimeout(keyTimer.current);
    keyPending.current = n;
    keyTimer.current = setTimeout(flush, 600);
  }

  return (
    <ol className="nxin-ord" ref={listRef}>
      {order.map((x, i) => {
        const tv = thumbVar(x);
        return (
          <li key={x.id} data-oid={x.id} className={`nxin-o${x.id === selId ? " me" : ""}${dragId === x.id ? " drag" : ""}`}>
            <button
              type="button" className="grip" disabled={!can.update} title="ลากเพื่อเรียงลำดับการเล่น (หรือกดลูกศรขึ้น/ลง)"
              aria-label={`ย้ายลำดับการเล่นของ ${x.name} — ตอนนี้ลำดับที่ ${i + 1} กดลูกศรขึ้นหรือลง`}
              onPointerDown={(e) => down(e, x.id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={(e) => key(e, x.id)}
            >⋮⋮</button>
            <span className="n">{i + 1}</span>
            <span className={`t${tv ? " img" : ""}`} style={tv ?? mediaColors(x.id)} aria-hidden="true" />
            <button type="button" className="nm" onClick={() => onPick(x.id)}>{x.name}{x.schedule && <span className="ck"> ⏱</span>}</button>
          </li>
        );
      })}
    </ol>
  );
}
