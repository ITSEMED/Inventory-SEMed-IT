"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { updateRepair } from "@/lib/actions/repairs";
import { listVendors, listTechnicianNames } from "@/lib/actions/lookups";
import { REPAIR_OUTCOME_LABEL, REPAIR_OUTCOME_OPTIONS } from "@/lib/repair-outcome";
import { REPAIR_TYPE_LABEL } from "@/lib/repair-type";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import type { RepairOutcome, RepairType } from "@prisma/client";

/** 3 ค่านี้เท่านั้น — "visit" ที่เห็นใน open-repair-dialog เป็นตัวเลือกฝั่งสร้างใบที่จริง ๆ ไปสร้าง
 *  MaintenanceVisit คนละตารางเลย ไม่ใช่ RepairType จึงห้ามโผล่ในนี้ */
const REPAIR_TYPES: RepairType[] = ["repair", "internal", "claim"];

/** ตรงกับค่าที่ open-repair-dialog เขียนลง claimOutcome และคำไทยในหน้ารายละเอียดใบซ่อม */
const CLAIM_OUTCOMES: { value: string; label: string }[] = [
  { value: "", label: "— ยังไม่ระบุ —" },
  { value: "pending", label: "รอผล" },
  { value: "approved", label: "อนุมัติเคลม" },
  { value: "rejected", label: "เคลมไม่ผ่าน" },
  { value: "replaced", label: "เปลี่ยนตัวใหม่" },
  { value: "repaired", label: "ซ่อมแล้วคืนตัวเดิม" },
];

export type RepairEditInit = {
  id: number;
  type: RepairType;
  vendorName: string | null;
  technicianName: string | null;
  symptom: string | null;
  resolution: string | null;
  outcome: RepairOutcome | null;
  cost: number | null;
  claimRef: string | null;
  claimOutcome: string | null;
  replacementSerial: string | null;
  /** ISO date (yyyy-mm-dd) หรือ null */
  expectedReturn: string | null;
};

/**
 * แก้ไขใบซ่อม — ต่อ `updateRepair` ที่เขียนไว้ครบตั้งแต่แรกแต่ไม่เคยมีผู้เรียก
 * (grep แล้วมี 0 callers) หน้ารายละเอียดจึงไม่มีทางแก้อะไรได้เลยนอกจากปิดงาน/ยกเลิก
 *
 * **ไม่มีช่องเปลี่ยนสถานะโดยตั้งใจ** — การเปลี่ยนสถานะต้องผ่าน closeRepair/cancelRepair
 * ที่คุมวงเงินอนุมัติ สร้าง movement และ sync คำร้องต้นทางให้ครบ ถ้าเปิดให้แก้ตรงนี้
 * จะมีทางลัดปิดงานโดยข้ามการตรวจทั้งหมด
 */
export function RepairEditDialog({ init }: { init: RepairEditInit }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [type, setType] = useState<RepairType>(init.type);
  const isClaim = type === "claim";
  const [vendorName, setVendorName] = useState(init.vendorName ?? "");
  const [technicianName, setTechnicianName] = useState(init.technicianName ?? "");
  const [symptom, setSymptom] = useState(init.symptom ?? "");
  const [resolution, setResolution] = useState(init.resolution ?? "");
  const [outcome, setOutcome] = useState<RepairOutcome | "">(init.outcome ?? "");
  const [cost, setCost] = useState(init.cost != null ? String(init.cost) : "");
  const [claimRef, setClaimRef] = useState(init.claimRef ?? "");
  const [claimOutcome, setClaimOutcome] = useState(init.claimOutcome ?? "");
  const [replacementSerial, setReplacementSerial] = useState(init.replacementSerial ?? "");
  const [expectedReturn, setExpectedReturn] = useState(init.expectedReturn ?? "");
  // ดึงรายชื่อร้านค้าเองตอนเปิด dialog (แพตเทิร์นเดียวกับ open-repair-dialog) — ไม่ต้องร้อย prop
  // ผ่านหน้ารายละเอียดใบซ่อม
  const [vendorNames, setVendorNames] = useState<string[]>([]);
  const [technicianNames, setTechnicianNames] = useState<string[]>([]);
  useEffect(() => {
    if (!open) return;
    listVendors().then((vs) => setVendorNames(vs.map((v) => v.name))).catch(() => {});
    listTechnicianNames().then(setTechnicianNames).catch(() => {});
  }, [open]);

  const isDirty = open && (
    type !== init.type ||
    vendorName !== (init.vendorName ?? "") ||
    technicianName !== (init.technicianName ?? "") ||
    symptom !== (init.symptom ?? "") ||
    resolution !== (init.resolution ?? "") ||
    outcome !== (init.outcome ?? "") ||
    cost !== (init.cost != null ? String(init.cost) : "") ||
    claimRef !== (init.claimRef ?? "") ||
    claimOutcome !== (init.claimOutcome ?? "") ||
    replacementSerial !== (init.replacementSerial ?? "") ||
    expectedReturn !== (init.expectedReturn ?? "")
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
          technicianName: technicianName.trim() || null,
          symptom: symptom.trim() || null,
          resolution: resolution.trim() || null,
          outcome: outcome || null,
          cost: cost ? Number(cost) : null,
          claimRef: claimRef.trim() || null,
          claimOutcome: claimOutcome || null,
          replacementSerial: replacementSerial.trim() || null,
          expectedReturn: expectedReturn || null,
        },
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      toast.success("บันทึกแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไข
      </Button>

      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>แก้ไขใบซ่อม</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>ประเภทงาน</Label>
              <Select value={type} onChange={(e) => setType(e.target.value as RepairType)}>
                {REPAIR_TYPES.map((t) => <option key={t} value={t}>{REPAIR_TYPE_LABEL[t]}</option>)}
              </Select>
              {/* เตือนเฉพาะตอนกำลังจะเปลี่ยนจริง — ไม่ให้ขึ้นค้างเวลาเปิด dialog มาแก้เรื่องอื่น */}
              {type !== init.type && (
                <p className="text-2xs text-warm">
                  เปลี่ยนประเภทแล้วข้อมูลร้าน/เคลมที่เคยบันทึกไว้จะยังอยู่ครบ — ระบบไม่ลบให้อัตโนมัติ
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {type !== "internal" && (
                <div className="grid gap-1.5">
                  <Label>ร้าน / ศูนย์บริการ</Label>
                  <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} placeholder="เลือก/พิมพ์ร้าน" />
                </div>
              )}
              {type === "internal" && (
                <div className="grid gap-1.5">
                  <Label>ผู้ซ่อม (IT)</Label>
                  <Combobox value={technicianName} onChange={setTechnicianName} options={technicianNames} placeholder="เลือก/พิมพ์ชื่อผู้ซ่อม" />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label>ค่าซ่อม (บาท)</Label>
                <Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} />
              </div>
              {type !== "internal" && (
                <div className="grid gap-1.5">
                  <Label>คาดว่าจะได้คืน</Label>
                  <DatePicker value={expectedReturn} onChange={setExpectedReturn} />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label>เลขเคลม / RMA</Label>
                <Input value={claimRef} onChange={(e) => setClaimRef(e.target.value)} />
              </div>
              {/* ฟิลด์เคลม: โชว์เสมอสำหรับใบเคลม หรือเมื่อเคยกรอกไว้แล้ว — isClaim มาจาก state ตัวเลือก
                  ประเภทด้านบนแล้ว (ไม่ใช่ init.isClaim เดิม) พอสลับเป็น "เคลม" ช่องพวกนี้โผล่ทันทีไม่ต้องรีเฟรช */}
              {(isClaim || init.claimOutcome || init.replacementSerial) && (
                <>
                  <div className="grid gap-1.5">
                    <Label>ผลเคลม</Label>
                    <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value)}>
                      {CLAIM_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label>S/N ตัวที่ได้มา</Label>
                    <Input value={replacementSerial} onChange={(e) => setReplacementSerial(e.target.value)} placeholder="กรณีเปลี่ยนตัวใหม่" />
                  </div>
                </>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label>อาการที่แจ้ง</Label>
              <Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} rows={2} />
            </div>
            <div className="grid gap-1.5">
              <Label>ผลการซ่อม</Label>
              <Select value={outcome} onChange={(e) => setOutcome(e.target.value as RepairOutcome)}>
                <option value="">— ยังไม่ระบุ —</option>
                {REPAIR_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{REPAIR_OUTCOME_LABEL[o]}</option>)}
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>รายละเอียด / สิ่งที่ทำ</Label>
              <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
