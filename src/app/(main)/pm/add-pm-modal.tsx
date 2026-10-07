"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
import { cn, formatDate } from "@/lib/utils";
import { createPmSchedule } from "@/lib/actions/pm";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { NX_DIALOG } from "@/components/design/design-actions";
import type { EmployeeOption, PmDeviceTypeValue, PmCategoryOption } from "@/components/pm/pm-options";
import { PM_TYPE_MAP } from "@/lib/pm-types";
import { TemplateChecklistBox, type PmTemplateOption } from "@/components/pm/template-checklist-box";
import "@/components/pm/nx-pm-dialogs.css";

type AssetOption = AssetHit;

/** เพิ่มแผน PM ของเครื่อง 1 เครื่องหรือพื้นที่ 1 จุด — แบบ: docs/mockups/pm-dialogs-nx-minimal-b.html */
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
  const [deviceName, setDeviceName] = useState("");
  const [location, setLocation] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  // ค้นหาอุปกรณ์ในระบบ (ไม่บังคับ) — เผื่ออุปกรณ์ยังไม่ได้ลงทะเบียน พิมพ์ชื่อ/สถานที่เองได้เสมอ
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
    setDeviceName("");
    setLocation("");
    setAssignedToId("");
    setDueDate("");
    setNotes("");
    setNoteOpen(false);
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
      // server action reject ตรงๆ (เช่น เน็ตหลุดระหว่างเรียก) — ไม่จับไว้ปุ่มจะหมุนค้างโดยไม่มี toast แจ้ง
      toast.error(e instanceof Error ? e.message : "สร้างแผนไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  const pickedWhere = pickedAsset ? [pickedAsset.place, pickedAsset.department].filter(Boolean).join(" · ") : "";

  return (
    <>
    <Dialog
      open={open}
      onOpenChange={(v) => { if (!submitting) guardClose(v, applyOpen); }}
    >
      <DialogContent className={cn(NX_DIALOG, "nxpw max-w-[600px]")}>
        <DialogHeader>
          <DialogTitle>เพิ่มแผน PM</DialogTitle>
          <DialogDescription>แผนตรวจบำรุงรักษาของเครื่อง 1 เครื่อง หรือพื้นที่ 1 จุด</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />

          <section className="nxpw-sec">
            {pickedAsset ? (
              <div className="nxpw-plate">
                <code>{pickedAsset.assetId}</code>
                <div>
                  <b>{pickedAsset.label}</b>
                  {pickedWhere && <span>{pickedWhere}</span>}
                </div>
                <button type="button" className="nxpw-rm" onClick={() => setPickedAsset(null)} aria-label={`ไม่ผูกแผนนี้กับเครื่อง ${pickedAsset.label}`}>
                  <X className="nxpw-ico" aria-hidden />
                </button>
              </div>
            ) : (
              <Field label="ค้นหาเครื่องในทะเบียน" hint="ไม่บังคับ เครื่องที่ยังไม่ลงทะเบียนให้พิมพ์ชื่อเองในช่องถัดไป">
                <AssetPicker placeholder="รหัสเครื่อง ชื่อ หรือ S/N (พิมพ์ 2 ตัวขึ้นไป)" onPick={pickAsset} />
              </Field>
            )}

            <div className="nxpw-g2">
              <Field label="ชื่ออุปกรณ์/พื้นที่" required error={errors.deviceName} id="f-deviceName">
                <Input value={deviceName} onChange={(e) => setDeviceName(e.target.value)} placeholder="เช่น คอมพิวเตอร์ห้องบัญชี" />
              </Field>
              <Field label="สถานที่">
                <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น อาคาร 111 ชั้น 2" />
              </Field>
            </div>

            <div className="nxpw-g2">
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
              <Field label="วันที่กำหนด PM" required error={errors.dueDate} id="f-dueDate">
                <DatePicker value={dueDate} onChange={setDueDate} />
              </Field>
            </div>

            {/* อยู่ติดกับรายการตรวจ เพราะเป็นตัวกำหนดว่าใช้แม่แบบชุดไหน */}
            <Field label="ประเภทอุปกรณ์">
              <Select value={deviceType} onChange={(e) => handleSelectDeviceType(e.target.value as PmDeviceTypeValue)}>
                {pmCategories.map((c) => (
                  <option key={c.key} value={c.key}>{c.categoryCode ? `${c.categoryCode} · ${c.label}` : c.label}</option>
                ))}
              </Select>
            </Field>
          </section>

          <TemplateChecklistBox
            templates={templatesForType}
            activeId={activeTemplate?.id ?? null}
            onActiveChange={(id) => { setTemplateIdState(id); setExcludedTemplateItems(new Set()); }}
            excluded={excludedTemplateItems}
            onToggle={(id) => setExcludedTemplateItems((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
            plainItems={templateItems}
            extras={customItems}
            extrasChecked={checkedItems}
            onToggleExtra={toggleItem}
            onAddExtra={(label) => { setCustomItems((p) => (p.includes(label) ? p : [...p, label])); setCheckedItems((p) => new Set(p).add(label)); }}
            error={errors.checklist}
          />

          {noteOpen || notes ? (
            <Field label="หมายเหตุ">
              <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="รายละเอียดเพิ่มเติม (ถ้ามี)" autoFocus={noteOpen && !notes} />
            </Field>
          ) : (
            <button type="button" className="nxpw-more" onClick={() => setNoteOpen(true)}>
              <Plus className="nxpw-ico" aria-hidden /> เพิ่มหมายเหตุ
            </button>
          )}

          <div className="nxpw-foot">
            <div className="nxpw-out">
              <span>ตรวจ <b className={selectedCount ? undefined : "no"}>{selectedCount} ข้อ</b></span>
              <span>กำหนด <b>{dueDate ? formatDate(dueDate) : "ยังไม่ระบุ"}</b></span>
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)}>
                ยกเลิก
              </Button>
              <Button type="submit" variant="primary" loading={submitting}>
                บันทึกแผน PM
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
