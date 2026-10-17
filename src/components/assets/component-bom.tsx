"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, PackageMinus, PackagePlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate, formatCurrency, daysUntil, todayISOInThailand } from "@/lib/utils";
import {
  addComponent, updateComponent, markComponentRemoved, reactivateComponent, deleteComponent,
} from "@/lib/actions/asset-components";
import {
  sendComponentToRepair, addComponentAndLinkTicket, listLinkableOpenTickets,
} from "@/lib/actions/component-repair";
import type { RepairType, ClaimOutcome } from "@prisma/client";
import {
  TYPE_LABEL, ComponentFormFields, emptyComponentForm,
  type ComponentFormState, type VendorOpt,
} from "./component-form-fields";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";
import { ReturnComponentDialog } from "@/components/repairs/return-component-dialog";
import { PrintComponentLabelButton } from "@/components/repairs/print-component-label-button";
import { NX_DLG } from "@/styles/nx-fonts";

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
  /** type ของใบซ่อมที่เปิดอยู่ (ถ้ามี) — คุมว่ากล่อง "ผลเคลม" ควรโผล่ตอนรับคืนไหม (เฉพาะ type=claim) */
  openTicketType?: RepairType | null;
  /** ค่า claimOutcome ปัจจุบันของใบที่เปิดอยู่ (ถ้าเคยตั้งไว้ผ่านหน้าแก้ไขมาก่อน) */
  openTicketClaimOutcome?: ClaimOutcome | null;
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
    installedDate: toDateInput(r.installedDate) || todayISOInThailand(),
    notes: r.notes ?? "",
  };
}

/** ป้ายประกันของชิ้นส่วน — วันที่อย่างเดียวบังคับให้คนอ่านคำนวณในหัวเอง บอกจำนวนวันไปเลย */
function warrantyState(warrantyEnd: string | null): { tone: "ok" | "warn" | "crit"; text: string } | null {
  if (!warrantyEnd) return null;
  const d = daysUntil(warrantyEnd);
  if (d == null) return null;
  if (d < 0) return { tone: "crit", text: `ประกันหมดแล้ว ${Math.abs(d)} วัน` };
  if (d === 0) return { tone: "crit", text: "ประกันหมดวันนี้" };
  if (d <= 30) return { tone: "crit", text: `ประกันเหลือ ${d} วัน` };
  if (d <= 90) return { tone: "warn", text: `ประกันเหลือ ${d} วัน` };
  return { tone: "ok", text: `ประกันถึง ${formatDate(warrantyEnd)}` };
}

/** ลำดับช่องตามที่ช่างเปิดฝาเครื่องแล้วมอง: ซีพียู → แรม → ที่เก็บข้อมูล → การ์ดจอ → ที่เหลือ */
/** ข้อความเดียวกันหรืออันหนึ่งมีอีกอันอยู่ข้างใน (ไม่สนตัวพิมพ์ เครื่องหมาย (R)(TM) และช่องว่าง) */
const norm = (t: string) => t.toLowerCase().replace(/\((r|tm)\)/g, "").replace(/cpu/g, "").replace(/\s+/g, " ").trim();
const sameText = (a: string, b: string) => { const x = norm(a), y = norm(b); return x.includes(y) || y.includes(x); };

const BAY_ORDER = ["cpu", "ram", "storage", "gpu", "motherboard", "psu", "cooler", "case_chassis", "monitor", "other"];

type RowHandlers = {
  pending: boolean;
  onSendClaim: () => void;
  onReceiveBack: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onReactivate: () => void;
  onDeletePermanent: () => void;
};

/** เมนู "เพิ่มเติม" ของชิ้นส่วนหนึ่งชิ้น (แก้ไข/ถอดออก หรือ ใส่กลับ · ลบถาวร) */
function PartMenu({ row, isRemoved, pending, onEdit, onRemove, onReactivate, onDeletePermanent }: { row: ComponentRow; isRemoved: boolean } & RowHandlers) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="nxai-btn sm ghost" disabled={pending}
          aria-label={`การจัดการอื่นของชิ้นส่วน ${TYPE_LABEL[row.componentType] ?? row.componentType}${row.serialNo ? ` S/N ${row.serialNo}` : ""}`}>
          เพิ่มเติม
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {!isRemoved ? (
          <>
            <DropdownMenuItem onSelect={onEdit}><Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> แก้ไข</DropdownMenuItem>
            <DropdownMenuItem onSelect={onRemove}><PackageMinus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ถอดออก</DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem onSelect={onReactivate}><PackagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ใส่กลับ (คืนสถานะ)</DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onDeletePermanent} className="text-muted-foreground focus:text-destructive">
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> ลบถาวร (ข้อมูลผิดพลาด)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * ชิ้นส่วนหนึ่งชิ้นในช่องของมัน (แบบ B: docs/mockups/asset-item-panels-nx-minimal-b.html)
 * component ระดับโมดูล รับ callback เป็น prop — นิยามซ้อนใน ComponentBom จะถูก unmount+remount ทุกครั้งที่ parent re-render
 */
function Slot(props: { row: ComponentRow } & RowHandlers) {
  const { row, pending, onSendClaim, onReceiveBack } = props;
  const name = [row.brand, row.model].filter(Boolean).join(" ");
  const war = warrantyState(row.warrantyEnd);
  return (
    <div className={cn("nxai-slot", row.openTicketNo && "claim")}>
      <b>{row.spec || name || TYPE_LABEL[row.componentType] || row.componentType}</b>
      {/* รุ่นซ้ำกับสเปค (ชิ้นที่ Agent กรอกให้มักใส่ชื่อเดียวกันทั้งสองช่อง) ไม่ขึ้นสองบรรทัด */}
      {row.spec && name && !sameText(name, row.spec) && <span>{name}</span>}
      {row.serialNo && <small className="nxai-mono">S/N {row.serialNo}</small>}
      <small>
        ติดตั้ง {formatDate(row.installedDate)}
        {row.price != null ? ` · ${formatCurrency(row.price)}` : ""}
        {row.warrantyAdvice ? ` · Advice ${row.warrantyAdvice}` : ""}
      </small>
      {/* "กำลังส่งซ่อม" อนุมานจากใบซ่อมที่ยังเปิด ไม่ได้เก็บเป็นสถานะซ้ำใน DB — ยกเลิกใบซ่อมเมื่อไร ป้ายนี้หายเอง */}
      {row.openTicketNo
        ? <small><span className="nxai-pill warn">กำลังส่งซ่อม</span> <span className="nxai-mono">{row.openTicketNo}</span></small>
        : war ? <small><span className={cn("nxai-pill", war.tone)}>{war.text}</span></small> : <small>ประกันไม่ระบุ</small>}
      <div className="nxai-row">
        {/* ปุ่มเดียวเปลี่ยนความหมายตามว่ามีใบซ่อมเปิดค้างอยู่ไหม */}
        {row.openTicketNo
          ? <button type="button" className="nxai-btn sm" onClick={onReceiveBack} disabled={pending}>รับคืน</button>
          : <button type="button" className="nxai-btn sm" onClick={onSendClaim} disabled={pending}>ส่งเคลม</button>}
        <PartMenu isRemoved={false} {...props} />
      </div>
    </div>
  );
}

/** ชิ้นส่วนที่ถอดออกแล้ว — แถวในรายการพับท้ายการ์ด */
function RemovedRow(props: { row: ComponentRow } & RowHandlers) {
  const { row, pending, onSendClaim, onReceiveBack } = props;
  return (
    <li>
      <div className="nxai-item-m">
        <p>
          <span>{TYPE_LABEL[row.componentType] ?? row.componentType} · {[row.brand, row.model].filter(Boolean).join(" ") || row.spec || "ไม่ระบุรุ่น"}</span>
          {row.serialNo && <span className="nxai-dim nxai-mono">S/N {row.serialNo}</span>}
        </p>
        <span>
          {row.removedDate ? `ถอดออก ${formatDate(row.removedDate)}` : "ถอดออกแล้ว"}
          {row.replacedBySerial ? ` · แทนด้วย S/N ${row.replacedBySerial}` : ""}
          {row.openTicketNo ? ` · กำลังส่งซ่อม ${row.openTicketNo}` : ""}
        </span>
      </div>
      <div className="nxai-row">
        {row.openTicketNo
          ? <button type="button" className="nxai-btn sm" onClick={onReceiveBack} disabled={pending}>รับคืน</button>
          : <button type="button" className="nxai-btn sm" onClick={onSendClaim} disabled={pending}>ส่งเคลม</button>}
        <PartMenu isRemoved {...props} />
      </div>
    </li>
  );
}

export function ComponentBom({
  assetId,
  assetIdStr,
  components,
  vendors,
  knownBrands = {},
  knownModels = {},
  computerSpec,
  operatorEmail = null,
  ramSlotsTotal = null,
}: {
  assetId: number;
  assetIdStr: string;
  components: ComponentRow[];
  vendors: VendorOpt[];
  /** ยี่ห้อที่เคยกรอกไว้จริงในระบบ แยกตามหมวด — รวมกับ TYPE_BRANDS เป็นตัวเลือกใน dropdown */
  knownBrands?: Record<string, string[]>;
  /** รุ่นที่เคยกรอกไว้จริงในระบบ แยกตามหมวด — ใช้ทำ Combobox ช่อง "รุ่น / Model" */
  knownModels?: Record<string, string[]>;
  /** อีเมลผู้ใช้ปัจจุบัน — prefill ช่อง "ผู้ตรวจสอบยืนยัน" ใน ReturnComponentDialog ตอนเลือกผล "เคลมไม่ผ่าน" */
  operatorEmail?: string | null;
  /** จำนวนช่อง RAM ทั้งหมดบนเมนบอร์ด (จาก Agent) — มีค่าจึงวาดช่องว่างได้ ไม่มี = วาดเฉพาะแผงที่มี */
  ramSlotsTotal?: number | null;
  /** ค่าปัจจุบันของสเปคเครื่อง (cpu/ram/vga/...) — ใช้เช็ค BOM Reconciliation Gate ตอนเพิ่ม component
   * ตัวแรกของประเภทนั้น (ดู docs/adr/0007-bom-owns-spec-once-tracked.md) */
  computerSpec?: Partial<Record<"cpu" | "ram" | "vga" | "storage" | "motherboard" | "psu" | "caseChassis" | "cooler" | "otherSpec", string | null>>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ComponentFormState>(emptyComponentForm());
  const [initialForm, setInitialForm] = useState<ComponentFormState>(emptyComponentForm());
  const [pending, startTransition] = useTransition();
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
  // ช่องของแบบ B: จัดชิ้นที่ใช้งานอยู่ตามชนิด เรียงตาม BAY_ORDER · ช่อง RAM ว่าง = ช่องทั้งหมด (จาก Agent) − แผงที่บันทึกไว้
  const bays = useMemo(() => {
    const byType = new Map<string, ComponentRow[]>();
    for (const c of active) byType.set(c.componentType, [...(byType.get(c.componentType) ?? []), c]);
    const rank = (t: string) => { const i = BAY_ORDER.indexOf(t); return i < 0 ? BAY_ORDER.length : i; };
    return [...byType.entries()].sort((x, y) => rank(x[0]) - rank(y[0]));
  }, [active]);
  const ramCount = active.filter((c) => c.componentType === "ram").length;
  const ramFree = ramSlotsTotal && ramCount > 0 ? Math.max(0, Math.min(ramSlotsTotal, 8) - ramCount) : 0;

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
      {/* แบบ B "ภายในเครื่อง": ชิ้นส่วนจัดเป็นช่องตามชนิด ช่อง RAM ที่ว่างก็วาด (รู้จำนวนช่องเมื่อเครื่องผูก Agent) */}
      <div className="nxai-sech">
        <h2>ภายในเครื่อง</h2>
        <small>
          {active.length === 0 ? "ยังไม่มีชิ้นส่วน" : `${active.length} ชิ้น`}
          {ramFree > 0 ? ` · ช่อง RAM ว่าง ${ramFree} ช่อง` : ""}
          {active.length > 0 && active.every((c) => !c.warrantyEnd) ? " · ยังไม่ระบุประกันรายชิ้น" : ""}
        </small>
      </div>

      {components.length === 0 ? (
        <p className="nxai-empty">ยังไม่มีข้อมูลชิ้นส่วน เหมาะสำหรับคอมพิวเตอร์ประกอบเองที่แต่ละชิ้นมีประกันและ Serial ต่างกัน</p>
      ) : active.length === 0 ? (
        <p className="nxai-empty">ไม่มีชิ้นส่วนที่ใช้งานอยู่</p>
      ) : (
        <div className="nxai-bays">
          {bays.map(([type, rows]) => {
            const free = type === "ram" ? ramFree : 0;
            return (
              <div key={type} className={cn("nxai-bay", rows.length + free >= 2 && "w8")}>
                <header>
                  <h3>{TYPE_LABEL[type] ?? type}</h3>
                  <small>
                    {type === "ram" && ramSlotsTotal ? `ใช้ ${rows.length} จาก ${ramSlotsTotal} ช่อง` : rows.length > 1 ? `${rows.length} ชิ้น` : ""}
                  </small>
                </header>
                <div className="nxai-slotrow">
                  {rows.map((r) => (
                    <Slot key={r.id} row={r} pending={pending}
                      onSendClaim={() => setSendTarget(r)} onReceiveBack={() => setReturnTarget(r)}
                      onEdit={() => openEdit(r)} onRemove={() => remove(r.id)}
                      onReactivate={() => reactivate(r.id)} onDeletePermanent={() => remove_delete(r.id)} />
                  ))}
                  {Array.from({ length: free }, (_, i) => <div key={`free-${i}`} className="nxai-slot free">ช่องว่าง</div>)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {removed.length > 0 && (
        <details className="nxai-more">
          <summary>ถอดออกแล้ว {removed.length} ชิ้น</summary>
          <ul className="nxai-items">
            {removed.map((r) => (
              <RemovedRow key={r.id} row={r} pending={pending}
                onSendClaim={() => setSendTarget(r)} onReceiveBack={() => setReturnTarget(r)}
                onEdit={() => openEdit(r)} onRemove={() => remove(r.id)}
                onReactivate={() => reactivate(r.id)} onDeletePermanent={() => remove_delete(r.id)} />
            ))}
          </ul>
        </details>
      )}
      <div className="nxai-row"><button type="button" className="nxai-btn sm" onClick={openAdd}>เพิ่มชิ้นส่วน</button></div>

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-2xl overflow-y-auto`}>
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
              <Field label="ผูกกับใบซ่อมที่เปิดอยู่ (ถ้าชิ้นนี้คือของที่เปลี่ยนแทน)">
                <Select value={linkTicketId} onChange={(e) => setLinkTicketId(e.target.value)}>
                  <option value="">— ไม่ผูก —</option>
                  {linkableTickets.map((t) => (
                    <option key={t.id} value={t.id}>{t.ticketNo}{t.symptom ? ` — ${t.symptom}` : ""}</option>
                  ))}
                </Select>
              </Field>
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
          assetIdStr={assetIdStr}
          onClose={() => setSendTarget(null)}
          onDone={() => { setSendTarget(null); router.refresh(); }}
        />
      )}
      {returnTarget && (
        <ReturnComponentDialog
          open
          onOpenChange={(v) => !v && setReturnTarget(null)}
          ticketId={returnTarget.openTicketId!}
          label={[returnTarget.brand, returnTarget.model].filter(Boolean).join(" ") || TYPE_LABEL[returnTarget.componentType]}
          serialNo={returnTarget.serialNo}
          componentType={returnTarget.componentType}
          isAlreadyOut={returnTarget.status !== "active"}
          operatorEmail={operatorEmail}
          repairType={returnTarget.openTicketType}
          initialClaimOutcome={returnTarget.openTicketClaimOutcome}
          onDone={() => { setReturnTarget(null); router.refresh(); }}
        />
      )}
    </>
  );
}

/* ---------------- ส่งซ่อม / เคลม เฉพาะชิ้นส่วน ---------------- */
function SendComponentDialog({ row, vendors, assetIdStr, onClose, onDone }: { row: ComponentRow; vendors: VendorOpt[]; assetIdStr: string; onClose: () => void; onDone: () => void }) {
  const [pending, start] = useTransition();
  const isAlreadyOut = row.status !== "active";
  const [type, setType] = useState<"repair" | "claim" | "internal">("claim");
  const [machineGoesToo, setMachineGoesToo] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const [symptom, setSymptom] = useState("");
  const [expectedReturn, setExpectedReturn] = useState("");
  // เปิดใบสำเร็จแล้ว — สลับไปโชว์ปุ่ม "พิมพ์ป้ายตอนนี้" แทนปิดไดอะล็อกทันที (จังหวะจริง: ถอดอะไหล่
  // ออก → เปิดใบ → พิมพ์ป้ายแปะทันที กันสับสนว่าชิ้นไหนมาจากเครื่องไหน — ตกลงกับผู้ใช้แล้ว 2569-09-11)
  const [createdTicketNo, setCreatedTicketNo] = useState<string | null>(null);
  const label = [row.brand, row.model].filter(Boolean).join(" ") || TYPE_LABEL[row.componentType];
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = type !== "claim" || machineGoesToo || vendorName !== "" || symptom !== "" || expectedReturn !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await sendComponentToRepair({ componentId: row.id, type, machineGoesToo: isAlreadyOut ? false : machineGoesToo, vendorName: vendorName || null, symptom: symptom || null, expectedReturn: expectedReturn || null });
      if (r.ok) { toast.success(`เปิดใบ ${r.ticketNo} แล้ว`); setCreatedTicketNo(r.ticketNo ?? null); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  if (createdTicketNo) {
    return (
      <Dialog open onOpenChange={(o) => { if (!o) onDone(); }}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
          <DialogHeader>
            <DialogTitle>เปิดใบซ่อมแล้ว — {createdTicketNo}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            แนะนำให้พิมพ์ป้ายแปะติดชิ้นส่วนที่ถอดออกทันที กันสับสนว่าเป็นของเครื่องไหน/ใบไหน
          </p>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>ปิด</Button>
            <PrintComponentLabelButton
              ticketNo={createdTicketNo}
              assetIdStr={assetIdStr}
              componentTypeLabel={TYPE_LABEL[row.componentType] ?? row.componentType}
              sentDateLabel={formatDate(new Date())}
              variant="primary"
              label="พิมพ์ป้ายตอนนี้"
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (v) => !v && onClose()); }}>
      <DialogContent className={`${NX_DLG} max-w-lg`}>
        <DialogHeader>
          <DialogTitle>ส่งซ่อม / เคลม — {label}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
            {TYPE_LABEL[row.componentType]} · {label}
            {row.serialNo && <> · S/N <span className="font-mono text-foreground">{row.serialNo}</span></>}
            {isAlreadyOut && <><br />ชิ้นนี้ถอดออกจากเครื่องไปแล้ว — ใบนี้เป็นแค่บันทึกตามเรื่องกับร้าน ไม่กระทบ BOM/สถานะเครื่องเลย</>}
          </p>
          <Field label="ประเภท">
            <Select value={type} onChange={(e) => setType(e.target.value as "repair" | "claim" | "internal")}>
              <option value="claim">เคลมประกัน</option>
              <option value="repair">ซ่อม (เสียเงิน)</option>
              <option value="internal">ภายใน (ไอทีจัดการเอง)</option>
            </Select>
          </Field>

          {/* จุดตัดสินใจสำคัญ — ถ้าเครื่องไม่ได้ไปด้วย ระบบจะไม่แตะสถานะและผู้ถือครองของเครื่องเลย
              ชิ้นที่ถอดออกจากเครื่องไปแล้วไม่มีเครื่องให้ส่งไปด้วยอยู่แล้ว จึงซ่อนตัวเลือกนี้ไปเลย */}
          {!isAlreadyOut && (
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
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="ผู้จำหน่าย / ศูนย์บริการ">
              <Combobox value={vendorName} onChange={setVendorName} options={vendors.map((v) => v.name)} placeholder="เลือกหรือพิมพ์…" />
            </Field>
            <Field label="คาดว่าจะได้คืน">
              <DatePicker value={expectedReturn} onChange={setExpectedReturn} />
            </Field>
          </div>
          <Field label="อาการเสีย (ไม่บังคับ)">
            <Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} rows={3} placeholder="เช่น จอไม่ขึ้นภาพ พัดลมดังผิดปกติ" />
          </Field>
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
