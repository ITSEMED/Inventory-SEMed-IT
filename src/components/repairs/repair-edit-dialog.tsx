"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import * as React from "react";
import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { updateRepair } from "@/lib/actions/repairs";
import { listVendors, searchItTechnicians } from "@/lib/actions/lookups";
import { listActiveComponents } from "@/lib/actions/asset-components";
import { linkTicketToComponent, addComponentAndLinkTicket } from "@/lib/actions/component-repair";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import { isOpenRepairStatus } from "@/lib/repair-status";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { ComponentFormFields, emptyComponentForm, type ComponentFormState, type VendorOpt } from "@/components/assets/component-form-fields";
import { CLAIM_OUTCOME_LABEL } from "@/lib/claim-outcome";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { symmetrizeGrid } from "@/lib/symmetrize-grid";
import type { RepairType, RepairStatus, ClaimOutcome, RepairOutcome } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

/** 3 ค่านี้เท่านั้น — "visit" ที่เห็นใน open-repair-dialog เป็นตัวเลือกฝั่งสร้างใบที่จริง ๆ ไปสร้าง
 *  MaintenanceVisit คนละตารางเลย ไม่ใช่ RepairType จึงห้ามโผล่ในนี้ */
const REPAIR_TYPES: RepairType[] = ["repair", "internal", "claim"];

/** ตรงกับค่าที่ open-repair-dialog เขียนลง claimOutcome — เหลือแค่ "สถานะอนุมัติเคลม" ให้แก้ที่นี่
 * (ดู docs/adr/0006-unify-repair-resolution-vocabulary.md) "replaced"/"repaired" เป็นคนละคำถามกับ
 * "อนุมัติหรือยัง" (ผลลัพธ์ทางกายภาพอยู่ที่ช่อง "ผลการซ่อม" — RepairOutcome — แล้ว) ยังเป็นสมาชิก enum
 * ที่ใช้งานได้ปกติ (ใบเก่าที่เคยมีค่านี้อ่าน/แสดงผลได้ตามปกติ) แค่ไม่ใช่ตัวเลือกให้เขียนใหม่จากฟอร์มนี้อีกต่อไป */
const CLAIM_OUTCOMES: { value: ClaimOutcome | ""; label: string }[] = [
  { value: "", label: "— ยังไม่ระบุ —" },
  { value: "pending", label: CLAIM_OUTCOME_LABEL.pending },
  { value: "approved", label: "อนุมัติเคลม" },
  { value: "rejected", label: "เคลมไม่ผ่าน" },
];

export type RepairEditInit = {
  id: number;
  type: RepairType;
  vendorName: string | null;
  technicianName: string | null;
  symptom: string | null;
  resolution: string | null;
  estimatedCost: number | null;
  /** ค่าใช้จ่ายจริง — มีความหมายเฉพาะตอน status="returned" (ดู updateRepair) */
  cost: number | null;
  claimRef: string | null;
  claimOutcome: ClaimOutcome | null;
  /** ผลการซ่อมที่บันทึกไว้ตอนปิดงาน — อ่านอย่างเดียวที่นี่ (แก้ย้อนหลังไม่ได้ ดูคอมเมนต์ท้ายฟอร์ม)
   *  ใช้ตัดสินว่าช่อง "S/N ตัวที่ได้มา" ควรโผล่ไหม — เดิมผูกกับ "เป็นใบเคลมหรือเปล่า" ซึ่งผิดแนวคิด:
   *  ใบ repair/internal ที่ผลออกมาเป็น "ได้ของทดแทน" ก็มี S/N ใหม่เหมือนกัน แต่กรอกย้อนหลังไม่ได้เลย */
  outcome: RepairOutcome | null;
  replacementSerial: string | null;
  /** ISO date (yyyy-mm-dd) หรือ null */
  expectedReturn: string | null;
  status: RepairStatus;
  assetDbId: number;
  isComputerAsset: boolean;
  assetComponentId: number | null;
};

/**
 * แก้ไขใบซ่อม — ต่อ `updateRepair` ที่เขียนไว้ครบตั้งแต่แรกแต่ไม่เคยมีผู้เรียก
 * (grep แล้วมี 0 callers) หน้ารายละเอียดจึงไม่มีทางแก้อะไรได้เลยนอกจากปิดงาน/ยกเลิก
 *
 * **ไม่มีช่องเปลี่ยนสถานะโดยตั้งใจ** — การเปลี่ยนสถานะต้องผ่าน closeRepair/cancelRepair
 * ที่คุมวงเงินอนุมัติ สร้าง movement และ sync คำร้องต้นทางให้ครบ ถ้าเปิดให้แก้ตรงนี้
 * จะมีทางลัดปิดงานโดยข้ามการตรวจทั้งหมด
 */
export function RepairEditDialog({ init, renderTrigger }: {
  init: RepairEditInit;
  /** หน้าที่วาดปุ่มเอง (หน้ารายละเอียดใบซ่อมธีม nx) ส่งฟังก์ชันนี้มาแทนปุ่ม "แก้ไข" ชุดเดิม */
  renderTrigger?: (open: () => void) => React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [type, setType] = useState<RepairType>(init.type);
  const isClaim = type === "claim";
  const [vendorName, setVendorName] = useState(init.vendorName ?? "");
  // ผู้ซ่อม (IT) — เปลี่ยนจากช่องพิมพ์อิสระเป็นเลือกจากทะเบียนพนักงานแผนก IT ที่มีบัญชีล็อกอิน
  // (searchItTechnicians) ตามคำขอผู้ใช้ 2569-09-05 · ชื่อเดิมในฐานข้อมูลอาจไม่ตรงกับรายชื่อปัจจุบัน
  // (คนลาออก/ยังไม่ได้ผูกบัญชี) ต้อง prefill เป็นค่า custom (id: null) ไม่งั้นชื่อเดิมหายเงียบๆ ตอนเปิดแก้ไข
  const [technicianEmp, setTechnicianEmp] = useState<Emp | null>(
    init.technicianName ? { id: null, fullName: init.technicianName, department: null } : null,
  );
  const [symptom, setSymptom] = useState(init.symptom ?? "");
  const [resolution, setResolution] = useState(init.resolution ?? "");
  const isReturned = init.status === "returned";
  const [estimatedCost, setEstimatedCost] = useState(init.estimatedCost != null ? String(init.estimatedCost) : "");
  const [cost, setCost] = useState(init.cost != null ? String(init.cost) : "");
  const [claimRef, setClaimRef] = useState(init.claimRef ?? "");
  const [claimOutcome, setClaimOutcome] = useState<ClaimOutcome | "">(init.claimOutcome ?? "");
  const [replacementSerial, setReplacementSerial] = useState(init.replacementSerial ?? "");
  const [expectedReturn, setExpectedReturn] = useState(init.expectedReturn ?? "");
  // ดึงรายชื่อร้านค้าเองตอนเปิด dialog (แพตเทิร์นเดียวกับ open-repair-dialog) — ไม่ต้องร้อย prop
  // ผ่านหน้ารายละเอียดใบซ่อม
  const [vendorNames, setVendorNames] = useState<string[]>([]);
  const [vendors, setVendors] = useState<VendorOpt[]>([]);
  useEffect(() => {
    if (!open) return;
    listVendors().then((vs) => { setVendorNames(vs.map((v) => v.name)); setVendors(vs); }).catch(() => {});
  }, [open]);

  // ผูกใบซ่อม "ทั้งเครื่อง" เข้ากับชิ้นส่วนใดชิ้นหนึ่งย้อนหลัง — เฉพาะเครื่องคอมพิวเตอร์ที่มี BOM
  // และใบยังเปิดอยู่ (ปิดไปแล้วแก้ย้อนหลังไม่มีประโยชน์ — ดู linkTicketToComponent)
  const canLinkComponent = init.isComputerAsset && isOpenRepairStatus(init.status);
  const [components, setComponents] = useState<{ id: number; label: string; serialNo: string | null }[]>([]);
  const [componentId, setComponentId] = useState<string>(init.assetComponentId != null ? String(init.assetComponentId) : "");
  function reloadComponents() {
    listActiveComponents(init.assetDbId).then(setComponents).catch(() => {});
  }
  useEffect(() => {
    if (!open || !canLinkComponent) return;
    reloadComponents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, canLinkComponent]);

  // เพิ่มชิ้นส่วนใหม่ + ผูกกับใบนี้ทันที — เผื่อของที่เปลี่ยนแทนไม่เคยมีประวัติในระบบมาก่อนเลย
  // (เช่น SSD เสียแล้วเปลี่ยนใหม่ แต่ตัวเดิมไม่เคยถูกบันทึกเป็นชิ้นส่วน) ไม่ต้องออกไปเพิ่มที่หน้า BOM
  // ก่อนแล้วย้อนกลับมาผูกอีกที — ใช้ action เดียวกับที่ฝั่ง BOM เรียก (addComponentAndLinkTicket)
  const [addOpen, setAddOpen] = useState(false);
  const [addPending, startAdd] = useTransition();
  const [newComponentForm, setNewComponentForm] = useState<ComponentFormState>(emptyComponentForm());
  const setNewComponentField = (k: keyof ComponentFormState, v: string) => setNewComponentForm((s) => ({ ...s, [k]: v }));
  function submitNewComponent(e: React.FormEvent) {
    e.preventDefault();
    startAdd(async () => {
      const f = newComponentForm;
      const r = await addComponentAndLinkTicket({
        assetId: init.assetDbId, ticketId: init.id,
        componentType: f.componentType,
        brand: f.brand || null,
        model: f.model || null,
        serialNo: f.serialNo || null,
        spec: f.spec || null,
        purchaseDate: f.purchaseDate || null,
        warrantyEnd: f.warrantyEnd || null,
        warrantyAdvice: f.warrantyAdvice || null,
        price: f.price !== "" ? Number(f.price) : null,
        vendorId: f.vendorId !== "" ? Number(f.vendorId) : null,
        installedDate: f.installedDate || null,
        notes: f.notes || null,
      });
      if (!r.success) { toast.error(r.error ?? "เพิ่มชิ้นส่วนไม่สำเร็จ"); return; }
      toast.success("เพิ่มชิ้นส่วนและผูกกับใบซ่อมนี้แล้ว");
      setAddOpen(false);
      setNewComponentForm(emptyComponentForm());
      reloadComponents();
      if (r.componentId) setComponentId(String(r.componentId));
    });
  }

  const isDirty = open && (
    type !== init.type ||
    vendorName !== (init.vendorName ?? "") ||
    (technicianEmp?.fullName ?? "") !== (init.technicianName ?? "") ||
    symptom !== (init.symptom ?? "") ||
    resolution !== (init.resolution ?? "") ||
    estimatedCost !== (init.estimatedCost != null ? String(init.estimatedCost) : "") ||
    (isReturned && cost !== (init.cost != null ? String(init.cost) : "")) ||
    claimRef !== (init.claimRef ?? "") ||
    claimOutcome !== (init.claimOutcome ?? "") ||
    replacementSerial !== (init.replacementSerial ?? "") ||
    expectedReturn !== (init.expectedReturn ?? "") ||
    componentId !== (init.assetComponentId != null ? String(init.assetComponentId) : "")
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await updateRepair({
        id: init.id,
        data: {
          type: type !== init.type ? type : undefined,
          vendorName: vendorName.trim() || null,
          technicianName: technicianEmp?.fullName?.trim() || null,
          symptom: symptom.trim() || null,
          resolution: resolution.trim() || null,
          estimatedCost: estimatedCost ? Number(estimatedCost) : null,
          ...(isReturned ? { cost: cost ? Number(cost) : null } : {}),
          claimRef: claimRef.trim() || null,
          claimOutcome: claimOutcome ? claimOutcome : null,
          replacementSerial: replacementSerial.trim() || null,
          expectedReturn: expectedReturn || null,
        },
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      // ผูก/ถอดชิ้นส่วนเป็นคนละ action จาก updateRepair เพราะมีเงื่อนไขตรวจสอบของตัวเอง (เครื่องเดียวกัน,
      // ชิ้นส่วนยังไม่ถูกถอด, ไม่มีใบอื่นผูกค้าง) — เรียกแยกหลังบันทึกฟิลด์อื่นสำเร็จแล้วเท่านั้น
      if (canLinkComponent && componentId !== (init.assetComponentId != null ? String(init.assetComponentId) : "")) {
        const lr = await linkTicketToComponent({ ticketId: init.id, componentId: componentId ? Number(componentId) : null });
        if (!lr.ok) { toast.error(lr.error ?? "บันทึกช่องอื่นแล้ว แต่ผูกชิ้นส่วนไม่สำเร็จ"); return; }
      }
      toast.success("บันทึกแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      {renderTrigger ? renderTrigger(() => setOpen(true)) : (
        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไข
        </Button>
      )}

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DLG}>
          <DialogHeader><DialogTitle>แก้ไขใบซ่อม</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field
              label="ประเภทงาน"
              hint={type !== init.type ? <span className="text-warm">เปลี่ยนประเภทแล้วข้อมูลร้าน/เคลมที่เคยบันทึกไว้จะยังอยู่ครบ — ระบบไม่ลบให้อัตโนมัติ</span> : undefined}
            >
              <Select value={type} onChange={(e) => setType(e.target.value as RepairType)}>
                {REPAIR_TYPES.map((t) => <option key={t} value={t}>{REPAIR_TYPE_LABEL[t]}</option>)}
              </Select>
            </Field>
            {canLinkComponent && (
              <Field
                label={
                  <div className="flex items-center justify-between gap-2">
                    <span>ผูกกับชิ้นส่วน (ถ้าปัญหามาจากชิ้นเดียว)</span>
                    {/* ของที่เปลี่ยนแทนไม่เคยมีประวัติในระบบมาก่อนเลย (เช่น SSD เสียแล้วเปลี่ยนใหม่แต่ตัวเดิม
                        ไม่เคยถูกบันทึกเป็นชิ้นส่วน) — เพิ่ม+ผูกได้จากตรงนี้เลย ไม่ต้องออกไปหน้า BOM ก่อน */}
                    <button type="button" onClick={() => setAddOpen(true)} className="text-2xs font-medium text-primary hover:underline">
                      + เพิ่มชิ้นส่วนใหม่
                    </button>
                  </div>
                }
                hint={'ผูกแล้วต้อง "รับคืน" ที่การ์ดชิ้นส่วนในหน้าอุปกรณ์แทนปุ่ม "รับคืน" ของใบซ่อมนี้ — จะได้บันทึก S/N เก่า→ใหม่ให้อัตโนมัติ'}
              >
                <Select value={componentId} onChange={(e) => setComponentId(e.target.value)}>
                  <option value="">— ไม่ผูก (ใบซ่อมทั้งเครื่อง) —</option>
                  {components.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}{c.serialNo ? ` — S/N ${c.serialNo}` : ""}</option>
                  ))}
                </Select>
              </Field>
            )}
            {/* เครื่องคอมพิวเตอร์ที่มี BOM แต่ใบนี้ปิดไปแล้ว — ผูก/เพิ่มชิ้นส่วนย้อนหลังไม่ได้อีก (ดู
                linkTicketToComponent) บอกเหตุผลไว้ตรงนี้แทนการซ่อนเงียบ ๆ เพราะเจอจริงว่าคนใช้งานหาช่องนี้
                ไม่เจอแล้วเข้าใจผิดว่าไม่มีฟีเจอร์นี้ */}
            {init.isComputerAsset && !canLinkComponent && (
              <p className="text-2xs text-muted-foreground">
                ใบนี้ปิดไปแล้ว จึงผูก/เพิ่มชิ้นส่วนย้อนหลังไม่ได้อีก — ถ้าจะแก้ไขความสัมพันธ์กับชิ้นส่วน ต้องเปิดใบใหม่แทน
              </p>
            )}
            {/* จำนวนช่องในกริดนี้ไม่คงที่ (ผูกกับ type/isReturned/isClaim/ค่าเดิม 4 เงื่อนไขอิสระ)
                ถ้าปล่อยให้ CSS Grid auto-placement ช่องสุดท้ายของ "จำนวนคี่" จะค้างเดี่ยวๆ เหลือช่องว่าง
                ข้าง ๆ ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18) — จึงเก็บเป็นอาเรย์แล้วให้ช่องสุดท้ายกินเต็มแถวเอง
                เมื่อรวมแล้วเป็นเลขคี่ แทนที่จะไล่เดางวดเงื่อนไขแต่ละชุด */}
            {(() => {
              const gridItems: { key: string; node: React.ReactNode }[] = [];
              if (type !== "internal") {
                gridItems.push({
                  key: "vendorName",
                  node: (
                    <Field label="ร้าน / ศูนย์บริการ">
                      <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
                      <VendorNameHint value={vendorName} options={vendorNames} onPick={setVendorName} />
                    </Field>
                  ),
                });
              }
              if (type === "internal") {
                gridItems.push({
                  key: "technicianEmp",
                  node: (
                    <Field label="ผู้ซ่อม (IT)">
                      <EmployeeCombobox value={technicianEmp} onChange={setTechnicianEmp} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
                    </Field>
                  ),
                });
              }
              gridItems.push({
                key: "estimatedCost",
                node: (
                  <Field label="ค่าประมาณการ (บาท)" hint={!isReturned ? "อ้างอิงคร่าวๆ ก่อนปิดงาน — ค่าใช้จ่ายจริงตั้งได้ตอนรับคืน" : undefined}>
                    <Input type="number" value={estimatedCost} onChange={(e) => setEstimatedCost(e.target.value)} />
                  </Field>
                ),
              });
              if (isReturned) {
                gridItems.push({
                  key: "cost",
                  node: (
                    <Field label="ค่าใช้จ่ายจริง (บาท)" hint="แก้ย้อนหลังได้เฉพาะตอนใบปิดแล้ว (เช่น ได้ใบเสร็จจริงมาทีหลัง)">
                      <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
                    </Field>
                  ),
                });
              }
              if (type !== "internal") {
                gridItems.push({
                  key: "expectedReturn",
                  node: (
                    <Field label="คาดว่าจะได้คืน">
                      <DatePicker value={expectedReturn} onChange={setExpectedReturn} />
                    </Field>
                  ),
                });
              }
              gridItems.push({
                key: "claimRef",
                node: (
                  <Field label="เลขเคลม / RMA">
                    <Input value={claimRef} onChange={(e) => setClaimRef(e.target.value)} />
                  </Field>
                ),
              });
              // ฟิลด์เคลม: โชว์เสมอสำหรับใบเคลม หรือเมื่อเคยกรอกไว้แล้ว — isClaim มาจาก state ตัวเลือก
              // ประเภทด้านบนแล้ว (ไม่ใช่ init.isClaim เดิม) พอสลับเป็น "เคลม" ช่องพวกนี้โผล่ทันทีไม่ต้องรีเฟรช
              if (isClaim || init.claimOutcome) {
                gridItems.push({
                  key: "claimOutcome",
                  node: (
                    <Field label="ผลเคลม (สถานะอนุมัติกับร้าน)" hint='แค่สถานะคุยกับร้าน — ผลลัพธ์จริงกับอุปกรณ์ดูที่ "ผลการซ่อม" แทน'>
                      <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value as ClaimOutcome | "")}>
                        {CLAIM_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        {/* ใบเก่าที่เคยมีค่า replaced/repaired ค้างอยู่ (ก่อนเลิกใช้ค่านี้ตาม ADR 0006) —
                            ไม่มีใน CLAIM_OUTCOMES แล้ว ถ้าไม่เติม option นี้ให้ select จะโชว์ว่างเปล่าทั้งที่มีค่าจริง */}
                        {(init.claimOutcome === "replaced" || init.claimOutcome === "repaired") && claimOutcome === init.claimOutcome && (
                          <option value={init.claimOutcome}>{CLAIM_OUTCOME_LABEL[init.claimOutcome]} (ค่าเก่า)</option>
                        )}
                      </Select>
                    </Field>
                  ),
                });
              }
              // แยกเงื่อนไขจาก "ผลเคลม" ข้างบน (2569-09-15) — S/N ตัวที่ได้มาเป็นฟิลด์ของ**ผลลัพธ์**
              // ไม่ใช่ของใบเคลม: ใบ repair/internal ที่ผลออกมาเป็น "ได้ของทดแทน" ก็มี S/N ใหม่เหมือนกัน
              // แต่เดิมผูกไว้กับ isClaim ทำให้กรอกย้อนหลังไม่ได้เลย (เจอจากการสำรวจบั๊กคลาสนี้)
              if (isClaim || init.claimOutcome || init.replacementSerial || init.outcome === "replaced") {
                gridItems.push({
                  key: "replacementSerial",
                  node: (
                    <Field label="S/N ตัวที่ได้มา">
                      <Input value={replacementSerial} onChange={(e) => setReplacementSerial(e.target.value)}
                        spellCheck={false} autoCapitalize="off" placeholder="กรณีเปลี่ยนตัวใหม่" />
                    </Field>
                  ),
                });
              }
              {/* จำนวนช่องในกริดนี้ไม่คงที่ (ผูกกับ type/isReturned/isClaim/ค่าเดิม 4 เงื่อนไขอิสระ) — ถ้า
                  ปล่อยให้ CSS Grid auto-placement ช่องสุดท้ายของ "จำนวนคี่" จะค้างเดี่ยวๆ เหลือช่องว่างข้าง ๆ
                  ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18) → symmetrizeGrid() ให้ช่องสุดท้ายกินเต็มแถวเองเมื่อจำเป็น */}
              return (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {symmetrizeGrid(gridItems).map((it) =>
                    it.full
                      ? <div key={it.key} className="sm:col-span-2">{it.node}</div>
                      : <React.Fragment key={it.key}>{it.node}</React.Fragment>
                  )}
                </div>
              );
            })()}
            <Field label="อาการที่แจ้ง">
              <Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} rows={2} />
            </Field>
            {/* "ผลการซ่อม" (RepairOutcome) ไม่มีให้แก้ตรงนี้แล้วโดยตั้งใจ — ตั้งค่าได้จุดเดียวคือตอน "รับคืน"
                จริง (closeRepair/returnComponentFromRepair) ซึ่งเป็นจุดที่ค่านี้ไปกระทบ BOM/สถานะเครื่องจริง
                เดิมเปิดให้แก้ที่นี่ด้วยพร้อมกัน ทำให้มีสองจุดตั้งค่าที่ไม่ประสานกัน (พบเป็นสาเหตุข้อมูลเพี้ยนจริง) */}
            <Field label="รายละเอียด / สิ่งที่ทำ">
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {addOpen && (
        <Dialog open onOpenChange={(v) => !addPending && !v && setAddOpen(false)}>
          <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-2xl overflow-y-auto`}>
            <DialogHeader><DialogTitle>เพิ่มชิ้นส่วนใหม่ + ผูกกับใบซ่อมนี้</DialogTitle></DialogHeader>
            <form onSubmit={submitNewComponent} className="contents">
              <div className="grid gap-3">
                <ComponentFormFields form={newComponentForm} set={setNewComponentField} vendors={vendors} />
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setAddOpen(false)} disabled={addPending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={addPending}>เพิ่ม + ผูก</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {confirmDialog}
    </>
  );
}
