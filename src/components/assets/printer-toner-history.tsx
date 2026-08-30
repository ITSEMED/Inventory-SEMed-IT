"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Droplet, Plus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { formatDate, formatCurrency } from "@/lib/utils";
import { addTonerReplacement, deleteTonerReplacement } from "@/lib/actions/printer-toner";
import { listTonerCartridgeModels, searchItDeptEmployees } from "@/lib/actions/lookups";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { QuickAddPopover } from "@/components/ui/quick-add-popover";
import { createEmployee } from "@/lib/actions/masterdata";
import { createVendor } from "@/lib/actions/vendor";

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
    if (!form.replacedDate) { toast.error("กรุณาระบุวันที่เปลี่ยนหมึก"); return; }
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

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <Droplet className="h-4 w-4 text-primary" /> ประวัติการเปลี่ยนหมึก
        </h2>
        <Button size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> บันทึกการเปลี่ยนหมึก
        </Button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-foreground/[0.02] p-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">ต้นทุนหมึกสะสม</p>
          <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{formatCurrency(totalCost)}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">จำนวนตลับสะสม</p>
          <p className="font-manrope text-lg font-bold tabular-nums text-foreground">{totalCartridges}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">เปลี่ยนล่าสุด</p>
          <p className="text-sm text-foreground">{history[0] ? formatDate(history[0].replacedDate) : "-"}</p>
        </div>
      </div>

      {/* Timeline */}
      {history.length === 0 ? (
        <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเปลี่ยนหมึก</p>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border">
          {history.map((h) => (
            <div key={h.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  {formatDate(h.replacedDate)}
                  {h.cartridgeModel && <span className="ml-2 text-xs text-muted-foreground">{h.cartridgeModel}</span>}
                  {h.color && <span className="ml-2 rounded-md bg-muted px-1.5 py-0.5 text-2xs text-muted-foreground">{h.color}</span>}
                  {h.quantity > 1 && <span className="ml-2 text-xs text-muted-foreground">×{h.quantity}</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {h.price != null && <>ราคา {formatCurrency(h.price)} · </>}
                  {h.serialNo && <>S/N {h.serialNo} · </>}
                  {h.pageCount != null && <>มิเตอร์ {h.pageCount.toLocaleString("th-TH")} · </>}
                  {h.vendorName && <>ผู้จำหน่าย: {h.vendorName} · </>}
                  {h.performerName && <>ผู้ดำเนินการ: {h.performerName}</>}
                  {h.repairTicketNo && <> · ใบซ่อม: {h.repairTicketNo}</>}
                </p>
                {h.notes && <p className="text-xs text-muted-foreground">หมายเหตุ: {h.notes}</p>}
              </div>
              {/* type="button" ห้ามตกหล่น — ปุ่มลบที่ไม่ระบุ type คือ submit ตามสเปก HTML ถ้าวันหนึ่ง
                  ถูกย้ายเข้าไปในฟอร์มเพิ่มประวัติข้างล่าง จะทั้งลบและบันทึกฟอร์มพร้อมกันในคลิกเดียว
                  (บั๊กจริงแบบเดียวกันเคยสร้างใบซ่อมผิดเครื่องมาแล้วที่ open-repair-dialog.tsx) */}
              <button type="button" disabled={pending} onClick={() => remove(h.id)} title="ลบประวัตินี้"
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>บันทึกการเปลี่ยนหมึก</DialogTitle>
            <DialogDescription>บันทึกการเปลี่ยนหมึก/ตลับ เพื่อคิดต้นทุนหมึกต่อเครื่อง</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label>วันที่เปลี่ยน *</Label>
              <DatePicker value={form.replacedDate} onChange={(v) => update("replacedDate", v)} />
            </div>
            <div className="space-y-1">
              <Label>รุ่นหมึก/ตลับ</Label>
              <Combobox value={form.cartridgeModel} onChange={(v) => update("cartridgeModel", v)} options={cartridgeModels} placeholder="เลือก/พิมพ์รุ่นหมึก เช่น TK-1175" />
            </div>
            <div className="space-y-1">
              <Label>สี</Label>
              <Select value={form.color} onChange={(e) => update("color", e.target.value)}>
                <option value="">-</option>
                <option value="Black">Black</option>
                <option value="Cyan">Cyan</option>
                <option value="Magenta">Magenta</option>
                <option value="Yellow">Yellow</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>จำนวน (ตลับ)</Label>
              <Input type="number" inputMode="numeric" value={form.quantity} onChange={(e) => update("quantity", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>ราคารวม</Label>
              <Input type="number" inputMode="numeric" value={form.price} onChange={(e) => update("price", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>S/N ตลับ</Label>
              <Input value={form.serialNo} onChange={(e) => update("serialNo", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>เลขมิเตอร์/จำนวนหน้า</Label>
              <Input type="number" inputMode="numeric" value={form.pageCount} onChange={(e) => update("pageCount", e.target.value)} placeholder="ออปชัน" />
            </div>
            <div className="space-y-1">
              <Label>ผู้จำหน่าย</Label>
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
            </div>
            <div className="space-y-1">
              <Label>ผู้ดำเนินการ</Label>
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
            </div>
            <div className="col-span-2 space-y-1">
              <Label>ผูกกับใบซ่อม (ถ้ามี)</Label>
              <Select value={form.repairTicketId} onChange={(e) => update("repairTicketId", e.target.value)} disabled={openTickets.length === 0}>
                <option value="">{openTickets.length ? "ไม่ผูก" : "ไม่มีใบซ่อมที่เปิดอยู่"}</option>
                {openTickets.map((t) => <option key={t.id} value={t.id}>{t.ticketNo}</option>)}
              </Select>
            </div>
            <div className="col-span-2 space-y-1">
              <Label>หมายเหตุ</Label>
              <Textarea value={form.notes} onChange={(e) => update("notes", e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" size="sm" disabled={pending} className="gap-1.5">
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
