"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Monitor, Printer, Network, Camera, Server, FileEdit, Plus, Search, X } from "lucide-react";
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
import { cn } from "@/lib/utils";
import { createPmSchedule } from "@/lib/actions/pm";
import { searchAssetsAny } from "@/lib/actions/lookups";
import type { EmployeeOption, PmDeviceTypeValue } from "./pm-dashboard";

type AssetOption = { id: number; assetId: string; label: string };

const DEVICE_TYPES: { value: PmDeviceTypeValue; label: string; icon: typeof Monitor }[] = [
  { value: "computer", label: "คอมพิวเตอร์", icon: Monitor },
  { value: "printer", label: "เครื่องพิมพ์", icon: Printer },
  { value: "network", label: "อุปกรณ์เครือข่าย", icon: Network },
  { value: "cctv", label: "กล้อง CCTV", icon: Camera },
  { value: "server", label: "เซิร์ฟเวอร์", icon: Server },
  { value: "custom", label: "กำหนดเอง", icon: FileEdit },
];

const CHECKLIST_TEMPLATES: Record<PmDeviceTypeValue, string[]> = {
  computer: ["แสกนไวรัส", "ทำความสะอาดเครื่อง", "ตรวจสอบพื้นที่ Disk", "อัพเดท Windows", "อัพเดท Software", "ตรวจสอบ Hardware", "สำรองข้อมูล"],
  printer: ["ทำความสะอาดหัวพิมพ์", "ตรวจสอบระดับหมึก/โทนเนอร์", "ทำความสะอาดลูกกลิ้ง", "ตรวจสอบการทำงานเครือข่าย"],
  network: ["ตรวจสอบสัญญาณ/Signal", "รีสตาร์ทอุปกรณ์", "ตรวจสอบ Firmware", "ตรวจสอบสาย LAN"],
  cctv: ["ตรวจสอบการบันทึก", "ตรวจสอบพื้นที่จัดเก็บ", "ทำความสะอาดเลนส์กล้อง", "ตรวจสอบมุมกล้อง"],
  server: ["ตรวจสอบ Log", "ตรวจสอบพื้นที่จัดเก็บ", "สำรองข้อมูล", "ตรวจสอบอุณหภูมิ/พัดลม", "อัพเดท Security Patch"],
  custom: [],
};

export function AddPmModal({
  open,
  onOpenChange,
  employees,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [deviceType, setDeviceType] = useState<PmDeviceTypeValue>("computer");
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set(CHECKLIST_TEMPLATES.computer));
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
  const [assetQ, setAssetQ] = useState("");
  const [assetResults, setAssetResults] = useState<AssetOption[]>([]);
  const [pickedAsset, setPickedAsset] = useState<AssetOption | null>(null);
  const [searchingAsset, setSearchingAsset] = useState(false);
  const [activeAssetIndex, setActiveAssetIndex] = useState(-1);
  const assetSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // นับ request เพื่อกันผลลัพธ์เก่ามาทับผลใหม่เวลาพิมพ์เร็ว (request ก่อนหน้าตอบช้ากว่า)
  const assetSearchSeq = useRef(0);

  function doAssetSearch(text: string) {
    setAssetQ(text);
    setActiveAssetIndex(-1);
    if (assetSearchTimer.current) clearTimeout(assetSearchTimer.current);
    if (text.trim().length < 2) { setAssetResults([]); setSearchingAsset(false); return; }
    setSearchingAsset(true);
    const seq = ++assetSearchSeq.current;
    assetSearchTimer.current = setTimeout(async () => {
      try {
        const results = await searchAssetsAny(text);
        if (seq === assetSearchSeq.current) setAssetResults(results);
      } catch { /* */ }
      if (seq === assetSearchSeq.current) setSearchingAsset(false);
    }, 250);
  }
  function pickAsset(a: AssetOption) {
    setPickedAsset(a);
    setAssetQ("");
    setAssetResults([]);
    setActiveAssetIndex(-1);
    if (!deviceName.trim()) setDeviceName(a.label); // เติมให้อัตโนมัติ ยังแก้เองได้ต่อ
  }
  function handleAssetSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (assetResults.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveAssetIndex((i) => (i + 1) % assetResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveAssetIndex((i) => (i <= 0 ? assetResults.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      if (activeAssetIndex >= 0) {
        e.preventDefault();
        pickAsset(assetResults[activeAssetIndex]);
      }
    } else if (e.key === "Escape") {
      setAssetResults([]);
      setActiveAssetIndex(-1);
    }
  }

  const templateItems = CHECKLIST_TEMPLATES[deviceType];
  const allItems = useMemo(() => [...templateItems, ...customItems], [templateItems, customItems]);
  const selectedCount = allItems.filter((i) => checkedItems.has(i)).length;

  function resetForm() {
    setDeviceType("computer");
    setCheckedItems(new Set(CHECKLIST_TEMPLATES.computer));
    setCustomItems([]);
    setCustomInput("");
    setDeviceName("");
    setLocation("");
    setAssignedToId("");
    setDueDate("");
    setNotes("");
    setAssetQ("");
    setAssetResults([]);
    setPickedAsset(null);
    setActiveAssetIndex(-1);
  }

  function handleSelectDeviceType(type: PmDeviceTypeValue) {
    setDeviceType(type);
    setCheckedItems(new Set(CHECKLIST_TEMPLATES[type]));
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

  async function handleSubmit() {
    if (!deviceName.trim()) return toast.error("กรุณาระบุชื่ออุปกรณ์/พื้นที่");
    if (!assignedToId) return toast.error("กรุณาเลือกผู้รับผิดชอบ");
    if (!dueDate) return toast.error("กรุณาระบุวันที่กำหนด PM");
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    if (checklistLabels.length === 0) return toast.error("กรุณาเลือกอย่างน้อย 1 รายการ");

    setSubmitting(true);
    try {
      const r = await createPmSchedule({
        deviceType,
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
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) resetForm();
      }}
    >
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>เพิ่มแผน PM</DialogTitle>
          <DialogDescription>กำหนดตารางบำรุงรักษาเชิงป้องกันสำหรับอุปกรณ์</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="mb-2 block text-xs">ประเภทอุปกรณ์</Label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {DEVICE_TYPES.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => handleSelectDeviceType(value)}
                  className={cn(
                    "flex flex-col items-center gap-1.5 rounded-xl border p-3 text-center transition-all",
                    deviceType === value ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/30 hover:text-foreground"
                  )}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-2xs leading-tight">{label}</span>
                </button>
              ))}
            </div>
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
            <p className={cn("mt-1.5 text-xs", selectedCount === 0 ? "text-red-500" : "text-muted-foreground")}>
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
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="pm-asset-search"
                  value={assetQ}
                  onChange={(e) => doAssetSearch(e.target.value)}
                  onKeyDown={handleAssetSearchKeyDown}
                  placeholder="ค้นหา Asset ID / ชื่อ / SN… (≥2 ตัว, ไม่บังคับ)"
                  className="pl-8"
                  role="combobox"
                  aria-expanded={assetQ.trim().length >= 2}
                  aria-controls="pm-asset-search-results"
                  aria-activedescendant={activeAssetIndex >= 0 ? `pm-asset-option-${activeAssetIndex}` : undefined}
                  autoComplete="off"
                />
                {assetQ.trim().length >= 2 && (
                  <div id="pm-asset-search-results" className="absolute z-10 mt-1 max-h-36 w-full overflow-y-auto rounded-lg border border-border bg-card shadow-lg" role="listbox">
                    {searchingAsset && <p className="px-2.5 py-1.5 text-xs text-muted-foreground">ค้นหา…</p>}
                    {!searchingAsset && assetResults.length === 0 && <p className="px-2.5 py-1.5 text-xs text-muted-foreground">ไม่พบ</p>}
                    {assetResults.map((a, i) => (
                      <button
                        key={a.id}
                        id={`pm-asset-option-${i}`}
                        type="button"
                        role="option"
                        aria-selected={i === activeAssetIndex}
                        onClick={() => pickAsset(a)}
                        onMouseEnter={() => setActiveAssetIndex(i)}
                        className={cn(
                          "block w-full border-b border-border px-2.5 py-1.5 text-left text-xs last:border-0",
                          i === activeAssetIndex ? "bg-foreground/[0.06]" : "hover:bg-foreground/[0.04]"
                        )}
                      >
                        <span className="font-mono text-primary">{a.assetId}</span> <span className="text-muted-foreground">{a.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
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
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            ยกเลิก
          </Button>
          <Button disabled={submitting || selectedCount === 0} onClick={handleSubmit}>
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />} บันทึกแผน PM
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
