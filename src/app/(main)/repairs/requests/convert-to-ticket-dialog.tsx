"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { RepairPartsCard, type PendingPart } from "@/components/repairs/repair-parts-card";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { convertRequestToTicket, convertRequestAndIssueParts } from "@/lib/actions/repair-requests";
import { searchItTechnicians } from "@/lib/actions/lookups";
import { NX_DLG } from "@/styles/nx-fonts";

type WorkType = "repair" | "claim" | "internal";

/**
 * ป็อปอัพ "เปิดใบซ่อมจากคำร้อง" — ใช้ร่วมทุกทางเข้า (ปุ่มที่แถว/การ์ดบนกระดาน · หน้ารายละเอียดคำร้อง)
 * เดิมฟอร์มนี้ฝังอยู่ในการ์ดที่พับไว้ของ request-detail-panel.tsx ต้องเปิดหน้ารายละเอียด เลื่อนหา แล้วกดกางก่อน
 *
 * ช่องหลัก: อุปกรณ์ (บังคับ — คำร้องไม่ผูกอุปกรณ์มา) · ชนิดงาน (ค่าเริ่มต้น = ซ่อมภายใน) · ผู้ซ่อม IT หรือร้าน · วันคาดคืน
 * "เพิ่มเติม" พับไว้: ค่าประมาณการ · อะไหล่ · ลายเซ็นผู้ส่งซ่อม (ใช้เฉพาะตอนรับเครื่องจริง)
 * server action เดิมไม่เปลี่ยน — ชื่อ/แผนกผู้ส่งซ่อมดึงจากคำร้องฝั่ง action เอง
 */
export function ConvertToTicketDialog({ request, vendorNames, open, onOpenChange }: {
  request: { id: number; reporterName: string };
  vendorNames: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<AssetHit | null>(null);
  const [rtype, setRtype] = useState<WorkType>("internal");
  const [technician, setTechnician] = useState<Emp | null>(null);
  const [vendor, setVendor] = useState("");
  const [expected, setExpected] = useState("");
  const [cost, setCost] = useState("");
  const [parts, setParts] = useState<PendingPart[]>([]);
  const [signature, setSignature] = useState<string | null>(null);

  const isDirty = picked !== null || technician !== null || vendor !== "" || expected !== "" || cost !== "" || parts.length > 0 || signature !== null || rtype !== "internal";
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => {
    onOpenChange(v);
    if (!v) {
      setErrors({}); setPicked(null); setRtype("internal"); setTechnician(null); setVendor("");
      setExpected(""); setCost(""); setParts([]); setSignature(null);
    }
  };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!picked) errs.picked = "กรุณาเลือกอุปกรณ์ที่จะซ่อม — พิมพ์ค้นหาหรือกดสแกน";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    const asset = picked!;
    const base = {
      requestId: request.id, assetId: asset.id, type: rtype, expectedReturn: expected || null,
      vendorName: rtype === "internal" ? null : vendor || null,
      technicianName: rtype === "internal" ? technician?.fullName || null : null,
      estimatedCost: cost ? Number(cost) : null, signatureDataUrl: signature,
    };
    start(async () => {
      const r = parts.length > 0
        ? await convertRequestAndIssueParts({ ...base, parts: parts.map((p) => ({ stockItemId: p.stockItemId, quantity: p.quantity, note: p.note, warrantyEnd: p.warrantyEnd })) })
        : await convertRequestToTicket(base);
      if (!r.success) { toast.error(r.error ?? "เปิดใบซ่อมไม่สำเร็จ"); return; }
      if (r.error) toast.error(r.error); // เปิดใบซ่อมสำเร็จแต่เบิกอะไหล่บางรายการพลาด
      else toast.success("เปิดใบซ่อมแล้ว");
      applyOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Wrench className="h-4 w-4 text-primary" aria-hidden="true" /> เปิดใบซ่อมจากคำร้องนี้</DialogTitle>
            <DialogDescription>ผู้แจ้ง {request.reporterName} · ชื่อและแผนกผู้ส่งซ่อมดึงจากคำร้องให้อัตโนมัติ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              <Field label="อุปกรณ์ที่จะซ่อม" required error={errors.picked} id="f-picked">
                {picked ? (
                  <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs">
                    <span><span className="font-mono text-primary">{picked.assetId}</span> {picked.label}</span>
                    <button type="button" onClick={() => setPicked(null)} className="text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                  </div>
                ) : (
                  <AssetPicker placeholder="ค้นหา Asset ID, ชื่อ, serial... (หรือกดสแกน)" onPick={(a) => { setPicked(a); setErrors((p) => ({ ...p, picked: "" })); }} />
                )}
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* เรียงลำดับ/ป้ายให้ตรงกับ open-repair-dialog.tsx — "ซ่อมภายใน" เป็นค่าเริ่มต้น (value="repair" คือส่งซ่อมนอก) */}
                <Field label="ชนิดงาน">
                  <Select value={rtype} onChange={(e) => setRtype(e.target.value as WorkType)}>
                    <option value="internal">ซ่อมภายใน (ทีม IT ทำเอง)</option>
                    <option value="repair">ส่งซ่อมภายนอก</option>
                    <option value="claim">เคลมประกัน</option>
                  </Select>
                </Field>
                <Field label="คาดว่าจะได้คืน">
                  <DatePicker value={expected} onChange={setExpected} title="คาดว่าจะได้คืน" placeholder="เลือกวันที่" />
                </Field>
              </div>

              {rtype === "internal" ? (
                <Field label="ผู้ซ่อม (IT)">
                  <EmployeeCombobox value={technician} onChange={setTechnician} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
                </Field>
              ) : (
                <Field label="ร้าน / ศูนย์ซ่อม">
                  <Combobox value={vendor} onChange={setVendor} options={vendorNames} allowCreate />
                </Field>
              )}

              {/* ใช้เฉพาะตอนรับเครื่องมาจริง — พับไว้ให้ฟอร์มหลักสั้น */}
              <details className="group rounded-lg border border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-xs font-medium text-foreground sm:min-h-9">
                  เพิ่มเติม (ค่าประมาณการ · อะไหล่ · ลายเซ็นผู้ส่งซ่อม)
                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid gap-3 border-t border-border p-3">
                  <Field label="ค่าซ่อม (ประมาณ)">
                    <Input type="number" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
                  </Field>
                  <div className="rounded-lg border border-border p-2.5">
                    <p className="mb-2 text-xs font-medium text-foreground">อะไหล่ที่เบิก</p>
                    <RepairPartsCard mode="pending" pending={parts} onPendingChange={setParts} />
                  </div>
                  {/* หลักฐาน ISO ว่าผู้แจ้งส่งเครื่องมาให้ IT จริง — ไม่บังคับ จับตอนนี้เพราะ IT ถือเครื่องอยู่ตรงหน้า */}
                  <div className="grid content-start gap-1">
                    <span className="text-xs text-muted-foreground">ลายเซ็นผู้ส่งซ่อม ({request.reporterName}) — ถ้ามี</span>
                    <SignaturePad onSave={setSignature} />
                    {signature && <p className="text-2xs text-primary">บันทึกลายเซ็นแล้ว</p>}
                  </div>
                </div>
              </details>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เปิดใบซ่อม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
