"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Button } from "@/components/ui/button";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";
import { WIFI_SECURITIES, WIFI_SECURITY_LABEL, type WifiSecurity } from "@/lib/network/wifi.pure";
import type { WifiRow, WifiSiteOption } from "@/lib/network/wifi-load";
import type { WifiInput } from "@/lib/actions/wifi";

type Draft = { siteId: string; ssid: string; security: WifiSecurity; password: string; hidden: boolean; isGuest: boolean; note: string; changedAt: string };

function draftOf(net: WifiRow | null, siteId: number | null, today: string): Draft {
  return net
    ? { siteId: String(net.siteId), ssid: net.ssid, security: net.security, password: "", hidden: net.hidden, isGuest: net.isGuest, note: net.note ?? "", changedAt: net.changedAt ?? "" }
    : { siteId: siteId ? String(siteId) : "", ssid: "", security: "WPA2", password: "", hidden: false, isGuest: false, note: "", changedAt: today };
}

/** เพิ่ม/แก้วง WiFi — แก้ไข: ช่องรหัสว่าง = ใช้รหัสเดิม (ไม่ส่งรหัสเดิมลงเบราว์เซอร์) · ลบอยู่ที่ปุ่มในหน้าต่างนี้ */
export function WifiNetworkDialog({
  open, onOpenChange, net, defaultSiteId, sites, today, canDelete, onSubmit, onDelete,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  net: WifiRow | null;
  defaultSiteId: number | null;
  sites: WifiSiteOption[];
  today: string;
  canDelete: boolean;
  onSubmit: (input: WifiInput) => Promise<string | null>;
  onDelete: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(net, defaultSiteId, today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (!open) return;
    setDraft(draftOf(net, defaultSiteId, today));
    setErrors({});
  }, [open, net, defaultSiteId, today]);

  const isDirty = open && JSON.stringify(draft) !== JSON.stringify(draftOf(net, defaultSiteId, today));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const open_ = draft.security === "OPEN";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!draft.siteId) errs.siteId = "กรุณาเลือกสาขา";
    if (!draft.ssid.trim()) errs.ssid = "กรุณากรอกชื่อวง (SSID)";
    else if (draft.ssid.trim().length > 32) errs.ssid = "ชื่อวง WiFi ยาวได้ไม่เกิน 32 ตัวอักษร";
    if (!open_) {
      if (!net && !draft.password) errs.password = "กรุณากรอกรหัส WiFi";
      else if (draft.password && draft.password.length < 8) errs.password = "รหัส WiFi ต้องยาวอย่างน้อย 8 ตัวอักษร";
      else if (draft.password.length > 63) errs.password = "รหัส WiFi ยาวได้ไม่เกิน 63 ตัวอักษร";
    }
    setErrors(errs);
    if (Object.keys(errs).length) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const err = await onSubmit({
        siteId: Number(draft.siteId), ssid: draft.ssid, security: draft.security,
        password: open_ ? "" : net && !draft.password ? undefined : draft.password,
        hidden: draft.hidden, isGuest: draft.isGuest, note: draft.note || null, passwordChangedAt: draft.changedAt,
      });
      if (err) setErrors({ form: err });
    });
  }

  // ถามก่อนแล้วค่อยเริ่ม transition — confirm() ใน startTransition ทำให้หน้าต่างยืนยันไม่ขึ้น (React 19)
  async function remove() {
    const ok = await confirm({ title: `ลบวง ${net?.ssid}?`, description: "ลบออกจากทะเบียนถาวร ประวัติการดูรหัสยังอยู่ใน Audit log", confirmLabel: "ลบวงนี้", tone: "destructive" });
    if (ok) start(async () => { await onDelete(); });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>{net ? `แก้ไขวง ${net.ssid}` : "เพิ่มวง WiFi"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            {errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}
            <Field id="f-siteId" label="สาขา" required error={errors.siteId}>
              <Select value={draft.siteId} onChange={(e) => set("siteId", e.target.value)}>
                <option value="">— เลือกสาขา —</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="f-ssid" label="ชื่อวง (SSID)" required error={errors.ssid}>
                <Input value={draft.ssid} onChange={(e) => set("ssid", e.target.value)} autoComplete="off" spellCheck={false} />
              </Field>
              <Field label="ความปลอดภัย">
                <Select value={draft.security} onChange={(e) => set("security", e.target.value as WifiSecurity)}>
                  {WIFI_SECURITIES.map((s) => <option key={s} value={s}>{WIFI_SECURITY_LABEL[s]}</option>)}
                </Select>
              </Field>
            </div>
            {!open_ && (
              <Field id="f-password" label="รหัส WiFi" required={!net} error={errors.password} hint={net ? "เว้นว่าง = ใช้รหัสเดิม · กรอกใหม่ = วันที่เปลี่ยนรหัสเป็นวันนี้" : "8–63 ตัวอักษร"}>
                <Input type="password" value={draft.password} onChange={(e) => set("password", e.target.value)} autoComplete="new-password" spellCheck={false} />
              </Field>
            )}
            {!open_ && (
              <Field label="วันที่เปลี่ยนรหัสล่าสุด" hint="ใช้บอกอายุรหัส — ใช้มาเกิน 1 ปีจะขึ้นว่าควรเปลี่ยน">
                <DatePicker value={draft.changedAt} onChange={(v) => set("changedAt", v)} max={today} />
              </Field>
            )}
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5" checked={draft.isGuest} onChange={(e) => set("isGuest", e.target.checked)} />วงแขก</label>
              <label className="flex min-h-11 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5" checked={draft.hidden} onChange={(e) => set("hidden", e.target.checked)} />ซ่อนชื่อวง (ไม่กระจาย SSID)</label>
            </div>
            <Field label="หมายเหตุ" hint="ไม่บังคับ เช่น ใช้ที่ไหน ตั้งผ่าน controller ตัวไหน">
              <Textarea value={draft.note} onChange={(e) => set("note", e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            {net && canDelete && <Button type="button" variant="ghost" className="mr-auto text-destructive" onClick={remove} disabled={pending}>ลบวงนี้</Button>}
            <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{net ? "บันทึก" : "เพิ่มวง"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
