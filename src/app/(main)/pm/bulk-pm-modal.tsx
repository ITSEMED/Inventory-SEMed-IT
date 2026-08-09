"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, Layers } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn, currentFiscalYearBE } from "@/lib/utils";
import { createPmBatch } from "@/lib/actions/pm";
import type { EmployeeOption, PmAssetOption, PmDeviceTypeValue, DepartmentOption } from "./pm-dashboard";
import type { PmDeviceType } from "@prisma/client";

const CHECKLIST_TEMPLATES: Record<PmDeviceTypeValue, string[]> = {
  computer: ["แสกนไวรัส", "ทำความสะอาดเครื่อง", "ตรวจสอบพื้นที่ Disk", "อัพเดท Windows", "อัพเดท Software", "ตรวจสอบ Hardware", "สำรองข้อมูล"],
  printer: ["ทำความสะอาดหัวพิมพ์", "ตรวจสอบระดับหมึก/โทนเนอร์", "ทำความสะอาดลูกกลิ้ง", "ตรวจสอบการทำงานเครือข่าย"],
  network: ["ตรวจสอบสัญญาณ/Signal", "รีสตาร์ทอุปกรณ์", "ตรวจสอบ Firmware", "ตรวจสอบสาย LAN"],
  cctv: ["ตรวจสอบการบันทึก", "ตรวจสอบพื้นที่จัดเก็บ", "ทำความสะอาดเลนส์กล้อง", "ตรวจสอบมุมกล้อง"],
  server: ["ตรวจสอบ Log", "ตรวจสอบพื้นที่จัดเก็บ", "สำรองข้อมูล", "ตรวจสอบอุณหภูมิ/พัดลม", "อัพเดท Security Patch"],
  custom: [],
};

const DEVICE_TYPE_LABEL: Record<PmDeviceTypeValue, string> = {
  computer: "คอมพิวเตอร์", printer: "เครื่องพิมพ์", network: "อุปกรณ์เครือข่าย", cctv: "กล้อง CCTV", server: "เซิร์ฟเวอร์", custom: "กำหนดเอง",
};

export function BulkPmModal({
  open,
  onOpenChange,
  employees,
  assetOptions,
  departments,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeOption[];
  assetOptions: PmAssetOption[];
  departments: DepartmentOption[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [fiscalYear, setFiscalYear] = useState(String(currentFiscalYearBE()));
  const [deviceType, setDeviceType] = useState<PmDeviceTypeValue>("computer");
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set(CHECKLIST_TEMPLATES.computer));
  const [customItems, setCustomItems] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [submitting, setSubmitting] = useState(false);

  const templateItems = CHECKLIST_TEMPLATES[deviceType];
  const allItems = useMemo(() => [...templateItems, ...customItems], [templateItems, customItems]);
  const selectedCount = allItems.filter((i) => checkedItems.has(i)).length;

  const categories = useMemo(() => {
    const m = new Map<string, string>();
    assetOptions.forEach((a) => m.set(a.categoryCode, a.categoryName));
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [assetOptions]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assetOptions.filter((a) => {
      if (catFilter !== "all" && a.categoryCode !== catFilter) return false;
      if (q && ![a.assetId, a.deviceName, a.location].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assetOptions, search, catFilter]);

  function reset() {
    setTitle(""); setDepartmentId(""); setFiscalYear(String(currentFiscalYearBE()));
    setDeviceType("computer");
    setCheckedItems(new Set(CHECKLIST_TEMPLATES.computer));
    setCustomItems([]); setCustomInput("");
    setSelected(new Set()); setAssignedToId(""); setDueDate(""); setNotes("");
    setSearch(""); setCatFilter("all");
  }

  function selectDeviceType(type: PmDeviceTypeValue) {
    setDeviceType(type);
    setCheckedItems(new Set(CHECKLIST_TEMPLATES[type]));
    setCustomItems([]);
  }

  function toggleAsset(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function toggleAllFiltered() {
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = filteredAssets.every((a) => next.has(a.id));
      if (allSelected) filteredAssets.forEach((a) => next.delete(a.id));
      else filteredAssets.forEach((a) => next.add(a.id));
      return next;
    });
  }

  function toggleItem(item: string) {
    setCheckedItems((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item); else next.add(item);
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
    if (!title.trim()) return toast.error("กรุณาตั้งชื่อรอบ PM");
    if (selected.size === 0) return toast.error("กรุณาเลือกอย่างน้อย 1 เครื่อง");
    if (!assignedToId) return toast.error("กรุณาเลือกผู้รับผิดชอบ");
    if (!dueDate) return toast.error("กรุณาระบุวันที่ทำ PM");
    const fy = Number(fiscalYear);
    if (!Number.isFinite(fy) || fy < 2500) return toast.error("กรุณาระบุปีงบประมาณ (พ.ศ.)");
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    if (checklistLabels.length === 0) return toast.error("กรุณาเลือกอย่างน้อย 1 รายการงาน");

    const chosen = assetOptions.filter((a) => selected.has(a.id));
    setSubmitting(true);
    const r = await createPmBatch({
      title: title.trim(),
      departmentId: departmentId ? Number(departmentId) : null,
      fiscalYear: fy,
      scheduledDate: dueDate,
      assets: chosen.map((a) => ({ assetId: a.id, deviceName: `${a.assetId} · ${a.deviceName}`, location: a.location })),
      deviceType: deviceType as PmDeviceType,
      assignedToId: Number(assignedToId),
      notes: notes || null,
      checklistLabels,
    });
    setSubmitting(false);
    if (r.success) {
      toast.success(`สร้างรอบ PM "${title.trim()}" (${r.created ?? chosen.length} เครื่อง) สำเร็จ`);
      reset();
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(r.error ?? "สร้างรอบ PM ไม่สำเร็จ");
    }
  }

  const allFilteredSelected = filteredAssets.length > 0 && filteredAssets.every((a) => selected.has(a.id));

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /> สร้างรอบ PM (โปรเจค)</DialogTitle>
          <DialogDescription>1 รอบ = วันที่/แผนก/ผู้รับผิดชอบเดียวกัน + list เครื่องที่จะ PM · จบงานแต่ละเครื่องจะบันทึกการตรวจประจำปีให้อัตโนมัติ</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Batch header: title / department / fiscal year */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">ชื่อรอบ PM *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น PM คอมพิวเตอร์ แผนกไอที ประจำปี 2569" />
            </div>
            <div>
              <Label className="mb-1 block text-xs">แผนกเป้าหมาย</Label>
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">— ทุกแผนก / ไม่ระบุ —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">ปีงบประมาณ (พ.ศ.) *</Label>
              <Input type="number" inputMode="numeric" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} placeholder="2569" />
              <p className="mt-1 text-2xs text-muted-foreground">ใช้บันทึกการตรวจประจำปีให้เครื่องในรอบนี้</p>
            </div>
          </div>

          {/* Asset picker */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs">เลือกอุปกรณ์ <span className="text-primary">({selected.size} เครื่อง)</span></Label>
              <button type="button" onClick={toggleAllFiltered} className="text-xs text-primary hover:underline">
                {allFilteredSelected ? "ยกเลิกทั้งหมด" : "เลือกทั้งหมดที่กรอง"}
              </button>
            </div>
            <div className="mb-2 flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา asset / ชื่อ / สถานที่..." className="h-9 pl-9 text-xs" />
              </div>
              <Select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-9 w-44 text-xs">
                <option value="all">ทุกประเภท</option>
                {categories.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </Select>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
              {filteredAssets.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">ไม่พบอุปกรณ์</p>
              ) : (
                filteredAssets.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-center gap-2.5 border-b border-border/50 px-3 py-2 text-xs last:border-0 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]">
                    <input type="checkbox" checked={selected.has(a.id)} onChange={() => toggleAsset(a.id)} className="h-4 w-4 rounded border-border accent-primary" />
                    <span className="w-24 shrink-0 font-mono text-xs text-primary">{a.assetId}</span>
                    <span className="flex-1 truncate text-foreground">{a.deviceName}</span>
                    <span className="hidden w-40 shrink-0 truncate text-right text-muted-foreground sm:block">{a.location ?? "—"}</span>
                    <span className="hidden w-24 shrink-0 truncate text-right text-2xs text-muted-foreground md:block">{a.categoryName}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Device type + checklist */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label className="mb-1 block text-xs">ประเภทงาน PM (เลือก checklist)</Label>
              <Select value={deviceType} onChange={(e) => selectDeviceType(e.target.value as PmDeviceTypeValue)}>
                {(Object.keys(DEVICE_TYPE_LABEL) as PmDeviceTypeValue[]).map((t) => (
                  <option key={t} value={t}>{DEVICE_TYPE_LABEL[t]}</option>
                ))}
              </Select>
              <p className="mt-1 text-2xs text-muted-foreground">ใช้ checklist เดียวกันกับทุกเครื่องที่เลือก</p>
            </div>
            <div>
              <Label className="mb-1 block text-xs">ผู้รับผิดชอบ *</Label>
              <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">-- เลือกผู้รับผิดชอบ --</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
              </Select>
            </div>
          </div>

          <div>
            <Label className="mb-2 block text-xs">รายการตรวจสอบ (Checklist)</Label>
            <div className="space-y-1.5 rounded-xl border border-border p-3">
              {allItems.length === 0 && <p className="text-xs text-muted-foreground">ไม่มีรายการเทมเพลต — เพิ่มรายการเองด้านล่าง</p>}
              {allItems.map((item) => (
                <label key={item} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={checkedItems.has(item)} onChange={() => toggleItem(item)} className="h-4 w-4 rounded border-border accent-primary" />
                  <span className="text-foreground">{item}</span>
                </label>
              ))}
              <div className="flex gap-2 pt-1">
                <Input value={customInput} onChange={(e) => setCustomInput(e.target.value)} placeholder="เพิ่มรายการเอง..." className="h-8 text-xs"
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustomItem(); } }} />
                <Button type="button" size="sm" variant="outline" onClick={addCustomItem}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
              </div>
            </div>
            <p className={cn("mt-1.5 text-xs", selectedCount === 0 ? "text-red-500" : "text-muted-foreground")}>
              {selectedCount === 0 ? "กรุณาเลือกอย่างน้อย 1 รายการงาน" : `เลือก ${selectedCount} รายการงาน · จะสร้าง ${selected.size} แผน`}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label className="mb-1 block text-xs">วันที่ทำ PM *</Label>
              <DatePicker value={dueDate} onChange={setDueDate} />
            </div>
            <div>
              <Label className="mb-1 block text-xs">หมายเหตุ (ใช้กับทุกเครื่อง)</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={1} placeholder="ถ้ามี" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>ยกเลิก</Button>
          <Button loading={submitting} disabled={selected.size === 0 || selectedCount === 0 || !title.trim()} onClick={handleSubmit}>
            สร้างรอบ PM ({selected.size} เครื่อง)
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
