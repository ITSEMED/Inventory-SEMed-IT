"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MapPinPlus, Trash2, Merge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  listBranchLocations, addBranchLocation, deleteBranchLocation, mergeBranchLocations, listLegacyLocations,
} from "@/lib/actions/branch-locations";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";

/**
 * จัดการรายการ "สถานที่" แบบปิดของสาขานี้ (ดู docs/adr/0005-branch-location-closed-list.md) —
 * เพิ่ม/ลบตัวเลือกทางการ + รวมค่าเก่า (legacy, พิมพ์ไว้ก่อนมีลิสต์นี้) เข้ากับตัวเลือกทางการทีละอัน
 */
export function BranchLocationManager({ branchId, branchName }: { branchId: number; branchName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [locations, setLocations] = useState<{ id: number; label: string }[]>([]);
  const [legacy, setLegacy] = useState<{ label: string; count: number }[]>([]);
  const [loading, setLoading] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newLabelError, setNewLabelError] = useState("");
  const [pending, start] = useTransition();
  const [mergeFrom, setMergeFrom] = useState<string | null>(null);
  const [mergeToId, setMergeToId] = useState("");
  // ไม่มี "ร่างค้างค้าง" ที่ต้องกู้คืน — ทุกปุ่มบันทึกทันทีที่กด แต่ข้อความที่พิมพ์ในช่อง "เพิ่มสถานที่ใหม่"
  // ยังไม่กดบันทึกอาจหายได้ถ้าปิดกล่องเผลอ ๆ จึงกันไว้แค่จุดเดียวนี้
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(open && newLabel.trim() !== "", confirm);

  function reload() {
    setLoading(true);
    Promise.all([listBranchLocations(branchId), listLegacyLocations(branchId)])
      .then(([l, lg]) => { setLocations(l); setLegacy(lg); })
      .finally(() => setLoading(false));
  }
  useEffect(() => { if (open) reload(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function submitAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) { setNewLabelError("กรุณาระบุชื่อสถานที่"); return; }
    setNewLabelError("");
    start(async () => {
      const r = await addBranchLocation(branchId, newLabel);
      if (r.success) { toast.success("เพิ่มแล้ว"); setNewLabel(""); reload(); router.refresh(); }
      else { setNewLabelError(r.error ?? "ผิดพลาด"); toast.error(r.error ?? "ผิดพลาด"); }
    });
  }

  // ถามก่อนลบ — ปุ่มถังขยะอยู่ชิดชื่อในรายการแน่น ๆ กดพลาดแล้วตัวเลือกหายจากฟอร์มอุปกรณ์ทันที
  async function remove(id: number, label: string) {
    const ok = await confirm({ title: `ลบสถานที่ "${label}"?`, description: "ตัวเลือกนี้จะหายจากช่อง “สถานที่” ตอนเพิ่ม/แก้ไขอุปกรณ์ของสาขานี้ (ลบไม่ได้ถ้ายังมีอุปกรณ์ใช้อยู่)", confirmLabel: "ลบสถานที่", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await deleteBranchLocation(id);
      if (r.success) { toast.success("ลบแล้ว"); reload(); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function submitMerge(e: React.FormEvent) {
    e.preventDefault();
    if (!mergeFrom || !mergeToId) return;
    start(async () => {
      const r = await mergeBranchLocations({ branchId, fromLabel: mergeFrom, toId: Number(mergeToId) });
      if (r.success) { toast.success("รวมแล้ว"); setMergeFrom(null); setMergeToId(""); reload(); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => guardClose(v, setOpen)}>
      <DialogTrigger asChild>
        <button type="button" className="tap-target flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          <MapPinPlus className="h-3.5 w-3.5" /> จัดการสถานที่
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>สถานที่ของ {branchName}</DialogTitle></DialogHeader>

        <form onSubmit={submitAdd} className="flex items-end gap-2">
          <Field label="เพิ่มสถานที่ใหม่" error={newLabelError} size="sm" className="flex-1">
            <Input
              value={newLabel}
              onChange={(e) => { setNewLabel(e.target.value); if (newLabelError) setNewLabelError(""); }}
              placeholder="เช่น ห้องตรวจ 1"
            />
          </Field>
          <Button type="submit" variant="primary" size="sm" loading={pending}>เพิ่ม</Button>
        </form>

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">ตัวเลือกทางการ ({locations.length})</p>
          {loading ? (
            <p className="text-xs text-muted-foreground">กำลังโหลด...</p>
          ) : locations.length === 0 ? (
            <p className="text-xs text-muted-foreground">ยังไม่มีสถานที่ตั้งไว้</p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {locations.map((l) => (
                <div key={l.id} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span>{l.label}</span>
                  <button type="button" onClick={() => remove(l.id, l.label)} disabled={pending} title="ลบ" aria-label={`ลบสถานที่ ${l.label}`}
                    className="text-muted-foreground hover:text-destructive">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {legacy.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">
              ค่าเก่า (พิมพ์ไว้ก่อนมีลิสต์นี้ — ไม่ใช่ตัวเลือกทางการ กดรวมเข้ากับตัวเลือกด้านบนได้)
            </p>
            <div className="divide-y divide-border rounded-lg border border-warm/30 bg-warm/5">
              {legacy.map((l) => (
                <div key={l.label} className="flex items-center justify-between px-3 py-1.5 text-xs">
                  <span>{l.label} <span className="text-muted-foreground">· {l.count} ชิ้น</span></span>
                  <button type="button" onClick={() => setMergeFrom(l.label)} disabled={pending} title="รวมเข้ากับตัวเลือกทางการ"
                    className="flex items-center gap-1 text-primary hover:underline">
                    <Merge className="h-3.5 w-3.5" /> รวม
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {mergeFrom && (
          <form onSubmit={submitMerge} className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
            <p className="text-xs">รวม &quot;{mergeFrom}&quot; เข้ากับ: <span className="text-muted-foreground">(อุปกรณ์ {legacy.find((x) => x.label === mergeFrom)?.count ?? 0} ชิ้นที่ใช้ค่านี้จะถูกเปลี่ยนที่ตั้งทันที ย้อนกลับไม่ได้)</span></p>
            <Select value={mergeToId} onChange={(e) => setMergeToId(e.target.value)}>
              <option value="">— เลือกตัวเลือกทางการ —</option>
              {locations.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </Select>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setMergeFrom(null)}>ยกเลิก</Button>
              <Button type="submit" variant="primary" size="sm" loading={pending} disabled={!mergeToId}>ยืนยันรวม</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
