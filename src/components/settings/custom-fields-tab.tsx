"use client";

import { useState, useTransition, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, ArrowUp, ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import {
  listCustomFields,
  upsertCustomField,
  deleteCustomField,
  reorderCustomFields,
  type CustomFieldRow,
} from "@/lib/actions/custom-fields";
import {
  resolveBaseFieldConfig,
  upsertFieldDef,
  reorderFieldDefs,
  type ResolvedFieldConfig,
} from "@/lib/actions/field-defs";

type FieldType = "text" | "number" | "date" | "select";

const TYPE_LABEL: Record<FieldType, string> = {
  text: "ข้อความ",
  number: "ตัวเลข",
  date: "วันที่",
  select: "ตัวเลือก",
};

const EMPTY = { label: "", type: "text" as FieldType, options: "", required: false };

export function CustomFieldsTab({ categories }: { categories: { code: string; nameTh: string }[] }) {
  const [pending, start] = useTransition();
  const [categoryCode, setCategoryCode] = useState(categories[0]?.code ?? "");
  const [fields, setFields] = useState<CustomFieldRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<CustomFieldRow | null>(null);
  const [del, setDel] = useState<CustomFieldRow | null>(null);

  const [baseConfig, setBaseConfig] = useState<ResolvedFieldConfig | null>(null);
  const [baseLabels, setBaseLabels] = useState<Record<string, string>>({});
  const [baseLoading, setBaseLoading] = useState(false);

  const reload = useCallback((code: string) => {
    if (!code) { setFields([]); return; }
    setLoading(true);
    listCustomFields(code)
      .then(setFields)
      .finally(() => setLoading(false));
  }, []);

  const reloadBase = useCallback((code: string) => {
    if (!code) { setBaseConfig(null); setBaseLabels({}); return; }
    setBaseLoading(true);
    resolveBaseFieldConfig(code)
      .then((cfg) => {
        setBaseConfig(cfg);
        setBaseLabels(Object.fromEntries(Object.entries(cfg).map(([k, v]) => [k, v.label])));
      })
      .finally(() => setBaseLoading(false));
  }, []);

  useEffect(() => { reload(categoryCode); }, [categoryCode, reload]);
  useEffect(() => { reloadBase(categoryCode); }, [categoryCode, reloadBase]);

  const baseRows = baseConfig
    ? Object.entries(baseConfig)
        .map(([key, v]) => ({ key, ...v }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  const saveBaseLabel = (key: string) => {
    const trimmed = (baseLabels[key] ?? "").trim();
    start(async () => {
      const r = await upsertFieldDef({ categoryCode, fieldKey: key, labelOverride: trimmed || null });
      if (r.ok) { toast.success("บันทึกชื่อฟิลด์แล้ว"); reloadBase(categoryCode); }
      else { toast.error(r.error ?? "ผิดพลาด"); reloadBase(categoryCode); }
    });
  };

  const toggleBase = (key: string, field: "visible" | "required", value: boolean) => {
    const labelOverride = (baseLabels[key] ?? "").trim() || null;
    start(async () => {
      const r = await upsertFieldDef({ categoryCode, fieldKey: key, labelOverride, [field]: value });
      if (r.ok) { toast.success("บันทึกแล้ว"); reloadBase(categoryCode); }
      else { toast.error(r.error ?? "ผิดพลาด"); reloadBase(categoryCode); }
    });
  };

  const moveBase = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= baseRows.length) return;
    const orderedKeys = baseRows.map((r) => r.key);
    [orderedKeys[idx], orderedKeys[j]] = [orderedKeys[j], orderedKeys[idx]];
    start(async () => {
      const r = await reorderFieldDefs({ categoryCode, orderedKeys });
      if (r.ok) { toast.success("จัดลำดับแล้ว"); reloadBase(categoryCode); }
      else { toast.error(r.error ?? "ผิดพลาด"); reloadBase(categoryCode); }
    });
  };

  const openAdd = () => { setForm(EMPTY); setAdding(true); };
  const openEdit = (f: CustomFieldRow) => {
    setForm({ label: f.label, type: f.type, options: f.options.join("\n"), required: f.required });
    setEdit(f);
  };
  const closeForm = () => { setAdding(false); setEdit(null); };

  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= fields.length) return;
    const next = [...fields];
    [next[idx], next[j]] = [next[j], next[idx]];
    setFields(next);
    start(async () => {
      const r = await reorderCustomFields(next.map((f) => f.id));
      if (r.ok) { toast.success("จัดลำดับแล้ว"); reload(categoryCode); }
      else { toast.error(r.error ?? "ผิดพลาด"); reload(categoryCode); }
    });
  };

  const formInitial = edit
    ? { label: edit.label, type: edit.type, options: edit.options.join("\n"), required: edit.required }
    : EMPTY;
  const isDirty = (adding || !!edit) && (
    form.label !== formInitial.label ||
    form.type !== formInitial.type ||
    form.options !== formInitial.options ||
    form.required !== formInitial.required
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardCloseForm = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const options = form.options.split("\n").map((o) => o.trim()).filter(Boolean);
      const r = await upsertCustomField({
        id: edit?.id,
        categoryCode,
        label: form.label,
        type: form.type,
        options,
        required: form.required,
      });
      if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มแล้ว"); closeForm(); reload(categoryCode); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          กำหนดฟิลด์เพิ่มเติมสำหรับแต่ละหมวดอุปกรณ์ (นอกเหนือจากฟิลด์มาตรฐาน)
        </p>
        <Button size="sm" className="shrink-0 gap-1" disabled={!categoryCode} onClick={openAdd}>
          <Plus className="h-4 w-4" /> เพิ่มฟิลด์
        </Button>
      </div>

      <Select value={categoryCode} onChange={(e) => setCategoryCode(e.target.value)} className="max-w-xs">
        <option value="">— เลือกหมวดอุปกรณ์ —</option>
        {categories.map((c) => (
          <option key={c.code} value={c.code}>{c.code} — {c.nameTh}</option>
        ))}
      </Select>

      <div className="space-y-2">
        <p className="text-xs font-medium text-foreground">ช่องพื้นฐาน</p>
        <p className="text-2xs text-muted-foreground">
          ปรับชื่อ/การแสดงผล/บังคับกรอก/ลำดับของฟิลด์มาตรฐานสำหรับหมวดนี้
        </p>
        <Card className="max-h-96 overflow-auto">
          <table className="w-full min-w-[420px] text-sm">
            <tbody className="divide-y divide-border">
              {!categoryCode && (
                <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">กรุณาเลือกหมวดอุปกรณ์</td></tr>
              )}
              {categoryCode && baseLoading && (
                <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">กำลังโหลด...</td></tr>
              )}
              {categoryCode && !baseLoading && baseRows.map((row, i) => (
                <tr key={row.key} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                  <td className="px-4 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={baseLabels[row.key] ?? ""}
                        onChange={(e) => setBaseLabels((prev) => ({ ...prev, [row.key]: e.target.value }))}
                        onBlur={() => saveBaseLabel(row.key)}
                        className="h-7 max-w-[220px] text-xs"
                        disabled={pending}
                      />
                      {!row.visible && <Badge variant="secondary">ซ่อน</Badge>}
                      {row.required && <Badge variant="active">บังคับ</Badge>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    <label className="mr-2 inline-flex items-center gap-1 text-2xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={row.visible}
                        disabled={pending}
                        onChange={(e) => toggleBase(row.key, "visible", e.target.checked)}
                      />
                      แสดง
                    </label>
                    <label className="mr-2 inline-flex items-center gap-1 text-2xs text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={row.required}
                        disabled={pending}
                        onChange={(e) => toggleBase(row.key, "required", e.target.checked)}
                      />
                      บังคับ
                    </label>
                    <Button variant="ghost" size="sm" className="gap-1 text-xs" disabled={pending || i === 0} onClick={() => moveBase(i, -1)}><ArrowUp className="h-3 w-3" /></Button>
                    <Button variant="ghost" size="sm" className="gap-1 text-xs" disabled={pending || i === baseRows.length - 1} onClick={() => moveBase(i, 1)}><ArrowDown className="h-3 w-3" /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <p className="text-xs font-medium text-foreground">ฟิลด์เพิ่มเติม</p>
      <Card className="max-h-96 overflow-auto">
        <table className="w-full min-w-[420px] text-sm">
          <tbody className="divide-y divide-border">
            {!loading && categoryCode && fields.length === 0 && (
              <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">ยังไม่มีฟิลด์เพิ่มเติมสำหรับหมวดนี้</td></tr>
            )}
            {!categoryCode && (
              <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">กรุณาเลือกหมวดอุปกรณ์</td></tr>
            )}
            {fields.map((f, i) => (
              <tr key={f.id} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                <td className="px-4 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-foreground">{f.label}</span>
                    <span className="text-2xs text-muted-foreground">({TYPE_LABEL[f.type]})</span>
                    {f.required && <Badge variant="active">จำเป็น</Badge>}
                    {!f.active && <Badge variant="secondary">ปิดใช้งาน</Badge>}
                  </div>
                  {f.type === "select" && f.options.length > 0 && (
                    <p className="mt-0.5 text-2xs text-muted-foreground">ตัวเลือก: {f.options.join(", ")}</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" disabled={pending || i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3 w-3" /></Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" disabled={pending || i === fields.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3 w-3" /></Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(f)}><Pencil className="h-3 w-3" /> แก้ไข</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs text-destructive hover:text-destructive" onClick={() => setDel(f)}><Trash2 className="h-3 w-3" /> ลบ</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => { if (!pending) guardCloseForm(o, (v) => !v && closeForm()); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit ? `แก้ไขฟิลด์ “${edit.label}”` : "เพิ่มฟิลด์เพิ่มเติม"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">ชื่อฟิลด์ *</label>
                <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="เช่น เลขที่ครุภัณฑ์" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">ชนิดข้อมูล</label>
                <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as FieldType })}>
                  <option value="text">ข้อความ</option>
                  <option value="number">ตัวเลข</option>
                  <option value="date">วันที่</option>
                  <option value="select">ตัวเลือก</option>
                </Select>
              </div>
              {form.type === "select" && (
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">ตัวเลือก (บรรทัดละ 1 รายการ)</label>
                  <Textarea value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} placeholder={"ตัวเลือก 1\nตัวเลือก 2"} />
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" checked={form.required} onChange={(e) => setForm({ ...form, required: e.target.checked })} />
                จำเป็นต้องกรอก
              </label>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardCloseForm(false, (v) => !v && closeForm())} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={pending || !form.label.trim()}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>ลบฟิลด์ “{del?.label}”?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">การลบนี้ย้อนกลับไม่ได้ ข้อมูลที่กรอกไว้ในฟิลด์นี้ของอุปกรณ์เดิมจะไม่ถูกลบ แต่จะไม่แสดงผลอีก</p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending} onClick={() => start(async () => {
              const r = await deleteCustomField(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); reload(categoryCode); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
