"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageCheck, XCircle, AlertTriangle, Paperclip, Loader2, PackageSearch, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { closeRepair, cancelRepair, updateRepair } from "@/lib/actions/repairs";
import { returnComponentFromRepair, type ComponentReturnOutcome } from "@/lib/actions/component-repair";
import { uploadRepairAttachment } from "@/lib/actions/media";
import { addBatteryReplacement } from "@/lib/actions/ups-battery";
import { addTonerReplacement } from "@/lib/actions/printer-toner";
import { BatteryRows, type BatteryRow } from "@/components/assets/battery-rows";
import { TonerRows, type TonerRow } from "@/components/assets/toner-rows";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { REPAIR_OUTCOME_LABEL, REPAIR_OUTCOME_OPTIONS } from "@/lib/repair-outcome";
import type { RepairOutcome } from "@prisma/client";

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** ยืนยันยกเลิกใบงาน — เดิมก็อปไว้ 2 ที่ (สาขาใบซ่อมชิ้นส่วน vs ใบซ่อมปกติ) เนื้อความเดียวกันเป๊ะ รวมมาที่เดียว */
function CancelRepairDialog({ id, open, onOpenChange, pending, start, onCancelled }: {
  id: number; open: boolean; onOpenChange: (v: boolean) => void; pending: boolean;
  start: (fn: () => Promise<void>) => void; onCancelled: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-4 w-4" /> ยืนยันยกเลิกใบงาน
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          เมื่อยกเลิกแล้ว ใบงานนี้จะ<strong className="text-foreground">ไม่ถูกนับเป็นค่าใช้จ่าย</strong> และจะ<strong className="text-foreground">ไม่แสดงในประวัติการซ่อมของเครื่อง</strong> ต้องการยกเลิกใช่หรือไม่?
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>ไม่ยกเลิก</Button>
          <Button variant="destructive" disabled={pending}
            onClick={() => start(async () => {
              const r = await cancelRepair({ id });
              if (r.ok) { toast.success("ยกเลิกใบงานแล้ว"); onOpenChange(false); onCancelled(); }
              else toast.error(r.error ?? "ผิดพลาด");
            })}>
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />} ยืนยันยกเลิก
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RepairActions({
  id, cost, status, receiverNames = [], departments = [], isComponentTicket = false,
  componentLabel, componentSerialNo, assetId, assetDbId, categoryCode,
}: {
  id: number; cost: number | null;
  /** สถานะปัจจุบัน — ใช้โชว์/สลับปุ่ม "รออะไหล่" (ไม่บังคับ เผื่อ caller เก่าที่ยังไม่ส่งมา — งานอื่นจะยังไม่พัง แค่ไม่มีปุ่มนี้) */
  status?: "open" | "in_progress" | "waiting_parts";
  receiverNames?: string[];
  /** ของกลางที่เป็นของแผนกแต่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน) — เลือกแผนกได้โดยไม่ต้องมีผู้รับเป็นคน */
  departments?: { id: number; name: string }[];
  /** true = ใบซ่อมเฉพาะชิ้นส่วน — ปุ่ม "รับคืน" เดียวกัน แต่ dialog สลับไปใช้ฟิลด์/action ของชิ้นส่วนแทน
   * (returnComponentFromRepair) ไม่ใช่ปิดใบทั้งเครื่อง (closeRepair) — ดู docs/adr/0006 */
  isComponentTicket?: boolean;
  /** ป้ายชิ้นส่วน (เช่น "Storage APACER AS340X") + S/N เดิม — โชว์ให้รู้ว่ากำลังรับคืนชิ้นไหน */
  componentLabel?: string | null; componentSerialNo?: string | null;
  assetId?: string;
  /** Asset.id (numeric PK) — จำเป็นสำหรับบันทึกแบต UPS หลังปิดงาน */ assetDbId?: number;
  /** AssetCategory.code — ใช้เช็คว่าเป็น UPS (05) เพื่อโชว์ฟอร์มแบต / ปริ้นเตอร์ (14) เพื่อโชว์ฟอร์มหมึก */ categoryCode?: string;
}) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [open, setOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [pending, start] = useTransition();
  const [waitingPending, startWaiting] = useTransition();

  function toggleWaitingParts() {
    const next = status === "waiting_parts" ? "in_progress" : "waiting_parts";
    startWaiting(async () => {
      const r = await updateRepair({ id, data: { status: next } });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      toast.success(next === "waiting_parts" ? "แจ้งรออะไหล่แล้ว" : "กลับมาซ่อมต่อแล้ว");
      router.refresh();
    });
  }

  const waitingPartsButton = status && status !== "open" && (
    <Button variant="outline" size="sm" className="gap-1 text-xs" loading={waitingPending} onClick={toggleWaitingParts}>
      {status === "waiting_parts" ? <><Play className="h-3.5 w-3.5" /> กลับมาซ่อมต่อ</> : <><PackageSearch className="h-3.5 w-3.5" /> แจ้งรออะไหล่</>}
    </Button>
  );
  const [resolution, setResolution] = useState("");
  const [outcome, setOutcome] = useState<RepairOutcome | "">("");
  const [finalCost, setFinalCost] = useState(cost != null ? String(cost) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [recipient, setRecipient] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const [batteries, setBatteries] = useState<BatteryRow[]>([]);
  const [toners, setToners] = useState<TonerRow[]>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const isUps = categoryCode === "05";
  const isPrinter = categoryCode === "14";

  const isDirty = open && (
    resolution !== "" ||
    outcome !== "" ||
    finalCost !== (cost != null ? String(cost) : "") ||
    returnedDate !== todayISO() ||
    recipient !== null ||
    deptId !== "" ||
    receiptName !== "" ||
    batteries.length > 0 ||
    toners.length > 0 ||
    signature !== null
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!outcome) { toast.error("กรุณาเลือกผลการซ่อม"); return; }
    start(async () => {
      const r = await closeRepair({
        id, resolution: resolution || null, outcome, cost: finalCost ? Number(finalCost) : null,
        returnedDate: returnedDate || null, receivedBy: recipient?.fullName || null,
        toEmployeeId: recipient?.id ?? null, recipientName: recipient?.id ? null : recipient?.fullName || null,
        toDepartmentId: deptId ? Number(deptId) : null,
        signatureDataUrl: signature,
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      // อัปโหลดใบเสร็จ (ถ้าเลือกไฟล์)
      const file = fileRef.current?.files?.[0];
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const up = await uploadRepairAttachment(id, fd, "receipt");
        if (!up.ok) toast.error(up.error ?? "แนบไฟล์ไม่สำเร็จ");
      }
      // บันทึกแบตที่เปลี่ยน (ถ้ากรอกไว้ และเป็น UPS ที่รู้ Asset.id)
      const validBatteries = batteries.filter((b) => b.serialNo.trim() || b.warrantyNo.trim() || b.warrantyEnd || b.price);
      if (isUps && assetDbId != null && validBatteries.length > 0) {
        const bres = await addBatteryReplacement({
          assetId: assetDbId,
          replacedDate: returnedDate || todayISO(),
          repairTicketId: id, // เปลี่ยนแบตตอนปิดงานซ่อม → ผูกกับใบซ่อมนี้อัตโนมัติ
          batteries: validBatteries.map((b) => ({
            serialNo: b.serialNo || null,
            warrantyNo: b.warrantyNo || null,
            warrantyEnd: b.warrantyEnd || null,
            price: b.price ? Number(b.price) : null,
          })),
        });
        if (!bres.success) toast.warning("ปิดงานแล้ว แต่บันทึกแบตเตอรี่ไม่สำเร็จ");
      }
      // บันทึกหมึกที่เปลี่ยน (ถ้ากรอกไว้ และเป็นปริ้นเตอร์ที่รู้ Asset.id)
      // addTonerReplacement รับทีละตลับ จึงวนเรียก — ต่างจาก addBatteryReplacement ที่รับเป็น array
      const validToners = toners.filter((t) => t.cartridgeModel.trim() || t.serialNo.trim() || t.price || t.color);
      if (isPrinter && assetDbId != null && validToners.length > 0) {
        const results = await Promise.all(validToners.map((t) =>
          addTonerReplacement({
            assetId: assetDbId,
            replacedDate: returnedDate || todayISO(),
            repairTicketId: id, // เปลี่ยนหมึกตอนปิดงานซ่อม → ผูกกับใบซ่อมนี้อัตโนมัติ
            cartridgeModel: t.cartridgeModel || null,
            color: t.color || null,
            quantity: t.quantity ? Number(t.quantity) : 1,
            serialNo: t.serialNo || null,
            price: t.price ? Number(t.price) : null,
          })
        ));
        const failed = results.filter((r) => !r.success).length;
        if (failed > 0) toast.warning(`ปิดงานแล้ว แต่บันทึกหมึกไม่สำเร็จ ${failed} รายการ`);
      }
      // outcome "ซ่อมไม่ได้" → ชวนไปปลดระวางต่อแบบไม่บังคับ (soft link) — ห้าม auto-retire ในนี้เพราะ
      // retireAsset ต้องผ่านฟอร์มล้างข้อมูล PDPA ก่อนถ้าเป็นคอมพิวเตอร์ (bypass ไม่ได้)
      toast.success(outcome === "unrepairable" ? "รับคืนเรียบร้อย — เครื่องนี้ซ่อมไม่ได้" : "รับคืนเรียบร้อย", {
        action: outcome === "unrepairable" ? { label: "ไปหน้าปลดระวาง", onClick: () => router.push("/defects") } : undefined,
      });
      setOpen(false);
      setOutcome("");
      setRecipient(null);
      setDeptId("");
      setBatteries([]);
      setToners([]);
      setSignature(null);
      router.refresh();
    });
  }

  // ── ใบซ่อมชิ้นส่วน — field/action ชุดแยกต่างหาก (returnComponentFromRepair) แต่ใช้ปุ่ม "รับคืน" +
  // Dialog เดียวกันกับใบทั้งเครื่อง ไม่แยกไปหน้าอื่นแล้ว (ดู docs/adr/0006) ฟิลด์ผู้รับคืน/แบต/หมึก/
  // ลายเซ็นไม่เกี่ยวกับการรับคืนชิ้นส่วนเลย จึงมีชุด state ของตัวเองแทนที่จะยัดรวมกับด้านบน
  const [compOutcome, setCompOutcome] = useState<ComponentReturnOutcome>("repaired");
  const [compResolution, setCompResolution] = useState("");
  const [compCost, setCompCost] = useState(cost != null ? String(cost) : "");
  const [compReturnedDate, setCompReturnedDate] = useState(todayISO());
  const [compRep, setCompRep] = useState({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });

  const isComponentDirty = open && isComponentTicket && (
    compOutcome !== "repaired" || compResolution !== "" || compCost !== (cost != null ? String(cost) : "") ||
    compReturnedDate !== todayISO() || compRep.serialNo !== "" || compRep.warrantyEnd !== "" ||
    compRep.warrantyAdvice !== "" || compRep.price !== ""
  );
  const guardCloseComponent = useUnsavedChangesGuard(isComponentDirty, confirm);

  function submitComponentReturn(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await returnComponentFromRepair({
        ticketId: id,
        outcome: compOutcome,
        resolution: compResolution || null,
        cost: compCost ? Number(compCost) : null,
        returnedDate: compReturnedDate || null,
        replacement: compOutcome === "replaced"
          ? { serialNo: compRep.serialNo, warrantyEnd: compRep.warrantyEnd || null, warrantyAdvice: compRep.warrantyAdvice || null, price: compRep.price !== "" ? Number(compRep.price) : null }
          : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      toast.success("รับคืนชิ้นส่วนเรียบร้อย");
      setOpen(false);
      setCompOutcome("repaired");
      setCompResolution("");
      setCompRep({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
      router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      {waitingPartsButton}
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <PackageCheck className="h-3.5 w-3.5" /> รับคืน
      </Button>
      <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive"
        disabled={pending} title="ยกเลิกใบงาน" aria-label={assetId ? `ยกเลิกใบซ่อมของเครื่อง ${assetId}` : "ยกเลิกใบซ่อม"}
        onClick={() => setConfirmCancel(true)}>
        <XCircle className="h-3.5 w-3.5" />
      </Button>

      {/* ใบซ่อมชิ้นส่วน — dialog แยกฟิลด์ (ผลลัพธ์ 4 แบบเดียวกับ RepairOutcome + S/N ใหม่ถ้าเปลี่ยน) ไม่ใช่
          ผู้รับคืน/แบต/หมึก/ลายเซ็นแบบใบทั้งเครื่อง ปุ่ม "รับคืน" ด้านบนเปิด dialog นี้แทนเมื่อ isComponentTicket */}
      {isComponentTicket ? (
        <Dialog open={open} onOpenChange={(v) => { if (!pending) guardCloseComponent(v, setOpen); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>รับคืนชิ้นส่วน{componentLabel ? ` — ${componentLabel}` : ""}</DialogTitle></DialogHeader>
            <form onSubmit={submitComponentReturn} className="contents">
              <div className="grid gap-3">
                {componentSerialNo && (
                  <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                    ตัวเดิม S/N <span className="font-mono text-foreground">{componentSerialNo}</span>
                  </p>
                )}
                <div className="grid gap-1.5">
                  <Label>ผลการซ่อม / เคลม</Label>
                  <Select value={compOutcome} onChange={(e) => setCompOutcome(e.target.value as ComponentReturnOutcome)}>
                    <option value="replaced">เปลี่ยนตัวใหม่ (S/N คนละตัว)</option>
                    <option value="repaired">ซ่อมได้ ใช้ตัวเดิมต่อ</option>
                    <option value="returned_unfixed">คืนของเดิม ไม่ได้ซ่อม</option>
                    <option value="unrepairable">เคลมไม่ผ่าน / ซ่อมไม่ได้ — ถอดออก</option>
                  </Select>
                </div>
                {compOutcome === "replaced" && (
                  <div className="grid gap-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3">
                    <p className="text-xs font-medium text-foreground">ข้อมูลชิ้นใหม่ที่ได้มา</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="grid gap-1.5">
                        <Label>Serial No. ใหม่</Label>
                        <Input value={compRep.serialNo} onChange={(e) => setCompRep({ ...compRep, serialNo: e.target.value })} placeholder="S/N ของตัวที่ได้มา" />
                      </div>
                      <div className="grid gap-1.5">
                        <Label>ประกันหมด</Label>
                        <DatePicker value={compRep.warrantyEnd} onChange={(v) => setCompRep({ ...compRep, warrantyEnd: v })} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label>Advice / รหัสเคลม</Label>
                        <Input value={compRep.warrantyAdvice} onChange={(e) => setCompRep({ ...compRep, warrantyAdvice: e.target.value })} />
                      </div>
                      <div className="grid gap-1.5">
                        <Label>ราคา (ถ้ามี)</Label>
                        <Input type="number" value={compRep.price} onChange={(e) => setCompRep({ ...compRep, price: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="grid gap-1.5">
                    <Label>วันที่รับคืน</Label>
                    <DatePicker value={compReturnedDate} onChange={setCompReturnedDate} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label>ค่าใช้จ่าย</Label>
                    <Input type="number" value={compCost} onChange={(e) => setCompCost(e.target.value)} placeholder="0 = ฟรี/ในประกัน" />
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label>สรุปผล</Label>
                  <Textarea value={compResolution} onChange={(e) => setCompResolution(e.target.value)} rows={2} />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => guardCloseComponent(false, setOpen)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending} disabled={compOutcome === "replaced" && !compRep.serialNo.trim()}>
                  ยืนยันรับคืน
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : (
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>รับคืนจากซ่อม</DialogTitle></DialogHeader>
          <form onSubmit={submitReturn} className="contents">
          <div className="grid gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>วันที่รับคืนจริง</Label>
                <DatePicker value={returnedDate} onChange={setReturnedDate} />
              </div>
              <div className="grid gap-1.5">
                <Label>ผู้รับคืน</Label>
                {/* เลือกพนักงานจริงจากระบบได้ (auto resolve แผนก) หรือพิมพ์ชื่อเอง (dual-mode ไม่บังคับ) —
                    เดิมเป็นแค่ input+datalist พิมพ์ชื่ออิสระ ไม่ผูกกับพนักงาน/แผนกจริง */}
                <EmployeeCombobox value={recipient} onChange={setRecipient} placeholder="เลือกหรือพิมพ์ชื่อผู้รับคืน..." />
              </div>
              {departments.length > 0 && (
                <div className="grid gap-1.5">
                  <Label>แผนก</Label>
                  {/* ของกลางที่เป็นของแผนกแต่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน) — เลือกแผนกได้โดยไม่ต้องเลือกผู้รับคืนเป็นคนก็ได้ */}
                  <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </div>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label>ค่าซ่อมจริง</Label>
              <Input type="number" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label>ผลการซ่อม</Label>
              <Select value={outcome} onChange={(e) => setOutcome(e.target.value as RepairOutcome)}>
                <option value="">— เลือกผลการซ่อม —</option>
                {REPAIR_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{REPAIR_OUTCOME_LABEL[o]}</option>)}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>รายละเอียดเพิ่มเติม (ถ้ามี)</Label>
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </div>
            {/* แนบใบเสร็จ */}
            <div className="grid gap-1.5">
              <Label>แนบใบเสร็จ / รูปการซ่อม (ถ้ามี)</Label>
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
                onChange={(e) => setReceiptName(e.target.files?.[0]?.name ?? "")} />
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3 w-3" /> เลือกไฟล์
                </Button>
                <span className="truncate text-xs text-muted-foreground">{receiptName || "ยังไม่ได้เลือกไฟล์"}</span>
              </div>
            </div>
            {/* ลายเซ็นผู้รับคืน — คอลัมน์ signaturePath มีมานานแต่ไม่เคยมีที่กรอก
                (SignaturePad ถูกทำให้ repair-agnostic ไว้ตั้งแต่แรกตามแผน maintenance-visit) */}
            <div className="grid gap-1.5">
              <Label>ลายเซ็นผู้รับคืน (ถ้ามี)</Label>
              <SignaturePad onSave={setSignature} />
              {signature && <p className="text-2xs text-primary">บันทึกลายเซ็นแล้ว</p>}
            </div>
            {/* แบตเตอรี่ที่เปลี่ยน — เฉพาะ UPS (cat 05), optional */}
            {isUps && (
              <div className="grid gap-1.5">
                <Label>แบตเตอรี่ที่เปลี่ยน (ถ้ามี)</Label>
                <BatteryRows value={batteries} onChange={setBatteries} />
              </div>
            )}
            {/* หมึกที่เปลี่ยน — เฉพาะปริ้นเตอร์ (cat 14), optional */}
            {isPrinter && (
              <div className="grid gap-1.5">
                <Label>หมึก/ตลับที่เปลี่ยน (ถ้ามี)</Label>
                <TonerRows value={toners} onChange={setToners} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>
              ยืนยันรับคืน
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      )}

      <CancelRepairDialog id={id} open={confirmCancel} onOpenChange={setConfirmCancel} pending={pending} start={start} onCancelled={() => router.refresh()} />
      {confirmDialog}
    </div>
  );
}
