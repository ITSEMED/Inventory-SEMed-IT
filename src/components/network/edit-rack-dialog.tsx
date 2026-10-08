"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { updateRack } from "@/lib/actions/racks";
import { listRackLocations } from "@/lib/actions/lookups";

type SiteOption = { id: number; name: string };

/** แก้ไขตู้ Rack — เดิมมีแค่เพิ่ม/ลบ ตั้งชื่อ/สาขา/จำนวน U ผิดต้องลบตู้ทิ้งสร้างใหม่ทั้งตู้
 *  โหมดควบคุมจากภายนอก (open/onOpenChange) — ใช้เมื่อเปิดจากปุ่มดินสอในการ์ดตู้ (คู่กับ hideTrigger) */
export function EditRackDialog({
  rackId, initial, sites, open: openProp, onOpenChange, hideTrigger = false,
}: {
  rackId: number;
  initial: { name: string; siteId: number; totalU: number; location: string | null; notes: string | null };
  sites: SiteOption[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o); };
  const [pending, start] = useTransition();
  const [name, setName] = useState(initial.name);
  const [siteId, setSiteId] = useState(String(initial.siteId));
  const [totalU, setTotalU] = useState(String(initial.totalU));
  const [location, setLocation] = useState(initial.location ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [locations, setLocations] = useState<string[]>([]);
  useEffect(() => { if (open) listRackLocations().then(setLocations).catch(() => {}); }, [open]);

  const isDirty = open && (
    name !== initial.name ||
    siteId !== String(initial.siteId) ||
    totalU !== String(initial.totalU) ||
    location !== (initial.location ?? "") ||
    notes !== (initial.notes ?? "")
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "กรุณากรอกชื่อตู้ Rack";
    if (!siteId) errs.siteId = "กรุณาเลือกสาขา";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await updateRack({
        id: rackId, name, siteId: Number(siteId), totalU: Number(totalU) || 42,
        location: location || null, notes: notes || null,
      });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("แก้ไขตู้ Rack แล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      {!hideTrigger && (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> แก้ไขตู้
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>แก้ไขตู้ Rack</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field id="f-name" label="ชื่อตู้" required error={errors.name}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น Rack ชั้น 2 อาคาร 115" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="f-siteId" label="สาขา" required error={errors.siteId}>
                  <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                    <option value="">เลือกสาขา</option>
                    {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="จำนวน U"><Input type="number" min={1} value={totalU} onChange={(e) => setTotalU(e.target.value)} /></Field>
              </div>
              <Field label="ตำแหน่ง/ห้อง" hint="ไม่บังคับ"><Combobox value={location} onChange={setLocation} options={locations} placeholder="เลือก/พิมพ์ตำแหน่ง" /></Field>
              <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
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
