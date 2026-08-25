"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { returnComponentFromRepair, type ComponentReturnOutcome } from "@/lib/actions/component-repair";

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
  open, onOpenChange, ticketId, label, serialNo, isAlreadyOut, initialCost, onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  ticketId: number;
  label: string;
  serialNo?: string | null;
  /** true = ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนเปิดใบนี้ (เช่น ส่งของเก่ากลับไปเคลม/ขอคืนเงินกับร้าน) —
   * รับคืนแล้วไม่แตะ BOM เลยไม่ว่าจะเลือกผลลัพธ์ไหน (ดู returnComponentFromRepair) */
  isAlreadyOut?: boolean;
  /** ค่าซ่อมที่กรอกไว้ตอนเปิดใบ — ใช้เป็นค่าตั้งต้น (ไม่บังคับ) */
  initialCost?: number | null;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<ComponentReturnOutcome>("repaired");
  const [resolution, setResolution] = useState("");
  const [cost, setCost] = useState(initialCost != null ? String(initialCost) : "");
  const [returnedDate, setReturnedDate] = useState(todayISO());
  const [rep, setRep] = useState({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (
    outcome !== "repaired" || resolution !== "" || cost !== (initialCost != null ? String(initialCost) : "") ||
    returnedDate !== todayISO() || rep.serialNo !== "" || rep.warrantyEnd !== "" || rep.warrantyAdvice !== "" || rep.price !== ""
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setOutcome("repaired");
    setResolution("");
    setCost(initialCost != null ? String(initialCost) : "");
    setReturnedDate(todayISO());
    setRep({ serialNo: "", warrantyEnd: "", warrantyAdvice: "", price: "" });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await returnComponentFromRepair({
        ticketId,
        outcome,
        resolution: resolution || null,
        cost: cost !== "" ? Number(cost) : null,
        returnedDate: returnedDate || null,
        replacement: outcome === "replaced" && !isAlreadyOut
          ? { serialNo: rep.serialNo, warrantyEnd: rep.warrantyEnd || null, warrantyAdvice: rep.warrantyAdvice || null, price: rep.price !== "" ? Number(rep.price) : null }
          : undefined,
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
        <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>รับคืนชิ้นส่วน — {label}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                {serialNo && <>ตัวเดิม S/N <span className="font-mono text-foreground">{serialNo}</span></>}
                {isAlreadyOut && <><br />ชิ้นนี้ถอดออกจากเครื่องไปก่อนเปิดใบนี้แล้ว — เลือกผลลัพธ์แค่บันทึกไว้เป็นประวัติ ไม่ว่าเลือกอะไรก็ไม่กระทบ BOM ของเครื่องอีก</>}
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
                  {isAlreadyOut
                    ? "แค่บันทึกผลไว้เป็นประวัติของใบนี้เฉย ๆ — ชิ้นนี้ถอดออกจากเครื่องไปแล้วก่อนหน้า ไม่มี BOM ให้แก้อีก"
                    : <>
                        {outcome === "replaced" && "ชิ้นเดิมจะถูกปิด และสร้างชิ้นใหม่ผูกไว้ในเครื่อง — ประวัติจะเห็นว่าตัวไหนแทนตัวไหน"}
                        {outcome === "repaired" && "ชิ้นเดิมกลับมาใช้งานตามปกติ ไม่มีอะไรเปลี่ยน"}
                        {outcome === "returned_unfixed" && "ได้ตัวเดิมคืนแบบไม่ได้ซ่อม (เช่น ไม่คุ้มค่าซ่อม) — ชิ้นเดิมยังอยู่ ไม่ถอดออก"}
                        {outcome === "unrepairable" && "ชิ้นเดิมจะถูกถอดออกจากเครื่อง และไม่มีชิ้นใหม่มาแทน"}
                      </>
                  }
                </p>
              </div>

              {outcome === "replaced" && !isAlreadyOut && (
                <div className="grid gap-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-3">
                  <p className="text-xs font-medium text-foreground">ข้อมูลชิ้นใหม่ที่ได้มา</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="grid gap-1.5">
                      <Label>Serial No. ใหม่</Label>
                      <Input value={rep.serialNo} onChange={(e) => setRep({ ...rep, serialNo: e.target.value })} placeholder="S/N ของตัวที่ได้มา" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>ประกันหมด</Label>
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
              <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
              <Button
                type="submit"
                variant="primary"
                loading={pending}
                disabled={outcome === "replaced" && !isAlreadyOut && !rep.serialNo.trim()}
              >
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
