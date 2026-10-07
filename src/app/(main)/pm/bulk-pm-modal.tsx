"use client";

import { useMemo, useRef, useState } from "react";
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
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn, currentFiscalYearBE } from "@/lib/utils";
import { createPmBatch } from "@/lib/actions/pm";
import type { EmployeeOption, PmAssetOption, PmDeviceTypeValue, DepartmentOption, PmCategoryOption } from "@/components/pm/pm-options";
import { PM_TYPE_MAP } from "@/lib/pm-types";
import { TemplateChecklistBox, type PmTemplateOption } from "@/components/pm/template-checklist-box";
import type { PmDeviceType } from "@prisma/client";

export function BulkPmModal({
  open,
  onOpenChange,
  employees,
  assetOptions,
  departments,
  pmCategories,
  templates = [],
  initialDepartmentId = "",
  initialSearch = "",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeOption[];
  assetOptions: PmAssetOption[];
  departments: DepartmentOption[];
  pmCategories: PmCategoryOption[];
  templates?: PmTemplateOption[];
  /** เปิดจากปุ่มของแผนกในหน้าแผน PM — เลือกแผนกและกรองรายการเครื่องให้ล่วงหน้า (ผู้เรียกใส่ key ให้ค่าตั้งต้นเริ่มใหม่) */
  initialDepartmentId?: string;
  initialSearch?: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [departmentId, setDepartmentId] = useState(initialDepartmentId);
  const [fiscalYear, setFiscalYear] = useState(String(currentFiscalYearBE()));
  const [deviceType, setDeviceType] = useState<PmDeviceTypeValue>("computer");
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set(PM_TYPE_MAP.computer.checklist));
  const [customItems, setCustomItems] = useState<string[]>([]);
  const [customInput, setCustomInput] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState(initialSearch);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  // แม่แบบ Checklist (ADR 0024): ไม่เลือกเอง = ใช้แม่แบบแรกของชนิดอุปกรณ์นี้ · ไม่มีแม่แบบเลย = รายการข้อความเดิม
  const [templateIdState, setTemplateIdState] = useState<number | null>(null);
  const [excludedTemplateItems, setExcludedTemplateItems] = useState<Set<number>>(new Set());
  const templatesForType = useMemo(() => templates.filter((t) => t.deviceType === deviceType), [templates, deviceType]);
  const activeTemplate = templatesForType.find((t) => t.id === templateIdState) ?? templatesForType[0] ?? null;
  const templateItems = PM_TYPE_MAP[deviceType].checklist;
  const allItems = useMemo(() => [...templateItems, ...customItems], [templateItems, customItems]);
  const selectedCount = activeTemplate
    ? activeTemplate.items.filter((i) => i.kind !== "section" && !excludedTemplateItems.has(i.id)).length + customItems.filter((i) => checkedItems.has(i)).length
    : allItems.filter((i) => checkedItems.has(i)).length;

  const { confirm, dialog: confirmDialog } = useConfirm();
  const DEFAULT_CHECKED = useMemo(() => new Set(PM_TYPE_MAP.computer.checklist), []);
  const isDirty = open && (
    title !== "" || departmentId !== initialDepartmentId || fiscalYear !== String(currentFiscalYearBE()) ||
    deviceType !== "computer" || customItems.length > 0 || selected.size > 0 ||
    templateIdState !== null || excludedTemplateItems.size > 0 ||
    assignedToId !== "" || dueDate !== "" || notes !== "" ||
    checkedItems.size !== DEFAULT_CHECKED.size || [...checkedItems].some((i) => !DEFAULT_CHECKED.has(i))
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { onOpenChange(v); if (!v) reset(); };

  // เลือกประเภทงาน PM แล้ว = กรองรายการเครื่องให้เหลือเฉพาะหมวดนั้นไปเลย ("กำหนดเอง" เห็นทุกเครื่อง)
  // เดิมมี dropdown "ทุกประเภท" แยกต่างหากที่ต้องเลือกซ้ำ ตอนนี้ผูกกับประเภทงาน PM โดยตรง
  const catFilter = PM_TYPE_MAP[deviceType].categoryCode;
  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assetOptions.filter((a) => {
      if (catFilter && a.categoryCode !== catFilter) return false;
      if (q && ![a.assetId, a.deviceName, a.location, a.department].filter(Boolean).join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assetOptions, search, catFilter]);

  function reset() {
    setTitle(""); setDepartmentId(initialDepartmentId); setFiscalYear(String(currentFiscalYearBE()));
    setDeviceType("computer");
    setCheckedItems(new Set(PM_TYPE_MAP.computer.checklist));
    setCustomItems([]); setCustomInput("");
    setTemplateIdState(null); setExcludedTemplateItems(new Set());
    setSelected(new Set()); setAssignedToId(""); setDueDate(""); setNotes("");
    setSearch(initialSearch); setErrors({});
  }

  function selectDeviceType(type: PmDeviceTypeValue) {
    setTemplateIdState(null);
    setExcludedTemplateItems(new Set());
    setDeviceType(type);
    setCheckedItems(new Set(PM_TYPE_MAP[type].checklist));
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    const extraLabels = customItems.filter((i) => checkedItems.has(i));
    const fy = Number(fiscalYear);
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรุณาตั้งชื่อรอบ PM";
    if (selected.size === 0) errs.assets = "กรุณาเลือกอย่างน้อย 1 เครื่อง";
    if (!assignedToId) errs.assignedToId = "กรุณาเลือกผู้รับผิดชอบ";
    if (!dueDate) errs.dueDate = "กรุณาระบุวันที่ทำ PM";
    if (!Number.isFinite(fy) || fy < 2500) errs.fiscalYear = "กรุณาระบุปีงบประมาณ (พ.ศ.)";
    if (selectedCount === 0) errs.checklist = "กรุณาเลือกอย่างน้อย 1 รายการงาน";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

    const chosen = assetOptions.filter((a) => selected.has(a.id));
    setSubmitting(true);
    const r = await createPmBatch({
      title: title.trim(),
      departmentId: departmentId ? Number(departmentId) : null,
      fiscalYear: fy,
      scheduledDate: dueDate,
      assets: chosen.map((a) => ({ assetId: a.id, deviceName: `${a.assetId} · ${a.deviceName}`, location: a.location })),
      deviceType: deviceType as PmDeviceType,
      categoryCode: catFilter,
      assignedToId: Number(assignedToId),
      notes: notes || null,
      ...(activeTemplate
        ? { templateId: activeTemplate.id, excludeTemplateItemIds: [...excludedTemplateItems], extraLabels }
        : { checklistLabels }),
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
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!submitting) guardClose(v, applyOpen); }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /> สร้างรอบ PM (โปรเจค)</DialogTitle>
          <DialogDescription>1 รอบ = วันที่/แผนก/ผู้รับผิดชอบเดียวกัน + list เครื่องที่จะ PM · จบงานแต่ละเครื่องจะบันทึกการตรวจประจำปีให้อัตโนมัติ</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="contents">
        <div className="space-y-4">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          {/* Batch header: title / department / fiscal year */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div id="f-title" className="sm:col-span-2">
              <Label className="mb-1 block text-xs">ชื่อรอบ PM *</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น PM คอมพิวเตอร์ แผนกไอที ประจำปี 2569" />
              {errors.title && <p className="mt-1 text-2xs text-destructive">{errors.title}</p>}
            </div>
            <div>
              <Label className="mb-1 block text-xs">แผนกเป้าหมาย</Label>
              <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                <option value="">— ทุกแผนก / ไม่ระบุ —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div id="f-fiscalYear">
              <Label className="mb-1 block text-xs">ปีงบประมาณ (พ.ศ.) *</Label>
              <Input type="number" inputMode="numeric" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} placeholder="2569" />
              <p className={cn("mt-1 text-2xs", errors.fiscalYear ? "text-destructive" : "text-muted-foreground")}>{errors.fiscalYear ?? "ใช้บันทึกการตรวจประจำปีให้เครื่องในรอบนี้"}</p>
            </div>
          </div>

          {/* Device type + checklist — เลือกก่อน เพราะกำหนดว่ารายการเครื่องด้านล่างจะกรองเหลือหมวดไหน */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label className="mb-1 block text-xs">ประเภทงาน PM (เลือก checklist)</Label>
              <Select value={deviceType} onChange={(e) => selectDeviceType(e.target.value as PmDeviceTypeValue)}>
                {pmCategories.map((c) => (
                  <option key={c.key} value={c.key}>{c.categoryCode ? `${c.categoryCode} · ${c.label}` : c.label}</option>
                ))}
              </Select>
              <p className="mt-1 text-2xs text-muted-foreground">ใช้ checklist เดียวกันกับทุกเครื่องที่เลือก และกรองรายการเครื่องด้านล่างให้เหลือเฉพาะหมวดนี้</p>
            </div>
            <div id="f-assignedToId">
              <Label className="mb-1 block text-xs">ผู้รับผิดชอบ *</Label>
              <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">-- เลือกผู้รับผิดชอบ --</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
              </Select>
              {errors.assignedToId && <p className="mt-1 text-2xs text-destructive">{errors.assignedToId}</p>}
            </div>
          </div>

          {/* Asset picker */}
          <div id="f-assets">
            <div className="mb-2 flex items-center justify-between">
              <Label className="text-xs">เลือกอุปกรณ์ <span className="text-primary">({selected.size} เครื่อง)</span></Label>
              <button type="button" onClick={toggleAllFiltered} className="text-xs text-primary hover:underline">
                {allFilteredSelected ? "ยกเลิกทั้งหมด" : "เลือกทั้งหมดที่กรอง"}
              </button>
            </div>
            {errors.assets && <p className="mb-1 text-2xs text-destructive">{errors.assets}</p>}
            <div className="mb-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหา asset / ชื่อ / รุ่น / สถานที่ / แผนก..." className="h-9 pl-9 text-xs" />
              </div>
            </div>
            <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
              {filteredAssets.length === 0 ? (
                <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                  {catFilter ? "ไม่พบอุปกรณ์ในหมวดนี้ — ลองเปลี่ยนประเภทงาน PM ด้านบน" : "ไม่พบอุปกรณ์"}
                </p>
              ) : (
                filteredAssets.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-center gap-2.5 border-b border-border/50 px-3 py-2 text-xs last:border-0 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]">
                    <input type="checkbox" checked={selected.has(a.id)} onChange={() => toggleAsset(a.id)} className="h-4 w-4 rounded border-border accent-primary" />
                    <span className="w-24 shrink-0 font-mono text-xs text-primary">{a.assetId}</span>
                    {/* มือถือ: สถานที่/แผนกลงบรรทัดที่สองใต้ชื่อ (เดิมซ่อนทั้งคอลัมน์ต่ำกว่า sm เหลือแค่รหัส+ชื่อ) */}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-foreground">{a.deviceName}</span>
                      <span className="block truncate text-2xs text-muted-foreground sm:hidden">{whereOf(a) || "—"}</span>
                    </span>
                    <span className="hidden w-40 shrink-0 truncate text-right text-muted-foreground sm:block">{whereOf(a) || "—"}</span>
                    <span className="hidden w-24 shrink-0 truncate text-right text-2xs text-muted-foreground md:block">{a.categoryName}</span>
                  </label>
                ))
              )}
            </div>
          </div>

          {activeTemplate ? (
            <TemplateChecklistBox
              templates={templatesForType}
              activeId={activeTemplate.id}
              onActiveChange={(id) => { setTemplateIdState(id); setExcludedTemplateItems(new Set()); }}
              excluded={excludedTemplateItems}
              onToggle={(id) => setExcludedTemplateItems((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
              extras={customItems}
              extrasChecked={checkedItems}
              onToggleExtra={toggleItem}
              onAddExtra={(label) => { setCustomItems((p) => [...p, label]); setCheckedItems((p) => new Set(p).add(label)); }}
              error={errors.checklist}
              summary={`เลือก ${selectedCount} รายการงาน · จะสร้าง ${selected.size} แผน`}
            />
          ) : (
            <div id="f-checklist">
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
              <p className={cn("mt-1.5 text-xs", errors.checklist ? "text-destructive" : "text-muted-foreground")}>
                {errors.checklist ?? `เลือก ${selectedCount} รายการงาน · จะสร้าง ${selected.size} แผน`}
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div id="f-dueDate">
              <Label className="mb-1 block text-xs">วันที่ทำ PM *</Label>
              <DatePicker value={dueDate} onChange={setDueDate} />
              {errors.dueDate && <p className="mt-1 text-2xs text-destructive">{errors.dueDate}</p>}
            </div>
            <div>
              <Label className="mb-1 block text-xs">หมายเหตุ (ใช้กับทุกเครื่อง)</Label>
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={1} placeholder="ถ้ามี" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={submitting}>
            สร้างรอบ PM ({selected.size} เครื่อง)
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

/** สถานที่ · แผนก ของแถว — location ของ PmAssetOption ตกเป็นชื่อแผนกเมื่อเครื่องไม่มีสถานที่ จึงตัดซ้ำ */
function whereOf(a: PmAssetOption): string {
  return [a.location, a.department && a.department !== a.location ? a.department : null].filter(Boolean).join(" · ");
}
