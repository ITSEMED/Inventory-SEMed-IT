"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Cpu, MemoryStick, HardDrive, CircuitBoard, Zap, Box, Fan, Monitor, Package,
  Plus, Pencil, PackageMinus, PackagePlus, Trash2, Wrench, PackageCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate, formatCurrency, daysUntil } from "@/lib/utils";
import {
  addComponent, updateComponent, markComponentRemoved, reactivateComponent, deleteComponent,
} from "@/lib/actions/asset-components";
import {
  sendComponentToRepair, returnComponentFromRepair, addComponentAndLinkTicket, listLinkableOpenTickets,
  type ComponentReturnOutcome,
} from "@/lib/actions/component-repair";
import {
  TYPE_LABEL, ComponentFormFields, emptyComponentForm,
  type ComponentFormState, type VendorOpt,
} from "./component-form-fields";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";

const TYPE_ICON: Record<string, typeof Cpu> = {
  cpu: Cpu,
  ram: MemoryStick,
  storage: HardDrive,
  gpu: CircuitBoard,
  motherboard: CircuitBoard,
  psu: Zap,
  case_chassis: Box,
  cooler: Fan,
  monitor: Monitor,
  other: Package,
};

export type ComponentRow = {
  id: number;
  componentType: string;
  brand: string | null;
  model: string | null;
  serialNo: string | null;
  spec: string | null;
  purchaseDate: string | null;
  warrantyEnd: string | null;
  warrantyAdvice: string | null;
  price: number | null;
  vendorName: string | null;
  status: string;
  installedDate: string;
  removedDate: string | null;
  notes: string | null;
  /** เลขใบซ่อมที่ยังเปิดอยู่บนชิ้นนี้ — อนุมาน "กำลังส่งซ่อม" จากตรงนี้ ไม่เก็บสถานะซ้ำใน DB */
  openTicketId?: number | null;
  openTicketNo?: string | null;
  /** S/N ของชิ้นที่มาแทน (กรณีเคลมได้ของใหม่) — ใช้โชว์สายการเปลี่ยนในประวัติ */
  replacedBySerial?: string | null;
};

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

function rowToForm(r: ComponentRow, vendors: VendorOpt[]): ComponentFormState {
  const vendor = vendors.find((v) => v.name === r.vendorName);
  return {
    id: r.id,
    componentType: r.componentType,
    brand: r.brand ?? "",
    model: r.model ?? "",
    serialNo: r.serialNo ?? "",
    spec: r.spec ?? "",
    purchaseDate: toDateInput(r.purchaseDate),
    warrantyEnd: toDateInput(r.warrantyEnd),
    warrantyAdvice: r.warrantyAdvice ?? "",
    price: r.price != null ? String(r.price) : "",
    vendorId: vendor ? String(vendor.id) : "",
    installedDate: toDateInput(r.installedDate) || new Date().toISOString().slice(0, 10),
    notes: r.notes ?? "",
  };
}

function warrantyBadgeClass(warrantyEnd: string | null): string {
  if (!warrantyEnd) return "text-muted-foreground";
  const days = daysUntil(warrantyEnd);
  if (days == null) return "text-muted-foreground";
  if (days < 0) return "text-destructive font-semibold";
  if (days <= 30) return "text-destructive font-semibold";
  if (days <= 90) return "text-warm font-semibold";
  return "text-foreground";
}

/**
 * เดิมนิยามซ้อนอยู่ในตัว ComponentBom แล้วปิดคลุม pending/setSendTarget/setReturnTarget/openEdit/
 * remove/reactivate/remove_delete จาก closure — React เห็นเป็นฟังก์ชันคนละตัวทุกครั้งที่ parent
 * re-render (พิมพ์ในฟอร์ม/เปลี่ยน pending) จึง unmount+remount ทุกแถวของตารางใหม่หมดโดยไม่จำเป็น
 * ย้ายออกมาเป็น component ระดับโมดูล รับ callback เป็น prop (curry ค่า row ไว้ตอนเรียกแทน)
 */
function Row({ row, isRemoved, pending, onSendClaim, onReceiveBack, onEdit, onRemove, onReactivate, onDeletePermanent }: {
  row: ComponentRow;
  isRemoved: boolean;
  pending: boolean;
  onSendClaim: () => void;
  onReceiveBack: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onReactivate: () => void;
  onDeletePermanent: () => void;
}) {
  const Icon = TYPE_ICON[row.componentType] ?? Package;
  return (
    <div
      className={cn(
        "grid grid-cols-12 items-center gap-2 px-3 py-2.5 text-xs",
        isRemoved && "opacity-50"
      )}
    >
      <div className="col-span-2 flex items-center gap-2">
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
          <Icon className="h-3 w-3 text-muted-foreground" />
        </div>
        <span className={cn(isRemoved && "line-through")}>{TYPE_LABEL[row.componentType] ?? row.componentType}</span>
      </div>
      <div className={cn("col-span-2", isRemoved && "line-through")}>
        {[row.brand, row.model].filter(Boolean).join(" ") || "-"}
        {/* "กำลังส่งซ่อม" อนุมานจากใบซ่อมที่ยังเปิด ไม่ได้เก็บเป็นสถานะซ้ำใน DB
            ยกเลิกใบซ่อมเมื่อไหร่ ป้ายนี้หายเองทันที ไม่มีทาง desync */}
        {row.openTicketNo && (
          <span className="ml-2 inline-flex items-center gap-1 rounded-md border border-violet/30 bg-violet/10 px-1.5 py-0.5 text-2xs font-medium text-violet">
            <Wrench className="h-3 w-3" /> กำลังส่งซ่อม · {row.openTicketNo}
          </span>
        )}
        {isRemoved && row.replacedBySerial && (
          <span className="ml-2 text-2xs font-normal text-muted-foreground">→ แทนด้วย S/N {row.replacedBySerial}</span>
        )}
      </div>
      <div className="col-span-1 font-mono text-xs text-muted-foreground">{row.serialNo ?? "-"}</div>
      <div className="col-span-2 text-xs text-muted-foreground">{row.spec ?? "-"}</div>
      <div className="col-span-1 text-xs text-muted-foreground">
        {formatDate(row.installedDate)}
        {isRemoved && row.removedDate && (
          <span className="mt-0.5 block text-2xs font-normal">ถอดออก {formatDate(row.removedDate)}</span>
        )}
      </div>
      <div className={cn("col-span-1 text-xs", !isRemoved && warrantyBadgeClass(row.warrantyEnd))}>
        {row.warrantyEnd ? formatDate(row.warrantyEnd) : "-"}
        {/* วันที่อย่างเดียวบังคับให้คนอ่านคำนวณในหัวเอง — บอกจำนวนวันไปเลย
            (ชิ้นที่ถอดออกแล้วไม่ต้องบอก ประกันไม่เกี่ยวแล้ว) */}
        {!isRemoved && row.warrantyEnd && (() => {
          const d = daysUntil(row.warrantyEnd);
          if (d == null) return null;
          return (
            <span className="mt-0.5 block text-2xs font-normal opacity-80">
              {d < 0 ? `หมดแล้ว ${Math.abs(d)} วัน` : d === 0 ? "หมดวันนี้" : `เหลือ ${d} วัน`}
            </span>
          );
        })()}
      </div>
      <div className="col-span-1 text-xs text-muted-foreground">{row.warrantyAdvice ?? "-"}</div>
      <div className="col-span-1 text-xs text-muted-foreground">{row.price != null ? formatCurrency(row.price) : "-"}</div>
      <div className="col-span-1 flex items-center justify-end gap-1.5">
        {!isRemoved ? (
          <>
            {/* ส่งซ่อม → กลายเป็นปุ่มรับคืนเมื่อมีใบค้าง (ปุ่มเดียวเปลี่ยนตามสถานะ ไม่เพิ่มไอคอนให้รก) */}
            {row.openTicketNo ? (
              <button title={`รับคืนจากใบ ${row.openTicketNo}`} onClick={onReceiveBack} className="text-violet hover:text-primary" disabled={pending}>
                <PackageCheck className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button title="ส่งซ่อม / เคลมชิ้นนี้" onClick={onSendClaim} className="text-muted-foreground hover:text-violet" disabled={pending}>
                <Wrench className="h-3.5 w-3.5" />
              </button>
            )}
            <button title="แก้ไข" onClick={onEdit} className="text-muted-foreground hover:text-primary" disabled={pending}>
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button title="ถอดออก" onClick={onRemove} className="text-muted-foreground hover:text-warm" disabled={pending}>
              <PackageMinus className="h-3.5 w-3.5" />
            </button>
          </>
        ) : (
          <button title="คืนสถานะ" onClick={onReactivate} className="text-muted-foreground hover:text-primary" disabled={pending}>
            <PackagePlus className="h-3.5 w-3.5" />
          </button>
        )}
        {/* บั๊กเดิม: ปุ่มนี้ไม่มี aria-label มาตั้งแต่แรก แต่ scanner (ui-conventions.test.ts) จับไม่เจอ
            เพราะ onClick={() => remove_delete(row.id)} เดิมมี "=>" ไปลวง regex ให้ตัด attrs สั้นเกินจริง
            พอย้าย callback ออกมาเป็น curried prop (ไม่มี "=>" ในนี้แล้ว) scanner จับได้ถูกต้อง — แก้ของจริง */}
        <button title="ลบถาวร (ข้อมูลผิดพลาด)" aria-label={`ลบข้อมูลชิ้นส่วน ${TYPE_LABEL[row.componentType] ?? row.componentType} ถาวร${row.serialNo ? ` (S/N ${row.serialNo})` : ""}`}
          onClick={onDeletePermanent} className="text-muted-foreground hover:text-destructive" disabled={pending}>
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

export function ComponentBom({
  assetId,
  components,
  vendors,
  knownBrands = {},
  knownModels = {},
  computerSpec,
}: {
  assetId: number;
  assetIdStr: string;
  components: ComponentRow[];
  vendors: VendorOpt[];
  /** ยี่ห้อที่เคยกรอกไว้จริงในระบบ แยกตามหมวด — รวมกับ TYPE_BRANDS เป็นตัวเลือกใน dropdown */
  knownBrands?: Record<string, string[]>;
  /** รุ่นที่เคยกรอกไว้จริงในระบบ แยกตามหมวด — ใช้ทำ Combobox ช่อง "รุ่น / Model" */
  knownModels?: Record<string, string[]>;
  /** ค่าปัจจุบันของสเปคเครื่อง (cpu/ram/vga/...) — ใช้เช็ค BOM Reconciliation Gate ตอนเพิ่ม component
   * ตัวแรกของประเภทนั้น (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) */
  computerSpec?: Partial<Record<"cpu" | "ram" | "vga" | "storage" | "motherboard" | "psu" | "caseChassis" | "cooler" | "otherSpec", string | null>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ComponentFormState>(emptyComponentForm());
  const [initialForm, setInitialForm] = useState<ComponentFormState>(emptyComponentForm());
  const [pending, startTransition] = useTransition();
  const [showHistory, setShowHistory] = useState(false);
  const [sendTarget, setSendTarget] = useState<ComponentRow | null>(null);
  const [returnTarget, setReturnTarget] = useState<ComponentRow | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && JSON.stringify(form) !== JSON.stringify(initialForm);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // ผูกกับใบซ่อมที่เปิดอยู่ (ถ้ามี) ตอนเพิ่มชิ้นส่วนใหม่ — เฉพาะใบที่ยังไม่ผูกกับ component ไหนเลย
  // (กันผูกซ้อน เงื่อนไขเดียวกับ addComponentAndLinkTicket ฝั่งเซิร์ฟเวอร์)
  const [linkableTickets, setLinkableTickets] = useState<{ id: number; ticketNo: string; symptom: string | null }[]>([]);
  const [linkTicketId, setLinkTicketId] = useState<string>("");
  useEffect(() => {
    if (!open || form.id != null) return; // เฉพาะตอนเพิ่มใหม่ ไม่ใช่แก้ไข
    listLinkableOpenTickets(assetId).then(setLinkableTickets).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.id]);

  const active = useMemo(() => components.filter((c) => c.status === "active"), [components]);
  const removed = useMemo(() => components.filter((c) => c.status !== "active"), [components]);

  const set = (k: keyof ComponentFormState, v: string) => setForm((s) => ({ ...s, [k]: v }));

  function openAdd() {
    const f = emptyComponentForm();
    setForm(f);
    setInitialForm(f);
    setLinkTicketId("");
    setOpen(true);
  }

  function openEdit(row: ComponentRow) {
    const f = rowToForm(row, vendors);
    setForm(f);
    setInitialForm(f);
    setLinkTicketId("");
    setOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      componentType: form.componentType,
      brand: form.brand || null,
      model: form.model || null,
      serialNo: form.serialNo || null,
      spec: form.spec || null,
      purchaseDate: form.purchaseDate || null,
      warrantyEnd: form.warrantyEnd || null,
      warrantyAdvice: form.warrantyAdvice || null,
      price: form.price !== "" ? Number(form.price) : null,
      vendorId: form.vendorId !== "" ? Number(form.vendorId) : null,
      installedDate: form.installedDate || null,
      notes: form.notes || null,
    };

    // BOM Reconciliation Gate — เตือนครั้งเดียวตอนเพิ่ม component ตัวแรกของประเภทนี้ ถ้าช่องสเปคเครื่อง
    // เดิมมีค่ากรอกเองอยู่แล้ว (เช่น "16GB DDR4") เพราะ sync จะเริ่มยึดตาม BOM ล้วนๆ ทันที ถ้าของเดิม
    // ยังติดตั้งอยู่จริงแต่ไม่เคย log ไว้ ค่าที่ sync มาจะไม่ครบ (ดู docs/adr/0007)
    if (form.id == null) {
      const specField = SPEC_FIELD_BY_COMPONENT_TYPE[form.componentType as keyof typeof SPEC_FIELD_BY_COMPONENT_TYPE];
      const alreadyTracked = active.some((c) => c.componentType === form.componentType);
      const currentSpecValue = specField ? computerSpec?.[specField] : null;
      if (!alreadyTracked && currentSpecValue) {
        const ok = await confirm({
          title: "มีสเปคเดิมกรอกไว้อยู่แล้ว",
          description: `ช่อง "${TYPE_LABEL[form.componentType] ?? form.componentType}" ตอนนี้มีค่า "${currentSpecValue}" อยู่ — ถ้าของเดิมยังติดตั้งอยู่จริง ควรเพิ่มเป็นชิ้นส่วนแยกอีกแถวด้วย ไม่งั้นระบบจะนับแค่ชิ้นที่กำลังเพิ่มนี้เท่านั้น (สเปครวมจะไม่ครบ) ดำเนินการต่อเลยไหม?`,
          confirmLabel: "ดำเนินการต่อ",
        });
        if (!ok) return;
      }
    }

    startTransition(async () => {
      const res = form.id != null
        ? await updateComponent(form.id, payload)
        : linkTicketId
          ? await addComponentAndLinkTicket({ assetId, ticketId: Number(linkTicketId), ...payload })
          : await addComponent({ assetId, ...payload });
      if (res.success) {
        toast.success(form.id != null ? "แก้ไขชิ้นส่วนเรียบร้อย" : linkTicketId ? "เพิ่มชิ้นส่วนและผูกกับใบซ่อมเรียบร้อย" : "เพิ่มชิ้นส่วนเรียบร้อย");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(res.error ?? "เกิดข้อผิดพลาด");
      }
    });
  }

  async function remove(id: number) {
    if (!(await confirm({ title: "ยืนยันว่าถอดชิ้นส่วนนี้ออกจากเครื่องแล้ว?", description: "ระบบจะเก็บประวัติไว้" }))) return;
    startTransition(async () => {
      const res = await markComponentRemoved(id);
      if (res.success) { toast.success("บันทึกการถอดชิ้นส่วนแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  function reactivate(id: number) {
    startTransition(async () => {
      const res = await reactivateComponent(id);
      if (res.success) { toast.success("คืนสถานะชิ้นส่วนแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  async function remove_delete(id: number) {
    if (!(await confirm({ title: "ลบข้อมูลชิ้นส่วนนี้ถาวร?", description: "ใช้เฉพาะกรณีบันทึกผิดพลาดเท่านั้น (ไม่สามารถกู้คืนได้)", confirmLabel: "ลบถาวร", tone: "destructive" }))) return;
    startTransition(async () => {
      const res = await deleteComponent(id);
      if (res.success) { toast.success("ลบข้อมูลแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }


  return (
    <>
      {confirmDialog}
      <div className="flex items-center justify-between">
        <h2 className="font-manrope text-sm font-semibold">ชิ้นส่วนคอมพิวเตอร์ (BOM) ({active.length})</h2>
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={openAdd}>
          <Plus className="h-3.5 w-3.5" /> เพิ่มชิ้นส่วน
        </Button>
      </div>

      {components.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          ยังไม่มีข้อมูลชิ้นส่วน — เหมาะสำหรับคอมพิวเตอร์ที่ประกอบเอง (custom build) ที่แต่ละชิ้นมีประกันและ Serial ต่างกัน กด &quot;+ เพิ่มชิ้นส่วน&quot; เพื่อเริ่มบันทึก
        </p>
      ) : (
        <div className="rounded-xl border border-border">
          <div className="grid grid-cols-12 gap-2 border-b border-border bg-foreground/[0.02] px-3 py-2 text-2xs uppercase tracking-wider text-muted-foreground">
            <div className="col-span-2">ประเภท</div>
            <div className="col-span-2">ยี่ห้อ/รุ่น</div>
            <div className="col-span-1">Serial No.</div>
            <div className="col-span-2">สเปค</div>
            <div className="col-span-1">วันที่ติดตั้ง</div>
            <div className="col-span-1">ประกันหมด</div>
            <div className="col-span-1">Advice</div>
            <div className="col-span-1">ราคา</div>
            <div className="col-span-1 text-right">การกระทำ</div>
          </div>
          <div className="divide-y divide-border">
            {active.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted-foreground">ไม่มีชิ้นส่วนที่ใช้งานอยู่</p>
            ) : (
              active.map((r) => (
                <Row key={r.id} row={r} isRemoved={false} pending={pending}
                  onSendClaim={() => setSendTarget(r)} onReceiveBack={() => setReturnTarget(r)}
                  onEdit={() => openEdit(r)} onRemove={() => remove(r.id)}
                  onReactivate={() => reactivate(r.id)} onDeletePermanent={() => remove_delete(r.id)} />
              ))
            )}
          </div>

          {removed.length > 0 && (
            <div className="border-t border-border">
              <button
                className="w-full px-3 py-2 text-left text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setShowHistory((s) => !s)}
              >
                {showHistory ? "▾" : "▸"} ประวัติชิ้นส่วนที่ถอดออก ({removed.length})
              </button>
              {showHistory && (
                <div className="divide-y divide-border border-t border-border">
                  {removed.map((r) => (
                    <Row key={r.id} row={r} isRemoved pending={pending}
                      onSendClaim={() => setSendTarget(r)} onReceiveBack={() => setReturnTarget(r)}
                      onEdit={() => openEdit(r)} onRemove={() => remove(r.id)}
                      onReactivate={() => reactivate(r.id)} onDeletePermanent={() => remove_delete(r.id)} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id != null ? "แก้ไขชิ้นส่วน" : "เพิ่มชิ้นส่วนคอมพิวเตอร์"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <ComponentFormFields form={form} set={set} vendors={vendors} knownBrands={knownBrands} knownModels={knownModels} />
            {/* เฉพาะตอนเพิ่มใหม่ (ไม่ใช่แก้ไข) และเครื่องนี้มีใบซ่อมเปิดค้างที่ยังไม่ผูกกับชิ้นส่วนไหนเลย —
                เผื่อชิ้นที่กำลังเพิ่มนี้คือของที่เปลี่ยนแทนตัวที่แจ้งซ่อมไว้ ผูกให้เสร็จในขั้นตอนเดียว
                ไม่ต้องย้อนไปกดผูกที่หน้าใบซ่อมอีกที (ดู addComponentAndLinkTicket) */}
            {form.id == null && linkableTickets.length > 0 && (
              <div className="grid gap-1.5">
                <Label>ผูกกับใบซ่อมที่เปิดอยู่ (ถ้าชิ้นนี้คือของที่เปลี่ยนแทน)</Label>
                <Select value={linkTicketId} onChange={(e) => setLinkTicketId(e.target.value)}>
                  <option value="">— ไม่ผูก —</option>
                  {linkableTickets.map((t) => (
                    <option key={t.id} value={t.id}>{t.ticketNo}{t.symptom ? ` — ${t.symptom}` : ""}</option>
                  ))}
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              บันทึก
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {sendTarget && (
        <SendComponentDialog
          row={sendTarget}
          vendors={vendors}
          onClose={() => setSendTarget(null)}
          onDone={() => { setSendTarget(null); router.refresh(); }}
        />
      )}
      {returnTarget && (
        <ReturnComponentDialog
          row={returnTarget}
          onClose={() => setReturnTarget(null)}
          onDone={() => { setReturnTarget(null); router.refresh(); }}
        />
      )}
    </>
  );
}

/* ---------------- ส่งซ่อม / เคลม เฉพาะชิ้นส่วน ---------------- */
function SendComponentDialog({ row, vendors, onClose, onDone }: { row: ComponentRow; vendors: VendorOpt[]; onClose: () => void; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [type, setType] = useState<"repair" | "claim">("claim");
  const [machineGoesToo, setMachineGoesToo] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const [symptom, setSymptom] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  const label = [row.brand, row.model].filter(Boolean).join(" ") || TYPE_LABEL[row.componentType];
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = type !== "claim" || machineGoesToo || vendorName !== "" || symptom !== "" || expectedReturn !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await sendComponentToRepair({ componentId: row.id, type, machineGoesToo, vendorName: vendorName || null, symptom: symptom || null, expectedReturn: expectedReturn || null });
      if (r.ok) { toast.success(`เปิดใบ ${r.ticketNo} แล้ว`); onDone(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => !v && onClose()); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>ส่งซ่อม / เคลม — {label}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            {TYPE_LABEL[row.componentType]} · {label}
            {row.serialNo && <> · S/N <span className="font-mono text-foreground">{row.serialNo}</span></>}
          </p>
          <div className="grid gap-1.5">
            <Label>ประเภท</Label>
            <Select value={type} onChange={(e) => setType(e.target.value as "repair" | "claim")}>
              <option value="claim">เคลมประกัน</option>
              <option value="repair">ซ่อม (เสียเงิน)</option>
            </Select>
          </div>

          {/* จุดตัดสินใจสำคัญ — ถ้าเครื่องไม่ได้ไปด้วย ระบบจะไม่แตะสถานะและผู้ถือครองของเครื่องเลย */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border p-3 transition-colors hover:border-primary/35">
            <input type="checkbox" checked={machineGoesToo} onChange={(e) => setMachineGoesToo(e.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
            <span className="text-xs">
              <span className="font-medium text-foreground">ส่งทั้งเครื่องไปด้วย</span>
              <br />
              <span className="text-muted-foreground">
                {machineGoesToo
                  ? "เครื่องจะถูกตั้งเป็น “ส่งซ่อม” และบันทึกการเคลื่อนย้าย"
                  : "ถอดเฉพาะชิ้นนี้ส่งไป — เครื่องยังใช้งานได้ สถานะและผู้ถือครองไม่เปลี่ยน"}
              </span>
            </span>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>ผู้จำหน่าย / ศูนย์บริการ</Label>
              <Combobox value={vendorName} onChange={setVendorName} options={vendors.map((v) => v.name)} placeholder="เลือกหรือพิมพ์…" />
            </div>
            <div className="grid gap-1.5">
              <Label>คาดว่าจะได้คืน</Label>
              <DatePicker value={expectedReturn} onChange={setExpectedReturn} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>อาการเสีย</Label>
            <Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} rows={3} placeholder="เช่น จอไม่ขึ้นภาพ พัดลมดังผิดปกติ" />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => !v && onClose())} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>เปิดใบซ่อม</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

/* ---------------- รับคืนชิ้นส่วนจากซ่อม/เคลม ---------------- */
function ReturnComponentDialog({ row, onClose, onDone }: { row: ComponentRow; onClose: () => void; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<ComponentReturnOutcome>("replaced");
  const [resolution, setResolution] = useState("");
  const [cost, setCost] = useState("");
  const [initialReturnedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [returnedDate, setReturnedDate] = useState(initialReturnedDate);
  const [rep, setRep] = useState({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
  const label = [row.brand, row.model].filter(Boolean).join(" ") || TYPE_LABEL[row.componentType];
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = outcome !== "replaced" || resolution !== "" || cost !== "" || returnedDate !== initialReturnedDate
    || rep.serialNo !== "" || rep.warrantyEnd !== "" || rep.warrantyAdvice !== "" || rep.price !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await returnComponentFromRepair({
        ticketId: row.openTicketId!,
        outcome,
        resolution: resolution || null,
        cost: cost !== "" ? Number(cost) : null,
        returnedDate: returnedDate || null,
        replacement: outcome === "replaced"
          ? { serialNo: rep.serialNo, warrantyEnd: rep.warrantyEnd || null, warrantyAdvice: rep.warrantyAdvice || null, price: rep.price !== "" ? Number(rep.price) : null }
          : undefined,
      });
      if (r.ok) { toast.success("รับคืนเรียบร้อย"); onDone(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => !v && onClose()); }}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>รับคืน — {label}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            ใบ <span className="font-mono text-foreground">{row.openTicketNo}</span>
            {row.serialNo && <> · ตัวเดิม S/N <span className="font-mono text-foreground">{row.serialNo}</span></>}
          </p>

          <div className="grid gap-1.5">
            <Label>ผลการซ่อม / เคลม</Label>
            <Select value={outcome} onChange={(e) => setOutcome(e.target.value as ComponentReturnOutcome)}>
              <option value="replaced">เปลี่ยนตัวใหม่ (S/N คนละตัว)</option>
              <option value="repaired">ซ่อมได้ ใช้ตัวเดิมต่อ</option>
              <option value="returned_unfixed">คืนของเดิม ไม่ได้ซ่อม</option>
              <option value="unrepairable">เคลมไม่ผ่าน / ซ่อมไม่ได้ — ถอดออก</option>
            </Select>
            <p className="text-2xs text-muted-foreground">
              {outcome === "replaced" && "ชิ้นเดิมจะถูกปิด และสร้างชิ้นใหม่ผูกไว้ในเครื่อง — ประวัติจะเห็นว่าตัวไหนแทนตัวไหน"}
              {outcome === "repaired" && "ชิ้นเดิมกลับมาใช้งานตามปกติ ไม่มีอะไรเปลี่ยน"}
              {outcome === "returned_unfixed" && "ได้ตัวเดิมคืนแบบไม่ได้ซ่อม (เช่น ไม่คุ้มค่าซ่อม) — ชิ้นเดิมยังอยู่ ไม่ถอดออก"}
              {outcome === "unrepairable" && "ชิ้นเดิมจะถูกถอดออกจากเครื่อง และไม่มีชิ้นใหม่มาแทน"}
            </p>
          </div>

          {outcome === "replaced" && (
            <div className="grid gap-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3">
              <p className="text-xs font-medium text-foreground">ข้อมูลชิ้นใหม่ที่ได้มา</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Serial No. ใหม่</Label>
                  <Input value={rep.serialNo} onChange={(e) => setRep({ ...rep, serialNo: e.target.value })} placeholder="S/N ของตัวที่ได้มา" />
                </div>
                <div className="grid gap-1.5">
                  <Label>ประกันหมด</Label>
                  {/* ไม่คำนวณให้ เพราะนโยบายต่างกันไปตามผู้ขาย บางเจ้าให้ใหม่เต็ม บางเจ้าให้เท่าที่เหลือ */}
                  <DatePicker value={rep.warrantyEnd} onChange={(v) => setRep({ ...rep, warrantyEnd: v })} />
                </div>
                <div className="grid gap-1.5">
                  <Label>Advice / รหัสเคลม</Label>
                  <Input value={rep.warrantyAdvice} onChange={(e) => setRep({ ...rep, warrantyAdvice: e.target.value })} />
                </div>
                <div className="grid gap-1.5">
                  <Label>ราคา (ถ้ามี)</Label>
                  <Input type="number" value={rep.price} onChange={(e) => setRep({ ...rep, price: e.target.value })} />
                </div>
              </div>
              <p className="text-2xs text-muted-foreground">ยี่ห้อ/รุ่น/สเปคจะใช้ของเดิม ถ้าได้รุ่นอื่นมาให้แก้ทีหลังที่ปุ่มแก้ไข</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>วันที่รับคืน</Label>
              <DatePicker value={returnedDate} onChange={setReturnedDate} />
            </div>
            <div className="grid gap-1.5">
              <Label>ค่าใช้จ่าย</Label>
              <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0 = ฟรี/ในประกัน" />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>สรุปผล</Label>
            <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} placeholder="เช่น เคลมผ่าน ได้การ์ดใหม่รุ่นเดิม" />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => !v && onClose())} disabled={pending}>ยกเลิก</Button>
          <Button
            type="submit"
            variant="primary"
            loading={pending}
            disabled={outcome === "replaced" && !rep.serialNo.trim()}
          >
            บันทึกรับคืน
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
