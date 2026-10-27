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
import type { SignagePageData } from "@/lib/signage/signage-load";
import { isHttpsUrl } from "@/lib/signage/signage-validate";
import { shortBranch } from "@/lib/signage/signage-view.pure";
import { savePreset } from "@/lib/actions/signage";

type Draft = { id: number | null; name: string; minutes: number; urls: Record<number, string> };

function draftOf(data: SignagePageData, id: number | null): Draft {
  const p = id !== null ? data.presets.find((x) => x.id === id) : undefined;
  if (!p) return { id: null, name: "ต้อนรับแขกเยี่ยมชม", minutes: 120, urls: {} };
  return { id: p.id, name: p.name, minutes: p.defaultMinutes, urls: Object.fromEntries(p.items.map((i) => [i.screenId, i.url])) };
}

/**
 * ตั้งค่าโหมดเฉพาะกิจ (ชุดโหมดแขก) — แต่ละชุด = จอ → หน้าเว็บที่จะเปิดแทนสื่อปกติ + ระยะเวลาเริ่มต้น
 * จอที่เว้นลิงก์ว่าง = ไม่อยู่ในชุด (เล่นสื่อปกติต่อ) · ระบบยังไม่มีปุ่มลบชุด (ไม่มี action)
 */
export function SignageGuestDialog({ open, data, onClose, onDone }: { open: boolean; data: SignagePageData; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState<Draft>(() => draftOf(data, data.override?.presetId ?? data.presets[0]?.id ?? null));
  const [base, setBase] = useState<Draft>(d);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dataRef = useRef(data);
  useEffect(() => { dataRef.current = data; });

  // รีเซ็ตเมื่อเปิดเท่านั้น — หน้ารีเฟรชเองจากเรียลไทม์ระหว่างกรอกต้องไม่ล้างสิ่งที่พิมพ์
  useEffect(() => {
    if (!open) return;
    const cur = dataRef.current;
    const x = draftOf(cur, cur.override?.presetId ?? cur.presets[0]?.id ?? null);
    setD(x); setBase(x); setErrors({}); setBusy(false);
  }, [open]);

  const isDirty = open && JSON.stringify(d) !== JSON.stringify(base);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function switchPreset(v: string) {
    const x = draftOf(data, v === "new" ? null : Number(v));
    if (v === "new") x.name = "";
    setD(x); setBase(x); setErrors({});
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const items = data.screens.flatMap((s) => { const u = (d.urls[s.id] ?? "").trim(); return u ? [{ screenId: s.id, url: u }] : []; });
    const errs: Record<string, string> = {};
    if (!d.name.trim()) errs.name = "ใส่ชื่อชุด";
    if (items.length === 0) errs.items = "ใส่ลิงก์ให้อย่างน้อย 1 จอ";
    else if (items.some((i) => !isHttpsUrl(i.url))) errs.items = "ลิงก์ทุกจอต้องขึ้นต้นด้วย https://";
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    setBusy(true);
    const r = await savePreset({ id: d.id ?? undefined, name: d.name, items, defaultMinutes: d.minutes });
    setBusy(false);
    if (!r.ok) {
      const fe = { ...(r.fieldErrors ?? {}) };
      if (!Object.keys(fe).length) fe.form = r.error ?? "บันทึกไม่สำเร็จ";
      setErrors(fe); focusFirstError(fe, { summaryRef });
      return;
    }
    toast.success("บันทึกชุดโหมดแขกแล้ว");
    onDone();
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!busy) void guardClose(v, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} nxsn-dc`}>
          <DialogHeader><DialogTitle>ตั้งค่าโหมดเฉพาะกิจ</DialogTitle></DialogHeader>
          <form onSubmit={save} className="nxsn-dl" noValidate>
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="nxsn-bad">{errors.form}</p>}
            <div className="nxsn-two">
              <Field label="ชุด">
                <Select value={d.id === null ? "new" : String(d.id)} onChange={(e) => switchPreset(e.target.value)}>
                  {data.presets.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
                  <option value="new">+ ชุดใหม่</option>
                </Select>
              </Field>
              <Field id="f-name" label="ชื่อชุด" required error={errors.name}>
                <Input value={d.name} onChange={(e) => setD((x) => ({ ...x, name: e.target.value }))} placeholder="เช่น ต้อนรับแขกเยี่ยมชม" maxLength={80} />
              </Field>
            </div>
            <Field id="f-defaultMinutes" label="ระยะเวลาเริ่มต้นเมื่อเปิด" group error={errors.defaultMinutes}>
              <div className="nx-seg" role="group" aria-label="ระยะเวลาเริ่มต้น">
                {[[30, "30 นาที"], [120, "2 ชั่วโมง"]].map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={d.minutes === v} onClick={() => setD((x) => ({ ...x, minutes: v as number }))}>{l}</button>
                ))}
              </div>
            </Field>
            <Field id="f-items" label="หน้าเว็บที่จะเปิดบนแต่ละจอ (เว้นว่าง = จอนั้นเล่นสื่อปกติ)" group error={errors.items}
              hint="ต้องเปิดได้โดยไม่ต้องล็อกอิน และขึ้นต้นด้วย https:// · คนที่เดินผ่านจอจะเห็นทุกอย่างในหน้านั้น">
              <div className="nxsn-scrs" style={{ maxHeight: 360 }}>
                {data.screens.length === 0 && <span className="nxsn-hint">ยังไม่มีจอ — เพิ่มจอก่อน</span>}
                {data.screens.map((s) => (
                  <label key={s.id} className="nxsn-glrow">
                    <span title={`${s.name} · ${s.siteName}`}>{s.name} · {shortBranch(s.siteName)}</span>
                    <Input
                      value={d.urls[s.id] ?? ""} placeholder="https://…" inputMode="url" autoComplete="off" spellCheck={false}
                      aria-label={`ลิงก์สำหรับจอ ${s.name}`}
                      onChange={(e) => { const v = e.target.value; setD((x) => ({ ...x, urls: { ...x.urls, [s.id]: v } })); }}
                    />
                  </label>
                ))}
              </div>
            </Field>
            <div className="nxsn-acts-end">
              <button type="button" className="nx-chip" onClick={() => void guardClose(false, () => onClose())}>ยกเลิก</button>
              <button type="submit" className="nxsn-go" disabled={busy}>{busy ? "กำลังบันทึก…" : "บันทึกชุด"}</button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
