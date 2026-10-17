"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { returnComponentFromRepair, type ComponentReturnOutcome } from "@/lib/actions/component-repair";
import { WIPE_METHOD_LABEL, DATA_BEARING_COMPONENT_TYPES } from "@/lib/wipe-method";
import { CLAIM_OUTCOME_LABEL, CLAIM_OUTCOME_OPTIONS } from "@/lib/claim-outcome";
import type { WipeMethod, ClaimOutcome, RepairType } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["destroy", "purge", "clear", "na"];

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * "รับคืนชิ้นส่วน" — เดิมเขียนซ้ำ 2 ที่แยกกัน (component-bom.tsx หน้า BOM กับ repair-actions.tsx หน้าใบ
 * ซ่อม) ฟิลด์เหมือนกันเป๊ะ เรียก returnComponentFromRepair ตัวเดียวกัน แต่คนละก้อนโค้ด เสี่ยงแก้จุดนึงแล้ว
 * ลืมอีกจุด (พบจากการรีวิว /grill-with-docs — เจอกับ ComponentFormFields มาก่อนแล้วรอบนึง) รวมมาที่นี่
 */
export function ReturnComponentDialog({
  open, onOpenChange, ticketId, label, serialNo, componentType = null, isAlreadyOut, initialCost, operatorEmail = null,
  repairType = null, initialClaimOutcome = null, onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  ticketId: number;
  label: string;
  serialNo?: string | null;
  /** ประเภทชิ้นส่วนดิบ (`AssetComponent.componentType`) — คุมว่ากล่อง "หลักฐานล้าง/ทำลายข้อมูล" ควรโผล่ไหม
   * (เฉพาะ storage/other ดู DATA_BEARING_COMPONENT_TYPES — RAM/PSU/เคส/ฯลฯ ไม่มีอะไรต้องล้าง) */
  componentType?: string | null;
  /** true = ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนเปิดใบนี้ (เช่น ส่งของเก่ากลับไปเคลม/ขอคืนเงินกับร้าน) —
   * รับคืนแล้วไม่แตะ BOM เลยไม่ว่าจะเลือกผลลัพธ์ไหน (ดู returnComponentFromRepair) */
  isAlreadyOut?: boolean;
  /** ค่าซ่อมที่กรอกไว้ตอนเปิดใบ — ใช้เป็นค่าตั้งต้น (ไม่บังคับ) */
  initialCost?: number | null;
  /** อีเมลผู้ใช้ปัจจุบัน — prefill ช่อง "ผู้ตรวจสอบยืนยัน" (แก้ไขได้ถ้าจริงๆ เป็นคนอื่น) */
  operatorEmail?: string | null;
  /** type ของใบซ่อมนี้ — คุมว่ากล่อง "ผลเคลม" ควรโผล่ไหม (เฉพาะ type=claim ดู returnComponentFromRepair) */
  repairType?: RepairType | null;
  /** ค่า claimOutcome ปัจจุบันของใบ (ถ้าเคยตั้งไว้ผ่านหน้าแก้ไขมาก่อน) — ใช้เป็นค่าตั้งต้น */
  initialClaimOutcome?: ClaimOutcome | null;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<ComponentReturnOutcome>("repaired");
  const [resolution, setResolution] = useState("");
  const [cost, setCost] = useState(initialCost != null ? String(initialCost) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [rep, setRep] = useState({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
  // ไม่มี default — บังคับให้กดเลือกเองจริง กันบันทึกวิธีทำลายที่ไม่ตรงความจริงแบบเงียบๆ (เดิม default
  // เป็น "destroy" เสี่ยงบันทึกเท็จถ้าคนรีบกดข้าม ทั้งที่ร้านแค่ purge ให้ ไม่ได้ทุบทำลายจริง)
  const [wipeMethod, setWipeMethod] = useState<WipeMethod | "">("");
  const [wipeVerifiedByEmail, setWipeVerifiedByEmail] = useState(operatorEmail ?? "");
  const needsWipeEvidence = outcome === "unrepairable" && !!componentType && DATA_BEARING_COMPONENT_TYPES.has(componentType);
  // ใบเคลม (type=claim) ต้องระบุผลเคลมก่อนปิดงาน — เดียวกับ closeRepair ของใบทั้งเครื่อง (returnComponentFromRepair เช็คซ้ำฝั่ง server ด้วย)
  const [claimOutcome, setClaimOutcome] = useState<ClaimOutcome | "">(initialClaimOutcome ?? "");
  const needsClaimOutcome = repairType === "claim";
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (
    outcome !== "repaired" || resolution !== "" || cost !== (initialCost != null ? String(initialCost) : "") ||
    returnedDate !== todayISO() || rep.serialNo !== "" || rep.warrantyEnd !== "" || rep.warrantyAdvice !== "" || rep.price !== "" ||
    wipeMethod !== "" || wipeVerifiedByEmail !== (operatorEmail ?? "") || claimOutcome !== (initialClaimOutcome ?? "")
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function reset() {
    setOutcome("repaired");
    setResolution("");
    setCost(initialCost != null ? String(initialCost) : "");
    setReturnedDate(todayISO());
    setRep({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
    setWipeMethod("");
    setWipeVerifiedByEmail(operatorEmail ?? "");
    setClaimOutcome(initialClaimOutcome ?? "");
    setErrors({});
  }

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (outcome === "replaced" && !rep.serialNo.trim()) next.newSerialNo = "กรุณากรอก S/N ของตัวที่ได้มาใหม่ — ดูที่ตัวเครื่องหรือกล่อง";
    if (needsWipeEvidence && wipeMethod === "") next.wipeMethod = "ชิ้นส่วนนี้เป็นสื่อเก็บข้อมูล — กรุณาเลือกวิธีล้าง/ทำลายข้อมูลก่อนบันทึก";
    if (needsClaimOutcome && claimOutcome === "") next.claimOutcome = "กรุณาระบุผลเคลมก่อนปิดงาน — ไม่งั้นใบนี้จะค้างสถานะ \"รอผล\" ตลอดไป";
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await returnComponentFromRepair({
        ticketId,
        outcome,
        resolution: resolution || null,
        cost: cost !== "" ? Number(cost) : null,
        returnedDate: returnedDate || null,
        // isAlreadyOut ก็ยังส่ง serialNo ไปด้วย — ticket.replacementSerial บันทึกไว้เสมอไม่ว่า BOM จะถูก
        // แก้จริงไหม (ดู returnComponentFromRepair: บรรทัดที่เขียน replacementSerial อยู่นอก if(wasAlreadyOut))
        // ส่วน brand/model/warranty/price ไม่มีความหมายตอน isAlreadyOut (ไม่มี BOM ให้แก้) ฝั่ง server
        // จะข้ามให้เองอยู่แล้ว ส่งไปเฉยๆ ไม่เป็นไร
        replacement: outcome === "replaced"
          ? { serialNo: rep.serialNo, warrantyEnd: rep.warrantyEnd || null, warrantyAdvice: rep.warrantyAdvice || null, price: rep.price !== "" ? Number(rep.price) : null }
          : undefined,
        wipeMethod: needsWipeEvidence && wipeMethod !== "" ? wipeMethod : undefined,
        wipeVerifiedByEmail: needsWipeEvidence ? wipeVerifiedByEmail || null : undefined,
        claimOutcome: needsClaimOutcome && claimOutcome !== "" ? claimOutcome : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      toast.success("รับคืนชิ้นส่วนเรียบร้อย");
      reset();
      onDone();
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-lg overflow-y-auto`}>
          <DialogHeader><DialogTitle>รับคืนชิ้นส่วน — {label}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                {serialNo && <>ตัวเดิม S/N <span className="font-mono text-foreground">{serialNo}</span></>}
                {isAlreadyOut && <><br />ชิ้นนี้ถอดออกจากเครื่องไปก่อนเปิดใบนี้แล้ว — เลือกผลลัพธ์แค่บันทึกไว้เป็นประวัติ ไม่ว่าเลือกอะไรก็ไม่กระทบ BOM ของเครื่องอีก</>}
              </p>

              {/* ผลการซ่อม/เคลม — ต้องอยู่บนสุด เพราะเป็นตัวตัดสินว่าฟิลด์ที่เหลือมีหน้าตาอย่างไร
                  (DESIGN.md §7 ลำดับฟิลด์) */}
              <Field label="ผลการซ่อม / เคลม" id="f-outcome"
                hint={isAlreadyOut
                  ? "แค่บันทึกผลไว้เป็นประวัติของใบนี้เฉย ๆ — ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนหน้า ไม่มี BOM ให้แก้อีก"
                  : outcome === "replaced" ? "ชิ้นเดิมจะถูกปิด และสร้างชิ้นใหม่ผูกไว้ในเครื่อง — ประวัติจะเห็นว่าตัวไหนแทนตัวไหน"
                  : outcome === "repaired" ? "ชิ้นเดิมกลับมาใช้งานตามปกติ ไม่มีอะไรเปลี่ยน"
                  : outcome === "returned_unfixed" ? "ได้ตัวเดิมคืนแบบไม่ได้ซ่อม (เช่น ไม่คุ้มค่าซ่อม) — ชิ้นเดิมยังอยู่ ไม่ถอดออก"
                  : "ชิ้นเดิมจะถูกถอดออกจากเครื่อง และไม่มีชิ้นใหม่มาแทน"}>
                <Select value={outcome} onChange={(e) => setOutcome(e.target.value as ComponentReturnOutcome)}>
                  <option value="replaced">เปลี่ยนตัวใหม่ (S/N คนละตัว)</option>
                  <option value="repaired">ซ่อมได้ ใช้ตัวเดิมต่อ</option>
                  <option value="returned_unfixed">คืนของเดิม ไม่ได้ซ่อม</option>
                  <option value="unrepairable">เคลมไม่ผ่าน / ซ่อมไม่ได้ — ถอดออก</option>
                </Select>
              </Field>

              {needsClaimOutcome && (
                <Field label="ผลเคลม (สถานะอนุมัติกับร้าน)" required error={errors.claimOutcome} id="f-claimOutcome"
                  hint="แค่สถานะคุยกับร้าน — ผลลัพธ์จริงกับชิ้นส่วนดูที่ &quot;ผลการซ่อม / เคลม&quot; ด้านบนแทน">
                  <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value as ClaimOutcome)}>
                    <option value="" disabled>— เลือกผลเคลม —</option>
                    {CLAIM_OUTCOME_OPTIONS.map((o) => <option key={o} value={o}>{CLAIM_OUTCOME_LABEL[o]}</option>)}
                  </Select>
                </Field>
              )}

              {needsWipeEvidence && (
                <FormPanel tone="destructive" title="หลักฐานการล้าง/ทำลายข้อมูล">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="วิธีล้าง/ทำลายข้อมูล" required error={errors.wipeMethod} id="f-wipeMethod">
                      <Select value={wipeMethod} onChange={(e) => setWipeMethod(e.target.value as WipeMethod)}>
                        <option value="" disabled>— เลือกวิธี —</option>
                        {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                      </Select>
                    </Field>
                    <Field label="ผู้ตรวจสอบยืนยัน">
                      <Input value={wipeVerifiedByEmail} onChange={(e) => setWipeVerifiedByEmail(e.target.value)} placeholder="ชื่อ/อีเมลผู้ยืนยันว่าล้าง/ทำลายข้อมูลแล้วจริง" />
                    </Field>
                  </div>
                  <p className="text-2xs text-muted-foreground">
                    ถ้าไม่มีข้อมูลอ่อนไหวจริง (เช่น disk ว่างเปล่า/พังจนอ่านไม่ได้) เลือก &ldquo;ไม่มีข้อมูลอ่อนไหว&rdquo; ได้ · แนบรูป/ใบรับรองการทำลายที่แท็บ &ldquo;ไฟล์แนบ&rdquo; ของใบซ่อมนี้เพิ่มเติมได้
                  </p>
                </FormPanel>
              )}

              {outcome === "replaced" && !isAlreadyOut && (
                <FormPanel tone="primary" title="ข้อมูลชิ้นใหม่ที่ได้มา">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Field label="Serial No. ใหม่" required error={errors.newSerialNo} id="f-newSerialNo">
                      <Input value={rep.serialNo} onChange={(e) => setRep({ ...rep, serialNo: e.target.value })} placeholder="S/N ของตัวที่ได้มา" spellCheck={false} autoCapitalize="off" />
                    </Field>
                    <Field label="ประกันหมด">
                      <DatePicker value={rep.warrantyEnd} onChange={(v) => setRep({ ...rep, warrantyEnd: v })} />
                    </Field>
                    <Field label="Advice / รหัสเคลม">
                      <Input value={rep.warrantyAdvice} onChange={(e) => setRep({ ...rep, warrantyAdvice: e.target.value })} />
                    </Field>
                    <Field label="ราคา (ถ้ามี)">
                      <Input type="number" inputMode="decimal" value={rep.price} onChange={(e) => setRep({ ...rep, price: e.target.value })} />
                    </Field>
                  </div>
                  <p className="text-2xs text-muted-foreground">ยี่ห้อ/รุ่น/สเปคจะใช้ของเดิม ถ้าได้รุ่นอื่นมาให้แก้ทีหลังที่ปุ่มแก้ไข</p>
                </FormPanel>
              )}

              {/* isAlreadyOut = ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนเปิดใบนี้ (เช่น ส่งของเก่าที่เคยเปลี่ยนออก
                  ไปแล้วกลับไปเคลม/ขอคืนเงินกับร้านอีกที) — ไม่มี BOM ให้แก้แล้ว จึงไม่มีช่องประกัน/ราคา/ยี่ห้อ
                  แบบด้านบน แต่ยังต้องมีที่กรอก S/N ตัวใหม่ที่ได้มา ไม่งั้นหายไปเงียบๆ (เจอจริง 2569-09-15
                  — ก่อนหน้านี้ไม่มีช่องนี้เลย เลือก "เปลี่ยนตัวใหม่" แล้วไม่มีอะไรให้กรอก) บันทึกไว้แค่ที่
                  ticket.replacementSerial เป็นประวัติของใบนี้เฉยๆ */}
              {outcome === "replaced" && isAlreadyOut && (
                <FormPanel tone="primary">
                  <Field label="Serial No. ของตัวที่ได้มาใหม่" required error={errors.newSerialNo} id="f-newSerialNo"
                    hint="ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนหน้า ไม่มี BOM ให้เพิ่ม — บันทึก S/N นี้ไว้เป็นประวัติของใบซ่อมนี้เท่านั้น ถ้าจะเอาตัวนี้ไปใส่เครื่องจริง ให้เพิ่มชิ้นส่วนใหม่จากหน้า BOM ของเครื่องที่จะใส่แยกต่างหาก">
                    <Input value={rep.serialNo} onChange={(e) => setRep({ ...rep, serialNo: e.target.value })} placeholder="S/N ของตัวที่ได้มา" spellCheck={false} autoCapitalize="off" />
                  </Field>
                </FormPanel>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="วันที่รับคืน">
                  <DatePicker value={returnedDate} onChange={setReturnedDate} />
                </Field>
                <Field label="ค่าใช้จ่าย">
                  <Input type="number" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0 = ฟรี/ในประกัน" />
                </Field>
              </div>
              <Field label="สรุปผล">
                <Textarea value={resolution} onChange={(e) => setResolution(e.target.value)} rows={2} placeholder="เช่น เคลมผ่าน ได้การ์ดใหม่รุ่นเดิม" />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>
                ยืนยันรับคืน
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
