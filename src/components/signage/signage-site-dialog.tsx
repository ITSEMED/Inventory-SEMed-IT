"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DLG } from "@/styles/nx-fonts";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { SignageBranch, SignagePageData } from "@/lib/signage/signage-load";
import { LOGO_MIMES, validateHours } from "@/lib/signage/signage-validate";
import { WEEK_BUTTONS, shortBranch } from "@/lib/signage/signage-view.pure";
import { createLogoUploadTicket, saveSiteConfig, setSiteLogo } from "@/lib/actions/signage";
import { mimeOf, uploadWithProgress } from "./signage-upload";

type Draft = { open: string; close: string; days: number[] };
const draftOf = (b: SignageBranch | null): Draft => ({ open: b?.hours.open ?? "08:00", close: b?.hours.close ?? "17:00", days: b?.hours.days ?? [1, 2, 3, 4, 5, 6] });
const CLOCK = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const LONG_DATE = new Intl.DateTimeFormat("th-TH", { timeZone: TH_TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" });
const LOGO_MAX = 5 * 1024 * 1024;

/** ตั้งค่าจอของสาขา: โลโก้จอพัก (อัปโหลด/กลับไปใช้โลโก้โรงพยาบาล — มีผลทันที) + เวลาเปิด-ปิดและวันเปิด (กดบันทึก) */
export function SignageSiteDialog({
  branch, data, onClose, onDone,
}: {
  branch: SignageBranch | null;
  data: SignagePageData;
  onClose: () => void;
  onDone: () => void;
}) {
  const [d, setD] = useState<Draft>(() => draftOf(branch));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [logoPct, setLogoPct] = useState<number | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const bid = branch?.id ?? null;
  const branchRef = useRef(branch);
  useEffect(() => { branchRef.current = branch; });
  useEffect(() => { setD(draftOf(branchRef.current)); setErrors({}); setLogoPct(null); setLogoPreview(null); }, [bid]);
  useEffect(() => () => { if (logoPreview) URL.revokeObjectURL(logoPreview); }, [logoPreview]);

  const isDirty = !!branch && JSON.stringify(d) !== JSON.stringify(draftOf(branch));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const clear = (k: string) => setErrors((e) => { if (!e[k]) return e; const n = { ...e }; delete n[k]; return n; });

  async function onLogo(file: File) {
    if (!branch) return;
    clear("logo");
    const mime = mimeOf(file);
    if (!(LOGO_MIMES as readonly string[]).includes(mime)) { setErrors((e) => ({ ...e, logo: "โลโก้รองรับเฉพาะ PNG, JPG" })); return; }
    if (file.size > LOGO_MAX) { setErrors((e) => ({ ...e, logo: "ไฟล์โลโก้ต้องไม่เกิน 5 MB" })); return; }
    setLogoPct(0);
    const t = await createLogoUploadTicket(branch.id, file.name, mime);
    if (!t.ok) { setLogoPct(null); setErrors((e) => ({ ...e, logo: t.error })); return; }
    const err = await uploadWithProgress(t.path, t.token, file, setLogoPct).promise;
    if (err) { setLogoPct(null); setErrors((e) => ({ ...e, logo: err })); return; }
    const r = await setSiteLogo(branch.id, t.path);
    setLogoPct(null);
    if (!r.ok) { setErrors((e) => ({ ...e, logo: r.error ?? "บันทึกโลโก้ไม่สำเร็จ" })); return; }
    setLogoPreview(URL.createObjectURL(file));
    toast.success("เปลี่ยนโลโก้จอพักแล้ว");
    onDone();
  }
  async function useDefault() {
    if (!branch) return;
    clear("logo");
    setBusy(true);
    const r = await setSiteLogo(branch.id, null);
    setBusy(false);
    if (!r.ok) { setErrors((e) => ({ ...e, logo: r.error ?? "ไม่สำเร็จ" })); return; }
    setLogoPreview(null);
    toast.success("กลับไปใช้โลโก้โรงพยาบาลแล้ว");
    onDone();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!branch || busy) return;
    const errs = validateHours(d);
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    setBusy(true);
    const r = await saveSiteConfig(branch.id, d);
    setBusy(false);
    if (!r.ok) {
      const fe = { ...(r.fieldErrors ?? {}) };
      if (!Object.keys(fe).length) fe.form = r.error ?? "บันทึกไม่สำเร็จ";
      setErrors(fe); focusFirstError(fe, { summaryRef });
      return;
    }
    toast.success("บันทึกเวลาเปิดของสาขาแล้ว");
    onDone();
    onClose();
  }

  const now = new Date(data.nowISO);
  const logo = logoPreview ?? branch?.idleLogoUrl ?? null;
  return (
    <>
      <Dialog open={!!branch} onOpenChange={(v) => { if (!busy && logoPct === null) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc`}>
          <DialogHeader><DialogTitle>ตั้งค่าจอของสาขา · {branch?.name}</DialogTitle></DialogHeader>
          {branch && (
            <form onSubmit={save} className="nxsn-dl" noValidate>
              <FormErrorSummary ref={summaryRef} errors={errors} />
              {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
              <Field id="f-logo" label="โลโก้จอพัก (แสดงเมื่อไม่มีสื่อให้เล่น)" group error={errors.logo}>
                <div className="nxsn-idle">
                  <div className="nxsn-idlepv" aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed URL ของ Storage / blob: ในเครื่อง */}
                    {logo ? <img src={logo} alt="" /> : <b>SEMed</b>}
                    <span>{shortBranch(branch.name)}</span>
                    <em>{CLOCK.format(now)} · {LONG_DATE.format(now)}</em>
                  </div>
                  <div className="nxsn-idlebtn">
                    <button type="button" className="nx-chip" disabled={logoPct !== null} onClick={() => fileRef.current?.click()}>
                      {logoPct !== null ? `กำลังอัปโหลด ${logoPct}%` : "อัปโหลดโลโก้สาขา…"}
                    </button>
                    <button type="button" className="nx-chip" disabled={busy || logoPct !== null} aria-pressed={!branch.idleLogoPath && !logoPreview} onClick={useDefault}>ใช้โลโก้โรงพยาบาล</button>
                    <small>PNG พื้นโปร่งใส แนวนอน · ยังไม่อัปโหลด = ใช้โลโก้โรงพยาบาล · เปลี่ยนแล้วมีผลทันที</small>
                    <input ref={fileRef} type="file" hidden accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onLogo(f); }} />
                  </div>
                </div>
              </Field>
              <div className="nxsn-two">
                <Field id="f-open" label="เปิด" error={errors.open}>
                  <Input value={d.open} onChange={(e) => { setD((x) => ({ ...x, open: e.target.value })); clear("open"); }} inputMode="numeric" placeholder="08:00" />
                </Field>
                <Field id="f-close" label="ปิด" error={errors.close}>
                  <Input value={d.close} onChange={(e) => { setD((x) => ({ ...x, close: e.target.value })); clear("close"); }} inputMode="numeric" placeholder="17:00" />
                </Field>
              </div>
              <Field id="f-days" label="วันที่เปิด" group error={errors.days}>
                <div className="nxsn-tgt">
                  {WEEK_BUTTONS.map(({ day, label }) => (
                    <button key={day} type="button" className="nxsn-pick" aria-pressed={d.days.includes(day)}
                      onClick={() => { setD((x) => ({ ...x, days: x.days.includes(day) ? x.days.filter((v) => v !== day) : [...x.days, day] })); clear("days"); }}>{label}</button>
                  ))}
                </div>
              </Field>
              <p className="nxsn-foot">ใช้กับทุกจอของสาขานี้ ยกเว้นจอที่ตั้งเวลาเอง · จอที่ไม่ขึ้นภายใน 30 นาทีหลังเวลาเปิดจะถูกนับว่า &quot;หลุด&quot; · วันหยุดองค์กรใช้จากหน้าตั้งค่า Service Desk</p>
              <div className="nxsn-acts-end">
                <button type="button" className="nx-chip" onClick={() => void guardClose(false, () => onClose())}>ยกเลิก</button>
                <button type="submit" className="nxsn-go" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
