"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate } from "@/lib/utils";
import { createLicenseAddon, updateLicenseAddon, type AddonInput } from "@/lib/actions/software";
import { addonBase, addonYearly, type AddonRow } from "@/lib/software/addons.pure";
import { NX_DIALOG } from "@/components/design/design-actions";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/software/nx-software-dialogs.css";
import { VAT_PERCENT } from "@/lib/software/annual-cost";

/** แผนที่แพ็กเสริมผูกได้ — สิทธิ์ของแผนเอง (ไม่รวมแพ็กเสริม) ใช้โชว์ "สิทธิ์รวม" ระหว่างกรอก */
export type AddonPlanOption = { id: number; name: string; baseTotal: number | null; endISO: string | null };

const CYCLES = [["free", "ไม่มีค่าใช้จ่าย"], ["once", "ครั้งเดียว"], ["annual", "รายปี"], ["monthly", "รายเดือน"]] as const;
const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;

/** หน้าต่างเพิ่ม/แก้ไขแพ็กเกจเสริม — แบบ: docs/mockups/software-addons-nx.html (จอ "หน้าต่างแพ็กเสริม") */
export function LicenseAddonDialog({ open, onOpenChange, softwareName, plans, addon, todayISO }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  softwareName: string;
  /** แผนของใบ (แผนแรก = แผนหลัก) */
  plans: AddonPlanOption[];
  /** ส่งมา = แก้ไข */
  addon?: AddonRow;
  todayISO: string;
}) {
  const router = useRouter();
  const editing = !!addon;
  const [pending, start] = useTransition();
  const [f, setF] = useState(() => ({
    planId: addon?.licenseId ?? plans[0]?.id,
    name: addon?.name ?? "",
    kind: addon?.kind ?? "seats",
    quantity: addon?.quantity != null ? String(addon.quantity) : "",
    unit: addon?.unit ?? "",
    billingCycle: addon?.billingCycle ?? "annual",
    priceMode: addon?.priceMode ?? "flat",
    price: addon?.price != null ? String(addon.price) : "",
    priceIncludesVat: addon?.priceIncludesVat ?? false,
    startDate: addon?.startISO ?? todayISO,
    followMainExpiry: addon?.followMainExpiry ?? true,
    expiryDate: addon?.expiryISO ?? "",
    notes: addon?.notes ?? "",
  }));
  const [initialF] = useState(f);
  const [errors, setErrors] = useState<Partial<Record<"name" | "quantity" | "price" | "expiryDate", string>>>({});
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((s) => ({ ...s, [k]: v })); if (k in errors) setErrors((e) => ({ ...e, [k]: undefined })); };
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(open && JSON.stringify(f) !== JSON.stringify(initialF), confirm);

  const plan = plans.find((p) => p.id === f.planId) ?? plans[0];
  const seats = f.kind === "seats";
  const free = f.billingCycle === "free";
  const qty = f.quantity.trim() === "" ? null : Number(f.quantity);
  const price = f.price.trim() === "" ? null : Number(f.price);
  const unitWord = seats ? "ที่นั่ง" : f.unit.trim() || "หน่วย";
  // สูตรเดียวกับที่หน้าใบสิทธิ์ใช้ (lib/software/addons.pure.ts)
  const costRow = { billingCycle: f.billingCycle, priceMode: f.priceMode, price, quantity: qty, priceIncludesVat: f.priceIncludesVat };
  const base = addonBase(costRow);
  const yearly = addonYearly(costRow);
  const baseSeats = plan?.baseTotal ?? 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const err: typeof errors = {};
    if (!f.name.trim()) err.name = "กรุณาระบุชื่อแพ็กเสริม";
    if (qty != null && (!Number.isInteger(qty) || qty < 1)) err.quantity = "จำนวนต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป";
    else if (seats && qty == null) err.quantity = "กรุณาระบุจำนวนที่นั่งที่เพิ่ม";
    else if (!free && f.priceMode === "unit" && qty == null) err.quantity = "คิดราคาต่อหน่วยต้องระบุจำนวน";
    if (!free && (price == null || !(price >= 0))) err.price = "กรุณาระบุราคา";
    if (!f.followMainExpiry && !f.expiryDate) err.expiryDate = "กรุณาระบุวันหมดอายุ";
    setErrors(err);
    if (Object.keys(err).length) return;
    const payload: AddonInput = {
      name: f.name, kind: f.kind, quantity: qty, unit: f.unit, billingCycle: f.billingCycle, priceMode: f.priceMode,
      price, priceIncludesVat: f.priceIncludesVat, startDate: f.startDate || null, followMainExpiry: f.followMainExpiry,
      expiryDate: f.followMainExpiry ? null : f.expiryDate || null, notes: f.notes,
    };
    start(async () => {
      const r = editing ? await updateLicenseAddon(addon!.id, payload) : await createLicenseAddon(plan!.id, payload);
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      toast.success(editing ? "บันทึกแพ็กเสริมแล้ว" : "เพิ่มแพ็กเสริมแล้ว");
      onOpenChange(false);
      router.refresh();
    });
  }

  const seg = <K extends "kind" | "billingCycle" | "priceMode" | "followMainExpiry">(k: K, opts: readonly (readonly [(typeof f)[K], string])[]) => (
    <div className="nxsf-seg full">
      {opts.map(([v, l]) => (
        <button key={String(v)} type="button" aria-pressed={f[k] === v} onClick={() => set(k, v)}>{l}</button>
      ))}
    </div>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
        <DialogContent className={cn(NX_DIALOG, "nxpw nxsf max-w-[640px]")}>
          <DialogHeader>
            <DialogTitle>{editing ? "แก้ไขแพ็กเกจเสริม" : "เพิ่มแพ็กเกจเสริม"}</DialogTitle>
            <DialogDescription>
              {softwareName} · ต่อจาก{plans.length > 1 ? `แผน ${plan?.name}` : "แพ็กหลัก"}{plan?.baseTotal != null ? ` (${plan.baseTotal} ที่นั่ง)` : ""}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="contents" noValidate>
            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>แพ็กเกจเสริม</h3></div>
              {/* ใบที่มีหลายแผน (เช่น M365 Basic + Standard): ที่นั่งที่เพิ่มเข้าเฉพาะแผนที่เลือก · แก้ไขแล้วย้ายแผนไม่ได้ */}
              {plans.length > 1 && !editing && (
                <Field label="เพิ่มให้แผน">
                  <Select value={f.planId ?? ""} onChange={(e) => set("planId", Number(e.target.value))}>
                    {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="ชื่อแพ็กเสริม" required error={errors.name} hint="เขียนตามที่ผู้ขายเรียก จะได้เทียบกับใบเสร็จได้">
                <Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น เพิ่มผู้ใช้งาน 10 คน" />
              </Field>
              <Field label="แพ็กนี้เพิ่มอะไร" group hint={seats ? "ที่นั่งที่เพิ่มรวมกับแพ็กหลัก ใช้ร่วมกันได้ ไม่ต้องแบ่งคน" : "เช่น ช่องทางการเงิน พื้นที่เก็บข้อมูล โมดูลเสริม ไม่กระทบจำนวนที่นั่ง"}>
                {seg("kind", [["seats", "เพิ่มที่นั่ง"], ["other", "เพิ่มอย่างอื่น"]] as const)}
              </Field>
              {seats ? (
                <Field label="จำนวนที่นั่งที่เพิ่ม" required error={errors.quantity}>
                  <Input type="number" min={1} value={f.quantity} onChange={(e) => set("quantity", e.target.value)} placeholder="เช่น 10" />
                </Field>
              ) : (
                <div className="nxsf-unit">
                  <Field label="จำนวน" error={errors.quantity} hint="ไม่บังคับ">
                    <Input type="number" min={1} value={f.quantity} onChange={(e) => set("quantity", e.target.value)} placeholder="เช่น 25" />
                  </Field>
                  <Field label="หน่วย">
                    <Input value={f.unit} onChange={(e) => set("unit", e.target.value)} placeholder="เช่น ช่องทาง" />
                  </Field>
                </div>
              )}
              {seats && (
                <div className="nxsf-pool" aria-live="polite">
                  <div><b>{baseSeats}</b><span>{plans.length > 1 ? `แผน ${plan?.name}` : "แพ็กหลัก"}</span></div>
                  <div><b>+{qty ?? 0}</b><span>แพ็กเสริมนี้</span></div>
                  <div><b>{baseSeats + (qty ?? 0)}</b><span>สิทธิ์รวม{editing ? " (ไม่รวมแพ็กเสริมอื่น)" : ""}</span></div>
                </div>
              )}
            </section>

            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>ราคา</h3></div>
              <Field label="รอบการจ่าย" group>{seg("billingCycle", CYCLES)}</Field>
              {!free && (
                <>
                  <div className="nxpw-g2">
                    <Field label="คิดราคา" group>{seg("priceMode", [["flat", "เหมาทั้งแพ็ก"], ["unit", `ต่อ${unitWord}`]] as const)}</Field>
                    <Field label={f.priceMode === "flat" ? "ราคาทั้งแพ็ก (บาท)" : `ราคาต่อ${unitWord} (บาท)`} required error={errors.price}
                      hint={f.billingCycle === "monthly" ? "ต่อเดือน" : f.billingCycle === "annual" ? "ต่อปี" : "จ่ายครั้งเดียว"}>
                      <Input type="number" min={0} value={f.price} onChange={(e) => set("price", e.target.value)} placeholder="เช่น 1200" />
                    </Field>
                  </div>
                  <label className="nxsf-vat">
                    <input type="checkbox" checked={f.priceIncludesVat} onChange={(e) => set("priceIncludesVat", e.target.checked)} />
                    <span>ราคานี้รวม VAT แล้ว<small>ระบบหัก VAT {VAT_PERCENT}% ออกก่อนคิดค่าใช้จ่ายต่อปี</small></span>
                  </label>
                </>
              )}
            </section>

            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>อายุสิทธิ์</h3></div>
              <div className="nxpw-g2">
                <Field label="วันเริ่ม"><DatePicker value={f.startDate} onChange={(v) => set("startDate", v)} /></Field>
                <Field label="วันหมดอายุ" group
                  hint={f.followMainExpiry ? (plan?.endISO ? `${formatDate(plan.endISO)} · เลื่อนตามเมื่อต่ออายุแพ็กหลัก` : "แพ็กหลักไม่มีวันหมดอายุ") : undefined}>
                  {seg("followMainExpiry", [[true, "พร้อมแพ็กหลัก"], [false, "กำหนดเอง"]] as const)}
                </Field>
              </div>
              {!f.followMainExpiry && (
                <Field label="หมดอายุวันที่" required error={errors.expiryDate}>
                  <DatePicker value={f.expiryDate} onChange={(v) => set("expiryDate", v)} />
                </Field>
              )}
              <Field label="หมายเหตุ"><Textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="ไม่บังคับ" /></Field>
            </section>

            <div className="nxpw-foot">
              <div className="nxpw-out">
                {seats ? <span>สิทธิ์รวม <b>{baseSeats + (qty ?? 0)}</b> ที่นั่ง</span> : qty != null ? <span><b>{qty}</b> {f.unit}</span> : null}
                {free ? <span>ไม่มีค่าใช้จ่าย</span>
                  : yearly != null ? <span>ค่าต่อปี <b>{baht(yearly)}</b>{f.billingCycle === "monthly" && ` (${baht(base)} × 12)`} ก่อน VAT</span>
                    : base > 0 ? <span>จ่ายครั้งเดียว <b>{baht(base)}</b> ก่อน VAT</span> : <span>ยังไม่ได้ระบุราคา</span>}
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>{editing ? "บันทึกการแก้ไข" : "เพิ่มแพ็กเสริม"}</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
