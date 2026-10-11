"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createSim, updateSim, type SimInput } from "@/lib/actions/sim";
import { NX_DIALOG } from "@/components/design/design-actions";
import type { SimRow } from "./types";

export type SimAssetOption = { id: number; assetId: string; deviceName: string | null; brand: string | null; categoryName: string; where?: string | null };

const SIM_TYPES = ["เติมเงิน", "รายเดือน", "รายปี"];
// เครือข่ายผู้ให้บริการมือถือหลักในไทย — ยังพิมพ์ชื่อเองได้ (allowCreate ค่าเริ่มต้นของ Combobox)
// เผื่อ MVNO อื่นๆ ที่ไม่อยู่ในรายการ
const CARRIER_OPTIONS = ["AIS", "dtac", "True", "NT"];
const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "active", label: "ใช้งานอยู่" },
  { value: "spare", label: "สำรอง" },
  { value: "inactive", label: "ปิดใช้งาน" },
  { value: "lost", label: "สูญหาย" },
];

type Draft = {
  phoneNumber: string; imei: string; carrier: string; simType: string; packageName: string;
  monthlyPrice: string; billingCycle: string; expiryDate: string; companyOwned: boolean;
  status: string; holder: Emp | null; assetId: string; notes: string;
};

const BLANK: Draft = {
  phoneNumber: "", imei: "", carrier: "", simType: "", packageName: "", monthlyPrice: "",
  billingCycle: "", expiryDate: "", companyOwned: true, status: "active", holder: null, assetId: "", notes: "",
};

function draftFromInitial(initial: SimRow | null): Draft {
  return initial
    ? {
        phoneNumber: initial.phoneNumber, imei: initial.imei ?? "", carrier: initial.carrier ?? "",
        simType: initial.simType ?? "", packageName: initial.packageName ?? "",
        monthlyPrice: initial.monthlyPrice != null ? String(initial.monthlyPrice) : "",
        billingCycle: initial.billingCycle ?? "", expiryDate: initial.expiryDate ?? "",
        companyOwned: initial.companyOwned, status: initial.status,
        holder: initial.holderEmployee ? { id: initial.holderEmployee.id, fullName: initial.holderEmployee.fullName, department: null } : null,
        assetId: initial.asset ? String(initial.asset.id) : "", notes: initial.notes ?? "",
      }
    : BLANK;
}

export function SimDialog({
  open, onOpenChange, initial, assetOptions, onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: SimRow | null;
  assetOptions: SimAssetOption[];
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [pending, start] = useTransition();
  const [phoneError, setPhoneError] = useState<string | undefined>();
  const { confirm, dialog: confirmDialog } = useConfirm();

  useEffect(() => {
    if (!open) return;
    setDraft(draftFromInitial(initial));
  }, [open, initial]);

  const isDirty = open && JSON.stringify(draft) !== JSON.stringify(draftFromInitial(initial));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // ตอนแก้ไข ต้องเผื่อ option ของอุปกรณ์ที่ผูกอยู่แล้วไว้ด้วย ไม่งั้นหายไปจาก dropdown เพราะ listUnlinkedSimAssets กรองเฉพาะที่ยังว่าง
  const options = initial?.asset && !assetOptions.some((a) => a.id === initial.asset!.id)
    ? [{ id: initial.asset.id, assetId: initial.asset.assetId, deviceName: initial.asset.deviceName, brand: null, categoryName: "" }, ...assetOptions]
    : assetOptions;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.phoneNumber.trim()) { setPhoneError("กรุณากรอกเบอร์ซิม"); return; }
    setPhoneError(undefined);
    const input: SimInput = {
      phoneNumber: draft.phoneNumber.trim(), imei: draft.imei.trim() || null, carrier: draft.carrier.trim() || null,
      simType: draft.simType || null, packageName: draft.packageName.trim() || null,
      monthlyPrice: draft.monthlyPrice.trim() ? Number(draft.monthlyPrice) : null,
      billingCycle: draft.billingCycle || null, expiryDate: draft.expiryDate || null,
      companyOwned: draft.companyOwned, status: draft.status,
      holderEmployeeId: draft.holder?.id ?? null, assetId: draft.assetId ? Number(draft.assetId) : null,
      notes: draft.notes.trim() || null,
    };
    start(async () => {
      const res = initial ? await updateSim(initial.id, input) : await createSim(input);
      if (!res.success) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(initial ? "แก้ไขซิมแล้ว" : "เพิ่มซิมแล้ว");
      onOpenChange(false);
      onSaved();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={NX_DIALOG}>
        <DialogHeader><DialogTitle>{initial ? "แก้ไขซิม" : "เพิ่มซิม"}</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="เบอร์ซิม" required error={phoneError}>
              <Input value={draft.phoneNumber} onChange={(e) => { setDraft((d) => ({ ...d, phoneNumber: e.target.value })); if (phoneError) setPhoneError(undefined); }} placeholder="เช่น 081-234-5678" />
            </Field>
            <Field label="ผู้ให้บริการ"><Combobox value={draft.carrier} onChange={(v) => setDraft((d) => ({ ...d, carrier: v }))} options={CARRIER_OPTIONS} placeholder="เลือก/พิมพ์ผู้ให้บริการ" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ประเภทซิม">
              <Select value={draft.simType} onChange={(e) => setDraft((d) => ({ ...d, simType: e.target.value }))}>
                <option value="">— ไม่ระบุ —</option>
                {SIM_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="สถานะ">
              <Select value={draft.status} onChange={(e) => setDraft((d) => ({ ...d, status: e.target.value }))}>
                {STATUS_OPTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="โปรโมชั่น/แพ็กเกจ" hint="ไม่บังคับ"><Input value={draft.packageName} onChange={(e) => setDraft((d) => ({ ...d, packageName: e.target.value }))} placeholder="เช่น เน็ตไม่อั้น 300 บาท" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ราคา/รอบบิล (บาท)" hint="ไม่บังคับ"><Input type="number" value={draft.monthlyPrice} onChange={(e) => setDraft((d) => ({ ...d, monthlyPrice: e.target.value }))} placeholder="0.00" /></Field>
            <Field label="รอบบิล" hint="ไม่บังคับ">
              <Select value={draft.billingCycle} onChange={(e) => setDraft((d) => ({ ...d, billingCycle: e.target.value }))}>
                <option value="">— ไม่ระบุ —</option>
                <option value="monthly">รายเดือน</option>
                <option value="yearly">รายปี</option>
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="วันหมดอายุ/ต่ออายุ" hint="ไม่บังคับ"><DatePicker value={draft.expiryDate} onChange={(v) => setDraft((d) => ({ ...d, expiryDate: v }))} /></Field>
            <Field label="เจ้าของซิม">
              <Select value={draft.companyOwned ? "1" : "0"} onChange={(e) => setDraft((d) => ({ ...d, companyOwned: e.target.value === "1" }))}>
                <option value="1">บริษัท</option>
                <option value="0">ส่วนตัว</option>
              </Select>
            </Field>
          </div>
          <Field label="ผู้ถือครอง" hint="ไม่บังคับ — ค้นหาจากรายชื่อพนักงาน">
            <EmployeeCombobox value={draft.holder} onChange={(emp) => setDraft((d) => ({ ...d, holder: emp }))} allowCustom={false} placeholder="เลือกผู้ถือครอง..." />
          </Field>
          <Field label="ผูกกับอุปกรณ์" hint="ไม่บังคับ — เฉพาะมือถือ/แท็บเล็ต/อุปกรณ์เครือข่ายที่ยังไม่มีซิม">
            <Select value={draft.assetId} onChange={(e) => setDraft((d) => ({ ...d, assetId: e.target.value }))}>
              <option value="">— ไม่ผูกอุปกรณ์ (เบอร์ลอย) —</option>
              {options.map((a) => (
                <option key={a.id} value={a.id}>{a.assetId}{a.deviceName ? ` · ${a.deviceName}` : a.brand ? ` · ${a.brand}` : ""}{a.where ? ` — ${a.where}` : ""}</option>
              ))}
            </Select>
          </Field>
          <Field label="IMEI" hint="ไม่บังคับ"><Input value={draft.imei} onChange={(e) => setDraft((d) => ({ ...d, imei: e.target.value }))} /></Field>
          <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={draft.notes} onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))} rows={2} /></Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>{initial ? "บันทึก" : "เพิ่ม"}</Button>
        </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
