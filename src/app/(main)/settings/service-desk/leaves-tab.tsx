"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { useConfirm } from "@/components/ui/use-confirm";
import { Tag } from "@/components/settings/nx-data-parts";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import {
  type BusinessHoursDto, type LeavePart, DESIGN_LEAVE_KEY,
  businessMinutesBetween, expandServiceLeaves, makeBusinessHours, minutesPerDay, nextBusinessStart, withStreamLeave,
} from "@/lib/business-hours";
import { addServiceLeave, removeServiceLeave, updateServiceLeave } from "@/lib/actions/service-leaves";
import {
  DESIGN_LEAVE_NAME, LEAVE_PART_LABELS, LEAVE_REASONS, LEAVE_REASON_LABELS, type LeaveReason,
  leaveDowText, leaveRangeText, validateLeaveInput,
} from "@/lib/service-leave";
import { TH_TIME_ZONE } from "@/lib/utils";

export type LeaveRow = {
  id: number; target: "stream" | "design"; streamId: number | null; streamName: string;
  /** "YYYY-MM-DD" ตามปฏิทินไทย */
  startDate: string; endDate: string;
  part: string; reason: string; note: string | null; announce: boolean;
  createdBy: string | null; createdAt: string; createdDay: string;
  /** คำร้องของช่องนี้ที่คาบเกี่ยววันลา (เส้นตายเลื่อน) */
  affected: number;
  /** อยู่ในเดือนที่ส่งรายงาน KPI แล้ว — แก้/ลบไม่ได้ */
  locked: boolean;
};
type StreamOpt = { id: number; code: string; name: string; active: boolean };
/** ช่องที่เลือกในฟอร์ม: String(streamId) หรือ "design" (งานกราฟิก) */
type Form = { id: number | null; channel: string; startDate: string; endDate: string; part: LeavePart; reason: LeaveReason; note: string; announce: boolean };

/** ISO instant → "ส. 14 พ.ย. 69 09:00" ตามเวลาไทย */
const FMT = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, weekday: "short", day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const FMT_STAMP = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });
/** เที่ยงคืนของวันที่ (ปฏิทินไทย) เป็น instant */
const thMidnight = (iso: string) => new Date(Date.parse(`${iso}T00:00:00+07:00`));
const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const fmtDays = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ""));

/**
 * แท็บ "วันลา" ของหน้าตั้งค่า Service Desk (แบบ A — docs/mockups/settings-service-leave.html, ผู้ใช้เลือก 2569-11-05)
 * วันที่ผู้ให้บริการของช่องไม่อยู่และไม่มีใครรับงานแทน → นาฬิกา SLA ของช่องนั้นหยุด เส้นตายเลื่อน ใบไม่ถูกตัดออกจาก KPI
 * ตัวเลขตัวอย่างในฟอร์ม (กี่วันทำการ / เริ่มนับเมื่อไร) คิดด้วย business-hours.ts ตัวเดียวกับ server
 */
export function LeavesTab({ leaves, streams, openByStream, lockedMonths, businessHoursDto, todayIso }: {
  leaves: LeaveRow[]; streams: StreamOpt[];
  /** งานที่ยังค้างต่อช่อง — key = String(streamId) หรือ "design" */
  openByStream: Record<string, number>;
  lockedMonths: string[]; businessHoursDto: BusinessHoursDto; todayIso: string;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, start] = useTransition();
  const choices = streams.filter((s) => s.active);
  const defaultChannel = String((choices.find((s) => s.code === "it_support") ?? choices[0])?.id ?? DESIGN_LEAVE_KEY);
  const blank = (): Form => ({ id: null, channel: defaultChannel, startDate: "", endDate: "", part: "full", reason: "vacation", note: "", announce: true });
  const [form, setForm] = useState<Form>(blank);
  const [error, setError] = useState("");
  const set = (patch: Partial<Form>) => { setForm((f) => ({ ...f, ...patch })); setError(""); };

  // เวลาทำการ "ไม่มีวันลา" — ใช้นับว่าช่วงที่ลามีกี่วันทำการจริง (ไม่นับวันหยุดประจำสัปดาห์/วันหยุดองค์กร)
  const plain = useMemo(() => makeBusinessHours({ ...businessHoursDto, leaveDays: [] }), [businessHoursDto]);
  const perDay = Math.max(1, minutesPerDay(plain));
  const workdaysIn = (startIso: string, endIso: string, part: string) => {
    const mins = businessMinutesBetween(thMidnight(startIso), thMidnight(nextDay(endIso)), plain);
    const days = mins / perDay;
    return startIso === endIso && (part === "am" || part === "pm") ? Math.min(days, 0.5) : days;
  };

  const channelName = (ch: string) => (ch === DESIGN_LEAVE_KEY ? DESIGN_LEAVE_NAME : streams.find((s) => String(s.id) === ch)?.name ?? "-");
  /** รหัสที่ business-hours ใช้ (stream.code หรือ "design") */
  const channelCode = (ch: string) => (ch === DESIGN_LEAVE_KEY ? DESIGN_LEAVE_KEY : streams.find((s) => String(s.id) === ch)?.code);
  const toInput = (f: Form) => ({
    target: (f.channel === DESIGN_LEAVE_KEY ? "design" : "stream") as "stream" | "design",
    streamId: f.channel === DESIGN_LEAVE_KEY ? null : Number(f.channel),
    startDate: f.startDate, endDate: f.endDate, part: f.startDate === f.endDate ? f.part : "full",
    reason: f.reason, note: f.note, announce: f.announce,
  });
  const single = !!form.startDate && form.startDate === form.endDate;

  // ตัวอย่างผลของรายการที่กำลังกรอก: กี่วันทำการ + คำร้องที่แจ้งวันแรกของการลาจะเริ่มนับเมื่อไร
  const preview = useMemo(() => {
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) return null;
    const code = channelCode(form.channel);
    if (!code) return null;
    const part: LeavePart = single ? form.part : "full";
    const cfg = makeBusinessHours({
      ...businessHoursDto,
      leaveDays: [
        ...businessHoursDto.leaveDays,
        ...expandServiceLeaves([{ streamCode: code, startDate: form.startDate, endDate: form.endDate, part }]),
      ],
    });
    const days = workdaysIn(form.startDate, form.endDate, part);
    // ลาครึ่งบ่าย = งานที่แจ้งช่วงบ่ายเริ่มนับวันถัดไป · อื่น ๆ ดูจากเช้าวันแรกของการลา
    const probe = part === "pm" ? new Date(thMidnight(form.startDate).getTime() + (plain.breakStartMinute ?? Math.round((plain.startMinute + plain.endMinute) / 2)) * 60_000) : thMidnight(form.startDate);
    const resume = nextBusinessStart(probe, withStreamLeave(cfg, code));
    return { days, resume: FMT.format(resume), part };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.startDate, form.endDate, form.part, form.channel, businessHoursDto, single]);

  const upcoming = [...leaves].filter((l) => l.endDate >= todayIso).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const thisYear = todayIso.slice(0, 4);
  const yearDays = leaves.filter((l) => l.startDate.startsWith(thisYear)).reduce((s, l) => s + workdaysIn(l.startDate, l.endDate, l.part), 0);
  const yearAffected = leaves.filter((l) => l.startDate.startsWith(thisYear)).reduce((s, l) => s + l.affected, 0);
  const daysUntil = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86_400_000);

  function submit() {
    const input = toInput(form);
    const err = validateLeaveInput(input);
    if (err) { setError(err); return; }
    const months = new Set([form.startDate.slice(0, 7), form.endDate.slice(0, 7)]);
    if (lockedMonths.some((m) => months.has(m))) { setError("เดือนนี้ส่งรายงาน KPI และล็อกไว้แล้ว เปลี่ยนวันลาของเดือนนี้ไม่ได้ (ให้ผู้ดูแล KPI ปลดล็อกก่อน)"); return; }
    start(async () => {
      const res = form.id ? await updateServiceLeave(form.id, input) : await addServiceLeave(input);
      if (!res.success) { setError(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(`${form.id ? "บันทึก" : "เพิ่ม"}วันลา ${leaveRangeText(form.startDate, form.endDate)} แล้ว`);
      setForm(blank());
      router.refresh();
    });
  }
  async function remove(l: LeaveRow) {
    const ok = await confirm({
      title: "ลบวันลานี้?",
      description: `${l.streamName} · ${leaveRangeText(l.startDate, l.endDate)} — เส้นตายของงาน ${l.affected} รายการที่คาบเกี่ยววันนี้จะกลับไปเป็นแบบไม่มีวันลา`,
      confirmLabel: "ลบ", tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const res = await removeServiceLeave(l.id);
      if (!res.success) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success(`ลบวันลา ${leaveRangeText(l.startDate, l.endDate)} แล้ว`);
      if (form.id === l.id) setForm(blank());
      router.refresh();
    });
  }
  const startEdit = (l: LeaveRow) => {
    setForm({
      id: l.id, channel: l.target === "design" ? DESIGN_LEAVE_KEY : String(l.streamId), startDate: l.startDate, endDate: l.endDate,
      part: (l.part === "am" || l.part === "pm" ? l.part : "full"),
      reason: (LEAVE_REASONS as readonly string[]).includes(l.reason) ? (l.reason as LeaveReason) : "other",
      note: l.note ?? "", announce: l.announce,
    });
    setError("");
  };

  return (
    <>
      <div className="nxdm-tiles" style={{ ["--n" as string]: 3 }}>
        <section className="nx-card nx-still nxdm-tile">
          <h3>ลาครั้งถัดไป</h3>
          {upcoming
            ? <><strong className="md">{leaveRangeText(upcoming.startDate, upcoming.endDate)}</strong><small>{upcoming.streamName} · {LEAVE_REASON_LABELS[upcoming.reason as LeaveReason] ?? upcoming.reason} · {upcoming.startDate <= todayIso ? "วันนี้" : `อีก ${daysUntil(upcoming.startDate)} วัน`}</small></>
            : <><strong className="md">ไม่มี</strong><small>ยังไม่ได้กรอกวันลาหลังจากวันนี้</small></>}
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>วันลาปี {Number(thisYear) + 543}</h3>
          <strong>{fmtDays(yearDays)}<span>วันทำการ</span></strong>
          <small>นับเฉพาะวันทำงาน (ไม่รวมวันหยุดประจำสัปดาห์และวันหยุดองค์กร)</small>
        </section>
        <section className="nx-card nx-still nxdm-tile">
          <h3>คำร้องที่เลื่อนเส้นตายเพราะลา</h3>
          <strong>{yearAffected}<span>ใบ</span></strong>
          <small>ปีนี้ · เห็นป้าย &quot;เลื่อนเพราะลา&quot; ในรายละเอียด KPI</small>
        </section>
      </div>

      <div className="nxdm-sec">
        <h2><span>วันที่ไม่มีผู้ให้บริการ</span></h2>
        <section className="nx-card nx-still nxdm-card">
          {leaves.length === 0 && (
            <div className="nxdm-empty"><b>ยังไม่มีวันลา</b>กรอกด้านล่างเมื่อผู้รับผิดชอบของช่องไม่อยู่และไม่มีใครรับงานแทนได้</div>
          )}
          {leaves.map((l) => {
            const past = l.endDate < todayIso;
            const late = l.createdDay > l.startDate;
            const days = workdaysIn(l.startDate, l.endDate, l.part);
            const half = l.part === "am" || l.part === "pm" ? ` (${LEAVE_PART_LABELS[l.part]})` : "";
            return (
              <div key={l.id} className={`nxsdc-lv${past ? " past" : ""}${form.id === l.id ? " ed" : ""}`}>
                <time dateTime={l.startDate}>{leaveRangeText(l.startDate, l.endDate)}{half}<small>{leaveDowText(l.startDate, l.endDate)} · {fmtDays(days)} วันทำการ</small></time>
                <div>
                  <b>
                    {LEAVE_REASON_LABELS[l.reason as LeaveReason] ?? l.reason}
                    <Tag tone="info">{l.streamName}</Tag>
                    {l.announce && !past && <Tag tone="warn">ประกาศบนหน้าแจ้งปัญหา</Tag>}
                    {past && <Tag>ผ่านไปแล้ว · เลื่อนเส้นตาย {l.affected} ใบ</Tag>}
                    {!past && l.affected > 0 && <Tag>คำร้องที่เกี่ยวข้อง {l.affected} ใบ</Tag>}
                    {l.locked && <Tag>เดือนนี้ล็อก KPI แล้ว · แก้ไม่ได้</Tag>}
                  </b>
                  {l.note && <small className="by">{l.note}</small>}
                  <small className="by">กรอกโดย {l.createdBy ?? "-"} · {FMT_STAMP.format(new Date(l.createdAt))}{late ? " (กรอกย้อนหลัง)" : ""}</small>
                </div>
                <div className="nxdm-acts">
                  {!l.locked && <>
                    <button type="button" className="nxr-btn ico" disabled={pending} onClick={() => startEdit(l)} aria-label={`แก้วันลา ${leaveRangeText(l.startDate, l.endDate)}`}><Pencil aria-hidden="true" /></button>
                    <button type="button" className="nxr-btn ico dng" disabled={pending} onClick={() => remove(l)} aria-label={`ลบวันลา ${leaveRangeText(l.startDate, l.endDate)}`}><Trash2 aria-hidden="true" /></button>
                  </>}
                </div>
              </div>
            );
          })}

          <div className="nxsdc-lvadd">
            {form.id && <p className="nxsdc-lvfx" style={{ margin: 0 }}>กำลังแก้รายการ <b>{leaveRangeText(leaves.find((l) => l.id === form.id)?.startDate ?? form.startDate, leaves.find((l) => l.id === form.id)?.endDate ?? form.endDate)}</b></p>}
            {/* Select/DatePicker กลาง ไม่ใช่ <select>/<input type="date"> ดิบ — ป๊อปอัปของเบราว์เซอร์ไม่เข้าธีม nx
                ส่วนของกลางถูกแต่งไว้แล้วใน nx-theme.css (body:has(.nasx) …) · คลาส nxdm-in ทำปุ่มให้เหมือนช่องอื่นในฟอร์ม */}
            <div className="nxdm-fld"><span aria-hidden="true">ช่องรับงาน</span>
              <Select className="nxdm-in" aria-label="ช่องรับงาน" value={form.channel} onChange={(e) => set({ channel: e.target.value })}>
                {choices.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
                <option value={DESIGN_LEAVE_KEY}>{DESIGN_LEAVE_NAME} (วันส่งที่ยืนยัน · KPI G1)</option>
              </Select>
            </div>
            <div className="nxdm-fld"><span aria-hidden="true">ตั้งแต่วันที่</span>
              <DatePicker className="nxdm-in" aria-label="ตั้งแต่วันที่" title="ตั้งแต่วันที่" clearable={false} value={form.startDate} onChange={(v) => set({ startDate: v, endDate: !form.endDate || form.endDate < v ? v : form.endDate })} />
            </div>
            <div className="nxdm-fld"><span aria-hidden="true">ถึงวันที่</span>
              <DatePicker className="nxdm-in" aria-label="ถึงวันที่" title="ถึงวันที่" clearable={false} value={form.endDate} min={form.startDate || undefined} onChange={(v) => set({ endDate: v })} />
            </div>
            <div className="nxdm-fld"><span aria-hidden="true">ช่วงเวลา</span>
              <Select className="nxdm-in" aria-label="ช่วงเวลา" value={single ? form.part : "full"} disabled={!single} onChange={(e) => set({ part: e.target.value as LeavePart })}>
                <option value="full">ทั้งวัน</option>
                <option value="am">ครึ่งเช้า</option>
                <option value="pm">ครึ่งบ่าย</option>
              </Select>
            </div>
            <div className="nxdm-fld"><span aria-hidden="true">เหตุผล</span>
              <Select className="nxdm-in" aria-label="เหตุผล" value={form.reason} onChange={(e) => set({ reason: e.target.value as LeaveReason })}>
                {LEAVE_REASONS.map((r) => <option key={r} value={r}>{LEAVE_REASON_LABELS[r]}</option>)}
              </Select>
            </div>
            <label className="nxdm-fld wide">หมายเหตุ (ไม่บังคับ)
              <input className="nxdm-in" value={form.note} maxLength={200} placeholder="เช่น งานด่วนโทร 08x-xxx-xxxx" onChange={(e) => set({ note: e.target.value })} />
            </label>
            <label className="chk"><input type="checkbox" checked={form.announce} onChange={(e) => set({ announce: e.target.checked })} />แสดงประกาศบนหน้าแจ้งปัญหาและหน้าบริการระหว่างวันที่ลา</label>
            {preview && (
              <p className="nxsdc-lvfx">
                ช่วงนี้มี <b>{fmtDays(preview.days)} วันทำการ</b>{preview.part !== "full" ? ` (${LEAVE_PART_LABELS[preview.part]})` : ""}
                {preview.days === 0 ? " — ตรงกับวันหยุดทั้งหมด ไม่มีผลกับเส้นตาย"
                  : form.channel === DESIGN_LEAVE_KEY
                    ? <> · งานกราฟิกที่ยืนยันวันส่งแล้วและยังไม่ส่ง <b>{openByStream[DESIGN_LEAVE_KEY] ?? 0} งาน</b> จะได้วันส่งเลื่อนออกไปเท่าวันลาที่อยู่ก่อนวันส่ง (งานที่รับหลังจากกรอกวันลานี้ ถือว่ารู้ล่วงหน้าแล้ว ไม่เลื่อนซ้ำ)</>
                    : <> · คำร้อง {channelName(form.channel)} ที่แจ้ง{preview.part === "pm" ? "ช่วงบ่าย" : "ระหว่างลา"}จะเริ่มนับเวลา <b>{preview.resume}</b> · คำร้องที่ค้างอยู่ตอนนี้ <b>{openByStream[form.channel] ?? 0} ใบ</b> จะได้เส้นตายเลื่อนถ้ายังไม่เสร็จก่อนวันลา</>}
              </p>
            )}
            {error && <p className="nxdm-err" role="alert" style={{ gridColumn: "1 / -1", margin: 0 }}>{error}</p>}
            <div className="go">
              {form.id && <button type="button" className="nxr-btn" disabled={pending} onClick={() => { setForm(blank()); setError(""); }}><X aria-hidden="true" />ยกเลิก</button>}
              <button type="button" className="nxr-btn" disabled={pending} onClick={submit}>
                {form.id ? <><Check aria-hidden="true" />บันทึกการแก้ไข</> : <><Plus aria-hidden="true" />เพิ่มวันลา</>}
              </button>
            </div>
          </div>
        </section>
        <p className="nxdm-note">ใช้เมื่อไม่มีใครรับงานของช่องนั้นได้จริง · วันลามีผลเฉพาะช่องที่เลือก วันหยุดองค์กรอยู่แท็บ &quot;วันหยุด&quot; · เส้นตายเลื่อนออกไป คำร้องยังนับใน KPI ตามปกติ · กรอกย้อนหลังได้ แต่เดือนที่ล็อก KPI แล้วแก้ไม่ได้ · ทุกการเพิ่ม แก้ และลบบันทึกใน Audit Log</p>
      </div>
      {dialog}
    </>
  );
}
