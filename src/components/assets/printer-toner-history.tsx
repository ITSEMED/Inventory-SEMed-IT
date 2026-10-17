"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate, formatCurrency, daysUntil } from "@/lib/utils";
import { addTonerReplacement, deleteTonerReplacement } from "@/lib/actions/printer-toner";
import { listTonerCartridgeModels, searchItDeptEmployees } from "@/lib/actions/lookups";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { QuickAddPopover } from "@/components/ui/quick-add-popover";
import { createEmployee } from "@/lib/actions/masterdata";
import { createVendor } from "@/lib/actions/vendor";
import { NX_DLG } from "@/styles/nx-fonts";

type Option = { id: number; name: string };
type TicketOption = { id: number; ticketNo: string };

export type TonerHistoryItem = {
  id: number;
  replacedDate: string;
  cartridgeModel: string | null;
  color: string | null;
  quantity: number;
  serialNo: string | null;
  price: number | null;
  pageCount: number | null;
  vendorName: string | null;
  performerName: string | null;
  repairTicketNo: string | null;
  notes: string | null;
};

const emptyForm = {
  replacedDate: "",
  cartridgeModel: "",
  color: "",
  quantity: "1",
  serialNo: "",
  price: "",
  pageCount: "",
  vendorId: "",
  repairTicketId: "",
  notes: "",
};

export function PrinterTonerHistory({
  assetId, history, vendors, openTickets,
}: {
  assetId: number;
  history: TonerHistoryItem[];
  vendors: Option[];
  openTickets: TicketOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [performedByEmp, setPerformedByEmp] = useState<Emp | null>(null);
  const [vendorOptions, setVendorOptions] = useState<Option[]>(vendors);
  const [pending, startTransition] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [cartridgeModels, setCartridgeModels] = useState<string[]>([]);
  const [dateError, setDateError] = useState("");
  useEffect(() => { listTonerCartridgeModels().then(setCartridgeModels).catch(() => {}); }, []);

  const totalCost = history.reduce((s, h) => s + (h.price ?? 0), 0);
  const totalCartridges = history.reduce((s, h) => s + (h.quantity ?? 0), 0);

  function update<K extends keyof typeof emptyForm>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const isDirty = open && (
    (Object.keys(emptyForm) as (keyof typeof emptyForm)[]).some((k) => form[k] !== emptyForm[k]) ||
    performedByEmp !== null
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.replacedDate) { setDateError("กรุณาระบุวันที่เปลี่ยนหมึก"); return; }
    setDateError("");
    startTransition(async () => {
      const res = await addTonerReplacement({
        assetId,
        replacedDate: form.replacedDate,
        cartridgeModel: form.cartridgeModel || null,
        color: form.color || null,
        quantity: form.quantity ? Number(form.quantity) : 1,
        serialNo: form.serialNo || null,
        price: form.price ? Number(form.price) : null,
        pageCount: form.pageCount ? Number(form.pageCount) : null,
        vendorId: form.vendorId ? Number(form.vendorId) : null,
        performedBy: performedByEmp?.id ?? null,
        repairTicketId: form.repairTicketId ? Number(form.repairTicketId) : null,
        notes: form.notes || null,
      });
      if (res.success) {
        toast.success("บันทึกการเปลี่ยนหมึกแล้ว");
        setOpen(false);
        setForm(emptyForm);
        setPerformedByEmp(null);
        router.refresh();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  async function remove(id: number) {
    if (!(await confirm({ title: "ยืนยันลบประวัติการเปลี่ยนหมึกนี้?", description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
    startTransition(async () => {
      const res = await deleteTonerReplacement(id, assetId);
      if (res.success) { toast.success("ลบประวัติแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  // แบบ B "ตลับหมึก" (docs/mockups/asset-item-panels-nx-minimal-b.html): ช่องตลับตามสีที่เครื่องนี้เคยเปลี่ยน
  // แต่ละช่อง = ครั้งล่าสุดของสีนั้น + พิมพ์ไปแล้วกี่แผ่นตั้งแต่นั้น (จากมิเตอร์ที่กรอกตอนเปลี่ยน) · รายการเต็มอยู่ข้างล่าง
  const INK = [["Black", "k"], ["Cyan", "c"], ["Magenta", "m"], ["Yellow", "y"]] as const;
  const inkClass = (color: string | null) => INK.find(([name]) => name === color)?.[1] ?? "k";
  const latestMeter = history.find((h) => h.pageCount != null)?.pageCount ?? null;
  const carts = INK.map(([name, cls]) => {
    const rows = history.filter((h) => h.color === name); // history เรียงใหม่→เก่า
    const last = rows[0];
    if (!last) return null;
    const since = daysUntil(last.replacedDate);
    const prev = rows[1];
    return {
      name, cls, last, count: rows.reduce((t, r) => t + (r.quantity || 1), 0),
      daysSince: since == null ? null : Math.max(0, -since),
      printed: latestMeter != null && last.pageCount != null ? latestMeter - last.pageCount : null,
      prevYield: prev && prev.pageCount != null && last.pageCount != null ? last.pageCount - prev.pageCount : null,
    };
  }).filter((x): x is NonNullable<typeof x> => x != null);

  return (
    <>
      {confirmDialog}
      <div className="nxai-sech">
        <h2>ตลับหมึก</h2>
        <small>
          {history.length === 0 ? "ยังไม่มีประวัติ"
            : [`ต้นทุนสะสม ${formatCurrency(totalCost)}`, `${totalCartridges} ตลับ`, latestMeter != null ? `มิเตอร์ล่าสุด ${latestMeter.toLocaleString("th-TH")} แผ่น` : null].filter(Boolean).join(" · ")}
        </small>
      </div>

      {history.length === 0 ? (
        <p className="nxai-empty">ยังไม่มีประวัติการเปลี่ยนหมึก บันทึกทุกครั้งที่เปลี่ยนเพื่อคิดต้นทุนหมึกและจำนวนแผ่นต่อตลับของเครื่องนี้</p>
      ) : (
        <>
          {carts.length > 0 && (
            <div className="nxai-carts">
              {carts.map((ct) => (
                <div key={ct.name} className={cn("nxai-cart", ct.cls)}>
                  <i>{ct.name}{ct.last.cartridgeModel ? ` · ${ct.last.cartridgeModel}` : ""}</i>
                  <b>{ct.daysSince != null ? `${ct.daysSince} วัน` : formatDate(ct.last.replacedDate)}{ct.daysSince != null && <small>ตั้งแต่เปลี่ยน</small>}</b>
                  <span>เปลี่ยน {formatDate(ct.last.replacedDate)}{ct.last.pageCount != null ? ` ที่ ${ct.last.pageCount.toLocaleString("th-TH")} แผ่น` : ""}</span>
                  <small>
                    เปลี่ยนมาแล้ว {ct.count} ตลับ
                    {ct.printed != null && ct.printed > 0 ? ` · พิมพ์ไปแล้ว ${ct.printed.toLocaleString("th-TH")} แผ่น` : ""}
                    {ct.prevYield != null && ct.prevYield > 0 ? ` · ตลับก่อนพิมพ์ได้ ${ct.prevYield.toLocaleString("th-TH")} แผ่น` : ""}
                  </small>
                </div>
              ))}
            </div>
          )}
          <details className="nxai-more" open={carts.length === 0 || history.length <= 6}>
            <summary>รายการเปลี่ยนทั้งหมด {history.length} ครั้ง</summary>
            <ul className="nxai-items">
              {history.map((h) => (
                <li key={h.id}>
                  <div className="nxai-item-m">
                    <p>
                      <span>{formatDate(h.replacedDate)}</span>
                      {h.color && <span className={cn("nxai-ink", inkClass(h.color))}>{h.color}</span>}
                      <span className="nxai-dim">{[h.cartridgeModel, h.quantity > 1 ? `${h.quantity} ตลับ` : null, h.price != null ? formatCurrency(h.price) : null].filter(Boolean).join(" · ")}</span>
                    </p>
                    <span>
                      {[
                        h.pageCount != null ? `มิเตอร์ ${h.pageCount.toLocaleString("th-TH")} แผ่น` : null, h.serialNo ? `S/N ${h.serialNo}` : null,
                        h.vendorName ? `ผู้จำหน่าย ${h.vendorName}` : null, h.performerName ? `ผู้ดำเนินการ ${h.performerName}` : null,
                        h.repairTicketNo ? `ใบซ่อม ${h.repairTicketNo}` : null,
                      ].filter(Boolean).join(" · ") || "ไม่มีรายละเอียดเพิ่ม"}
                    </span>
                    {h.notes && <span>หมายเหตุ: {h.notes}</span>}
                  </div>
                  {/* type="button" ห้ามตกหล่น — ปุ่มลบที่ไม่ระบุ type คือ submit ตามสเปก HTML
                      (บั๊กจริงแบบเดียวกันเคยสร้างใบซ่อมผิดเครื่องมาแล้วที่ open-repair-dialog.tsx) */}
                  <div className="nxai-row">
                    <button type="button" className="nxai-btn sm ghost danger" disabled={pending} onClick={() => remove(h.id)} aria-label={`ลบประวัติเปลี่ยนหมึกวันที่ ${formatDate(h.replacedDate)}`}>ลบ</button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      <div className="nxai-row"><button type="button" className="nxai-btn sm" onClick={() => setOpen(true)}>บันทึกการเปลี่ยนหมึก</button></div>

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>บันทึกการเปลี่ยนหมึก</DialogTitle>
            <DialogDescription>บันทึกการเปลี่ยนหมึก/ตลับ เพื่อคิดต้นทุนหมึกต่อเครื่อง</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="วันที่เปลี่ยน" required error={dateError} className="col-span-2">
              <DatePicker value={form.replacedDate} onChange={(v) => { update("replacedDate", v); if (dateError) setDateError(""); }} />
            </Field>
            <Field label="รุ่นหมึก/ตลับ">
              <Combobox value={form.cartridgeModel} onChange={(v) => update("cartridgeModel", v)} options={cartridgeModels} placeholder="เลือก/พิมพ์รุ่นหมึก เช่น TK-1175" />
            </Field>
            <Field label="สี">
              <Select value={form.color} onChange={(e) => update("color", e.target.value)}>
                <option value="">-</option>
                <option value="Black">Black</option>
                <option value="Cyan">Cyan</option>
                <option value="Magenta">Magenta</option>
                <option value="Yellow">Yellow</option>
              </Select>
            </Field>
            <Field label="จำนวน (ตลับ)">
              <Input type="number" inputMode="numeric" value={form.quantity} onChange={(e) => update("quantity", e.target.value)} />
            </Field>
            <Field label="ราคารวม">
              <Input type="number" inputMode="numeric" value={form.price} onChange={(e) => update("price", e.target.value)} />
            </Field>
            <Field label="S/N ตลับ">
              <Input value={form.serialNo} onChange={(e) => update("serialNo", e.target.value)} />
            </Field>
            <Field label="เลขมิเตอร์/จำนวนหน้า">
              <Input type="number" inputMode="numeric" value={form.pageCount} onChange={(e) => update("pageCount", e.target.value)} placeholder="ออปชัน" />
            </Field>
            <Field label="ผู้จำหน่าย">
              <Select value={form.vendorId} onChange={(e) => update("vendorId", e.target.value)}>
                <option value="">-</option>
                {vendorOptions.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <QuickAddPopover
                label="เพิ่มผู้จำหน่ายใหม่"
                placeholder="ชื่อผู้จำหน่าย"
                onCreate={async (name) => {
                  const res = await createVendor({ name });
                  if (res.ok && res.id) { setVendorOptions((prev) => [...prev, { id: res.id!, name }]); update("vendorId", String(res.id)); }
                  return res;
                }}
              />
            </Field>
            <Field label="ผู้ดำเนินการ">
              <EmployeeCombobox value={performedByEmp} onChange={setPerformedByEmp} search={searchItDeptEmployees} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
              <QuickAddPopover
                label="เพิ่มพนักงานใหม่"
                placeholder="ชื่อ-นามสกุล"
                onCreate={async (name) => {
                  const res = await createEmployee({ fullName: name });
                  if (res.ok && res.id) setPerformedByEmp({ id: res.id, fullName: name, department: null });
                  return res;
                }}
              />
            </Field>
            <Field label="ผูกกับใบซ่อม (ถ้ามี)" className="col-span-2">
              <Select value={form.repairTicketId} onChange={(e) => update("repairTicketId", e.target.value)} disabled={openTickets.length === 0}>
                <option value="">{openTickets.length ? "ไม่ผูก" : "ไม่มีใบซ่อมที่เปิดอยู่"}</option>
                {openTickets.map((t) => <option key={t.id} value={t.id}>{t.ticketNo}</option>)}
              </Select>
            </Field>
            <Field label="หมายเหตุ" className="col-span-2">
              <Textarea value={form.notes} onChange={(e) => update("notes", e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" size="sm" disabled={pending} className="gap-1.5">
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
