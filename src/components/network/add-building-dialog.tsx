"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { NX_DIALOG } from "@/components/design/design-actions";
import { createBuilding } from "@/lib/actions/floorplan";
import { SHAPES } from "./campus-3d/building-presets";

/** หน้าต่างเพิ่มอาคารของโหมดแก้ไขผัง (/network/floorplan) — อาคารใหม่เป็น Site ที่ใช้เฉพาะผังชั้น ไม่ใช่ตัวเลือก "สาขา" ของอุปกรณ์ */
export function AddBuildingDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (siteId: number) => void }) {
  const [pending, start] = useTransition();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [shape, setShape] = useState("block");
  const [floors, setFloors] = useState("4");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(code !== "" || name !== "" || shape !== "block" || floors !== "4", confirm);
  const setOpen = (open: boolean) => { if (!open) onClose(); };

  function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!code.trim()) errs.code = "กรุณากรอกรหัสอาคาร";
    if (!name.trim()) errs.name = "กรุณากรอกชื่ออาคาร";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await createBuilding({ code, name, shape, defaultFloors: Math.max(1, Number(floors) || 4) });
      if (!r.success) { toast.error(r.error ?? "เพิ่มอาคารไม่สำเร็จ"); return; }
      toast.success("เพิ่มอาคารแล้ว"); onClose();
      if (r.id) onCreated(r.id);
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>เพิ่มอาคารใหม่</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field id="f-code" label="รหัสอาคาร" required error={errors.code}><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="เช่น 130" /></Field>
              <Field id="f-name" label="ชื่ออาคาร" required error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น อาคาร 130" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="โมเดลตึก"><Select value={shape} onChange={(e) => setShape(e.target.value)}>{SHAPES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select></Field>
                <Field label="จำนวนชั้น"><Input type="number" min={1} value={floors} onChange={(e) => setFloors(e.target.value)} /></Field>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เพิ่มอาคาร</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
