"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AssetPicker, AssetHitStatus, assetHitWhere, type AssetHit } from "@/components/assets/asset-picker";
import { Field } from "@/components/ui/field";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { VisitFields, emptyVisitForm, validateVisitForm, submitVisitForm, type VisitForm, type VendorOption } from "./visit-fields";

/** เครื่องที่ส่งเข้ามาล่วงหน้า (หน้ารายละเอียดอุปกรณ์) — ต้องการแค่ id/รหัส/ชื่อ ไม่ต้องครบทุกช่องของ AssetHit */
export type AssetOption = { id: number; assetId: string; label: string };
type PickedAsset = AssetOption & Partial<AssetHit>;
export type { VendorOption };

export function CreateVisitDialog({
  vendors,
  prefillAsset,
  triggerLabel,
  triggerVariant = "primary",
  renderTrigger,
  nx,
}: {
  vendors: VendorOption[];
  prefillAsset?: AssetOption;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline";
  /** วาดปุ่มเปิดเอง (หน้าในธีม nx ใช้ปุ่มของธีม) */
  renderTrigger?: (open: () => void) => ReactNode;
  /** เปิดจากหน้าในธีม nx — หน้าต่างใช้ฟอนต์ของธีม */
  nx?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<PickedAsset | null>(prefillAsset ?? null);
  const [form, setForm] = useState<VisitForm>(emptyVisitForm);
  const [pickError, setPickError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const vendorNames = vendors.map((v) => v.name);

  function reset() {
    setPicked(prefillAsset ?? null); setForm(emptyVisitForm());
  }

  const isDirty = open && (
    picked !== (prefillAsset ?? null) ||
    JSON.stringify(form) !== JSON.stringify(emptyVisitForm())
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) { setPickError("กรุณาเลือกอุปกรณ์"); return; }
    setPickError(null);
    const err = validateVisitForm(form);
    setFormError(err);
    if (err) return;
    start(async () => {
      const r = await submitVisitForm(picked.id, form, vendors);
      if (!r.ok) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (r.warn) toast.warning(r.warn);
      else toast.success("บันทึกการเข้าซ่อมแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      {renderTrigger ? renderTrigger(() => setOpen(true)) : <Button variant={triggerVariant} size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "บันทึกการเข้าซ่อม"}
      </Button>}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className={`max-h-[85dvh] overflow-y-auto${nx ? ` ${NX_DIALOG}` : ""}`}>
          <DialogHeader><DialogTitle>บันทึกการเข้าซ่อมบำรุง (on-site)</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            {/* ใช้ AssetPicker กลาง (ค้นจาก server) แทนรายการในหน้าเอง — เดิมแต่ละแถวโชว์แค่ "14004 Kyocera"
                ทั้งที่ 14005 ก็ขึ้น "Kyocera" เหมือนกันทุกตัว (ต่างกันแค่ชั้น) และรวมเครื่องที่ยกเลิกไปแล้วด้วย */}
            {!prefillAsset && (
              <Field label="อุปกรณ์" required error={pickError ?? undefined} hint={picked || pickError ? undefined : 'ค้นหาด้วย Asset ID, ชื่อ, รุ่น, S/N, สถานที่, แผนก — พิมพ์หลายคำได้ เช่น "5054 ชั้น 4"'}>
                {picked ? (
                  <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono text-xs text-primary">{picked.assetId}</span>
                        <span className="text-xs text-foreground">{picked.label}</span>
                        {picked.status && <AssetHitStatus status={picked.status} />}
                      </div>
                      {picked.category !== undefined && (
                        <p className="mt-0.5 text-2xs text-muted-foreground">
                          {assetHitWhere(picked as AssetHit)}
                          {picked.serialNo ? ` · S/N ${picked.serialNo}` : ""}
                        </p>
                      )}
                    </div>
                    <button type="button" onClick={() => setPicked(null)} className="tap-target shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                  </div>
                ) : (
                  <AssetPicker autoFocus onPick={(a) => { setPicked(a); setPickError(null); }} />
                )}
              </Field>
            )}

            {formError && <p className="text-2xs text-destructive">{formError}</p>}
            <VisitFields value={form} onChange={setForm} vendorNames={vendorNames} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึกการเข้าซ่อม</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
