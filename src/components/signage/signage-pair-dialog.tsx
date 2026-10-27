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
import type { SignagePageData } from "@/lib/signage/signage-load";
import { validateHours } from "@/lib/signage/signage-validate";
import { hoursLabel, mbLabel, thShortDate } from "@/lib/signage/signage-view.pure";
import { SIGNAGE_APK } from "@/lib/signage/apk";
import { claimPairing, lookupPairing } from "@/lib/actions/signage";
import { hm } from "./signage-shared";

type Kind = "web" | "app";
type Draft = {
  step: 1 | 2; kind: Kind; code: string; name: string; siteId: string; location: string;
  orientation: Orientation; own: boolean; open: string; close: string; assetId: string;
};
const EMPTY: Draft = { step: 1, kind: "web", code: "", name: "", siteId: "", location: "", orientation: "land", own: false, open: "08:00", close: "17:00", assetId: "" };
const ORI: { v: Orientation; label: string; w: number; h: number; rot: number }[] = [
  { v: "land", label: "แนวนอน", w: 56, h: 32, rot: 0 },
  { v: "port_right", label: "แนวตั้ง · หมุนขวา", w: 32, h: 56, rot: 90 },
  { v: "port_left", label: "แนวตั้ง · หมุนซ้าย", w: 32, h: 56, rot: -90 },
];
const fmtCode = (raw: string) => { const d = raw.replace(/\D/g, "").slice(0, 6); return d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d; };

/**
 * เพิ่มจอ 2 ขั้น: (1) ชนิดทีวี → วิธีเปิดหน้าเล่น/ดาวน์โหลดแอป + กรอกรหัส 6 หลักบนจอ (2) ชื่อ สาขา แนว เวลา ทรัพย์สิน → ผูกจอ
 * relinkId = ผูกจอเดิมกับทีวี/กล่องเครื่องใหม่ (ขั้นเดียว ชื่อ/สาขา/สื่อคงเดิม)
 * ตรวจรหัสจริงตอนกด "ผูกจอ" (claimPairing) — รหัสผิด/หมดอายุ กลับมาขั้น 1 พร้อมข้อความใต้ช่อง
 */
export function SignagePairDialog({
  open, data, onClose, onPaired,
}: {
  open: { relinkId: number | null } | null;
  data: SignagePageData;
  onClose: () => void;
  onPaired: () => void;
}) {
  const [d, setD] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState("");
  // ผลตรวจรหัส (อ่านอย่างเดียว) — ยิงเมื่อพิมพ์ครบหลักที่ 6 · claimPairing ยังตรวจซ้ำตอนผูกจริง
  const [found, setFound] = useState<{ code: string; system: string; openedAt: string; expiresAt: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const lookSeq = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const relink = open?.relinkId ? data.screens.find((s) => s.id === open.relinkId) ?? null : null;

  useEffect(() => {
    if (!open) return;
    setD(EMPTY); setErrors({}); setBusy(false); setFound(null); setChecking(false); lookSeq.current++;
    setHost(window.location.host);
  }, [open]);

  const isDirty = !!open && JSON.stringify(d) !== JSON.stringify(EMPTY);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setD((x) => ({ ...x, [k]: v })); setErrors((e) => { if (!e[k]) return e; const n = { ...e }; delete n[k]; return n; }); };

  const branch = data.branches.find((b) => String(b.id) === d.siteId);
  const bound = new Set(data.screens.map((s) => s.assetId).filter((x): x is number => x !== null));
  const assets = branch ? data.tvAssets.filter((a) => a.siteId === branch.id && !bound.has(a.id)) : [];
  const code = d.code.replace(/\D/g, "");
  const tvUrl = `${host || "…"}/tv`;
  const apkUrl = `${host || "…"}/tv.apk`;

  /** ตรวจรหัสกับเซิร์ฟเวอร์ — คืน true ถ้าพบทีวีที่รอผูกอยู่ */
  async function check(c: string): Promise<boolean> {
    const my = ++lookSeq.current;
    setChecking(true);
    const r = await lookupPairing(c);
    if (my !== lookSeq.current) return false;
    setChecking(false);
    if (!r.ok) { setFound(null); setErrors({ code: r.error }); return false; }
    setFound({ code: c, ...r.found });
    setErrors((e) => { if (!e.code) return e; const n = { ...e }; delete n.code; return n; });
    return true;
  }
  function onCode(raw: string) {
    const v = fmtCode(raw);
    set("code", v);
    const c = v.replace(/\D/g, "");
    if (found && found.code !== c) setFound(null);
    if (c.length === 6 && found?.code !== c) void check(c);
    else if (c.length < 6) { lookSeq.current++; setChecking(false); }
  }

  async function claim() {
    if (!open) return;
    setBusy(true);
    const r = relink
      ? await claimPairing({ code, screenId: relink.id, name: "", siteId: 0, orientation: relink.orientation })
      : await claimPairing({
        code, name: d.name, siteId: Number(d.siteId), location: d.location, orientation: d.orientation,
        hoursOverride: d.own && branch ? { open: d.open, close: d.close, days: branch.hours.days } : null,
        assetId: d.assetId ? Number(d.assetId) : null,
      });
    setBusy(false);
    if (!r.ok) {
      const fe = { ...(r.fieldErrors ?? {}) };
      if (fe.code) { setD((x) => ({ ...x, step: 1 })); setFound(null); setErrors({ code: fe.code }); focusFirstError({ code: fe.code }); return; }
      if (fe.hoursOverride) { fe.open = fe.hoursOverride; delete fe.hoursOverride; }
      if (!Object.keys(fe).length) fe.form = r.error ?? "ผูกจอไม่สำเร็จ";
      setErrors(fe); focusFirstError(fe, { summaryRef });
      return;
    }
    toast.success(relink ? `ผูก "${relink.name}" กับเครื่องใหม่แล้ว — จอจะเริ่มเล่นในไม่กี่วินาที` : "ผูกจอแล้ว — จอจะเริ่มเล่นในไม่กี่วินาที");
    onPaired();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (d.step === 1) {
      if (code.length < 6) { setErrors({ code: "รหัสไม่ครบ 6 หลัก" }); focusFirstError({ code: "x" }); return; }
      if (found?.code !== code && !(await check(code))) { focusFirstError({ code: "x" }); return; }
      setErrors({});
      if (relink) { void claim(); return; }
      setD((x) => ({ ...x, step: 2 }));
      return;
    }
    const errs: Record<string, string> = {};
    if (!d.name.trim()) errs.name = "ตั้งชื่อจอ";
    if (!d.siteId) errs.siteId = "เลือกสาขา";
    if (d.own) {
      const h = validateHours({ open: d.open, close: d.close, days: branch?.hours.days ?? [1] });
      if (h.open) errs.open = h.open;
      if (h.close) errs.close = h.close;
    }
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    void claim();
  }

  const title = relink ? `ผูกอุปกรณ์ใหม่ · ${relink.name}` : `เพิ่มจอ · ${d.step} จาก 2`;
  return (
    <>
      <Dialog open={!!open} onOpenChange={(v) => { if (!busy) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc${d.step === 1 ? " wide" : ""}`}>
          <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="nxsn-dl" noValidate>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
            {d.step === 1 ? (
              <div className="nxsn-dcols even">
                <div className="nxsn-howto">
                  <div className="nxsn-tvdemo" aria-hidden="true"><span>{tvUrl}</span><b>_ _ _ &nbsp;_ _ _</b><em>ตัวเลข 6 หลักที่ขึ้นบนจอทีวี</em></div>
                  <Field label="ทีวีเครื่องนี้เป็น" group>
                    <div className="nx-seg" role="group" aria-label="ชนิดทีวี">
                      {([["web", "Samsung / LG"], ["app", "Google TV / กล่อง Android"]] as [Kind, string][]).map(([v, l]) => (
                        <button key={v} type="button" aria-pressed={d.kind === v} onClick={() => set("kind", v)}>{l}</button>
                      ))}
                    </div>
                  </Field>
                  {d.kind === "web" ? (
                    <ol>
                      <li>เปิดทีวี แล้วเปิด<b>เบราว์เซอร์</b> (Samsung: Internet · LG: Web Browser)</li>
                      <li>พิมพ์ <b>{tvUrl}</b></li>
                      <li>จอขึ้นรหัส 6 หลัก — กรอกทางขวา</li>
                    </ol>
                  ) : (
                    <ol>
                      <li>ลงแอป <b>Downloader</b> จาก Play Store บนทีวี แล้วอนุญาต &quot;ติดตั้งแอปที่ไม่รู้จัก&quot;</li>
                      <li>ใน Downloader พิมพ์ <b>{apkUrl}</b> → ติดตั้ง <b>SEMed Signage</b></li>
                      <li>เปิดแอป → กดปุ่ม MENU → เปิดสิทธิ์ &quot;แสดงทับแอปอื่น&quot; (ให้แอปเปิดเองเมื่อเปิดทีวี)</li>
                      <li>จอขึ้นรหัส 6 หลัก — กรอกทางขวา</li>
                    </ol>
                  )}
                </div>
                <div className="nxsn-dform">
                  <Field id="f-code" label="รหัสบนจอทีวี" error={errors.code}
                    hint={checking ? "กำลังตรวจรหัส…" : found?.code === code ? <span className="nxsn-okt">พบทีวีแล้ว</span> : "รหัสเปลี่ยนทุก 10 นาที — หมดอายุแล้วกดรีเฟรชบนทีวีเพื่อขอรหัสใหม่"}>
                    <Input
                      className="nxsn-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} placeholder="000 000"
                      value={d.code} onChange={(e) => onCode(e.target.value)}
                    />
                  </Field>
                  {found?.code === code && (
                    <dl className="nxsn-kv">
                      <dt>ระบบ</dt><dd>{found.system}</dd>
                      <dt>เปิดรหัสเมื่อ</dt><dd>{hm(found.openedAt)} น. · รหัสหมดอายุ {hm(found.expiresAt)} น.</dd>
                    </dl>
                  )}
                  {d.kind === "app" && (
                    <>
                      <div className="nxsn-apk">
                        <div><b>แอป SEMed Signage {SIGNAGE_APK.version}</b><span>.apk · {mbLabel(SIGNAGE_APK.bytes)} · Android 6 ขึ้นไป · อัปเดต {thShortDate(SIGNAGE_APK.date)} {String((Number(SIGNAGE_APK.date.slice(0, 4)) + 543) % 100)}</span></div>
                        <a className="nx-chip nxsn-dlk" href="/tv.apk" download>ดาวน์โหลด .apk</a>
                      </div>
                      <small className="nxsn-hint">หรือดาวน์โหลดลงคอมแล้วคัดลอกใส่ USB · แอปแทบไม่ต้องอัปเดต สื่อและหน้าตาเปลี่ยนจากเว็บทั้งหมด</small>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="nxsn-dform">
                <div className="nxsn-two">
                  <Field id="f-name" label="ชื่อจอ" required error={errors.name} hint="ชื่อที่จะเห็นบนผนังจอ">
                    <Input value={d.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น ห้องรอตรวจ" maxLength={80} />
                  </Field>
                  <Field id="f-siteId" label="สาขา" required error={errors.siteId}>
                    <Select value={d.siteId} onChange={(e) => { set("siteId", e.target.value); set("assetId", ""); }}>
                      <option value="">— เลือกสาขา —</option>
                      {data.branches.map((b) => <option key={b.id} value={String(b.id)}>{b.name}</option>)}
                    </Select>
                  </Field>
                </div>
                <Field label="ตำแหน่งเพิ่มเติม (ไม่บังคับ)">
                  <Input value={d.location} onChange={(e) => set("location", e.target.value)} placeholder="เช่น อาคาร 115 ชั้น 1 ข้างเคาน์เตอร์" />
                </Field>
                <Field id="f-orientation" label="แนวการแขวน — ทีวีกำลังแสดงลูกศร ↑ ให้ดูว่าตั้งถูก" group error={errors.orientation}
                  hint={d.orientation === "land" ? "จอนี้จะเล่นไฟล์แนวนอน" : "จอนี้จะเล่นไฟล์แนวตั้ง — ถ้าลูกศรบนทีวีชี้ลง ให้เลือกอีกทิศ"}>
                  <div className="nxsn-ori3" role="radiogroup" aria-label="แนวการแขวน">
                    {ORI.map((o) => (
                      <button key={o.v} type="button" role="radio" className="nxsn-oc" aria-checked={d.orientation === o.v} onClick={() => set("orientation", o.v)}>
                        <span className="nxsn-ocv" style={{ width: o.w, height: o.h }}><i style={{ transform: `rotate(${o.rot}deg)` }}>↑</i></span>
                        {o.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label={'เวลาที่จอควรเปิด (ใช้ตัดสินว่า "หลุด")'} group>
                  <div className="nxsn-tgt">
                    <button type="button" className="nxsn-pick" aria-pressed={!d.own} onClick={() => set("own", false)}>ตามสาขา{branch ? ` · ${hoursLabel(branch.hours)}` : ""}</button>
                    <button type="button" className="nxsn-pick" aria-pressed={d.own} onClick={() => set("own", true)}>กำหนดเอง</button>
                  </div>
                </Field>
                {d.own && (
                  <div className="nxsn-two">
                    <Field id="f-open" label="เปิด" error={errors.open}><Input value={d.open} onChange={(e) => set("open", e.target.value)} inputMode="numeric" /></Field>
                    <Field id="f-close" label="ปิด" error={errors.close}><Input value={d.close} onChange={(e) => set("close", e.target.value)} inputMode="numeric" /></Field>
                  </div>
                )}
                <Field id="f-assetId" label="ทีวีในทะเบียนทรัพย์สิน (ไม่บังคับ)" error={errors.assetId}
                  hint={branch ? `แสดงเฉพาะหมวด 08-TV ของ${branch.name} ที่ยังไม่ผูกกับจอใด` : "ผูกแล้วหน้าทรัพย์สินจะลิงก์มาที่จอนี้"}>
                  <Select value={d.assetId} onChange={(e) => set("assetId", e.target.value)} disabled={!branch}>
                    <option value="">{branch ? "— ไม่ผูก —" : "เลือกสาขาก่อน"}</option>
                    {assets.map((a) => <option key={a.id} value={String(a.id)}>{a.label}</option>)}
                  </Select>
                </Field>
              </div>
            )}
            <div className="nxsn-dfoot">
              {d.step === 2
                ? <button type="button" className="nx-chip" disabled={busy} onClick={() => set("step", 1)}>ย้อนกลับ</button>
                : <button type="button" className="nx-chip" onClick={() => void guardClose(false, () => onClose())}>ยกเลิก</button>}
              <button type="submit" className="nxsn-go" disabled={busy}>{busy ? "กำลังผูก…" : d.step === 2 || relink ? "ผูกจอ" : "ถัดไป"}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
