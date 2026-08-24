"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { createPmSchedule } from "@/lib/actions/pm";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import type { EmployeeOption, PmDeviceTypeValue, PmCategoryOption } from "./pm-dashboard";
import { PM_TYPE_MAP } from "@/lib/pm-types";

type AssetOption = AssetHit;

export function AddPmModal({
  open,
  onOpenChange,
  employees,
  pmCategories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeOption[];
  pmCategories: PmCategoryOption[];
}) {
  const router = useRouter();
  const [deviceType, setDeviceType] = useState<PmDeviceTypeValue>("computer");
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set(PM_TYPE_MAP.computer.checklist));
  const [customItems, setCustomItems] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [location, setLocation] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // ค้นหาอุปกรณ์ในระบบ (ไม่บังคับ) — เดิมมีแค่ช่องพิมพ์ชื่อ/สถานที่อิสระ ไม่มีทางผูก assetId เข้ากับ
  // PmSchedule เลย ทั้งที่ createPmSchedule รับ assetId อยู่แล้ว ใช้ pattern เดียวกับค้นหาอุปกรณ์ตอนแปลง
  // คำร้องซ่อมเป็นใบซ่อม (request-detail-panel.tsx)
  const [pickedAsset, setPickedAsset] = useState<AssetOption | null>(null);

  function pickAsset(a: AssetOption) {
    setPickedAsset(a);
    if (!deviceName.trim()) setDeviceName(a.label); // เติมให้อัตโนมัติ ยังแก้เองได้ต่อ
  }

  const templateItems = PM_TYPE_MAP[deviceType].checklist;
  const allItems = useMemo(() => [...templateItems, ...customItems], [templateItems, customItems]);
  const selectedCount = allItems.filter((i) => checkedItems.has(i)).length;

  const { confirm, dialog: confirmDialog } = useConfirm();
  const DEFAULT_CHECKED = useMemo(() => new Set(PM_TYPE_MAP.computer.checklist), []);
  const isDirty = open && (
    deviceType !== "computer" || customItems.length > 0 || deviceName !== "" || location !== "" ||
    assignedToId !== "" || dueDate !== "" || notes !== "" || pickedAsset !== null ||
    checkedItems.size !== DEFAULT_CHECKED.size || [...checkedItems].some((i) => !DEFAULT_CHECKED.has(i))
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { onOpenChange(v); if (!v) resetForm(); };

  function resetForm() {
    setDeviceType("computer");
    setCheckedItems(new Set(PM_TYPE_MAP.computer.checklist));
    setCustomItems([]);
    setCustomInput("");
    setDeviceName("");
    setLocation("");
    setAssignedToId("");
    setDueDate("");
    setNotes("");
    setPickedAsset(null);
  }

  function handleSelectDeviceType(type: PmDeviceTypeValue) {
    setDeviceType(type);
    setCheckedItems(new Set(PM_TYPE_MAP[type].checklist));
    setCustomItems([]);
  }

  function toggleItem(item: string) {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });
  }

  function addCustomItem() {
    const label = customInput.trim();
    if (!label) return;
    setCustomItems((prev) => [...prev, label]);
    setCheckedItems((prev) => new Set(prev).add(label));
    setCustomInput("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!deviceName.trim()) return toast.error("กรุณาระบุชื่ออุปกรณ์/พื้นที่");
    if (!assignedToId) return toast.error("กรุณาเลือกผู้รับผิดชอบ");
    if (!dueDate) return toast.error("กรุณาระบุวันที่กำหนด PM");
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    if (checklistLabels.length === 0) return toast.error("กรุณาเลือกอย่างน้อย 1 รายการ");

    setSubmitting(true);
    try {
      const r = await createPmSchedule({
        deviceType,
        categoryCode: PM_TYPE_MAP[deviceType].categoryCode,
        deviceName,
        location: location || null,
        assignedToId: Number(assignedToId),
        dueDate,
        notes: notes || null,
        assetId: pickedAsset?.id ?? null,
        checklistLabels,
      });

      if (r.success) {
        toast.success("สร้างแผน PM สำเร็จ");
        resetForm();
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างแผนไม่สำเร็จ");
      }
    } catch {
      // เดิมไม่มี try/catch ตรงนี้ — ถ้า server action reject ตรงๆ (เช่น เน็ตหลุดระหว่างเรียก)
      // แทนที่จะ resolve เป็น {success:false} จาก action เอง ปุ่มจะหมุนค้างตลอดไปโดยไม่มี toast แจ้งเลย
      toast.error("สร้างแผนไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(v) => { if (!submitting) guardClose(v, applyOpen); }}
    >
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>เพิ่มแผน PM</DialogTitle>
          <DialogDescription>กำหนดตารางบำรุงรักษาเชิงป้องกันสำหรับอุปกรณ์</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="contents">
        <div className="space-y-4">
          <div>
            <Label className="mb-1 block text-xs">ประเภทอุปกรณ์ (เลือก checklist)</Label>
            <Select value={deviceType} onChange={(e) => handleSelectDeviceType(e.target.value as PmDeviceTypeValue)}>
              {pmCategories.map((c) => (
                <option key={c.key} value={c.key}>{c.categoryCode ? `${c.categoryCode} · ${c.label}` : c.label}</option>
              ))}
            </Select>
          </div>

          <div>
            <Label className="mb-2 block text-xs">รายการตรวจสอบ (Checklist)</Label>
            <div className="space-y-1.5 rounded-xl border border-border p-3">
              {allItems.length === 0 && <p className="text-xs text-muted-foreground">ไม่มีรายการเทมเพลต — เพิ่มรายการเองด้านล่าง</p>}
              {allItems.map((item) => (
                <label key={item} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={checkedItems.has(item)}
                    onChange={() => toggleItem(item)}
                    className="h-4 w-4 rounded border-border accent-primary"
                  />
                  <span className="text-foreground">{item}</span>
                </label>
              ))}
              <div className="flex gap-2 pt-1">
                <Input
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder="เพิ่มรายการเอง..."
                  className="h-8 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomItem();
                    }
                  }}
                />
                <Button type="button" size="sm" variant="outline" onClick={addCustomItem}>
                  <Plus className="h-3.5 w-3.5" /> เพิ่ม
                </Button>
              </div>
            </div>
            <p className={cn("mt-1.5 text-xs", selectedCount === 0 ? "text-destructive" : "text-muted-foreground")}>
              {selectedCount === 0 ? "กรุณาเลือกอย่างน้อย 1 รายการ" : `สรุป: เลือก ${selectedCount} รายการงาน`}
            </p>
          </div>

          <div>
            <Label htmlFor="pm-asset-search" className="mb-1 block text-xs">ค้นหาอุปกรณ์ในระบบ (ถ้ามี)</Label>
            {pickedAsset ? (
              <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 px-2.5 py-1.5 text-xs">
                <span><span className="font-mono text-primary">{pickedAsset.assetId}</span> {pickedAsset.label}</span>
                <button type="button" onClick={() => setPickedAsset(null)} className="text-muted-foreground hover:text-foreground" aria-label="ยกเลิกเลือกอุปกรณ์">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <AssetPicker
                placeholder="ค้นหา Asset ID / ชื่อ / SN… (≥2 ตัว, ไม่บังคับ)"
                onPick={pickAsset}
              />
            )}
            <p className="mt-1 text-2xs text-muted-foreground">ไม่บังคับ — เผื่ออุปกรณ์ยังไม่ได้ลงทะเบียนในระบบ</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">ชื่ออุปกรณ์/พื้นที่ *</Label>
              <Input value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="เช่น คอมพิวเตอร์ห้องบัญชี" />
            </div>
            <div>
              <Label className="mb-1 block text-xs">สถานที่</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น อาคาร 111 ชั้น 2" />
            </div>
            <div>
              <Label className="mb-1 block text-xs">ผู้รับผิดชอบ *</Label>
              <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">-- เลือกผู้รับผิดชอบ --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">วันที่กำหนด PM *</Label>
              <DatePicker value={dueDate} onChange={setDueDate} />
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">หมายเหตุ</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)}>
            ยกเลิก
          </Button>
          <Button type="submit" disabled={submitting || selectedCount === 0}>
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึกแผน PM
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
