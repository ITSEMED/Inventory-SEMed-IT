"use client";

import { DatePicker } from "@/components/ui/date-picker";
import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShoppingCart } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { formatCurrency } from "@/lib/utils";
import { listVendors } from "@/lib/actions/lookups";
import { purchasePartForRepair } from "@/lib/actions/stock";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * "ซื้อมาใช้กับใบนี้" — ทางลัดสำหรับอะไหล่ที่สั่งมาเฉพาะงาน (buy-to-order) ไม่ได้ซื้อมาสต็อก
 *
 * กรอกครั้งเดียวจบ แล้วระบบรับเข้าคลัง + เบิกออกให้ใบซ่อมนี้ในธุรกรรมเดียว — ที่ต้องผ่านคลังเพราะ
 * "ร้านที่ซื้อ" · ราคา · ประกันอะไหล่ เก็บอยู่ที่ธุรกรรมคลังเท่านั้น (ดู docs/adr/0017) ถ้าพิมพ์เป็น
 * ค่าซ่อมตรง ๆ สามอย่างนี้จะหายไป และเคลมประกันอะไหล่ทีหลังไม่ได้
 *
 * ต่างจากปุ่ม "เบิกจากคลัง" ข้าง ๆ ตรงที่ตัวนั้นใช้กับของที่มีอยู่ในคลังแล้ว (ไม่ถามร้าน/ราคา เพราะ
 * บันทึกไว้ตั้งแต่ตอนรับเข้า)
 */
export function BuyPartDialog({ ticketId, ticketNo, renderTrigger }: {
  ticketId: number; ticketNo: string;
  /** ปุ่มเปิดไดอะล็อกที่ผู้เรียกวาดเอง (เช่นปุ่มธีม nx ของการ์ดอะไหล่) — ไม่ส่ง = ปุ่มมาตรฐานเดิม */
  renderTrigger?: (open: () => void) => ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const summaryRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("ชิ้น");
  const [vendorName, setVendorName] = useState("");
  const [price, setPrice] = useState("");
  const [warrantyEnd, setWarrantyEnd] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [vendorNames, setVendorNames] = useState<string[]>([]);

  useEffect(() => {
    if (!open || vendorNames.length > 0) return;
    listVendors().then((v) => setVendorNames(v.map((x) => x.name))).catch(() => { /* ไม่มีรายชื่อก็ยังพิมพ์เองได้ */ });
  }, [open, vendorNames.length]);

  const isDirty = !!(name || brand || model || vendorName || price || warrantyEnd || note) || qty !== "1";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setName(""); setBrand(""); setModel(""); setQty("1"); setUnit("ชิ้น");
    setVendorName(""); setPrice(""); setWarrantyEnd(""); setNote(""); setErrors({});
  }

  const qtyNum = Math.max(0, parseInt(qty, 10) || 0);
  const priceNum = price.trim() === "" ? null : Number(price);
  const total = priceNum != null && Number.isFinite(priceNum) ? priceNum * qtyNum : null;

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "กรุณากรอกชื่ออะไหล่";
    if (qtyNum <= 0) next.qty = "จำนวนต้องมากกว่า 0";
    if (!unit.trim()) next.unit = "กรุณากรอกหน่วยนับ";
    else if (/^\d+$/.test(unit.trim())) next.unit = "หน่วยนับต้องไม่ใช่ตัวเลขล้วน";
    if (!vendorName.trim()) next.vendorName = "กรุณาระบุร้านที่ซื้อ";
    if (priceNum == null || !Number.isFinite(priceNum) || priceNum < 0) next.price = "กรุณากรอกราคาต่อหน่วย";
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await purchasePartForRepair({
        repairTicketId: ticketId,
        name, brand: brand || null, model: model || null, unit,
        quantity: qtyNum, vendorName, unitPrice: priceNum!,
        partWarrantyEnd: warrantyEnd || null, note: note || null,
      });
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("บันทึกการซื้อและเบิกเข้าใบซ่อมแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      {renderTrigger ? renderTrigger(() => setOpen(true)) : (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <ShoppingCart className="h-3.5 w-3.5" /> ซื้อมาใช้กับใบนี้
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, setOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader><DialogTitle>ซื้ออะไหล่มาใช้กับใบซ่อม {ticketNo}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <FormPanel tone="primary">
                <p className="text-2xs leading-relaxed text-muted-foreground">
                  ของที่สั่งมาเฉพาะงานนี้ก็บันทึกผ่านคลังเหมือนกัน — ระบบจะรับเข้าแล้วเบิกออกให้ใบนี้ทันที
                  ยอดคงเหลือจึงไม่เปลี่ยน แต่ได้บันทึกร้านที่ซื้อ ราคา และประกันอะไหล่ไว้ใช้เคลมทีหลัง
                </p>
              </FormPanel>

              <Field label="ชื่ออะไหล่" required error={errors.name} hint="เช่น Power Supply 500W">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อที่จะใช้เรียกในคลัง" />
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="ยี่ห้อ"><Input value={brand} onChange={(e) => setBrand(e.target.value)} /></Field>
                <Field label="รุ่น"><Input value={model} onChange={(e) => setModel(e.target.value)} /></Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="จำนวน" required error={errors.qty}>
                  <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
                </Field>
                <Field label="หน่วย" required error={errors.unit}>
                  <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
                </Field>
                <Field label="ราคา/หน่วย (บาท)" required error={errors.price}>
                  <Input type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
                </Field>
              </div>

              <Field label="ร้านที่ซื้อ" required error={errors.vendorName}
                hint="พิมพ์ชื่อร้านใหม่ได้เลย ระบบจะเพิ่มเข้าทะเบียนผู้ให้บริการให้">
                <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate
                  placeholder="เลือกหรือพิมพ์ชื่อร้าน…" />
                <VendorNameHint value={vendorName} options={vendorNames} onPick={setVendorName} />
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="ประกันอะไหล่ถึง" hint="ไม่บังคับ — ใช้ตอนเคลมอะไหล่กับร้าน">
                  <DatePicker value={warrantyEnd} onChange={(nv: string) => setWarrantyEnd(nv)} quick="future" />
                </Field>
                <Field label="หมายเหตุ"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              </div>

              {total != null && qtyNum > 0 && (
                <p className="flex items-center justify-between border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground">รวมค่าอะไหล่รายการนี้</span>
                  <span className="font-medium tabular-nums text-foreground">{formatCurrency(total)}</span>
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึกและเบิกเข้าใบนี้</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
