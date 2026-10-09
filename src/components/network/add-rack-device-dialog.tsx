"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { AssetPicker, AssetHitStatus, assetHitWhere, type AssetHit } from "@/components/assets/asset-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { addRackDevice } from "@/lib/actions/racks";

// ค้นหาอุปกรณ์ผ่าน AssetPicker กลาง (ค้นจาก server) — เดิมหน้าตู้ Rack โหลดอุปกรณ์ทั้งทะเบียนมาให้กรองเอง
// และแต่ละแถวโชว์แค่ "รหัส · ยี่ห้อ" แยกเครื่องรุ่นเดียวกันไม่ออก
// โหมดควบคุมจากภายนอก (open/onOpenChange + hideTrigger) — ใช้เมื่อเปิดจากหน้าธีม nx · defaultStartU = ช่อง U ว่างที่ผู้ใช้กดในผังหน้าตู้
export function AddRackDeviceDialog({
  rackId, totalU, defaultStartU = 1, open: openProp, onOpenChange, hideTrigger = false,
}: {
  rackId: number; totalU: number; defaultStartU?: number; open?: boolean; onOpenChange?: (open: boolean) => void; hideTrigger?: boolean;
}) {
  const router = useRouter();
  const baseU = String(defaultStartU);
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o); };
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<AssetHit | null>(null);
  const [startU, setStartU] = useState(baseU);
  const [heightU, setHeightU] = useState("1");
  const [beside, setBeside] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);

  function reset() { setPicked(null); setStartU(baseU); setHeightU("1"); setBeside(false); }

  const isDirty = open && (picked != null || startU !== baseU || heightU !== "1" || beside);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked) { setPickError("กรุณาเลือกอุปกรณ์"); return; }
    setPickError(null);
    start(async () => {
      const r = await addRackDevice({ rackId, assetId: picked.id, startU: Number(startU) || 1, heightU: Number(heightU) || 1, beside });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success("เพิ่มอุปกรณ์เข้าตู้แล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      {!hideTrigger && (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์เข้าตู้
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (pending) return; guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์เข้าตู้ Rack</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label="อุปกรณ์" required error={pickError ?? undefined}>
              {picked ? (
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-mono text-xs text-primary">{picked.assetId}</span>
                      <span className="text-xs text-foreground">{picked.label}</span>
                      <AssetHitStatus status={picked.status} />
                    </div>
                    <p className="mt-0.5 text-2xs text-muted-foreground">{assetHitWhere(picked)}</p>
                  </div>
                  <button type="button" onClick={() => setPicked(null)} className="tap-target shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
              ) : (
                <AssetPicker autoFocus onPick={(a) => { setPicked(a); setPickError(null); }} />
              )}
            </Field>
            <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 rounded-xl border border-border px-3 py-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={beside} onChange={(e) => setBeside(e.target.checked)} />
              <span><span className="text-foreground">วางข้างตู้ ไม่ใช้ช่อง U</span><span className="block text-xs text-muted-foreground">สำหรับอุปกรณ์ที่ตั้งพื้นข้างตู้ เช่น UPS ทรงตั้ง</span></span>
            </label>
            {!beside && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="ตำแหน่ง U เริ่มต้น" hint={`1–${totalU}`}><Input type="number" min={1} max={totalU} value={startU} onChange={(e) => setStartU(e.target.value)} /></Field>
              <Field label="ความสูง (U)"><Input type="number" min={1} value={heightU} onChange={(e) => setHeightU(e.target.value)} /></Field>
            </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
