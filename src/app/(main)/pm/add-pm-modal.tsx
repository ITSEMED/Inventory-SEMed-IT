"use client";

import { useMemo, useRef, useState } from "react";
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
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { createPmSchedule } from "@/lib/actions/pm";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import type { EmployeeOption, PmDeviceTypeValue, PmCategoryOption } from "@/components/pm/pm-options";
import { PM_TYPE_MAP } from "@/lib/pm-types";
import { TemplateChecklistBox, type PmTemplateOption } from "@/components/pm/template-checklist-box";

type AssetOption = AssetHit;

export function AddPmModal({
  open,
  onOpenChange,
  employees,
  pmCategories,
  templates = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employees: EmployeeOption[];
  pmCategories: PmCategoryOption[];
  templates?: PmTemplateOption[];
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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  // ค้นหาอุปกรณ์ในระบบ (ไม่บังคับ) — เดิมมีแค่ช่องพิมพ์ชื่อ/สถานที่อิสระ ไม่มีทางผูก assetId เข้ากับ
  // PmSchedule เลย ทั้งที่ createPmSchedule รับ assetId อยู่แล้ว ใช้ pattern เดียวกับค้นหาอุปกรณ์ตอนแปลง
  // คำร้องซ่อมเป็นใบซ่อม (request-detail-panel.tsx)
  const [pickedAsset, setPickedAsset] = useState<AssetOption | null>(null);

  function pickAsset(a: AssetOption) {
    setPickedAsset(a);
    if (!deviceName.trim()) setDeviceName(a.label); // เติมให้อัตโนมัติ ยังแก้เองได้ต่อ
  }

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
    deviceType !== "computer" || customItems.length > 0 || deviceName !== "" || location !== "" ||
    templateIdState !== null || excludedTemplateItems.size > 0 ||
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
    setTemplateIdState(null);
    setExcludedTemplateItems(new Set());
    setErrors({});
  }

  function handleSelectDeviceType(type: PmDeviceTypeValue) {
    setTemplateIdState(null);
    setExcludedTemplateItems(new Set());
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
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    const extraLabels = customItems.filter((i) => checkedItems.has(i));
    const errs: Record<string, string> = {};
    if (!deviceName.trim()) errs.deviceName = "กรุณาระบุชื่ออุปกรณ์/พื้นที่";
    if (!assignedToId) errs.assignedToId = "กรุณาเลือกผู้รับผิดชอบ";
    if (!dueDate) errs.dueDate = "กรุณาระบุวันที่กำหนด PM";
    if (selectedCount === 0) errs.checklist = "กรุณาเลือกอย่างน้อย 1 รายการงาน";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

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
        ...(activeTemplate
          ? { templateId: activeTemplate.id, excludeTemplateItemIds: [...excludedTemplateItems], extraLabels }
          : { checklistLabels }),
      });

      if (r.success) {
        toast.success("สร้างแผน PM สำเร็จ");
        resetForm();
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างแผนไม่สำเร็จ");
      }
    } catch (e) {
      // เดิมไม่มี try/catch ตรงนี้ — ถ้า server action reject ตรงๆ (เช่น เน็ตหลุดระหว่างเรียก)
      // แทนที่จะ resolve เป็น {success:false} จาก action เอง ปุ่มจะหมุนค้างตลอดไปโดยไม่มี toast แจ้งเลย
      toast.error(e instanceof Error ? e.message : "สร้างแผนไม่สำเร็จ กรุณาลองใหม่");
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
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>เพิ่มแผน PM</DialogTitle>
          <DialogDescription>กำหนดตารางบำรุงรักษาเชิงป้องกันสำหรับอุปกรณ์</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="contents">
        <div className="space-y-4">
          <FormErrorSummary ref={summaryRef} errors={errors} />

          <Field label="ประเภทอุปกรณ์ (เลือก checklist)">
            <Select value={deviceType} onChange={(e) => handleSelectDeviceType(e.target.value as PmDeviceTypeValue)}>
              {pmCategories.map((c) => (
                <option key={c.key} value={c.key}>{c.categoryCode ? `${c.categoryCode} · ${c.label}` : c.label}</option>
              ))}
            </Select>
          </Field>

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
              summary={`สรุป: เลือก ${selectedCount} รายการงาน`}
            />
          ) : (
            <Field label="รายการตรวจสอบ (Checklist)" required error={errors.checklist} id="f-checklist">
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
              {!errors.checklist && (
                <p className={cn("mt-1.5 text-xs", selectedCount === 0 ? "text-destructive" : "text-muted-foreground")}>
                  {selectedCount === 0 ? "ยังไม่ได้เลือกรายการ" : `สรุป: เลือก ${selectedCount} รายการงาน`}
                </p>
              )}
            </Field>
          )}

          <Field label="ค้นหาอุปกรณ์ในระบบ (ถ้ามี)" hint="ไม่บังคับ — เผื่ออุปกรณ์ยังไม่ได้ลงทะเบียนในระบบ">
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
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="ชื่ออุปกรณ์/พื้นที่" required error={errors.deviceName} id="f-deviceName" className="sm:col-span-2">
              <Input value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="เช่น คอมพิวเตอร์ห้องบัญชี" />
            </Field>
            <Field label="สถานที่" hint="ไม่บังคับ">
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น อาคาร 111 ชั้น 2" />
            </Field>
            <Field label="ผู้รับผิดชอบ" required error={errors.assignedToId} id="f-assignedToId">
              <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                <option value="">-- เลือกผู้รับผิดชอบ --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName}
                  </option>
                ))}
              </Select>
            </Field>
            {/* sm:col-span-2 — เป็นช่องที่ 3 ของแถวครึ่งคอลัมน์ (location + assignedToId + dueDate)
                ไม่งั้นจะเหลือช่องว่างข้าง ๆ ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18) */}
            <Field label="วันที่กำหนด PM" required error={errors.dueDate} id="f-dueDate" className="sm:col-span-2">
              <DatePicker value={dueDate} onChange={setDueDate} />
            </Field>
            <Field label="หมายเหตุ" hint="ไม่บังคับ" className="sm:col-span-2">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" />
            </Field>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)}>
            ยกเลิก
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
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
