"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BatteryCharging, Plus, Trash2, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn, formatDate, formatCurrency, daysUntil } from "@/lib/utils";
import { addBatteryReplacement, deleteBatteryReplacement } from "@/lib/actions/ups-battery";
import { BatteryRows, type BatteryRow } from "@/components/assets/battery-rows";

type CurrentDetail = {
  batterySerialNo: string | null;
  batteryReplacementCount: number;
  lastBatteryChangeDate: string | null;
  nextBatteryChangeDate: string | null;
};

type HistoryItem = {
  id: number;
  replacedDate: string;
  batteryBrand: string | null;
  batterySerialNo: string | null;
  price: number | null;
  vendorName: string | null;
  performerName: string | null;
  nextDueDate: string | null;
  notes: string | null;
  repairTicketNo: string | null;
  batteries?: { serialNo: string | null; warrantyNo: string | null; warrantyEnd: string | null; price: number | null }[];
};

type Option = { id: number; name: string };
type TicketOption = { id: number; ticketNo: string };

const emptyForm = {
  replacedDate: "",
  batteryBrand: "",
  batterySerialNo: "",
  vendorId: "",
  performedBy: "",
  repairTicketId: "",
  nextDueDate: "",
  notes: "",
};

export function UpsBatteryHistory({
  assetId,
  currentDetail,
  history,
  vendors,
  employees,
  openTickets,
}: {
  assetId: number;
  assetIdStr: string;
  currentDetail: CurrentDetail;
  history: HistoryItem[];
  vendors: Option[];
  employees: Option[];
  openTickets: TicketOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [batteries, setBatteries] = useState<BatteryRow[]>([]);
  const [pending, startTransition] = useTransition();

  const batteryTotal = batteries.reduce((s, b) => s + (b.price ? Number(b.price) : 0), 0);

  const dueInDays = daysUntil(currentDetail.nextBatteryChangeDate);
  const isDueSoon = dueInDays != null && dueInDays <= 30;

  function update<K extends keyof typeof emptyForm>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit() {
    if (!form.replacedDate) {
      toast.error("กรุณาระบุวันที่เปลี่ยนแบต");
      return;
    }
    startTransition(async () => {
      const res = await addBatteryReplacement({
        assetId,
        replacedDate: form.replacedDate,
        batteryBrand: form.batteryBrand || null,
        batterySerialNo: form.batterySerialNo || null,
        vendorId: form.vendorId ? Number(form.vendorId) : null,
        performedBy: form.performedBy ? Number(form.performedBy) : null,
        repairTicketId: form.repairTicketId ? Number(form.repairTicketId) : null,
        nextDueDate: form.nextDueDate || null,
        notes: form.notes || null,
        batteries: batteries
          .filter((b) => b.serialNo.trim() || b.warrantyNo.trim() || b.warrantyEnd || b.price)
          .map((b) => ({
            serialNo: b.serialNo || null,
            warrantyNo: b.warrantyNo || null,
            warrantyEnd: b.warrantyEnd || null,
            price: b.price ? Number(b.price) : null,
          })),
      });
      if (res.success) {
        toast.success("บันทึกการเปลี่ยนแบตแล้ว");
        setOpen(false);
        setForm(emptyForm);
        setBatteries([]);
        router.refresh();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  function remove(id: number) {
    if (!confirm("ยืนยันลบประวัติการเปลี่ยนแบตนี้?")) return;
    startTransition(async () => {
      const res = await deleteBatteryReplacement(id, assetId);
      if (res.success) {
        toast.success("ลบประวัติแล้ว");
        router.refresh();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
          <BatteryCharging className="h-4 w-4 text-primary" /> ประวัติการเปลี่ยนแบตเตอรี่ UPS
        </h2>
        <Button size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> บันทึกการเปลี่ยนแบต
        </Button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-foreground/[0.02] p-4 md:grid-cols-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Serial แบตปัจจุบัน</p>
          <p className="text-sm text-foreground">{currentDetail.batterySerialNo ?? "-"}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">จำนวนครั้งที่เปลี่ยน</p>
          <p className="text-sm text-foreground">{currentDetail.batteryReplacementCount}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">เปลี่ยนล่าสุด</p>
          <p className="text-sm text-foreground">{currentDetail.lastBatteryChangeDate ? formatDate(currentDetail.lastBatteryChangeDate) : "-"}</p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-wider text-muted-foreground">ครบกำหนดครั้งถัดไป</p>
          <p
            className={cn(
              "flex items-center gap-1 text-sm",
              isDueSoon ? (dueInDays! < 0 ? "text-red-500" : "text-amber-500") : "text-foreground"
            )}
          >
            {isDueSoon && <AlertTriangle className="h-3.5 w-3.5" />}
            {currentDetail.nextBatteryChangeDate ? formatDate(currentDetail.nextBatteryChangeDate) : "-"}
          </p>
        </div>
      </div>

      {/* Timeline */}
      {history.length === 0 ? (
        <p className="text-xs text-muted-foreground">ยังไม่มีประวัติการเปลี่ยนแบต</p>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-border">
          {history.map((h) => (
            <div key={h.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-foreground">
                  {formatDate(h.replacedDate)}
                  {h.batteryBrand && <span className="ml-2 text-xs text-muted-foreground">{h.batteryBrand}</span>}
                  {h.batterySerialNo && <span className="ml-2 font-mono text-xs text-primary">{h.batterySerialNo}</span>}
                </p>
                <p className="text-xs text-muted-foreground">
                  {h.price != null && <>ราคา {formatCurrency(h.price)} · </>}
                  {h.vendorName && <>ผู้จำหน่าย: {h.vendorName} · </>}
                  {h.performerName && <>ผู้ดำเนินการ: {h.performerName} · </>}
                  {h.repairTicketNo && <>ใบซ่อม: {h.repairTicketNo} · </>}
                  {h.nextDueDate && <>ครบกำหนดถัดไป: {formatDate(h.nextDueDate)}</>}
                </p>
                {h.notes && <p className="text-xs text-muted-foreground">หมายเหตุ: {h.notes}</p>}
                {h.batteries && h.batteries.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {h.batteries.map((b, i) => (
                      <li key={i} className="text-xs text-muted-foreground">
                        <span className="text-muted-foreground/60">ก้อน {i + 1}:</span>
                        {b.serialNo && <span className="ml-1 font-mono text-primary">S/N {b.serialNo}</span>}
                        {b.warrantyNo && <span className="ml-2">เลขประกัน {b.warrantyNo}</span>}
                        {b.warrantyEnd && <span className="ml-2">ประกันถึง {formatDate(b.warrantyEnd)}</span>}
                        {b.price != null && <span className="ml-2 tabular-nums">{formatCurrency(b.price)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                disabled={pending}
                onClick={() => remove(h.id)}
                className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50"
                title="ลบประวัตินี้"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>บันทึกการเปลี่ยนแบตเตอรี่ UPS</DialogTitle>
            <DialogDescription>กรอกข้อมูลการเปลี่ยนแบตครั้งนี้ ระบบจะอัปเดตวันครบกำหนดถัดไปให้อัตโนมัติ</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label>วันที่เปลี่ยน *</Label>
              <DatePicker value={form.replacedDate} onChange={(v) => update("replacedDate", v)} />
            </div>
            <div className="space-y-1">
              <Label>ยี่ห้อแบต</Label>
              <Input value={form.batteryBrand} onChange={(e) => update("batteryBrand", e.target.value)} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>แบตที่เปลี่ยน (ราคาต่อก้อน)</Label>
              <BatteryRows value={batteries} onChange={setBatteries} />
            </div>
            <div className="space-y-1">
              <Label>ราคารวม</Label>
              <div className="flex h-9 items-center rounded-md border border-border bg-muted/40 px-3 text-sm font-medium tabular-nums text-foreground">
                {batteryTotal > 0 ? formatCurrency(batteryTotal) : "—"}
              </div>
            </div>
            <div className="space-y-1">
              <Label>ผู้จำหน่าย</Label>
              <Select value={form.vendorId} onChange={(e) => update("vendorId", e.target.value)}>
                <option value="">-</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ผู้ดำเนินการ</Label>
              <Select value={form.performedBy} onChange={(e) => update("performedBy", e.target.value)}>
                <option value="">-</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>ผูกกับใบซ่อม (ถ้ามี)</Label>
              <Select value={form.repairTicketId} onChange={(e) => update("repairTicketId", e.target.value)} disabled={openTickets.length === 0}>
                <option value="">{openTickets.length ? "ไม่ผูก" : "ไม่มีใบซ่อมที่เปิดอยู่"}</option>
                {openTickets.map((t) => <option key={t.id} value={t.id}>{t.ticketNo}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>วันครบกำหนดครั้งถัดไป</Label>
              <DatePicker value={form.nextDueDate} onChange={(v) => update("nextDueDate", v)} placeholder="ค่าเริ่มต้น +2 ปี" />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>หมายเหตุ</Label>
              <Textarea value={form.notes} onChange={(e) => update("notes", e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button size="sm" onClick={submit} disabled={pending} className="gap-1.5">
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
