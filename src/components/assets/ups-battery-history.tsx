"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate, formatCurrency, daysUntil } from "@/lib/utils";
import { addBatteryReplacement, deleteBatteryReplacement, updateBatteryReplacement, updateBattery, deleteBattery, addBatteryToReplacement, updateUpsType } from "@/lib/actions/ups-battery";
import { BatteryRows, type BatteryRow } from "@/components/assets/battery-rows";
import { NX_DLG } from "@/styles/nx-fonts";
import { usePolicy } from "@/components/policy-provider";
import { monthsLabel } from "@/lib/policy/policy.pure";

type CurrentDetail = {
  batterySerialNo: string | null;
  batteryReplacementCount: number;
  lastBatteryChangeDate: string | null;
  nextBatteryChangeDate: string | null;
  /** ชนิด/รุ่นของ UPS — ฟิลด์เดียวใน AssetUpsDetail ที่กรอกเองตรงๆ ไม่ได้คำนวณจากประวัติเปลี่ยนแบต */
  upsType: string | null;
};

/** ชนิด UPS — แก้ inline ได้ (ฟิลด์เดียวของ AssetUpsDetail ที่กรอกเองตรง ๆ ไม่ได้คำนวณจากประวัติ) */
function UpsTypeTile({ assetId, upsType }: { assetId: number; upsType: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(upsType ?? "");
  const [pending, start] = useTransition();

  function save() {
    start(async () => {
      const r = await updateUpsType({ assetId, upsType: value || null });
      if (r.success) { toast.success("บันทึกชนิด UPS แล้ว"); setEditing(false); router.refresh(); }
      else toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  if (editing) {
    return (
      <div className="nxai-roomed">
        <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="เช่น Line Interactive" aria-label="ชนิด UPS" autoFocus />
        <span className="nxai-row">
          <button type="button" className="nxai-btn sm pri" onClick={save} disabled={pending}>บันทึก</button>
          <button type="button" className="nxai-btn sm" onClick={() => { setValue(upsType ?? ""); setEditing(false); }} disabled={pending}>ยกเลิก</button>
        </span>
      </div>
    );
  }
  return (
    <small className="nxai-inline">
      ชนิด UPS: {upsType ?? "ยังไม่ระบุ"}
      <button type="button" className="nxai-btn sm ghost" onClick={() => setEditing(true)} aria-label="แก้ไขชนิด UPS">แก้ไข</button>
    </small>
  );
}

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
  repairTicketId: number | null;
  repairTicketNo: string | null;
  batteries?: { id: number; serialNo: string | null; warrantyNo: string | null; warrantyEnd: string | null; price: number | null }[];
};

type Option = { id: number; name: string };
type TicketOption = { id: number; ticketNo: string };

const emptyForm = {
  replacedDate: "",
  batteryBrand: "",
  batterySerialNo: "",
  vendorName: "",
  performedBy: "",
  repairTicketId: "",
  nextDueDate: "",
  notes: "",
};

/** แถวแบตรายก้อน — แก้ไข/ลบเฉพาะก้อนนี้ได้ ไม่ต้องลบทั้งชุดแล้วเพิ่มใหม่ */
function BatteryUnitRow({
  battery, index, assetId, onChanged, variant = "cell", level, tone,
}: {
  /** cell = ก้อนในชุดปัจจุบัน (วาดเป็นก้อน ระดับ = อายุที่เหลือของชุด) · line = บรรทัดในชุดก่อนหน้า */
  variant?: "cell" | "line";
  level?: number | null;
  tone?: "warn" | "crit" | null;
  battery: { id: number; serialNo: string | null; warrantyNo: string | null; warrantyEnd: string | null; price: number | null };
  index: number;
  assetId: number;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [serialNo, setSerialNo] = useState(battery.serialNo ?? "");
  const [warrantyNo, setWarrantyNo] = useState(battery.warrantyNo ?? "");
  const [warrantyEnd, setWarrantyEnd] = useState(battery.warrantyEnd ?? "");
  const [price, setPrice] = useState(battery.price != null ? String(battery.price) : "");
  const { confirm, dialog: confirmDialog } = useConfirm();

  function save() {
    start(async () => {
      const r = await updateBattery({
        id: battery.id, assetId,
        serialNo: serialNo || null, warrantyNo: warrantyNo || null,
        warrantyEnd: warrantyEnd || null, price: price ? Number(price) : null,
      });
      if (r.success) { toast.success("แก้ไขแบตเตอรี่แล้ว"); setEditing(false); onChanged(); }
      else toast.error(r.error ?? "แก้ไขไม่สำเร็จ");
    });
  }
  async function remove() {
    if (!(await confirm({ title: `ลบแบตก้อน ${index + 1} นี้?`, description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteBattery(battery.id, assetId);
      if (r.success) { toast.success("ลบแบตเตอรี่แล้ว"); onChanged(); }
      else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  if (editing) {
    return (
      <>
        {confirmDialog}
        <li className="nxai-celledit">
          <Input value={serialNo} onChange={(e) => setSerialNo(e.target.value)} placeholder="S/N" aria-label={`S/N ของแบตก้อน ${index + 1}`} />
          <Input value={warrantyNo} onChange={(e) => setWarrantyNo(e.target.value)} placeholder="เลขประกัน" aria-label={`เลขประกันของแบตก้อน ${index + 1}`} />
          <DatePicker value={warrantyEnd} onChange={setWarrantyEnd} />
          <Input type="number" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="ราคา" aria-label={`ราคาของแบตก้อน ${index + 1}`} />
          <span className="nxai-row">
            <button type="button" className="nxai-btn sm pri" onClick={save} disabled={pending}>บันทึก</button>
            <button type="button" className="nxai-btn sm" onClick={() => setEditing(false)} disabled={pending}>ยกเลิก</button>
          </span>
        </li>
      </>
    );
  }

  const head = `ก้อน ${index + 1}${battery.price != null ? ` · ${formatCurrency(battery.price)}` : ""}`;
  const warranty = [battery.warrantyNo ? `ประกัน ${battery.warrantyNo}` : null, battery.warrantyEnd ? `ถึง ${formatDate(battery.warrantyEnd)}` : null].filter(Boolean).join(" ");
  const actions = (
    <span className="nxai-row">
      <button type="button" className="nxai-btn sm ghost" onClick={() => setEditing(true)} aria-label={`แก้ไขแบตก้อน ${index + 1}`}>แก้ไข</button>
      {/* type="button" ห้ามตกหล่นที่ปุ่มลบ — <button> ไม่ระบุ type คือ submit ตามสเปก HTML */}
      <button type="button" className="nxai-btn sm ghost danger" onClick={remove} disabled={pending} aria-label={`ลบแบตก้อน ${index + 1}`}>ลบ</button>
    </span>
  );
  if (variant === "line") {
    return (
      <>
        {confirmDialog}
        <li>
          <div className="nxai-item-m">
            <p><span>{head}</span>{battery.serialNo && <span className="nxai-mono nxai-dim">S/N {battery.serialNo}</span>}</p>
            {warranty && <span>{warranty}</span>}
          </div>
          {actions}
        </li>
      </>
    );
  }
  return (
    <>
      {confirmDialog}
      <li className={cn("nxai-cell", tone)} style={level != null ? ({ "--lv": `${Math.round(level)}%` } as React.CSSProperties) : undefined}>
        <i>{head}</i>
        {/* ขึ้นคำว่า S/N นำหน้าเสมอ — ตัวเลขล้วนอ่านแล้วไม่รู้ว่าเป็นเลขอะไร (ผู้ใช้ขอ 2569-10-07) */}
        <b>{battery.serialNo ? `S/N ${battery.serialNo}` : "ยังไม่ระบุ S/N"}</b>
        <small>{warranty || "ไม่ระบุประกัน"}</small>
        {actions}
      </li>
    </>
  );
}

const emptyForgottenBattery = { serialNo: "", warrantyNo: "", warrantyEnd: "", price: "" };

/** ปุ่ม+ไดอะล็อกเล็กๆ เพิ่มแบตอีกก้อนเข้า "ครั้งที่เปลี่ยน" ที่มีอยู่แล้ว — ใช้ตอนเปลี่ยนทีละก้อนแล้วนึกออกว่าลืมก้อนไหน */
function AddForgottenBatteryButton({
  replacementId, assetId, onAdded,
}: {
  replacementId: number;
  assetId: number;
  onAdded: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForgottenBattery);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = open && (
    form.serialNo !== emptyForgottenBattery.serialNo ||
    form.warrantyNo !== emptyForgottenBattery.warrantyNo ||
    form.warrantyEnd !== emptyForgottenBattery.warrantyEnd ||
    form.price !== emptyForgottenBattery.price
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await addBatteryToReplacement({
        replacementId,
        assetId,
        serialNo: form.serialNo || null,
        warrantyNo: form.warrantyNo || null,
        warrantyEnd: form.warrantyEnd || null,
        price: form.price ? Number(form.price) : null,
      });
      if (r.success) {
        toast.success("เพิ่มแบตเตอรี่ที่ลืมใส่แล้ว");
        setOpen(false);
        setForm(emptyForgottenBattery);
        onAdded();
      } else {
        toast.error(r.error ?? "เพิ่มไม่สำเร็จ");
      }
    });
  }

  return (
    <>
      <button type="button" className="nxai-btn sm ghost" onClick={() => setOpen(true)}>เพิ่มก้อนที่ลืมใส่</button>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>เพิ่มแบตที่ลืมใส่</DialogTitle>
            <DialogDescription>เพิ่มแบตอีกก้อนเข้ารายการเปลี่ยนนี้ ใช้ตอนเปลี่ยนทีละก้อนแล้วนึกออกว่าลืมก้อนไหน</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid grid-cols-2 gap-3">
              <Field label="S/N">
                <Input value={form.serialNo} onChange={(e) => setForm((f) => ({ ...f, serialNo: e.target.value }))} />
              </Field>
              <Field label="เลขประกัน">
                <Input value={form.warrantyNo} onChange={(e) => setForm((f) => ({ ...f, warrantyNo: e.target.value }))} placeholder="ถ้ามีแยกจาก S/N" />
              </Field>
              <Field label="ประกันหมด">
                <DatePicker value={form.warrantyEnd} onChange={(v) => setForm((f) => ({ ...f, warrantyEnd: v }))} />
              </Field>
              <Field label="ราคา/ก้อน">
                <Input type="number" inputMode="numeric" value={form.price} onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))} />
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
      {confirmDialog}
    </>
  );
}

export function UpsBatteryHistory({
  assetId,
  currentDetail,
  history,
  vendors,
  employees,
  allTickets,
  knownBrands = [],
}: {
  assetId: number;
  assetIdStr: string;
  currentDetail: CurrentDetail;
  history: HistoryItem[];
  vendors: Option[];
  employees: Option[];
  /** ใบซ่อมทั้งหมดของเครื่องนี้ (ไม่กรองสถานะ) — ใช้ผูกได้ทั้งตอนสร้างใหม่และแก้ไขย้อนหลัง
   *  (เดิมตอนสร้างใหม่ใช้เฉพาะใบที่เปิดอยู่ ทำให้ใบที่ปิดไปแล้วก่อนมาบันทึกแบตผูกไม่ได้ตั้งแต่ต้น) */
  allTickets: TicketOption[];
  /** ยี่ห้อแบตที่เคยกรอกไว้จริงทั้งระบบ — ใช้ทำ Combobox ช่อง "ยี่ห้อแบต" */
  knownBrands?: string[];
}) {
  const policy = usePolicy();
  const router = useRouter();
  const vendorNames = vendors.map((v) => v.name);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [batteries, setBatteries] = useState<BatteryRow[]>([]);
  const [pending, startTransition] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [dateError, setDateError] = useState("");

  function startEdit(h: HistoryItem) {
    setEditingId(h.id);
    setEditForm({
      replacedDate: h.replacedDate.slice(0, 10),
      batteryBrand: h.batteryBrand ?? "",
      batterySerialNo: h.batterySerialNo ?? "",
      vendorName: h.vendorName ?? "",
      performedBy: employees.find((e) => e.name === h.performerName)?.id.toString() ?? "",
      repairTicketId: h.repairTicketId != null ? String(h.repairTicketId) : "",
      nextDueDate: h.nextDueDate ? h.nextDueDate.slice(0, 10) : "",
      notes: h.notes ?? "",
    });
  }
  function saveEdit(assetIdArg: number) {
    if (!editForm.replacedDate || editingId == null) return;
    startTransition(async () => {
      const r = await updateBatteryReplacement({
        id: editingId, assetId: assetIdArg,
        replacedDate: editForm.replacedDate,
        batteryBrand: editForm.batteryBrand || null,
        vendorName: editForm.vendorName || null,
        performedBy: editForm.performedBy ? Number(editForm.performedBy) : null,
        repairTicketId: editForm.repairTicketId ? Number(editForm.repairTicketId) : null,
        nextDueDate: editForm.nextDueDate || null,
        notes: editForm.notes || null,
      });
      if (r.success) { toast.success("แก้ไขแล้ว"); setEditingId(null); router.refresh(); }
      else toast.error(r.error ?? "แก้ไขไม่สำเร็จ");
    });
  }

  const batteryTotal = batteries.reduce((s, b) => s + (b.price ? Number(b.price) : 0), 0);

  const dueInDays = daysUntil(currentDetail.nextBatteryChangeDate);

  function update<K extends keyof typeof emptyForm>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  const isDirty = open && (JSON.stringify(form) !== JSON.stringify(emptyForm) || batteries.length > 0);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.replacedDate) {
      setDateError("กรุณาระบุวันที่เปลี่ยนแบต");
      return;
    }
    setDateError("");
    // ลืมผูกใบซ่อม = เสี่ยงนับค่าซ่อมซ้ำ (ราคาที่กรอกในใบซ่อม vs ราคาที่กรอกในนี้) — เตือนก่อนบันทึกเงียบๆ
    if (!form.repairTicketId && allTickets.length > 0) {
      const ok = await confirm({
        title: "ยังไม่ได้ผูกกับใบซ่อม",
        description: `เครื่องนี้มีใบซ่อม ${allTickets.map((t) => t.ticketNo).join(", ")} อยู่ — ถ้าค่าเปลี่ยนแบตครั้งนี้เป็นค่าใช้จ่ายเดียวกับที่กรอกไว้ในใบซ่อม ควรผูกไว้กันยอดต้นทุนรวมนับซ้ำ`,
        confirmLabel: "บันทึกโดยไม่ผูก",
        cancelLabel: "กลับไปเลือกใบซ่อม",
      });
      if (!ok) return;
    }
    startTransition(async () => {
      const res = await addBatteryReplacement({
        assetId,
        replacedDate: form.replacedDate,
        batteryBrand: form.batteryBrand || null,
        batterySerialNo: form.batterySerialNo || null,
        vendorName: form.vendorName || null,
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

  async function remove(id: number) {
    if (!(await confirm({ title: "ยืนยันลบประวัติการเปลี่ยนแบตนี้?", description: "กู้คืนไม่ได้", tone: "destructive" }))) return;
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

  // แบบ B "ชุดแบตเตอรี่" (docs/mockups/asset-item-panels-nx-minimal-b.html): ชุดล่าสุดวาดเป็นก้อนตามจำนวนจริง
  // ระดับในก้อน = อายุที่เหลือของชุดก่อนครบกำหนดเปลี่ยน · ชุดก่อนหน้าพับไว้ท้ายการ์ด
  const current = history[0] ?? null;
  const older = history.slice(1);
  const lifeDays = currentDetail.lastBatteryChangeDate && currentDetail.nextBatteryChangeDate
    ? Math.round((new Date(currentDetail.nextBatteryChangeDate).getTime() - new Date(currentDetail.lastBatteryChangeDate).getTime()) / 86_400_000)
    : null;
  const leftPct = lifeDays && lifeDays > 0 && dueInDays != null ? Math.max(0, Math.min(100, (dueInDays / lifeDays) * 100)) : null;
  const tone = dueInDays == null ? null : dueInDays < 0 ? "crit" : dueInDays <= 30 ? "warn" : null;
  const span = (days: number) => {
    if (days < 31) return `${days} วัน`;
    const months = Math.floor(days / 30.44), y = Math.floor(months / 12), mo = months % 12;
    return y === 0 ? `${mo} เดือน` : mo === 0 ? `${y} ปี` : `${y} ปี ${mo} เดือน`;
  };
  const entryActions = (h: HistoryItem) => (
    <div className="nxai-row">
      <AddForgottenBatteryButton replacementId={h.id} assetId={assetId} onAdded={() => router.refresh()} />
      <button type="button" className="nxai-btn sm ghost" onClick={() => startEdit(h)} aria-label={`แก้ไขรายการเปลี่ยนแบตวันที่ ${formatDate(h.replacedDate)}`}>แก้ไข</button>
      {/* type="button" ห้ามตกหล่นที่ปุ่มลบ — ไฟล์นี้มีฟอร์มบันทึกการเปลี่ยนแบตอยู่ด้วย */}
      <button type="button" className="nxai-btn sm ghost danger" disabled={pending} onClick={() => remove(h.id)} aria-label={`ลบรายการเปลี่ยนแบตวันที่ ${formatDate(h.replacedDate)} ทั้งชุด`}>ลบทั้งชุด</button>
    </div>
  );
  const entryMeta = (h: HistoryItem) => [
    h.vendorName ? `ผู้จำหน่าย ${h.vendorName}` : null, h.performerName ? `ผู้ดำเนินการ ${h.performerName}` : null,
    h.repairTicketNo ? `ใบซ่อม ${h.repairTicketNo}` : null,
  ].filter(Boolean).join(" · ");
  const editFormEl = (
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-primary/30 bg-primary/[0.03] p-3 sm:grid-cols-3">
                  <Field label="วันที่เปลี่ยน"><DatePicker value={editForm.replacedDate} onChange={(v) => setEditForm((f) => ({ ...f, replacedDate: v }))} /></Field>
                  <Field label="ยี่ห้อแบต"><Input value={editForm.batteryBrand} onChange={(e) => setEditForm((f) => ({ ...f, batteryBrand: e.target.value }))} /></Field>
                  <Field label="ผู้จำหน่าย">
                    <Combobox value={editForm.vendorName} onChange={(v) => setEditForm((f) => ({ ...f, vendorName: v }))} options={vendorNames} allowCreate openDirection="down" />
                  </Field>
                  <Field label="ผู้ดำเนินการ">
                    <Select value={editForm.performedBy} onChange={(e) => setEditForm((f) => ({ ...f, performedBy: e.target.value }))}>
                      <option value="">-</option>
                      {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="ครบกำหนดถัดไป"><DatePicker value={editForm.nextDueDate} onChange={(v) => setEditForm((f) => ({ ...f, nextDueDate: v }))} /></Field>
                  <Field label="ผูกกับใบซ่อม (ถ้ามี)">
                    <Select value={editForm.repairTicketId} onChange={(e) => setEditForm((f) => ({ ...f, repairTicketId: e.target.value }))} disabled={allTickets.length === 0}>
                      <option value="">{allTickets.length ? "ไม่ผูก" : "ไม่มีใบซ่อมของเครื่องนี้"}</option>
                      {allTickets.map((t) => <option key={t.id} value={t.id}>{t.ticketNo}</option>)}
                    </Select>
                  </Field>
                  <Field label="หมายเหตุ" className="col-span-2 sm:col-span-3"><Textarea value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} /></Field>
                  <div className="col-span-2 flex justify-end gap-2 sm:col-span-3">
                    <Button variant="outline" size="sm" onClick={() => setEditingId(null)} disabled={pending}>ยกเลิก</Button>
                    <Button size="sm" onClick={() => saveEdit(assetId)} disabled={pending} className="gap-1.5">{pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึก</Button>
                  </div>
                </div>
  );

  return (
    <>
      {confirmDialog}
      <div className="nxai-sech">
        <h2>ชุดแบตเตอรี่</h2>
        <small>
          {current
            ? [`ชุดที่ ${history.length}`, current.batteryBrand ? `ยี่ห้อ ${current.batteryBrand}` : null, current.batteries?.length ? `${current.batteries.length} ก้อน` : null, current.price != null ? formatCurrency(current.price) : null].filter(Boolean).join(" · ")
            : `เปลี่ยนมาแล้ว ${currentDetail.batteryReplacementCount} ครั้ง`}
        </small>
      </div>

      {!current ? (
        <>
          <p className="nxai-empty">
            ยังไม่มีประวัติการเปลี่ยนแบต
            {currentDetail.batterySerialNo ? ` · แบตปัจจุบัน S/N ${currentDetail.batterySerialNo}` : ""}
            {currentDetail.nextBatteryChangeDate ? ` · ครบกำหนดเปลี่ยน ${formatDate(currentDetail.nextBatteryChangeDate)}` : ""}
          </p>
          <UpsTypeTile assetId={assetId} upsType={currentDetail.upsType} />
        </>
      ) : editingId === current.id ? editFormEl : (
        <div className="nxai-pack">
          <div className="life">
            {leftPct != null
              ? <b className={tone === "crit" ? "nxai-crit" : undefined}>{Math.round(leftPct)}%<small>ของอายุชุดนี้</small></b>
              : <b><small>ยังไม่ระบุวันครบกำหนดเปลี่ยน</small></b>}
            {dueInDays != null && currentDetail.nextBatteryChangeDate && (
              <span>
                {dueInDays < 0 ? `เลยกำหนดเปลี่ยนมา ${span(Math.abs(dueInDays))}` : `เหลืออีก ${span(dueInDays)}`} ครบกำหนดเปลี่ยน {formatDate(currentDetail.nextBatteryChangeDate)}
              </span>
            )}
            <small>เปลี่ยนเมื่อ {formatDate(current.replacedDate)}{lifeDays != null && dueInDays != null ? ` · ใช้มา ${span(Math.max(0, lifeDays - dueInDays))}` : ""}</small>
            {entryMeta(current) && <small>{entryMeta(current)}</small>}
            {current.notes && <small>หมายเหตุ: {current.notes}</small>}
            <UpsTypeTile assetId={assetId} upsType={currentDetail.upsType} />
            {entryActions(current)}
          </div>
          {current.batteries && current.batteries.length > 0 ? (
            <ul className="nxai-cells" aria-label={`แบตเตอรี่ ${current.batteries.length} ก้อน`}>
              {current.batteries.map((b, i) => (
                <BatteryUnitRow key={b.id} battery={b} index={i} assetId={assetId} onChanged={() => router.refresh()} level={leftPct} tone={tone} />
              ))}
            </ul>
          ) : (
            <p className="nxai-empty">
              ยังไม่ได้บันทึกแบตรายก้อนของชุดนี้
              {current.batterySerialNo ? ` · S/N ${current.batterySerialNo}` : ""}
            </p>
          )}
        </div>
      )}

      {older.length > 0 && (
        <details className="nxai-more">
          <summary>ชุดก่อนหน้า {older.length} ชุด</summary>
          <ul className="nxai-items">
            {older.map((h, n) => editingId === h.id ? <li key={h.id}>{editFormEl}</li> : (
              <li key={h.id}>
                <div className="nxai-item-m">
                  <p>
                    <span>ชุดที่ {history.length - 1 - n} · เปลี่ยน {formatDate(h.replacedDate)}</span>
                    <span className="nxai-dim">{[h.batteryBrand, h.price != null ? formatCurrency(h.price) : null, h.batterySerialNo ? `S/N ${h.batterySerialNo}` : null].filter(Boolean).join(" · ")}</span>
                  </p>
                  {entryMeta(h) && <span>{entryMeta(h)}</span>}
                  {h.notes && <span>หมายเหตุ: {h.notes}</span>}
                </div>
                {entryActions(h)}
                {h.batteries && h.batteries.length > 0 && (
                  <ul className="nxai-items nxai-sublist">
                    {h.batteries.map((b, i) => <BatteryUnitRow key={b.id} variant="line" battery={b} index={i} assetId={assetId} onChanged={() => router.refresh()} />)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="nxai-row"><button type="button" className="nxai-btn sm" onClick={() => setOpen(true)}>บันทึกการเปลี่ยนแบต</button></div>

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader>
            <DialogTitle>บันทึกการเปลี่ยนแบตเตอรี่ UPS</DialogTitle>
            <DialogDescription>กรอกข้อมูลการเปลี่ยนแบตครั้งนี้ ระบบจะอัปเดตวันครบกำหนดถัดไปให้อัตโนมัติ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="วันที่เปลี่ยน" required error={dateError} className="col-span-2">
              <DatePicker value={form.replacedDate} onChange={(v) => { update("replacedDate", v); if (dateError) setDateError(""); }} />
            </Field>
            <Field label="ยี่ห้อแบต">
              <Combobox value={form.batteryBrand} onChange={(v) => update("batteryBrand", v)} options={knownBrands} placeholder="เลือก/พิมพ์ยี่ห้อแบต" />
            </Field>
            <Field label="แบตที่เปลี่ยน (ราคาต่อก้อน)" className="col-span-2">
              <BatteryRows value={batteries} onChange={setBatteries} />
            </Field>
            <Field label="ราคารวม">
              <div className="flex h-9 items-center rounded-md border border-border bg-muted/40 px-3 text-sm font-medium tabular-nums text-foreground">
                {batteryTotal > 0 ? formatCurrency(batteryTotal) : "—"}
              </div>
            </Field>
            <Field label="ผู้จำหน่าย">
              <Combobox value={form.vendorName} onChange={(v) => update("vendorName", v)} options={vendorNames} allowCreate />
            </Field>
            <Field label="ผู้ดำเนินการ">
              <Select value={form.performedBy} onChange={(e) => update("performedBy", e.target.value)}>
                <option value="">-</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="ผูกกับใบซ่อม (ถ้ามี)">
              <Select value={form.repairTicketId} onChange={(e) => update("repairTicketId", e.target.value)} disabled={allTickets.length === 0}>
                <option value="">{allTickets.length ? "ไม่ผูก" : "ไม่มีใบซ่อมของเครื่องนี้"}</option>
                {allTickets.map((t) => <option key={t.id} value={t.id}>{t.ticketNo}</option>)}
              </Select>
            </Field>
            <Field label="วันครบกำหนดครั้งถัดไป">
              <DatePicker value={form.nextDueDate} onChange={(v) => update("nextDueDate", v)} placeholder={`ค่าเริ่มต้น +${monthsLabel(policy.upsBatteryMonths)}`} />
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
