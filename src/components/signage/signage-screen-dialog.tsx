"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DLG } from "@/styles/nx-fonts";
import type { Orientation } from "@/lib/signage/signage.pure";
import type { SignageMediaRow, SignagePageData, SignageScreenRow } from "@/lib/signage/signage-load";
import { validateHours } from "@/lib/signage/signage-validate";
import { STATUS_LABEL, WEEK_BUTTONS, canAutoStartLabel, hoursLabel, parseInfo } from "@/lib/signage/signage-view.pure";
import { deleteScreen, requestScreenReload, requestScreenShot, unpairScreen, updateScreen } from "@/lib/actions/signage";
import { type SignageCan, hm, screenShot, seenLabel, statusTone, statusWhy } from "./signage-shared";
import { SignageDayPlan } from "./signage-day-plan";

const ORI: [Orientation, string][] = [["land", "แนวนอน"], ["port_right", "แนวตั้ง — หมุนขวา"], ["port_left", "แนวตั้ง — หมุนซ้าย"]];
type Draft = { name: string; location: string; orientation: Orientation; own: boolean; open: string; close: string; days: number[]; needsBox: boolean };

function draftOf(s: SignageScreenRow | null): Draft {
  const h = s?.hoursOverride ?? s?.hours;
  return {
    name: s?.name ?? "", location: s?.location ?? "", orientation: s?.orientation ?? "land",
    own: !!s?.hoursOverride, open: h?.open ?? "08:00", close: h?.close ?? "17:00", days: h?.days ?? [1, 2, 3, 4, 5, 6], needsBox: s?.needsBox ?? false,
  };
}

/** หน้าต่างจอ (กดจอบนผนัง/รายการที่ต้องดูแล) — สถานะ + ข้อมูลเครื่อง · แก้ชื่อ ตำแหน่ง แนว เวลาเปิด · ยกเลิกการผูก / ผูกอุปกรณ์ใหม่ / ลบ */
const SHOT_WAIT_MS = 30_000;

/** ภาพหน้าจอล่าสุด + ปุ่มถ่ายใหม่ — แบบ docs/mockups/signage-snapshot.src.html · รอภาพใหม่จากเรียลไทม์ ครบ 30 วิแล้วปลดปุ่ม */
function ShotPanel({ s, data, can }: { s: SignageScreenRow; data: SignagePageData; can: SignageCan }) {
  const { view, round } = screenShot(s, data);
  const [waitFrom, setWaitFrom] = useState<string | null>(null);
  const [noReply, setNoReply] = useState(false);
  const waiting = waitFrom !== null && !(s.shotAt && s.shotAt > waitFrom);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => { setWaitFrom(null); setNoReply(true); }, SHOT_WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting]);
  async function snap() {
    const from = new Date().toISOString();
    setNoReply(false);
    const r = await requestScreenShot(s.id);
    if (!r.ok) { toast.error(r.error ?? "ไม่สำเร็จ"); return; }
    setWaitFrom(from);
  }
  const at = view.at ? hm(view.at) : "";
  const ok = view.kind === "ok" && !!s.shotUrl;
  let pic: React.ReactNode, cap: React.ReactNode = null;
  if (ok) {
    pic = <div className={`pic${waiting ? " busy" : ""}`} style={{ "--thumb": `url("${s.shotUrl}")` } as React.CSSProperties} role="img" aria-label={`ภาพจากหน้าจอ ${at} น.`} />;
    cap = <span><b>ภาพจากจอ {at} น.</b> · {seenLabel(view.at, data.nowISO)}</span>;
  } else if (view.kind === "not_visible") {
    pic = <div className="pic warn"><b>แอปไม่ได้อยู่บนจอ</b><span>รอบ {at} น. ทีวีเปิดอยู่ แต่มีแอปอื่นทับหน้าเล่น (เช่น YouTube) หรือสลับไปช่อง HDMI อื่น — แอปจะดึงหน้าเล่นกลับเองเมื่อออกไปเกิน 60 นาที</span></div>;
    cap = <span><b>ถ่ายเมื่อ {at} น.</b> · ไม่ได้ภาพ</span>;
  } else if (view.kind === "unsupported") {
    pic = <div className="pic none"><b>จอนี้ถ่ายภาพไม่ได้</b><span>เปิดหน้าเล่นผ่านเบราว์เซอร์ของทีวี หรือแอปรุ่นเก่า — ต้องใช้แอป SEMed Signage 0.3.0 ขึ้นไป (ติดตั้งจากหน้าต่าง &quot;+ เพิ่มจอ&quot;)</span></div>;
  } else if (view.kind === "missed") {
    pic = <div className="pic none"><b>ไม่ได้รับภาพรอบ {round} น.</b><span>ทีวีปิด ไฟดับ หรือเน็ตของสาขาหลุด · ไม่แสดงภาพเก่าเพื่อไม่ให้เข้าใจผิด</span></div>;
    if (view.at) cap = <span><b>ภาพล่าสุดที่ได้ {at} น.</b></span>;
  } else {
    pic = <div className="pic none"><b>ยังไม่มีภาพจากจอนี้</b><span>จอจะส่งภาพทุกชั่วโมงในเวลาเปิดจอ</span></div>;
  }
  const canSnap = can.update && s.paired && s.shotCapable;
  return (
    <figure className="nxsn-shot" data-o={ok && s.orientation !== "land" ? "port" : "land"}>
      {pic}
      {(cap || canSnap) && (
        <figcaption>
          {cap ?? <span />}
          {canSnap && <button type="button" className="nx-chip" disabled={waiting} onClick={() => void snap()}>{waiting ? "กำลังรอภาพจากจอ…" : "ถ่ายใหม่ตอนนี้"}</button>}
        </figcaption>
      )}
      {noReply && <p role="alert" className="nxsn-bad">จอไม่ตอบ — ทีวีอาจปิดอยู่</p>}
    </figure>
  );
}

export function SignageScreenDialog({
  screen, playing, data, can, onClose, onDone, onRelink,
}: {
  screen: SignageScreenRow | null;
  playing: SignageMediaRow | null;
  data: SignagePageData;
  can: SignageCan;
  onClose: () => void;
  onDone: () => void;
  onRelink: (id: number) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(screen));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const sid = screen?.id ?? null;
  // รีเซ็ตเมื่อเปลี่ยนจอเท่านั้น ไม่ใช่ทุกครั้งที่หน้ารีเฟรช (ข้อมูลจอเดิมจากเรียลไทม์ไม่ทับสิ่งที่กำลังพิมพ์)
  const screenRef = useRef(screen);
  useEffect(() => { screenRef.current = screen; });
  useEffect(() => { setDraft(draftOf(screenRef.current)); setErrors({}); }, [sid]);

  const isDirty = !!screen && JSON.stringify(draft) !== JSON.stringify(draftOf(screen));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setDraft((d) => ({ ...d, [k]: v })); setErrors((e) => { if (!e[k]) return e; const n = { ...e }; delete n[k]; return n; }); };

  const s = screen;
  const info = parseInfo(s?.lastInfo);
  const branch = s ? data.branches.find((b) => b.id === s.siteId) : undefined;
  const auto = canAutoStartLabel(info.autoStart);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!s || busy) return;
    const errs: Record<string, string> = {};
    if (!draft.name.trim()) errs.name = "ใส่ชื่อจอ";
    if (draft.own) {
      const h = validateHours({ open: draft.open, close: draft.close, days: draft.days });
      if (h.open) errs.open = h.open;
      if (h.close) errs.close = h.close;
      if (h.days) errs.days = h.days;
    }
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    setBusy(true);
    const r = await updateScreen(s.id, {
      name: draft.name, location: draft.location, orientation: draft.orientation,
      hoursOverride: draft.own ? { open: draft.open, close: draft.close, days: draft.days } : null,
      needsBox: draft.needsBox,
    });
    setBusy(false);
    if (!r.ok) {
      const fe = { ...(r.fieldErrors ?? {}) };
      if (fe.hoursOverride) { fe.open = fe.hoursOverride; delete fe.hoursOverride; }
      if (!Object.keys(fe).length) fe.form = r.error ?? "บันทึกไม่สำเร็จ";
      setErrors(fe); focusFirstError(fe, { summaryRef });
      return;
    }
    toast.success("บันทึกจอแล้ว");
    onDone();
  }

  // ถามก่อนแล้วค่อยเรียก action (ไม่ใช้ confirm ใน transition)
  async function unpair() {
    if (!s) return;
    const ok = await confirm({
      title: `ยกเลิกการผูก "${s.name}"?`,
      description: "ทีวีเครื่องนี้จะกลับไปหน้าขอรหัสภายในไม่กี่นาที ชื่อ สาขา และสื่อของจอยังอยู่ — ผูกกับทีวี/กล่องใหม่ได้จากปุ่ม \"ผูกอุปกรณ์ใหม่\"",
      confirmLabel: "ยกเลิกการผูก", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await unpairScreen(s.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ไม่สำเร็จ"); return; }
    toast.success("ยกเลิกการผูกจอแล้ว");
    onDone();
  }
  async function reload() {
    if (!s) return;
    setBusy(true);
    const r = await requestScreenReload(s.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ไม่สำเร็จ"); return; }
    toast.success(s.status === "down" ? "สั่งรีโหลดแล้ว — จอนี้ออฟไลน์อยู่ จะรีโหลดเมื่อกลับมาออนไลน์" : "สั่งรีโหลดแล้ว — จอจะรีโหลดภายในไม่กี่วินาที");
  }
  async function remove() {
    if (!s) return;
    const ok = await confirm({
      title: `ลบจอ "${s.name}"?`,
      description: "จอหายจากหน้านี้และทีวีกลับไปหน้าขอรหัส · ทรัพย์สินที่ผูกไว้ถูกปล่อยให้ผูกกับจออื่นได้ · สื่อที่เลือกจอนี้ไว้จะไม่ขึ้นที่ไหน",
      confirmLabel: "ลบจอ", tone: "destructive",
    });
    if (!ok) return;
    setBusy(true);
    const r = await deleteScreen(s.id);
    setBusy(false);
    if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
    toast.success("ลบจอแล้ว");
    onDone();
  }

  return (
    <>
      <Dialog open={!!s} onOpenChange={(v) => { if (!busy) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc`}>
          <DialogHeader><DialogTitle>{s?.name}</DialogTitle></DialogHeader>
          {s && (
            <form onSubmit={save} className="nxsn-dl" noValidate>
              <FormErrorSummary ref={summaryRef} errors={errors} />
              {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
              {s.paired && <ShotPanel s={s} data={data} can={can} />}
              <dl className="nxsn-kv">
                <dt>สถานะ</dt>
                <dd>
                  <span className="nxsn-st"><i className="nxsn-dot" style={statusTone(s.status)} />{STATUS_LABEL[s.status]}</span>
                  {statusWhy(s, data.nowISO) && <span className="why">{statusWhy(s, data.nowISO)}</span>}
                </dd>
                <dt>กำลังเล่น</dt><dd>{s.status === "on" && playing ? playing.name : "—"}</dd>
                <dt>เห็นล่าสุด</dt><dd>{seenLabel(s.lastSeenAt, data.nowISO)}</dd>
                <dt>สาขา</dt><dd>{s.siteName}</dd>
                <dt>ทีวี</dt>
                <dd>
                  {[info.device ?? "ยังไม่รู้รุ่น", info.appVersion ? `แอป ${info.appVersion}` : null, s.assetCode ? `ทรัพย์สิน ${s.assetCode}` : null].filter(Boolean).join(" · ")}
                  {auto && <span className="why">{auto}</span>}
                </dd>
              </dl>
              <SignageDayPlan screen={s} data={data} />
              <div className="nxsn-two">
                <Field id="f-name" label="ชื่อจอ" required error={errors.name}>
                  <Input value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={80} />
                </Field>
                <Field id="f-location" label="ตำแหน่งเพิ่มเติม" error={errors.location}>
                  <Input value={draft.location} onChange={(e) => set("location", e.target.value)} placeholder="เช่น อาคาร 115 ชั้น 1" />
                </Field>
              </div>
              <div className="nxsn-two">
                <Field id="f-orientation" label="แนวการแขวน" error={errors.orientation}>
                  <Select value={draft.orientation} onChange={(e) => set("orientation", e.target.value as Orientation)}>
                    {ORI.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </Field>
                <Field label="เวลาเปิดของจอนี้">
                  <Select value={draft.own ? "own" : "branch"} onChange={(e) => set("own", e.target.value === "own")}>
                    <option value="branch">ตามสาขา ({branch ? hoursLabel(branch.hours) : "ค่าเริ่มต้น"})</option>
                    <option value="own">กำหนดเอง…</option>
                  </Select>
                </Field>
              </div>
              {draft.own && (
                <>
                  <div className="nxsn-two">
                    <Field id="f-open" label="เปิด" error={errors.open}><Input value={draft.open} onChange={(e) => set("open", e.target.value)} inputMode="numeric" placeholder="08:00" /></Field>
                    <Field id="f-close" label="ปิด" error={errors.close}><Input value={draft.close} onChange={(e) => set("close", e.target.value)} inputMode="numeric" placeholder="17:00" /></Field>
                  </div>
                  <Field id="f-days" label="วันที่เปิด" group error={errors.days}>
                    <div className="nxsn-tgt">
                      {WEEK_BUTTONS.map(({ day, label }) => (
                        <button key={day} type="button" className="nxsn-pick" aria-pressed={draft.days.includes(day)}
                          onClick={() => set("days", draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day])}>{label}</button>
                      ))}
                    </div>
                  </Field>
                </>
              )}
              <Field id="f-needsBox" label="ควรใช้กล่อง Android" group
                hint="ระบบตั้งให้เองเมื่อทีวีเปิดหน้าเล่นช้าทุกเช้า — ติ๊กเองได้ถ้าต้องการเปลี่ยนเป็นกล่อง">
                <div className="nxsn-tgt">
                  <button type="button" className="nxsn-pick" aria-pressed={draft.needsBox} disabled={!can.update}
                    onClick={() => set("needsBox", !draft.needsBox)}>ใช่ ควรใช้กล่อง Android</button>
                </div>
              </Field>
              {(can.update || can.remove || can.create) && (
                <div className="nxsn-acts-end">
                  {can.remove && <button type="button" className="nx-chip" disabled={busy} onClick={remove}>ลบจอ</button>}
                  {can.update && <button type="button" className="nx-chip" disabled={busy} onClick={unpair}>ยกเลิกการผูกจอ</button>}
                  {can.update && s.paired && <button type="button" className="nx-chip" disabled={busy} onClick={reload}>สั่งรีโหลดจอ</button>}
                  {can.create && <button type="button" className="nx-chip" disabled={busy} onClick={() => onRelink(s.id)}>ผูกอุปกรณ์ใหม่…</button>}
                  {can.update && <button type="submit" className="nxsn-go" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>}
                </div>
              )}
            </form>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
