"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PackageCheck, XCircle, AlertTriangle, Paperclip, Loader2, PackageSearch, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { closeRepair, cancelRepair, updateRepair } from "@/lib/actions/repairs";
import { formatCurrency } from "@/lib/utils";
import { uploadRepairAttachment } from "@/lib/actions/media";
import { ReturnComponentDialog } from "@/components/repairs/return-component-dialog";
import { addBatteryReplacement } from "@/lib/actions/ups-battery";
import { addTonerReplacement } from "@/lib/actions/printer-toner";
import { BatteryRows, type BatteryRow } from "@/components/assets/battery-rows";
import { TonerRows, type TonerRow } from "@/components/assets/toner-rows";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { REPAIR_OUTCOME_LABEL, REPAIR_OUTCOME_OPTIONS } from "@/lib/repair-outcome";
import { focusFirstError } from "@/lib/focus-first-error";
import { CLAIM_OUTCOME_LABEL, CLAIM_OUTCOME_OPTIONS } from "@/lib/claim-outcome";
import type { RepairOutcome, ClaimOutcome, RepairType } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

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
      <DialogContent className={`${NX_DLG} max-w-sm`}>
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

export type RepairActionsApi = {
  openReturn: () => void;
  openCancel: () => void;
  /** สลับ กำลังซ่อม ↔ รออะไหล่ (ใช้ได้เฉพาะใบที่ไม่ใช่สถานะ "รอส่ง") */
  toggleWaitingParts: () => void;
  busy: boolean;
};

export function RepairActions({
  id, estimatedCost, partsTotal = 0, status, receiverNames = [], departments = [], isComponentTicket = false,
  componentLabel, componentSerialNo, componentType = null, componentAlreadyOut = false, operatorEmail = null,
  repairType = null, initialClaimOutcome = null,
  assetId, assetDbId, categoryCode, renderTrigger,
}: {
  /** หน้าที่วาดปุ่มเอง (ตาราง /repairs ในธีม nx) ส่งฟังก์ชันนี้มาแทนปุ่มชุดเดิม — ได้ตัวเปิดไดอะล็อก/สลับ
   * สถานะไปผูกกับปุ่มของตัวเอง ไดอะล็อกรับคืน/ยกเลิกทั้งหมดยังอยู่ที่นี่ที่เดียว ไม่ต้องเขียนซ้ำ */
  renderTrigger?: (api: RepairActionsApi) => React.ReactNode;
  id: number;
  /** ค่าประมาณการตอนเปิดใบ — โชว์เทียบกับค่าใช้จ่ายจริงตอนปิดงาน (ดู CONTEXT.md "Estimated Cost vs Actual Cost") */
  estimatedCost: number | null;
  /** ผลรวมค่าอะไหล่ที่เบิกเข้าใบนี้แล้ว — ใช้เป็นค่าเริ่มต้นของช่อง "ค่าใช้จ่ายจริง" ตอนปิดงาน (เดียวกับที่
   * closeRepair ใช้ default เวลาไม่ส่ง cost มา — โชว์ไว้ก่อนจะได้ไม่งงว่าเลขนี้มาจากไหน) */
  partsTotal?: number;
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
  /** ประเภทชิ้นส่วนดิบ (เช่น "storage") — ใช้ตัดสินว่าต้องโชว์กล่อง "หลักฐานล้าง/ทำลายข้อมูล" ไหม */
  componentType?: string | null;
  /** ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนเปิดใบนี้ไหม (เช่น ส่งของเก่ากลับไปเคลม) — ถ้าใช่ รับคืนแล้วไม่แตะ BOM */
  componentAlreadyOut?: boolean;
  /** อีเมลผู้ใช้ปัจจุบัน — prefill ช่อง "ผู้ตรวจสอบยืนยัน" ใน ReturnComponentDialog */
  operatorEmail?: string | null;
  /** type ของใบซ่อมนี้ — คุมว่ากล่อง "ผลเคลม" ควรโผล่ตอนปิดงานไหม (เฉพาะ type=claim) */
  repairType?: RepairType | null;
  /** ค่า claimOutcome ปัจจุบันของใบ (ถ้าเคยตั้งไว้ผ่านหน้าแก้ไขมาก่อน) — ใช้เป็นค่าตั้งต้น */
  initialClaimOutcome?: ClaimOutcome | null;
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
  const [newSerialNo, setNewSerialNo] = useState("");
  const [claimOutcome, setClaimOutcome] = useState<ClaimOutcome | "">(initialClaimOutcome ?? "");
  const needsClaimOutcome = repairType === "claim";
  const [finalCost, setFinalCost] = useState(partsTotal > 0 ? String(partsTotal) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [recipient, setRecipient] = useState<Emp | null>(null);
  const [deptId, setDeptId] = useState("");
  // เลือกผู้รับคืนแล้วดึงแผนกมาเติมให้อัตโนมัติจริง — คอมเมนต์เดิมข้างช่องนี้บอกว่าทำแล้ว ("auto resolve
  // แผนก") แต่ onChange ไม่เคยเชื่อมจริง (ผู้ใช้แจ้ง 2569-09-03 ว่าไม่มีจุดไหนในระบบดึงแผนกอัตโนมัติเลย)
  function pickRecipient(e: Emp | null) {
    setRecipient(e);
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    if (dept) setDeptId(String(dept.id));
  }
  const [receiptName, setReceiptName] = useState("");
  const [batteries, setBatteries] = useState<BatteryRow[]>([]);
  const [toners, setToners] = useState<TonerRow[]>([]);
  const [signature, setSignature] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const isUps = categoryCode === "05";
  const isPrinter = categoryCode === "14";

  const isDirty = open && (
    resolution !== "" ||
    outcome !== "" ||
    newSerialNo !== "" ||
    claimOutcome !== (initialClaimOutcome ?? "") ||
    finalCost !== (partsTotal > 0 ? String(partsTotal) : "") ||
    returnedDate !== todayISO() ||
    recipient !== null ||
    deptId !== "" ||
    receiptName !== "" ||
    batteries.length > 0 ||
    toners.length > 0 ||
    signature !== null
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!outcome) next.outcome = "กรุณาเลือกผลการซ่อม";
    if (needsClaimOutcome && !claimOutcome) next.claimOutcome = "กรุณาระบุผลเคลมก่อนปิดงาน — ไม่งั้นใบนี้จะค้างสถานะ \"รอผล\" ตลอดไป";
    if (outcome === "replaced" && !newSerialNo.trim()) next.newSerialNo = "กรุณากรอก S/N ของตัวที่ได้มาใหม่ — ดูที่ตัวเครื่องหรือกล่อง";
    return next;
  }

  function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    // validate() คัดกรอง outcome==="" ออกไปแล้ว (คืน error ถ้าว่าง) — TS มองไม่เห็นผ่าน closure ของ
    // start() จึง narrow เองไม่ได้ ยืนยันด้วยมือแทน
    const finalOutcome = outcome as RepairOutcome;
    start(async () => {
      const r = await closeRepair({
        id, resolution: resolution || null, outcome: finalOutcome, cost: finalCost ? Number(finalCost) : null,
        returnedDate: returnedDate || null, receivedBy: recipient?.fullName || null,
        toEmployeeId: recipient?.id ?? null, recipientName: recipient?.id ? null : recipient?.fullName || null,
        toDepartmentId: deptId ? Number(deptId) : null,
        signatureDataUrl: signature,
        claimOutcome: needsClaimOutcome && claimOutcome ? claimOutcome : undefined,
        newSerialNo: outcome === "replaced" ? newSerialNo.trim() : undefined,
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
      setErrors({});
      setOutcome("");
      setNewSerialNo("");
      setClaimOutcome(initialClaimOutcome ?? "");
      setRecipient(null);
      setDeptId("");
      setBatteries([]);
      setToners([]);
      setSignature(null);
      router.refresh();
    });
  }

  // ใบซ่อมชิ้นส่วน — ปุ่ม "รับคืน" เปิด ReturnComponentDialog ที่ใช้ร่วมกับหน้า BOM (component-bom.tsx)
  // แทนการเขียน dialog ซ้ำอีกชุด (เดิมมี 2 ก้อนโค้ดฟิลด์เดียวกันเป๊ะ เสี่ยงแก้จุดนึงลืมอีกจุด)
  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      {renderTrigger ? renderTrigger({
        openReturn: () => setOpen(true), openCancel: () => setConfirmCancel(true), toggleWaitingParts, busy: pending || waitingPending,
      }) : (
      <>
      {waitingPartsButton}
      <Button variant="primary" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <PackageCheck className="h-3.5 w-3.5" /> รับคืน
      </Button>
      {/* มีข้อความกำกับ + เว้นระยะจากปุ่ม "รับคืน" — เดิมเป็นไอคอน ⊗ เปล่า ๆ วางติดกัน เสี่ยงกดผิด */}
      <Button variant="ghost" size="sm" className="ml-2 gap-1 text-xs text-muted-foreground hover:text-destructive"
        disabled={pending} aria-label={assetId ? `ยกเลิกใบซ่อมของเครื่อง ${assetId}` : "ยกเลิกใบซ่อม"}
        onClick={() => setConfirmCancel(true)}>
        <XCircle className="h-3.5 w-3.5" /> ยกเลิกใบ
      </Button>
      </>
      )}

      {/* ใบซ่อมชิ้นส่วน — ใช้ ReturnComponentDialog ตัวเดียวกับหน้า BOM (component-bom.tsx) แทนการเขียน
          dialog ซ้ำอีกชุด ปุ่ม "รับคืน" ด้านบนเปิด dialog นี้แทนเมื่อ isComponentTicket */}
      {isComponentTicket ? (
        <ReturnComponentDialog
          open={open}
          onOpenChange={setOpen}
          ticketId={id}
          label={componentLabel ?? ""}
          serialNo={componentSerialNo}
          componentType={componentType}
          isAlreadyOut={componentAlreadyOut}
          initialCost={partsTotal > 0 ? partsTotal : null}
          operatorEmail={operatorEmail}
          repairType={repairType}
          initialClaimOutcome={initialClaimOutcome}
          onDone={() => { setOpen(false); router.refresh(); }}
        />
      ) : (
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>รับคืนจากซ่อม</DialogTitle></DialogHeader>
          <form onSubmit={submitReturn} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            {/* ผลการซ่อม — ต้องอยู่บนสุด เพราะเป็นตัวตัดสินว่าฟอร์มที่เหลือมีหน้าตาอย่างไร
                (เลือก "ได้ของทดแทน" แล้วมีช่อง S/N โผล่ตาม — DESIGN.md §7 ลำดับฟิลด์) */}
            <Field label="ผลการซ่อม" required error={errors.outcome} id="f-outcome">
              <Select value={outcome} onChange={(e) => setOutcome(e.target.value as RepairOutcome)}>
                <option value="">— เลือกผลการซ่อม —</option>
                {REPAIR_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{REPAIR_OUTCOME_LABEL[o]}</option>)}
              </Select>
            </Field>
            {outcome === "replaced" && (
              <FormPanel tone="primary">
                <Field label="S/N ของตัวที่ได้มาใหม่" required error={errors.newSerialNo} id="f-newSerialNo"
                  hint="จะเขียนทับ S/N เดิมของทะเบียนอุปกรณ์นี้ — ยี่ห้อ/รุ่นอื่นแก้ทีหลังที่ปุ่มแก้ไขอุปกรณ์ได้">
                  <Input value={newSerialNo} onChange={(e) => setNewSerialNo(e.target.value)} placeholder="S/N บนเครื่อง/อุปกรณ์ตัวที่ได้มาใหม่" spellCheck={false} autoCapitalize="off" />
                </Field>
              </FormPanel>
            )}
            {needsClaimOutcome && (
              <Field label="ผลเคลม (สถานะอนุมัติกับร้าน)" required error={errors.claimOutcome} id="f-claimOutcome">
                <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value as ClaimOutcome)}>
                  <option value="" disabled>— เลือกผลเคลม —</option>
                  {CLAIM_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{CLAIM_OUTCOME_LABEL[o]}</option>)}
                </Select>
              </Field>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="วันที่รับคืนจริง">
                <DatePicker value={returnedDate} onChange={setReturnedDate} />
              </Field>
              <Field label="ผู้รับคืน" hint="เลือกพนักงานจริงจากระบบ (ดึงแผนกให้อัตโนมัติ) หรือพิมพ์ชื่อเอง">
                <EmployeeCombobox value={recipient} onChange={pickRecipient} placeholder="เลือกหรือพิมพ์ชื่อผู้รับคืน..." />
              </Field>
              {departments.length > 0 && (
                // sm:col-span-2 — เป็นช่องที่ 3 ในกริด 2 คอลัมน์ ถ้าไม่กินเต็มแถวจะเหลือช่องว่างข้าง ๆ
                // ไม่สมมาตรกับแถวอื่น (ผู้ใช้แจ้ง 2569-09-18)
                <Field label="แผนก" className="sm:col-span-2" hint="ของกลางที่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน) เลือกได้โดยไม่ต้องมีผู้รับคืนเป็นคน">
                  <Select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                    <option value="">— ไม่ระบุ —</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </Select>
                </Field>
              )}
            </div>
            <Field label="ค่าซ่อมจริง"
              hint={[
                partsTotal > 0 ? `เริ่มต้นจากค่าอะไหล่ที่เบิกแล้ว ${formatCurrency(partsTotal)} — เพิ่มค่าแรง/ค่าอื่นได้` : null,
                estimatedCost != null ? `ประมาณการไว้ตอนเปิดใบ ${formatCurrency(estimatedCost)}` : null,
              ].filter(Boolean).join(" · ") || undefined}>
              <Input type="number" inputMode="decimal" value={finalCost} onChange={(e) => setFinalCost(e.target.value)} />
            </Field>
            <Field label="รายละเอียดเพิ่มเติม (ไม่บังคับ)">
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} />
            </Field>
            {/* แนบใบเสร็จ */}
            <Field label="แนบใบเสร็จ / รูปการซ่อม (ไม่บังคับ)">
              <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden"
                onChange={(e) => setReceiptName(e.target.files?.[0]?.name ?? "")} />
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="h-3 w-3" /> เลือกไฟล์
                </Button>
                <span className="truncate text-xs text-muted-foreground">{receiptName || "ยังไม่ได้เลือกไฟล์"}</span>
              </div>
            </Field>
            {/* ลายเซ็นผู้รับคืน — คอลัมน์ signaturePath มีมานานแต่ไม่เคยมีที่กรอก
                (SignaturePad ถูกทำให้ repair-agnostic ไว้ตั้งแต่แรกตามแผน maintenance-visit) */}
            <Field label="ลายเซ็นผู้รับคืน (ไม่บังคับ)" hint={signature ? "บันทึกลายเซ็นแล้ว" : undefined}>
              <SignaturePad onSave={setSignature} />
            </Field>
            {/* แบตเตอรี่ที่เปลี่ยน — เฉพาะ UPS (cat 05), optional */}
            {isUps && (
              <Field label="แบตเตอรี่ที่เปลี่ยน (ไม่บังคับ)">
                <BatteryRows value={batteries} onChange={setBatteries} />
              </Field>
            )}
            {/* หมึกที่เปลี่ยน — เฉพาะปริ้นเตอร์ (cat 14), optional */}
            {isPrinter && (
              <Field label="หมึก/ตลับที่เปลี่ยน (ไม่บังคับ)">
                <TonerRows value={toners} onChange={setToners} />
              </Field>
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
