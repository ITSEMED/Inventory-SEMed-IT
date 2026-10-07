"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn, currentFiscalYearBE, formatDate } from "@/lib/utils";
import { createPmBatch } from "@/lib/actions/pm";
import { NX_DIALOG } from "@/components/design/design-actions";
import type { EmployeeOption, PmAssetOption, PmDeviceTypeValue, DepartmentOption, PmCategoryOption } from "@/components/pm/pm-options";
import { PM_TYPE_MAP } from "@/lib/pm-types";
import { TemplateChecklistBox, type PmTemplateOption } from "@/components/pm/template-checklist-box";
import type { PmDeviceType } from "@prisma/client";
import "@/components/pm/nx-pm-dialogs.css";

const NO_DEPT = "ไม่ระบุแผนก";
const deptOf = (a: PmAssetOption) => a.department || NO_DEPT;

/** สร้างรอบ PM (หลายเครื่อง วันเดียวกัน ผู้รับผิดชอบคนเดียวกัน) — แบบ: docs/mockups/pm-dialogs-nx-minimal-b.html */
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
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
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

  // ประเภทงาน PM = ตัวกรองหมวดของรายการเครื่อง ("กำหนดเอง" เห็นทุกเครื่อง) และตัวกำหนดรายการตรวจ
  const catFilter = PM_TYPE_MAP[deviceType].categoryCode;
  const inCategory = useMemo(() => assetOptions.filter((a) => !catFilter || a.categoryCode === catFilter), [assetOptions, catFilter]);
  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return inCategory;
    return inCategory.filter((a) => [a.assetId, a.deviceName, a.location, a.department].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [inCategory, search]);
  // จัดกลุ่มตามแผนก — รอบ PM จริงมักทำทีละแผนก ติ๊กหัวกลุ่ม = ทั้งแผนก (เฉพาะเครื่องที่แสดงอยู่)
  const groups = useMemo(() => {
    const by = new Map<string, PmAssetOption[]>();
    for (const a of filteredAssets) {
      const k = deptOf(a);
      const rows = by.get(k);
      if (rows) rows.push(a);
      else by.set(k, [a]);
    }
    return [...by.entries()].map(([dept, rows]) => ({ dept, rows })).sort((x, y) => x.dept.localeCompare(y.dept, "th"));
  }, [filteredAssets]);

  function reset() {
    setTitle(""); setDepartmentId(initialDepartmentId); setFiscalYear(String(currentFiscalYearBE()));
    setDeviceType("computer");
    setCheckedItems(new Set(PM_TYPE_MAP.computer.checklist));
    setCustomItems([]);
    setTemplateIdState(null); setExcludedTemplateItems(new Set());
    setSelected(new Set()); setAssignedToId(""); setDueDate(""); setNotes(""); setNoteOpen(false);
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
  function toggleGroup(rows: PmAssetOption[]) {
    setSelected((prev) => {
      const next = new Set(prev);
      const allSelected = rows.every((a) => next.has(a.id));
      if (allSelected) rows.forEach((a) => next.delete(a.id));
      else rows.forEach((a) => next.add(a.id));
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const checklistLabels = allItems.filter((i) => checkedItems.has(i));
    const extraLabels = customItems.filter((i) => checkedItems.has(i));
    const fy = Number(fiscalYear);
    const errs: Record<string, string> = {};
    if (selected.size === 0) errs.assets = "กรุณาเลือกอย่างน้อย 1 เครื่อง";
    if (!title.trim()) errs.title = "กรุณาตั้งชื่อรอบ PM";
    if (!Number.isFinite(fy) || fy < 2500) errs.fiscalYear = "กรุณาระบุปีงบประมาณ (พ.ศ.)";
    if (!assignedToId) errs.assignedToId = "กรุณาเลือกผู้รับผิดชอบ";
    if (!dueDate) errs.dueDate = "กรุณาระบุวันที่ทำ PM";
    if (selectedCount === 0) errs.checklist = "กรุณาเลือกอย่างน้อย 1 รายการงาน";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

    const chosen = assetOptions.filter((a) => selected.has(a.id));
    setSubmitting(true);
    try {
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
      if (r.success) {
        toast.success(`สร้างรอบ PM "${title.trim()}" (${r.created ?? chosen.length} เครื่อง) สำเร็จ`);
        reset();
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(r.error ?? "สร้างรอบ PM ไม่สำเร็จ");
      }
    } catch (e) {
      // server action reject ตรงๆ (เช่น เน็ตหลุดระหว่างเรียก) — ไม่จับไว้ปุ่มจะหมุนค้างโดยไม่มี toast แจ้ง
      toast.error(e instanceof Error ? e.message : "สร้างรอบ PM ไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  }

  // แถบล่าง: จำนวนเครื่องที่เลือกแยกตามแผนก (นับจากทุกเครื่องที่เลือก ไม่ใช่เฉพาะที่แสดงอยู่)
  const byDept = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of assetOptions) if (selected.has(a.id)) m.set(deptOf(a), (m.get(deptOf(a)) ?? 0) + 1);
    return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0], "th"));
  }, [assetOptions, selected]);

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!submitting) guardClose(v, applyOpen); }}>
      <DialogContent className={cn(NX_DIALOG, "nxpw max-w-[1040px]")}>
        <DialogHeader>
          <DialogTitle>สร้างรอบ PM</DialogTitle>
          <DialogDescription>1 รอบ = เครื่องหลายเครื่อง วันเดียวกัน ผู้รับผิดชอบคนเดียวกัน · ปิดงานแต่ละเครื่องแล้วระบบบันทึกการตรวจประจำปีให้</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />

          <div className="nxpw-cq">
            <div className="nxpw-two">
              <section className="nxpw-sec" id="f-assets" tabIndex={-1}>
                <div className="nxpw-sh">
                  <h3>เครื่องในรอบ</h3>
                  <span>เลือก <b>{selected.size}</b> · แสดง {filteredAssets.length} จาก {inCategory.length} เครื่อง</span>
                </div>
                <div>
                  <div className="nxpw-tools">
                    <Select aria-label="ประเภทงาน PM" value={deviceType} onChange={(e) => selectDeviceType(e.target.value as PmDeviceTypeValue)}>
                      {pmCategories.map((c) => (
                        <option key={c.key} value={c.key}>{c.categoryCode ? `${c.categoryCode} · ${c.label}` : c.label}</option>
                      ))}
                    </Select>
                    <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหารหัส ชื่อ สถานที่ หรือแผนก" aria-label="ค้นหาเครื่อง" />
                  </div>
                  {errors.assets && <p role="alert" className="nxpw-err mt-1.5">{errors.assets}</p>}
                </div>
                <div className="nxpw-list scroll">
                  {groups.length === 0 ? (
                    <p className="nxpw-empty">{search.trim() ? "ไม่พบเครื่องที่ตรงกับคำค้น" : "ไม่มีเครื่องในหมวดนี้ ลองเปลี่ยนประเภทงาน PM"}</p>
                  ) : (
                    groups.map((g) => {
                      const on = g.rows.filter((a) => selected.has(a.id)).length;
                      return (
                        <div key={g.dept} className="contents">
                          <label className="nxpw-row nxpw-gh">
                            <input
                              type="checkbox"
                              checked={on === g.rows.length}
                              ref={(el) => { if (el) el.indeterminate = on > 0 && on < g.rows.length; }}
                              onChange={() => toggleGroup(g.rows)}
                              aria-label={`เลือกทุกเครื่องของ ${g.dept}`}
                            />
                            <span className="t"><b>{g.dept}</b></span>
                            <span className="k">{on} จาก {g.rows.length}</span>
                          </label>
                          {g.rows.map((a) => {
                            // location ของ PmAssetOption ตกเป็นชื่อแผนกเมื่อเครื่องไม่มีสถานที่ — แผนกอยู่ที่หัวกลุ่มแล้ว ไม่ซ้ำ
                            const where = a.location && a.location !== a.department ? a.location : "";
                            return (
                              <label key={a.id} className="nxpw-row">
                                <input type="checkbox" checked={selected.has(a.id)} onChange={() => toggleAsset(a.id)} />
                                <span className="t">
                                  <code>{a.assetId}</code> {a.deviceName}
                                  {where && <small className="w2">{where}</small>}
                                </span>
                                <span className="w">{where}</span>
                              </label>
                            );
                          })}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>

              <section className="nxpw-sec">
                <Field label="ชื่อรอบ PM" required error={errors.title} id="f-title">
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`เช่น PM คอมพิวเตอร์ แผนกไอที ประจำปี ${currentFiscalYearBE()}`} />
                </Field>
                <div className="nxpw-g2">
                  <Field label="แผนกเป้าหมาย">
                    <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                      <option value="">— ทุกแผนก / ไม่ระบุ —</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="ปีงบประมาณ (พ.ศ.)" required error={errors.fiscalYear} id="f-fiscalYear">
                    <Input type="number" inputMode="numeric" value={fiscalYear} onChange={(e) => setFiscalYear(e.target.value)} placeholder={String(currentFiscalYearBE())} />
                  </Field>
                </div>
                <Field label="ผู้รับผิดชอบ" required error={errors.assignedToId} id="f-assignedToId">
                  <Select value={assignedToId} onChange={(e) => setAssignedToId(e.target.value)}>
                    <option value="">-- เลือกผู้รับผิดชอบ --</option>
                    {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                  </Select>
                </Field>
                <Field label="วันที่ทำ PM" required error={errors.dueDate} id="f-dueDate">
                  <DatePicker value={dueDate} onChange={setDueDate} />
                </Field>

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
                    <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="ใช้กับทุกเครื่องในรอบ (ถ้ามี)" autoFocus={noteOpen && !notes} />
                  </Field>
                ) : (
                  <button type="button" className="nxpw-more" onClick={() => setNoteOpen(true)}>
                    <Plus className="nxpw-ico" aria-hidden /> เพิ่มหมายเหตุ
                  </button>
                )}
              </section>
            </div>
          </div>

          <div className="nxpw-foot">
            <div className="nxpw-out">
              <span>
                <b className={selected.size ? undefined : "no"}>{selected.size} เครื่อง</b> × <b className={selectedCount ? undefined : "no"}>{selectedCount} ข้อตรวจ</b>
              </span>
              {byDept.length > 0 && <span>{byDept.map(([d, n]) => `${d} ${n}`).join(" · ")}</span>}
              <span>ทำวันที่ <b>{dueDate ? formatDate(dueDate) : "ยังไม่ระบุ"}</b></span>
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={submitting}>สร้างรอบ PM</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
