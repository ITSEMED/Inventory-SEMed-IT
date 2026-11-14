"use client";

import { Select } from "@/components/ui/select";
import { TimePicker } from "@/components/ui/time-picker";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronRight, Copy, Pencil, Plus, Trash2, Undo2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { DatePicker } from "@/components/ui/date-picker";
import { useUrlTab } from "@/hooks/use-url-tab";
import { DataPage, Tag } from "@/components/settings/nx-data-parts";
import { NumStepper, OwnTag, ResetButton, SaveBar, Switch, clampInt } from "@/components/settings/nx-config-parts";
import "@/components/settings/nx-settings-servicedesk.css";
import { minutesPerDay, parseHhMm, type BusinessHoursConfig } from "@/lib/business-hours";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { validateStreamSlaInput } from "@/lib/stream-sla";
import { PROGRAMMER_COLUMN_BY_KEY } from "@/lib/programmer-workflow";
import { TICKET_DEFAULTS, type TicketConfig } from "@/lib/ticket-config";
import { addHoliday, copyHolidaysFromYear, removeHoliday, saveBusinessHours, updateHoliday } from "@/lib/actions/holidays";
import { createRequestStream, deleteRequestStream, updateRequestStream, type RequestStreamInput } from "@/lib/actions/request-streams";
import { saveTicketConfig } from "@/lib/actions/app-settings";
import type { BusinessHoursDto } from "@/lib/business-hours";
import { LeavesTab, type LeaveRow } from "./leaves-tab";

type Priority = "high" | "medium" | "low";
type Tri = Record<Priority, string>;
export type StreamRow = {
  id: number; code: string; name: string; prefix: string; accent: string;
  defaultAssigneeEmail: string | null; backupAssigneeEmail: string | null;
  slaResolveMinutes: Partial<Record<Priority, number>> | null;
  slaRespondMinutes: Partial<Record<Priority, number>> | null;
  slaDefaultMinutes: number | null;
  collectRating: boolean; active: boolean; isSystem: boolean;
  /** จำนวนคำร้องทั้งหมดของประเภทนี้ (ไม่นับที่ลบแล้ว) */
  requestCount: number;
  /** เส้นตายที่มีผลจริงหลังรวมค่าตั้งทับกับค่ากลาง — คิดฝั่ง server ด้วย mergeStreamSla() ชุดเดียวกับกระดานและ KPI */
  respond: Tri; resolve: Tri;
};
export type Hours = { workdays: number[]; start: string; end: string; breakStart: string; breakEnd: string };
export type HolidayRow = { id: number; date: string; name: string };
export type AssigneeOption = { email: string; fullName: string };
type CentralSla = { resolve: Record<Priority, number>; respond: Record<Priority, number> };

const TABS = ["sla", "streams", "holidays", "leaves", "general"] as const;
const PRIORITIES: [Priority, string][] = [["high", "ด่วนสูง"], ["medium", "ปกติ"], ["low", "ต่ำ"]];
const DAY_LABELS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
// คีย์ของ ACCENT ใน requests/shared.ts — ต้องตรงกันเป๊ะ ห้ามเพิ่มค่าที่ไม่มีจริง
const ACCENTS: { key: string; label: string; color: string }[] = [
  { key: "neutral", label: "เทา", color: "var(--nx-muted)" },
  { key: "amber", label: "เหลือง", color: "var(--nx-warn)" },
  { key: "violet", label: "ม่วง", color: "#a78bfa" },
  { key: "sky", label: "ฟ้า", color: "var(--nx-info)" },
  { key: "emerald", label: "เขียว", color: "var(--nx-ok)" },
  { key: "rose", label: "แดง", color: "var(--nx-crit)" },
];
const accentColor = (key: string) => (ACCENTS.find((a) => a.key === key) ?? ACCENTS[0]).color;
const dot = (key: string) => <span className="nxsdc-dot" style={{ ["--c" as string]: accentColor(key) }} />;
const thDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${TH_MONTHS[m - 1]} ${y + 543}`; };
/** วันในสัปดาห์ของวันที่ล้วน (ไม่ขึ้นกับเขตเวลาของเครื่อง) */
const dowOf = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * ตั้งค่า Service Desk (แบบ A "นาฬิกาของงาน", ธีม nx) — 4 แท็บเดิมครบ แท็บอยู่ใน URL (?tab=) และ ?edit=<id> เปิดฟอร์มของประเภทคำร้องนั้น
 * ทุกแท็บอยู่ใน DOM ตลอด ซ่อนด้วย hidden — ค่าที่พิมพ์ค้างไม่หายตอนสลับแท็บ · แต่ละแท็บบันทึกแยกกันด้วย server action เดิมของแต่ละส่วน
 * ค่าในหน้านี้กระทบเส้นตาย SLA ของคำร้องทุกใบและ KPI ทุกข้อ — ตัวเลขเส้นตายที่แสดงมาจาก server (mergeStreamSla) ไม่คิดเองในหน้า
 */
export function ServiceDeskView({ streams, central, assignees, hours, holidays, config, thisYear, todayIso, savedPerDay, initialEditId, leaves, openByStream, lockedMonths, businessHoursDto }: {
  streams: StreamRow[]; central: CentralSla; assignees: AssigneeOption[];
  hours: Hours; holidays: HolidayRow[]; config: TicketConfig;
  thisYear: number; todayIso: string;
  /** นาทีทำการต่อวันตามเวลาทำการที่บันทึกไว้ — ตัวหารของ "วันทำการ" ในทุกตัวเลขที่แสดง */
  savedPerDay: number;
  initialEditId: number | null;
  /** วันลาของผู้ให้บริการ (แท็บ "วันลา") */
  leaves: LeaveRow[];
  openByStream: Record<string, number>;
  /** "YYYY-MM" ที่ส่งรายงาน KPI และล็อกแล้ว */
  lockedMonths: string[];
  /** เวลาทำการ+วันหยุด+วันลา ที่ server ใช้ — ฟอร์มวันลาคิดตัวอย่างผลด้วยชุดเดียวกัน */
  businessHoursDto: BusinessHoursDto;
}) {
  const [tab, setTab] = useUrlTab(TABS, "sla");
  const [editId, setEditId] = useState<number | null>(initialEditId && streams.some((s) => s.id === initialEditId) ? initialEditId : null);
  const labels: [typeof TABS[number], string][] = [
    ["sla", "SLA & เวลาทำการ"], ["streams", `ประเภทคำร้อง · ${streams.length}`], ["holidays", `วันหยุด · ${holidays.length}`], ["leaves", `วันลา · ${leaves.length}`], ["general", "ทั่วไป"],
  ];
  const pane = (k: typeof TABS[number]) => ({ hidden: tab !== k, style: { display: tab === k ? "contents" : undefined } as React.CSSProperties });

  return (
    <DataPage className="nxcfg nxsdc" title="ตั้งค่า Service Desk" sub="นาฬิกาของคำร้องเดินตอนไหน และแต่ละประเภทต้องเสร็จเร็วแค่ไหน · ทุกค่ากระทบเส้นตายของคำร้องและตัวชี้วัด KPI">
      <div className="nx-seg" role="group" aria-label="หมวดตั้งค่า Service Desk">
        {labels.map(([k, label]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <div {...pane("sla")}>
        <HoursTab hours={hours} streams={streams} savedPerDay={savedPerDay} onEditStream={(id) => { setEditId(id); setTab("streams"); }} />
      </div>
      <div {...pane("streams")}>
        <StreamsTab streams={streams} central={central} assignees={assignees} perDay={savedPerDay} editId={editId} setEditId={setEditId} />
      </div>
      <div {...pane("holidays")}>
        <HolidaysTab holidays={holidays} workdays={hours.workdays} thisYear={thisYear} todayIso={todayIso} />
      </div>
      <div {...pane("leaves")}>
        <LeavesTab leaves={leaves} streams={streams.map((s) => ({ id: s.id, code: s.code, name: s.name, active: s.active }))} openByStream={openByStream} lockedMonths={lockedMonths} businessHoursDto={businessHoursDto} todayIso={todayIso} />
      </div>
      <div {...pane("general")}>
        <GeneralTab config={config} />
      </div>
    </DataPage>
  );
}

// ───────────────────────── SLA & เวลาทำการ ─────────────────────────

function hoursError(h: Hours, hasBreak: boolean): string {
  const s = parseHhMm(h.start), e = parseHhMm(h.end);
  if (s == null || e == null) return "กรอกเวลาเปิดและปิดทำการ";
  if (e <= s) return "เวลาปิดต้องหลังเวลาเปิด";
  if (h.workdays.length === 0) return "ต้องเลือกวันทำงานอย่างน้อย 1 วัน";
  if (hasBreak) {
    const a = parseHhMm(h.breakStart), b = parseHhMm(h.breakEnd);
    if (a == null || b == null) return "กรอกเวลาเริ่มพักและเลิกพัก";
    if (b <= a) return "เวลาเลิกพักต้องหลังเวลาเริ่มพัก";
    if (a < s || b > e) return "ช่วงพักต้องอยู่ในเวลาทำการ";
  }
  return "";
}

function HoursTab({ hours, streams, savedPerDay, onEditStream }: { hours: Hours; streams: StreamRow[]; savedPerDay: number; onEditStream: (id: number) => void }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [saved, setSaved] = useState(hours);
  const [draft, setDraft] = useState(hours);
  // สวิตช์หักช่วงพัก: ปิดแล้วยังจำเวลาที่พิมพ์ไว้ (ส่งเป็นค่าว่างตอนบันทึก)
  const [hasBreak, setHasBreak] = useState(hours.breakStart !== "" && hours.breakEnd !== "");
  const [savedHasBreak, setSavedHasBreak] = useState(hasBreak);
  const [breakTimes, setBreakTimes] = useState({ from: hours.breakStart || "12:00", to: hours.breakEnd || "13:00" });
  const [serverError, setServerError] = useState("");

  const eff: Hours = { ...draft, breakStart: hasBreak ? breakTimes.from : "", breakEnd: hasBreak ? breakTimes.to : "" };
  const error = hoursError(eff, hasBreak) || serverError;
  const s = parseHhMm(eff.start) ?? 0, e = parseHhMm(eff.end) ?? 0;
  const bs = hasBreak ? parseHhMm(breakTimes.from) : null, be = hasBreak ? parseHhMm(breakTimes.to) : null;
  const perDay = e > s ? minutesPerDay({ workdays: eff.workdays, startMinute: s, endMinute: e, breakStartMinute: bs, breakEndMinute: be, holidays: new Set<string>() } satisfies BusinessHoursConfig) : 0;
  const dirtyCount = (["workdays", "start", "end", "breakStart", "breakEnd"] as const).filter((k) => JSON.stringify(eff[k]) !== JSON.stringify(saved[k])).length;
  const pct = (m: number) => `${(m / 1440) * 100}%`;

  const set = (patch: Partial<Hours>) => { setServerError(""); setDraft((d) => ({ ...d, ...patch })); };
  const toggleDay = (i: number) => set({ workdays: draft.workdays.includes(i) ? draft.workdays.filter((x) => x !== i) : [...draft.workdays, i].sort() });
  function save() {
    start(async () => {
      const res = await saveBusinessHours({ workdays: eff.workdays, start: eff.start, end: eff.end, breakStart: eff.breakStart, breakEnd: eff.breakEnd });
      if (!res.success) { setServerError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      setSaved(eff); setDraft(eff); setSavedHasBreak(hasBreak);
      toast.success("บันทึกเวลาทำการแล้ว มีผลกับแถบ SLA และ KPI ทันที");
      router.refresh();
    });
  }
  function undo() {
    setDraft(saved); setHasBreak(savedHasBreak); setServerError("");
    if (saved.breakStart && saved.breakEnd) setBreakTimes({ from: saved.breakStart, to: saved.breakEnd });
  }

  return (
    <>
      <div className="nxdm-sec">
        <h2><span>เวลาทำการ · นาฬิกาของ SLA และ KPI เดินเฉพาะช่วงนี้</span></h2>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxsdc-week" role="group" aria-label="วันทำงาน">
            {DAY_LABELS.map((label, i) => {
              const on = draft.workdays.includes(i);
              return (
                <button key={i} type="button" className="nxsdc-day" aria-pressed={on} aria-label={`${label} ${on ? "เป็นวันทำงาน" : "ไม่ใช่วันทำงาน"}`} onClick={() => toggleDay(i)}>
                  <b>{label}</b>
                  <div className="nxsdc-line">
                    {on && e > s && <i style={{ ["--a" as string]: pct(s), ["--w" as string]: pct(e - s) }} />}
                    {on && e > s && bs != null && be != null && be > bs && <i className="brk" style={{ ["--a" as string]: pct(Math.max(s, bs)), ["--w" as string]: pct(Math.max(0, Math.min(e, be) - Math.max(s, bs))) }} />}
                  </div>
                  <small>{on ? (e > s ? `${eff.start}–${eff.end}` : "เวลาไม่ถูกต้อง") : "หยุด"}</small>
                </button>
              );
            })}
          </div>
          <div className="nxsdc-hours">
            <label className="nxdm-fld">เปิดทำการ<TimePicker aria-label="เปิดทำการ" className="nxdm-in" value={draft.start} onChange={(nv: string) => set({ start: nv })} /></label>
            <label className="nxdm-fld">ปิดทำการ<TimePicker aria-label="ปิดทำการ" className="nxdm-in" value={draft.end} onChange={(nv: string) => set({ end: nv })} /></label>
            <button type="button" role="switch" className="nxcfg-sw" aria-checked={hasBreak} aria-label="หักช่วงพักออกจากนาฬิกา SLA และ KPI" onClick={() => { setHasBreak(!hasBreak); setServerError(""); }}>
              <i />{hasBreak ? "หักช่วงพัก" : "ไม่หักช่วงพัก"}
            </button>
            {hasBreak && (
              <>
                <label className="nxdm-fld">เริ่มพัก<TimePicker aria-label="เริ่มพัก" className="nxdm-in" value={breakTimes.from} onChange={(nv: string) => { setBreakTimes((b) => ({ ...b, from: nv })); setServerError(""); }} /></label>
                <label className="nxdm-fld">เลิกพัก<TimePicker aria-label="เลิกพัก" className="nxdm-in" value={breakTimes.to} onChange={(nv: string) => { setBreakTimes((b) => ({ ...b, to: nv })); setServerError(""); }} /></label>
              </>
            )}
          </div>
          {error ? <p className="nxdm-err" role="alert" style={{ paddingBottom: 14 }}>{error}</p> : (
            <p className="nxsdc-sumline">
              ทำการ <b>{eff.workdays.length} วันต่อสัปดาห์</b> วันละ <b>{perDay.toLocaleString("th-TH")} นาทีทำการ</b> ({fmtBusinessMinutes(perDay, Number.MAX_SAFE_INTEGER)}) · 1 วันทำการของ SLA = {perDay.toLocaleString("th-TH")} นาที
              {perDay !== savedPerDay && <span style={{ color: "var(--nx-warn)" }}> · เดิม {savedPerDay.toLocaleString("th-TH")} นาที เส้นตายของคำร้องที่ยังไม่ปิดจะขยับตามเมื่อบันทึก</span>}
            </p>
          )}
        </section>
      </div>

      <div className="nxdm-sec">
        <h2><span>เส้นตายที่มีผลจริงของแต่ละประเภทคำร้อง</span></h2>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxsdc-sla hd"><span>ประเภทคำร้อง</span><span>ตอบรับภายใน</span><span>แก้ไขเสร็จภายใน</span><span style={{ width: 86 }} /></div>
          {streams.map((st) => (
            <div key={st.id} className="nxsdc-sla">
              <b>{dot(st.accent)}{st.name}{!st.active && <Tag>ปิดอยู่</Tag>}</b>
              <span className="who">ตอบรับ</span>
              <div className="nxsdc-tri">{PRIORITIES.map(([p, label]) => <span key={p}>{st.respond[p]}<small>{label}</small></span>)}</div>
              <span className="who">แก้ไขเสร็จ</span>
              <div className="nxsdc-tri">{PRIORITIES.map(([p, label]) => <span key={p}>{st.resolve[p]}<small>{label}</small></span>)}</div>
              <button type="button" className="nxr-btn" onClick={() => onEditStream(st.id)} aria-label={`แก้ไข SLA ของ ${st.name}`}><Pencil aria-hidden="true" />แก้ไข</button>
            </div>
          ))}
        </section>
        <p className="nxdm-note">หน่วยเป็นเวลาทำการ (1 วันทำการ = {savedPerDay.toLocaleString("th-TH")} นาที ตามเวลาทำการที่บันทึกไว้) · ตัวเลขชุดเดียวกับที่กระดานใช้ติดธงเกินกำหนดและที่ KPI ใช้ตัดสิน · กด “แก้ไข” เพื่อตั้ง SLA ของประเภทนั้น</p>
      </div>

      <SaveBar dirtyCount={error && !serverError ? 0 : dirtyCount} saving={saving} onSave={save} onUndo={undo} saveLabel="บันทึกเวลาทำการ" />
    </>
  );
}

// ───────────────────────── ประเภทคำร้อง ─────────────────────────

const emptyForm = (): RequestStreamInput => ({
  code: "", name: "", prefix: "", accent: "neutral", defaultAssigneeEmail: "", backupAssigneeEmail: "",
  slaResolveMinutes: {}, slaRespondMinutes: {}, slaDefaultMinutes: null, collectRating: true, active: true,
});
const formOf = (s: StreamRow): RequestStreamInput => ({
  code: s.code, name: s.name, prefix: s.prefix, accent: s.accent,
  defaultAssigneeEmail: s.defaultAssigneeEmail ?? "", backupAssigneeEmail: s.backupAssigneeEmail ?? "",
  slaResolveMinutes: s.slaResolveMinutes ?? {}, slaRespondMinutes: s.slaRespondMinutes ?? {}, slaDefaultMinutes: s.slaDefaultMinutes,
  collectRating: s.collectRating, active: s.active,
});

function StreamsTab({ streams, central, assignees, perDay, editId, setEditId }: {
  streams: StreamRow[]; central: CentralSla; assignees: AssigneeOption[]; perDay: number; editId: number | null; setEditId: (id: number | null) => void;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [creating, setCreating] = useState(false);
  const nameOf = useMemo(() => {
    const m = new Map(assignees.map((a) => [a.email.toLowerCase(), a.fullName]));
    return (email: string | null) => (email ? m.get(email.toLowerCase()) ?? `${email} (ไม่พบบัญชีที่เปิดใช้งาน)` : "");
  }, [assignees]);
  // มาจากปุ่ม "แก้ไข" ในตาราง SLA หรือ ?edit= → เลื่อนไปที่ใบของประเภทนั้น
  useEffect(() => {
    if (editId) document.getElementById(`stream-${editId}`)?.scrollIntoView({ block: "start" });
  }, [editId]);

  const noWho = streams.filter((s) => s.active && !s.defaultAssigneeEmail);

  async function remove(s: StreamRow) {
    // ปุ่มนี้คือลบ: แถวหายจากหน้านี้และเปิดกลับไม่ได้ — บอกให้ตรง และชี้ทางปิดชั่วคราว
    const ok = await confirm({
      title: `ลบประเภทคำร้อง “${s.name}”?`,
      description: `ประเภทนี้จะหายจากหน้านี้และจากฟอร์มสาธารณะ เปิดกลับจากหน้าจอไม่ได้ และรหัส ${s.code} ใช้ตั้งประเภทใหม่ไม่ได้อีก คำร้องเก่า ${s.requestCount.toLocaleString("th-TH")} ใบยังอยู่ครบ ถ้าต้องการแค่ปิดชั่วคราว ให้กดแก้ไขแล้วปิดสวิตช์เปิดใช้งาน`,
      confirmLabel: "ลบประเภทคำร้อง", tone: "destructive",
    });
    if (!ok) return;
    const res = await deleteRequestStream(s.id);
    if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success(`ลบประเภทคำร้อง “${s.name}” แล้ว`);
    router.refresh();
  }

  return (
    <>
      {noWho.length > 0 && (
        <div className="nxdm-box warn">
          <b>{noWho.length} ประเภทยังไม่มีผู้รับเรื่องเริ่มต้น</b>
          <span>{noWho.map((s) => s.name).join(" · ")} — คำร้องใหม่เข้ากองกลาง รอคนกดรับเอง</span>
        </div>
      )}
      <div className="nxdm-sec">
        <h2>
          <span>ประเภทคำร้อง · {streams.length} ประเภท เรียงตามลำดับในฟอร์ม</span>
          {!creating && <button type="button" className="nxr-btn" onClick={() => { setCreating(true); setEditId(null); }}><Plus aria-hidden="true" />เพิ่มประเภทคำร้อง</button>}
        </h2>
        {creating && (
          <section className="nx-card nx-still nxsdc-st">
            <div className="nxsdc-sth"><div><h3>ประเภทคำร้องใหม่</h3><p>ฟอร์มแจ้งปัญหาสาธารณะจะมีตัวเลือกนี้เพิ่ม และมีกระดานของตัวเอง</p></div></div>
            <StreamForm initial={emptyForm()} isNew central={central} assignees={assignees} perDay={perDay}
              onCancel={() => setCreating(false)}
              onSubmit={async (form) => { const r = await createRequestStream(form); if (r.ok) { toast.success(`สร้างประเภทคำร้อง “${form.name.trim()}” แล้ว`); setCreating(false); router.refresh(); } return r; }} />
          </section>
        )}
        {streams.map((s) => {
          const ed = editId === s.id;
          return (
            <section key={s.id} id={`stream-${s.id}`} className="nx-card nx-still nxsdc-st" style={{ scrollMarginTop: 16 }}>
              <div className="nxsdc-sth">
                <div>
                  <h3>{dot(s.accent)}{s.name}<code>{s.code} · {s.prefix}-…</code>{!s.active && <Tag>ปิดอยู่</Tag>}{s.isSystem && <Tag>ประเภทของระบบ ลบไม่ได้</Tag>}</h3>
                  <p>
                    {s.defaultAssigneeEmail
                      ? `คำร้องใหม่มอบหมายให้ ${nameOf(s.defaultAssigneeEmail)}${s.backupAssigneeEmail ? ` · สำรอง ${nameOf(s.backupAssigneeEmail)}` : ""}`
                      : <span style={{ color: "var(--nx-warn)" }}>คำร้องใหม่ยังไม่ถูกมอบหมายให้ใคร</span>}
                    {" · "}ตอบรับ {PRIORITIES.map(([p]) => s.respond[p]).join(" / ")} · แก้เสร็จ {PRIORITIES.map(([p]) => s.resolve[p]).join(" / ")} · คำร้องทั้งหมด {s.requestCount.toLocaleString("th-TH")} ใบ
                  </p>
                </div>
                <div className="nxdm-acts">
                  <button type="button" className="nxr-btn" aria-expanded={ed} onClick={() => { setEditId(ed ? null : s.id); setCreating(false); }}><Pencil aria-hidden="true" />{ed ? "พับ" : "แก้ไข"}</button>
                  {!s.isSystem && <button type="button" className="nxr-btn ico dng" onClick={() => remove(s)} aria-label={`ลบประเภทคำร้อง ${s.name}`}><Trash2 aria-hidden="true" /></button>}
                </div>
              </div>
              {ed && (
                <StreamForm key={s.id} initial={formOf(s)} central={central} assignees={assignees} perDay={perDay}
                  onCancel={() => setEditId(null)}
                  onSubmit={async (form) => { const r = await updateRequestStream(s.id, form); if (r.ok) { toast.success(`บันทึกประเภท “${form.name.trim()}” แล้ว`); setEditId(null); router.refresh(); } return r; }} />
              )}
            </section>
          );
        })}
      </div>
      <p className="nxdm-note">แต่ละประเภทมี SLA และตัวชี้วัด KPI ของตัวเอง คำร้องของประเภทหนึ่งไม่ถูกนับปนกับ KPI ของอีกประเภท · ปุ่มถังขยะคือลบถาวร ถ้าต้องการปิดชั่วคราวให้กดแก้ไขแล้วปิดสวิตช์เปิดใช้งาน</p>
      {dialog}
    </>
  );
}

function StreamForm({ initial, isNew, central, assignees, perDay, onCancel, onSubmit }: {
  initial: RequestStreamInput; isNew?: boolean; central: CentralSla; assignees: AssigneeOption[]; perDay: number;
  onCancel: () => void; onSubmit: (form: RequestStreamInput) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [form, setForm] = useState<RequestStreamInput>(initial);
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const set = (patch: Partial<RequestStreamInput>) => { setError(""); setForm((f) => ({ ...f, ...patch })); };
  // ค่าที่ตั้งไว้เดิมแต่ไม่อยู่ในรายชื่อแล้ว (บัญชีถูกปิด) — โชว์ให้เห็นว่าใช้ไม่ได้ ไม่ซ่อนเงียบ
  const gone = (v: string | null | undefined) => !!v && !assignees.some((a) => a.email.toLowerCase() === v.toLowerCase());

  function submit() {
    if (isNew && !form.code.trim()) { setError("กรอกรหัสของประเภทคำร้อง (ภาษาอังกฤษ)"); return; }
    if (!form.name.trim() || !form.prefix.trim()) { setError("กรอกชื่อที่แสดงและตัวนำหน้าเลขที่"); return; }
    // ข้อความเดียวกับที่ server ตอบ — ช่องว่างผ่าน, 0/ทศนิยม/เกินเพดานไม่ผ่าน
    const slaError = validateStreamSlaInput([{ label: "แก้ไขเสร็จ", values: form.slaResolveMinutes }, { label: "ตอบรับ", values: form.slaRespondMinutes }]);
    if (slaError) { setError(slaError); return; }
    start(async () => { const r = await onSubmit(form); if (!r.ok) setError(r.error ?? "บันทึกไม่สำเร็จ"); });
  }
  const assigneeSelect = (field: "defaultAssigneeEmail" | "backupAssigneeEmail", emptyLabel: string) => {
    const v = form[field] ?? "";
    return (
      <Select className="nxdm-in" value={v} onChange={(e) => set({ [field]: e.target.value })}>
        <option value="">{emptyLabel}</option>
        {gone(v) && <option value={v}>{v} (ไม่พบบัญชีที่เปิดใช้งาน)</option>}
        {assignees.map((a) => <option key={a.email} value={a.email}>{a.fullName}</option>)}
      </Select>
    );
  };
  const slaRow = (kind: "slaRespondMinutes" | "slaResolveMinutes", fallback: Record<Priority, number>, title: string) => (
    <div className="nxsdc-mx">
      <span>{title}</span>
      {PRIORITIES.map(([p, label]) => {
        const v = form[kind]?.[p];
        return (
          <label key={p}>
            <em>{label}</em>
            <input className="nxdm-in" type="number" min={1} inputMode="numeric" placeholder={String(fallback[p])} value={v ?? ""} aria-label={`SLA ${title} ${label} (นาที)`}
              onChange={(e) => set({ [kind]: { ...form[kind], [p]: e.target.value ? Number(e.target.value) : undefined } })} />
            <small>{v && v > 0 ? `= ${fmtBusinessMinutes(v, perDay)}` : `เว้นว่าง = ${fmtBusinessMinutes(fallback[p], perDay)}`}</small>
          </label>
        );
      })}
    </div>
  );

  return (
    <div className="nxsdc-stb">
      <div className="nxsdc-grid">
        <label className="nxdm-fld">รหัส{isNew ? " (ภาษาอังกฤษ แก้ไม่ได้หลังสร้าง)" : " (แก้ไม่ได้)"}
          <input className="nxdm-in" value={form.code} disabled={!isNew} placeholder="เช่น his" onChange={(e) => set({ code: e.target.value })} />
        </label>
        <label className="nxdm-fld">ชื่อที่แสดง<input className="nxdm-in" value={form.name} placeholder="เช่น ระบบ HIS" onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="nxdm-fld">ตัวนำหน้าเลขที่<input className="nxdm-in" value={form.prefix} placeholder="HIS" onChange={(e) => set({ prefix: e.target.value })} /></label>
      </div>
      <div className="nxdm-fld">
        <span>สีป้าย</span>
        <div className="nxsdc-acc" role="group" aria-label="สีป้าย">
          {ACCENTS.map((a) => <button key={a.key} type="button" aria-pressed={form.accent === a.key} onClick={() => set({ accent: a.key })}><span className="nxsdc-dot" style={{ ["--c" as string]: a.color }} />{a.label}</button>)}
        </div>
      </div>
      <div className="nxsdc-grid">
        <label className="nxdm-fld">ผู้รับเรื่องเริ่มต้น{assigneeSelect("defaultAssigneeEmail", "ไม่มอบหมายอัตโนมัติ")}</label>
        <label className="nxdm-fld">ผู้รับเรื่องสำรอง{assigneeSelect("backupAssigneeEmail", "ไม่มี")}</label>
        <p className="nxdm-note" style={{ alignSelf: "end", minHeight: 44, display: "flex", alignItems: "center" }}>ผู้รับเรื่องสำรองคือคนที่กดรับเรื่องแทนได้ตอนคนหลักลา</p>
      </div>
      {(gone(form.defaultAssigneeEmail) || gone(form.backupAssigneeEmail)) && (
        <p className="nxdm-err" role="alert">มีบัญชีที่ไม่อยู่ในรายชื่อผู้ใช้ที่เปิดใช้งาน คำร้องใหม่จึงยังไม่ถูกมอบหมายให้ใคร เลือกคนใหม่</p>
      )}
      <div className="nxdm-fld">
        <span>SLA เป็นนาทีทำการ · เว้นว่างแล้วใช้ค่าตั้งต้นของระบบ (ตัวเลขจางในช่อง)</span>
        <div className="nxsdc-mx hd"><span />{PRIORITIES.map(([p, label]) => <span key={p}>{label}</span>)}</div>
        {slaRow("slaRespondMinutes", central.respond, "ตอบรับภายใน")}
        {slaRow("slaResolveMinutes", central.resolve, "แก้ไขเสร็จภายใน")}
      </div>
      <div className="nxdm-acts" style={{ justifyContent: "flex-start" }}>
        <button type="button" role="switch" className="nxcfg-sw" aria-checked={form.collectRating ?? true} aria-label="เก็บคะแนนความพึงพอใจจากผู้แจ้ง" onClick={() => set({ collectRating: !(form.collectRating ?? true) })}>
          <i />{form.collectRating ?? true ? "เก็บคะแนนความพึงพอใจ" : "ไม่เก็บคะแนนความพึงพอใจ"}
        </button>
        {!isNew && (
          <button type="button" role="switch" className="nxcfg-sw" aria-checked={form.active ?? true} aria-label="เปิดใช้งาน ขึ้นในฟอร์มสาธารณะ" onClick={() => set({ active: !(form.active ?? true) })}>
            <i />{form.active ?? true ? "เปิดใช้งาน ขึ้นในฟอร์มสาธารณะ" : "ปิดอยู่ ไม่ขึ้นในฟอร์มสาธารณะ"}
          </button>
        )}
      </div>
      {error && <p className="nxdm-err" role="alert">{error}</p>}
      <div className="nxdm-acts">
        <button type="button" className="nxr-btn" disabled={busy} onClick={onCancel}>ยกเลิก</button>
        <button type="button" className="nxr-btn pri" disabled={busy} onClick={submit}><Check aria-hidden="true" />{busy ? "กำลังบันทึก…" : isNew ? "สร้างประเภทคำร้อง" : "บันทึกประเภทนี้"}</button>
      </div>
    </div>
  );
}

// ───────────────────────── วันหยุด ─────────────────────────

function HolidaysTab({ holidays, workdays, thisYear, todayIso }: { holidays: HolidayRow[]; workdays: number[]; thisYear: number; todayIso: string }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const [year, setYear] = useState(thisYear);
  const [newDate, setNewDate] = useState("");
  const [newName, setNewName] = useState("");
  const [addError, setAddError] = useState("");
  const [edit, setEdit] = useState<{ id: number; date: string; name: string; error: string } | null>(null);

  const countOf = (y: number) => holidays.filter((h) => h.date.startsWith(String(y))).length;
  // ย้อนหลัง 3 ปีเสมอ (ดูหรือกรอกย้อนได้แม้ยังไม่มีข้อมูล) + ปีถัดไป + ปีอื่นที่มีข้อมูลอยู่แล้ว
  const years = [...new Set([thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3, ...holidays.map((h) => Number(h.date.slice(0, 4)))])].sort((a, b) => a - b);
  const list = holidays.filter((h) => h.date.startsWith(String(year)));
  const next = holidays.find((h) => h.date >= todayIso);
  const noEffect = list.filter((h) => !workdays.includes(dowOf(h.date)));
  // ปีที่ดูอยู่ยังว่าง → คัดลอกจากปีล่าสุดก่อนหน้าที่มีข้อมูล
  const sourceYear = [...years].reverse().find((y) => y < year && countOf(y) > 0);
  const nextYear = thisYear + 1;

  const copy = (fromYear: number, toYear: number) => start(async () => {
    const res = await copyHolidaysFromYear({ fromYear, toYear });
    if (!res.success) { toast.error(res.error ?? "คัดลอกไม่สำเร็จ"); return; }
    toast.success(`คัดลอก ${res.copied ?? 0} วันจากปี ${fromYear + 543} มาเป็นปี ${toYear + 543} แล้ว ตรวจและแก้วันที่ที่เลื่อน`);
    setYear(toYear);
    router.refresh();
  });
  function add() {
    if (!newDate) { setAddError("เลือกวันที่ของวันหยุด"); return; }
    if (!newName.trim()) { setAddError("กรอกชื่อวันหยุด"); return; }
    const clash = holidays.find((h) => h.date === newDate);
    if (clash) { setAddError(`วันที่ ${thDate(newDate)} มีวันหยุด “${clash.name}” อยู่แล้ว แก้ชื่อได้จากปุ่มดินสอของแถวนั้น`); return; }
    setAddError("");
    start(async () => {
      const res = await addHoliday({ date: newDate, name: newName });
      if (!res.success) { setAddError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`เพิ่มวันหยุด ${thDate(newDate)} แล้ว`);
      setYear(Number(newDate.slice(0, 4))); setNewDate(""); setNewName("");
      router.refresh();
    });
  }
  function saveEdit() {
    if (!edit) return;
    if (!edit.date) { setEdit({ ...edit, error: "เลือกวันที่ของวันหยุด" }); return; }
    if (!edit.name.trim()) { setEdit({ ...edit, error: "กรอกชื่อวันหยุด" }); return; }
    start(async () => {
      const res = await updateHoliday(edit.id, { date: edit.date, name: edit.name });
      if (!res.success) { setEdit({ ...edit, error: res.error ?? "บันทึกไม่สำเร็จ" }); return; }
      toast.success(`บันทึกวันหยุด ${thDate(edit.date)} แล้ว`);
      setYear(Number(edit.date.slice(0, 4))); setEdit(null);
      router.refresh();
    });
  }
  async function remove(h: HolidayRow) {
    const ok = await confirm({ title: "ลบวันหยุดนี้?", description: `${thDate(h.date)} — ${h.name} · การลบมีผลกับเส้นตาย SLA ของคำร้องที่คาบเกี่ยววันนี้ด้วย`, confirmLabel: "ลบ", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const res = await removeHoliday(h.id);
      if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบวันหยุด ${thDate(h.date)} แล้ว`);
      router.refresh();
    });
  }

  return (
    <>
      <div className="nxdm-tiles" style={{ ["--n" as string]: 3 }}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>วันหยุดปี {year + 543}</h3>
          <strong>{list.length}<span>วัน</span></strong>
          <small>{list.length === 0 ? "ยังไม่ได้กรอก ระบบข้ามเฉพาะวันหยุดประจำสัปดาห์" : noEffect.length ? `${noEffect.length} วันตรงกับวันหยุดประจำสัปดาห์ จึงไม่มีผลกับเส้นตาย` : "ทุกวันตรงกับวันทำงาน มีผลกับเส้นตายครบ"}</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>วันหยุดถัดไป</h3>
          {next
            ? <><strong className="md">{thDate(next.date)}</strong><small>{next.name} · {dayDiff(next.date, todayIso) === 0 ? "วันนี้" : `อีก ${dayDiff(next.date, todayIso)} วัน`}</small></>
            : <><strong className="md">ไม่มี</strong><small>ยังไม่ได้กรอกวันหยุดหลังจากวันนี้</small></>}
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ปีถัดไป ({nextYear + 543})</h3>
          {countOf(nextYear) > 0
            ? <><strong className="md">กรอกแล้ว</strong><small>{countOf(nextYear)} วัน</small></>
            : <>
                <strong className="md">ยังไม่ได้กรอก</strong>
                <small>{countOf(thisYear) > 0 ? "คัดลอกจากปีนี้แล้วแก้วันที่ที่เลื่อนได้" : "กรอกวันหยุดของปีนี้ก่อน แล้วจึงคัดลอกไปปีถัดไปได้"}</small>
                {countOf(thisYear) > 0 && <button type="button" className="nxr-btn" disabled={pending} onClick={() => copy(thisYear, nextYear)}><Copy aria-hidden="true" />คัดลอกจากปี {thisYear + 543}</button>}
              </>}
        </section>
      </div>

      <div className="nxdm-sec">
        <h2>
          <span>วันหยุดองค์กร</span>
          <span className="nx-seg" role="group" aria-label="ปี">
            {years.map((y) => <button key={y} type="button" aria-pressed={y === year} onClick={() => { setYear(y); setEdit(null); }}>{y + 543}</button>)}
          </span>
        </h2>
        <section className="nx-card nx-still nxdm-card">
          <div className="nxsdc-year" aria-label="จำนวนวันหยุดรายเดือน">
            {TH_MONTHS.map((m, i) => {
              const n = list.filter((h) => Number(h.date.slice(5, 7)) === i + 1).length;
              const now = todayIso.startsWith(`${year}-${String(i + 1).padStart(2, "0")}`);
              return <div key={m} className={`nxsdc-mon${now ? " now" : ""}`}><span>{m}</span><b className={n ? undefined : "z"}>{n}</b></div>;
            })}
          </div>
          {list.length === 0 ? (
            <div className="nxdm-empty">
              <b>ยังไม่ได้ตั้งวันหยุดของปี {year + 543}</b>ระบบข้ามเฉพาะวันหยุดประจำสัปดาห์ไปก่อน จนกว่าจะกรอกวันหยุดของปีนี้
              {sourceYear != null && <div style={{ paddingTop: 12 }}><button type="button" className="nxr-btn" disabled={pending} onClick={() => copy(sourceYear, year)}><Copy aria-hidden="true" />คัดลอกจากปี {sourceYear + 543}</button></div>}
            </div>
          ) : list.map((h) => {
            if (edit?.id === h.id) {
              return (
                <div key={h.id} className="nxsdc-hol ed">
                  <DatePicker className="nxdm-in" clearable={false} value={edit.date} aria-label={`วันที่ของ ${h.name}`} onChange={(v) => setEdit({ ...edit, date: v, error: "" })} />
                  <input className="nxdm-in" value={edit.name} maxLength={120} aria-label={`ชื่อวันหยุดของวันที่ ${thDate(h.date)}`} onChange={(e) => setEdit({ ...edit, name: e.target.value, error: "" })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveEdit(); } }} />
                  <div className="nxdm-acts">
                    <button type="button" className="nxr-btn" disabled={pending} onClick={() => setEdit(null)}><X aria-hidden="true" />ยกเลิก</button>
                    <button type="button" className="nxr-btn" disabled={pending} onClick={saveEdit}><Check aria-hidden="true" />บันทึก</button>
                  </div>
                  {edit.error && <p className="nxdm-err" role="alert">{edit.error}</p>}
                </div>
              );
            }
            const off = !workdays.includes(dowOf(h.date)), past = h.date < todayIso;
            return (
              <div key={h.id} className={`nxsdc-hol${past ? " past" : ""}`}>
                <time dateTime={h.date}>{thDate(h.date)}<small>วัน{DAY_LABELS[dowOf(h.date)]}</small></time>
                <b>{h.name}{off && <Tag tone="warn">ตรงกับวันหยุดประจำสัปดาห์ ไม่มีผล</Tag>}{past && <Tag>ผ่านไปแล้ว</Tag>}</b>
                <div className="nxdm-acts">
                  <button type="button" className="nxr-btn ico" disabled={pending} onClick={() => setEdit({ id: h.id, date: h.date, name: h.name, error: "" })} aria-label={`แก้วันหยุด ${h.name} (${thDate(h.date)})`}><Pencil aria-hidden="true" /></button>
                  <button type="button" className="nxr-btn ico dng" disabled={pending} onClick={() => remove(h)} aria-label={`ลบวันหยุด ${h.name} (${thDate(h.date)})`}><Trash2 aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
          <div className="nxsdc-add" style={{ borderTop: "1px solid var(--nx-line)" }}>
            <div className="nxdm-fld"><span aria-hidden="true">วันที่</span><DatePicker className="nxdm-in" aria-label="วันที่ของวันหยุดใหม่" title="วันที่" value={newDate} onChange={(v) => { setNewDate(v); setAddError(""); }} /></div>
            <label className="nxdm-fld">
              ชื่อวันหยุด
              <input className="nxdm-in" value={newName} maxLength={120} placeholder="เช่น วันสงกรานต์ (ชดเชย)" onChange={(e) => { setNewName(e.target.value); setAddError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
              {addError && <span className="nxdm-err" role="alert">{addError}</span>}
            </label>
            <button type="button" className="nxr-btn" style={{ alignSelf: addError ? "center" : "end" }} disabled={pending} onClick={add}><Plus aria-hidden="true" />เพิ่มวันหยุด</button>
          </div>
        </section>
        <p className="nxdm-note">องค์กรเลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป ระบบจึงไม่เดาให้ · เพิ่ม แก้ และลบมีผลทันทีกับเส้นตาย SLA ของคำร้องที่คาบเกี่ยววันนั้นและ KPI ทุกข้อ</p>
      </div>
      {dialog}
    </>
  );
}

// ───────────────────────── ทั่วไป ─────────────────────────

type PrioKey = "high" | "medium" | "low";
type StatusKey = "new" | "reviewing" | "waiting_parts" | "converted" | "closed" | "testing";
const PRIO_ORDER: PrioKey[] = ["high", "medium", "low"];
const STATUS_ORDER: StatusKey[] = ["new", "reviewing", "waiting_parts", "converted", "testing", "closed"];
const PRIO_HINT: Record<PrioKey, string> = { high: "ด่วนสูง", medium: "ปานกลาง (ค่ากลาง)", low: "ไม่เร่ง" };
// "testing" ไม่มีค่าเริ่มต้นใน TICKET_DEFAULTS (ไม่ตั้ง = กระดาน HIS/CRM ใช้ป้ายของตัวเอง) — ช่องนี้แสดงป้ายนั้นเป็นค่าเริ่มต้น
const STATUS_DEFAULT: Record<StatusKey, string> = { ...TICKET_DEFAULTS.statusLabels, testing: PROGRAMMER_COLUMN_BY_KEY.testing.label };
const STATUS_HINT: Record<StatusKey, string> = { ...STATUS_DEFAULT, testing: `${STATUS_DEFAULT.testing} (กระดาน HIS และ CRM)` };
type General = { maxFiles: string; retentionDays: string; discord: boolean; prio: Record<PrioKey, string>; status: Record<StatusKey, string> };
const generalOf = (c: TicketConfig): General => ({
  maxFiles: String(c.maxFiles), retentionDays: String(c.retentionDays), discord: c.discordEnabled,
  prio: { ...c.priorityLabels }, status: { ...c.statusLabels, testing: c.statusLabels.testing ?? STATUS_DEFAULT.testing },
});
const GENERAL_DEFAULT: General = generalOf({ ...TICKET_DEFAULTS, statusLabels: { ...TICKET_DEFAULTS.statusLabels } });
const flatGeneral = (g: General): [string, string][] => [
  ["maxFiles", String(clampInt(g.maxFiles, 1, 10))], ["retentionDays", String(clampInt(g.retentionDays, 7, 3650))], ["discord", g.discord ? "1" : "0"],
  ...PRIO_ORDER.map((k): [string, string] => [`prio.${k}`, g.prio[k].trim() || GENERAL_DEFAULT.prio[k]]),
  ...STATUS_ORDER.map((k): [string, string] => [`status.${k}`, g.status[k].trim() || GENERAL_DEFAULT.status[k]]),
];

function GeneralTab({ config }: { config: TicketConfig }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const [saved, setSaved] = useState(() => generalOf(config));
  const [g, setG] = useState(saved);
  const a = flatGeneral(g), b = flatGeneral(saved);
  const dirtyCount = a.filter((x, i) => x[1] !== b[i][1]).length;
  const isDefault = flatGeneral(g).every((x, i) => x[1] === flatGeneral(GENERAL_DEFAULT)[i][1]);

  function save() {
    // ป้ายที่เท่าค่าเริ่มต้นส่งเป็นค่าว่าง = ไม่เก็บค่าตั้งทับ (ระบบใช้ค่าเริ่มต้นเอง)
    const lab = (v: string, def: string) => (v.trim() === def ? "" : v.trim());
    const values: Record<string, string> = {
      ticket_max_files: String(clampInt(g.maxFiles, 1, 10)),
      ticket_retention_days: String(clampInt(g.retentionDays, 7, 3650)),
      ticket_discord_enabled: g.discord ? "1" : "0",
      ...Object.fromEntries(PRIO_ORDER.map((k) => [`ticket_prio_label_${k}`, lab(g.prio[k], GENERAL_DEFAULT.prio[k])])),
      ...Object.fromEntries(STATUS_ORDER.map((k) => [`ticket_status_label_${k}`, lab(g.status[k], GENERAL_DEFAULT.status[k])])),
    };
    start(async () => {
      const r = await saveTicketConfig(values);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      const next: General = {
        ...g, maxFiles: values.ticket_max_files, retentionDays: values.ticket_retention_days,
        prio: Object.fromEntries(PRIO_ORDER.map((k) => [k, g.prio[k].trim() || GENERAL_DEFAULT.prio[k]])) as General["prio"],
        status: Object.fromEntries(STATUS_ORDER.map((k) => [k, g.status[k].trim() || GENERAL_DEFAULT.status[k]])) as General["status"],
      };
      setG(next); setSaved(next);
      toast.success("บันทึกการตั้งค่าแล้ว");
      router.refresh();
    });
  }
  const label = (group: "prio" | "status", key: string, hint: string) => {
    const v = (g[group] as Record<string, string>)[key], def = (GENERAL_DEFAULT[group] as Record<string, string>)[key];
    return (
      <label key={key}>
        <span>{hint}<OwnTag show={v.trim() !== "" && v.trim() !== def} /></span>
        <input className="nxdm-in" maxLength={40} value={v} placeholder={def} onChange={(e) => setG((p) => ({ ...p, [group]: { ...p[group], [key]: e.target.value } }))} />
      </label>
    );
  };
  const filesOwn = clampInt(g.maxFiles, 1, 10) !== TICKET_DEFAULTS.maxFiles, keepOwn = clampInt(g.retentionDays, 7, 3650) !== TICKET_DEFAULTS.retentionDays;

  return (
    <>
      <div className="nxdm-sec">
        <h2><span>คำร้องและกระดาน</span></h2>
        <section className="nx-card nx-still nxcfg-card">
          <div className="nxcfg-row">
            <div className="nxcfg-lab"><b>ไฟล์แนบสูงสุดต่อคำร้อง<OwnTag show={filesOwn} /></b><small>จำนวนรูปที่ผู้แจ้งแนบได้ต่อ 1 คำร้อง · 1–10 ไฟล์ · ค่าเริ่มต้น {TICKET_DEFAULTS.maxFiles}</small></div>
            <div className="nxcfg-ctl">
              <NumStepper value={g.maxFiles} onChange={(v) => setG((p) => ({ ...p, maxFiles: v }))} min={1} max={10} label="จำนวนไฟล์สูงสุด" />
              <span className="nxcfg-unit">ไฟล์</span>
              <ResetButton show={filesOwn} onClick={() => setG((p) => ({ ...p, maxFiles: String(TICKET_DEFAULTS.maxFiles) }))} label="จำนวนไฟล์สูงสุด" />
            </div>
          </div>
          <div className="nxcfg-row">
            <div className="nxcfg-lab"><b>แสดงงานที่ปิดแล้วย้อนหลัง<OwnTag show={keepOwn} /></b><small>งานที่ปิดหรือแปลงเป็นใบซ่อมแล้วอยู่บนกระดานกี่วัน ข้อมูลไม่ถูกลบ แค่ไม่ดึงมาแสดง · 7–3,650 วัน · ค่าเริ่มต้น {TICKET_DEFAULTS.retentionDays}</small></div>
            <div className="nxcfg-ctl">
              <NumStepper value={g.retentionDays} onChange={(v) => setG((p) => ({ ...p, retentionDays: v }))} min={7} max={3650} step={10} inputWidth={84} label="จำนวนวันที่แสดงงานที่ปิดแล้ว" />
              <span className="nxcfg-unit">วัน</span>
              <ResetButton show={keepOwn} onClick={() => setG((p) => ({ ...p, retentionDays: String(TICKET_DEFAULTS.retentionDays) }))} label="จำนวนวันที่แสดงงานที่ปิดแล้ว" />
            </div>
          </div>
          <div className="nxcfg-row">
            <div className="nxcfg-lab"><b>แจ้งเตือน Discord เมื่อมีคำร้องใหม่<OwnTag show={g.discord !== TICKET_DEFAULTS.discordEnabled} /></b><small>ส่งข้อความเข้าห้องของประเภทคำร้องนั้นทุกครั้งที่มีคำร้องเข้า · ห้องตั้งที่หน้าการแจ้งเตือนและเชื่อมต่อ · ค่าเริ่มต้น เปิด</small></div>
            <div className="nxcfg-ctl"><Switch checked={g.discord} onChange={(v) => setG((p) => ({ ...p, discord: v }))} label="แจ้งเตือน Discord เมื่อมีคำร้องใหม่" /><span className="nxcfg-rst-gap" /></div>
          </div>
        </section>
        {/* วงเงินอนุมัติค่าซ่อมย้ายไปหน้าของตัวเองในหมวดซ่อมบำรุงและ PM (2569-10-11) — ทิ้งทางไปไว้ให้คนที่เคยตั้งที่นี่ */}
        <div className="nxdm-tools">
          <p className="nxdm-note">วงเงินอนุมัติค่าซ่อมย้ายไปอยู่หมวดซ่อมบำรุงและ PM</p>
          <Link className="nxr-btn" href="/settings/repair-approval">วงเงินอนุมัติค่าซ่อม<ChevronRight aria-hidden="true" /></Link>
        </div>
      </div>
      <div className="nxdm-sec">
        <h2><span>ป้ายชื่อความเร่งด่วน</span></h2>
        <section className="nx-card nx-still nxdm-card"><div className="nxsdc-lab">{PRIO_ORDER.map((k) => label("prio", k, PRIO_HINT[k]))}</div></section>
      </div>
      <div className="nxdm-sec">
        <h2><span>ป้ายชื่อสถานะคำร้อง</span></h2>
        <section className="nx-card nx-still nxdm-card"><div className="nxsdc-lab">{STATUS_ORDER.map((k) => label("status", k, STATUS_HINT[k]))}</div></section>
        <p className="nxdm-note">ข้อความที่แสดงบนกระดาน ป้าย และตัวเลือก สีคงเดิมตามระบบ · เว้นว่างแล้วบันทึก ระบบใช้ข้อความเริ่มต้น (ตัวอักษรจางในช่อง)</p>
      </div>
      <div className="nxdm-acts">
        <button type="button" className="nxr-btn" disabled={saving || isDefault} onClick={() => { setG(GENERAL_DEFAULT); toast.info("คืนค่าเริ่มต้นแล้ว กดบันทึกเพื่อให้มีผล"); }}><Undo2 aria-hidden="true" />คืนค่าเริ่มต้นทั้งแท็บ</button>
      </div>
      <SaveBar dirtyCount={dirtyCount} saving={saving} onSave={save} onUndo={() => setG(saved)} saveLabel="บันทึกการตั้งค่าทั่วไป" />
    </>
  );
}
