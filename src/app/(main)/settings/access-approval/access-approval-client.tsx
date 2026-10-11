"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowUp, ArrowDown, Plus, Trash2, Save, Route, ListChecks, Boxes, Users, MessageCircle, Copy, Check, Unlink, FileText, Pencil } from "lucide-react";
import { AccessFormLayoutTabs } from "@/components/settings/access-form-layout-editor";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import {
  saveApprovalTemplate, upsertSystemOption, deleteSystemOption,
  upsertSystemOptionVariant, deleteSystemOptionVariant,
  upsertProvisionTaskTemplate, deleteProvisionTaskTemplate, setDepartmentHead, type TemplateStepInput,
} from "@/lib/actions/access-approval-templates";
import { generateLineLinkCode, unlinkLine } from "@/lib/actions/line-link";
import type { AccessApprovalTemplate, AccessApprovalTemplateStep, AccessSystemOption, AccessSystemOptionVariant, AccessProvisionTaskTemplate, AccessRequestKind, AccessApproverKind, AccessStepMode } from "@prisma/client";

type SystemOptionRow = AccessSystemOption & { variants: AccessSystemOptionVariant[] };

type DepartmentRow = { id: number; name: string; headEmployeeId: number | null };

type Template = AccessApprovalTemplate & { steps: AccessApprovalTemplateStep[] };
type Capability = { key: string; label: string };
type PersonOption = { id: number; fullName: string; email?: string; jobTitle?: string | null; lineUserId?: string | null };

const KIND_TABS: { key: AccessRequestKind; label: string }[] = [
  { key: "grant", label: "ขอสิทธิ์ (FM-IT-01)" },
  { key: "modify", label: "แก้ไขสิทธิ์ (FM-IT-09)" },
  { key: "revoke", label: "ยกเลิกสิทธิ์ (FM-IT-10)" },
];

const APPROVER_KIND_TH: Record<AccessApproverKind, string> = {
  department_head: "หัวหน้าแผนกของผู้ขอ",
  capability: "ใครก็ได้ที่มีสิทธิ์นี้",
  app_user: "เจาะจงผู้ใช้งาน",
  employee: "เจาะจงพนักงาน (ไม่มีบัญชี)",
};

const TABS = [
  { key: "steps", label: "สายอนุมัติ", icon: Route },
  { key: "systems", label: "ระบบที่ขอได้", icon: Boxes },
  { key: "tasks", label: "เช็คลิสต์งาน IT", icon: ListChecks },
  { key: "heads", label: "หัวหน้าแผนก", icon: Users },
  { key: "line", label: "ผูกบัญชี LINE", icon: MessageCircle },
  { key: "forms", label: "แบบฟอร์ม PDF", icon: FileText },
] as const;

function inputCls() {
  return "w-full rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-sm";
}

function StepEditor({ kind, template, capabilities, appUsers, employees }: {
  kind: AccessRequestKind; template: Template | undefined; capabilities: Capability[]; appUsers: PersonOption[]; employees: PersonOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [steps, setSteps] = useState<TemplateStepInput[]>(
    (template?.steps ?? []).map((s) => ({
      stepNo: s.stepNo, label: s.label, approverKind: s.approverKind, capability: s.capability,
      appUserId: s.appUserId, employeeId: s.employeeId, printedName: s.printedName, printedTitle: s.printedTitle,
      mode: s.mode, allowMagicLink: s.allowMagicLink, isActive: s.isActive,
    })),
  );

  function update(i: number, patch: Partial<TemplateStepInput>) {
    setSteps((prev) => prev.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  }
  function addStep() {
    setSteps((prev) => [...prev, {
      stepNo: prev.length + 1, label: "", approverKind: "capability", capability: null, appUserId: null, employeeId: null,
      printedName: null, printedTitle: null, mode: "approve_reject", allowMagicLink: false, isActive: true,
    }]);
  }
  function removeStep(i: number) {
    setSteps((prev) => prev.filter((_, idx) => idx !== i).map((s, idx) => ({ ...s, stepNo: idx + 1 })));
  }
  function moveStep(i: number, dir: -1 | 1) {
    setSteps((prev) => {
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next.map((s, idx) => ({ ...s, stepNo: idx + 1 }));
    });
  }
  function save() {
    start(async () => {
      const r = await saveApprovalTemplate(kind, steps);
      if (r.ok) { toast.success("บันทึกสายอนุมัติแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-3">
      {steps.map((s, i) => (
        <Card key={i} className="space-y-2.5 p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
            <input value={s.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="ชื่อขั้น เช่น ผู้บังคับบัญชา" className={inputCls()} />
            {/* ปุ่มไอคอนล้วน 3 ตัวนี้เดิมกดโดนแค่ ~17px บนมือถือ (เท่าขนาดไอคอน) — ขยายพื้นที่แตะเป็น 44px
                เฉพาะจอเล็กตาม DESIGN.md §6 ส่วน sm: ขึ้นไปคืนค่าเดิม (auto) เดสก์ท็อปหน้าตาไม่เปลี่ยน */}
            <button type="button" onClick={() => moveStep(i, -1)} disabled={i === 0} aria-label="เลื่อนขึ้น" className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30 sm:h-auto sm:w-auto"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" onClick={() => moveStep(i, 1)} disabled={i === steps.length - 1} aria-label="เลื่อนลง" className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-30 sm:h-auto sm:w-auto"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" onClick={() => removeStep(i)} aria-label="ลบขั้นนี้" className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center text-muted-foreground hover:text-destructive sm:h-auto sm:w-auto"><Trash2 className="h-4 w-4" /></button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Select aria-label="ประเภทผู้อนุมัติ" value={s.approverKind} onChange={(e) => update(i, { approverKind: e.target.value as AccessApproverKind, capability: null, appUserId: null, employeeId: null })} className={inputCls()}>
              {(Object.keys(APPROVER_KIND_TH) as AccessApproverKind[]).map((k) => <option key={k} value={k}>{APPROVER_KIND_TH[k]}</option>)}
            </Select>

            {s.approverKind === "capability" && (
              <Select aria-label="สิทธิ์" value={s.capability ?? ""} onChange={(e) => update(i, { capability: e.target.value })} className={inputCls()}>
                <option value="">— เลือกสิทธิ์ —</option>
                {capabilities.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </Select>
            )}
            {s.approverKind === "app_user" && (
              <Select aria-label="ผู้ใช้งาน" value={s.appUserId ?? ""} onChange={(e) => update(i, { appUserId: e.target.value ? Number(e.target.value) : null })} className={inputCls()}>
                <option value="">— เลือกผู้ใช้งาน —</option>
                {appUsers.map((u) => <option key={u.id} value={u.id}>{u.fullName || u.email}</option>)}
              </Select>
            )}
            {s.approverKind === "employee" && (
              <Select aria-label="พนักงาน" value={s.employeeId ?? ""} onChange={(e) => update(i, { employeeId: e.target.value ? Number(e.target.value) : null })} className={inputCls()}>
                <option value="">— เลือกพนักงาน —</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
              </Select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input value={s.printedName ?? ""} onChange={(e) => update(i, { printedName: e.target.value })} placeholder="ชื่อที่พิมพ์บนฟอร์ม (ไม่บังคับ)" className={inputCls()} />
            <input value={s.printedTitle ?? ""} onChange={(e) => update(i, { printedTitle: e.target.value })} placeholder="ตำแหน่งที่พิมพ์บนฟอร์ม (ไม่บังคับ)" className={inputCls()} />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-1.5">
              <input type="radio" name={`mode-${kind}-${i}`} checked={s.mode === "approve_reject"} onChange={() => update(i, { mode: "approve_reject" as AccessStepMode })} /> อนุมัติ/ไม่อนุมัติ
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name={`mode-${kind}-${i}`} checked={s.mode === "sign_only"} onChange={() => update(i, { mode: "sign_only" as AccessStepMode })} /> ลงนามรับทราบเท่านั้น
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.allowMagicLink} onChange={(e) => update(i, { allowMagicLink: e.target.checked })} /> ออกลิงก์อนุมัติได้
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={s.isActive} onChange={(e) => update(i, { isActive: e.target.checked })} /> เปิดใช้งาน
            </label>
          </div>
        </Card>
      ))}
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={addStep}><Plus className="h-3.5 w-3.5" /> เพิ่มขั้น</Button>
        <Button size="sm" onClick={save} disabled={pending}><Save className="h-3.5 w-3.5" /> {pending ? "กำลังบันทึก…" : "บันทึกสายอนุมัติ"}</Button>
      </div>
    </div>
  );
}

/** ตัวเลือกย่อยของระบบหนึ่ง (เช่น M365 → Basic/Standard) — แอดมินเพิ่ม/ลบ/แก้เองได้ทุกระบบ ไม่ผูกเฉพาะ M365 */
function VariantsEditor({ systemOptionId, variants }: { systemOptionId: number; variants: AccessSystemOptionVariant[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [draft, setDraft] = useState({ code: "", label: "" });
  const { prompt, dialog: promptDialog } = usePrompt();

  function add() {
    // ปุ่มเปิดเสมอ กดแล้วต้องบอกว่าขาดอะไร (เดิมเงียบ ดูเหมือนปุ่มเสีย)
    if (!draft.code.trim() || !draft.label.trim()) { toast.error("กรอกรหัสและชื่อที่แสดงของตัวเลือกย่อยก่อน"); return; }
    start(async () => {
      const r = await upsertSystemOptionVariant({ systemOptionId, code: draft.code, label: draft.label, sortOrder: variants.length + 1 });
      if (r.ok) { setDraft({ code: "", label: "" }); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function toggleActive(v: AccessSystemOptionVariant) {
    start(async () => {
      const r = await upsertSystemOptionVariant({ id: v.id, systemOptionId, code: v.code, label: v.label, sortOrder: v.sortOrder, isActive: !v.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  async function rename(v: AccessSystemOptionVariant) {
    const label = await prompt({ title: "แก้ชื่อตัวเลือกย่อย", label: "ชื่อที่แสดง", defaultValue: v.label });
    if (label == null || label === v.label) return;
    start(async () => {
      const r = await upsertSystemOptionVariant({ id: v.id, systemOptionId, code: v.code, label, sortOrder: v.sortOrder, isActive: v.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  async function remove(v: AccessSystemOptionVariant) {
    const ok = await confirm({ title: "ลบตัวเลือกย่อยนี้?", description: v.label, tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await deleteSystemOptionVariant(v.id);
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="ml-1 flex w-full flex-wrap items-center gap-2 border-t border-border/60 pt-2.5 text-xs">
      <span className="text-muted-foreground">ตัวเลือกย่อย:</span>
      {variants.map((v) => (
        <span key={v.id} className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 ${v.isActive ? "border-border bg-muted/30 text-foreground" : "border-border/50 text-muted-foreground line-through"}`}>
          {v.label}
          <button type="button" onClick={() => toggleActive(v)} disabled={pending} className="text-muted-foreground hover:text-foreground" aria-label={`${v.isActive ? "ปิด" : "เปิด"}ใช้งาน ${v.label}`}>
            {v.isActive ? "ปิด" : "เปิด"}
          </button>
          <button type="button" onClick={() => rename(v)} disabled={pending} aria-label={`แก้ชื่อ ${v.label}`} title="แก้ชื่อ" className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => remove(v)} disabled={pending} aria-label={`ลบ ${v.label}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-3 w-3" /></button>
        </span>
      ))}
      <input value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="รหัส เช่น basic" className={`${inputCls()} w-24 py-1`} />
      <input value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} placeholder="ชื่อที่แสดง" className={`${inputCls()} w-28 py-1`} />
      <Button size="sm" variant="outline" onClick={add} disabled={pending}><Plus className="h-3 w-3" /> เพิ่มตัวเลือกย่อย</Button>
      {dialog}
      {promptDialog}
    </div>
  );
}

function SystemOptionsEditor({ options }: { options: SystemOptionRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [draft, setDraft] = useState({ code: "", nameTh: "" });
  const { prompt, dialog: promptDialog } = usePrompt();

  function add() {
    if (!draft.code.trim() || !draft.nameTh.trim()) { toast.error("กรอกรหัสและชื่อระบบก่อน"); return; }
    start(async () => {
      const r = await upsertSystemOption({ code: draft.code, nameTh: draft.nameTh, sortOrder: options.length + 1 });
      if (r.ok) { setDraft({ code: "", nameTh: "" }); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function toggleField(o: AccessSystemOption, field: "forGrant" | "forModify" | "forRevoke" | "isActive") {
    start(async () => {
      const r = await upsertSystemOption({
        id: o.id, code: o.code, nameTh: o.nameTh, isOther: o.isOther,
        forGrant: o.forGrant, forModify: o.forModify, forRevoke: o.forRevoke, isActive: o.isActive,
        [field]: !o[field],
      });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  // เดิมแก้ชื่อไม่ได้ ต้องลบแล้วสร้างใหม่ — ซึ่งลบไม่ได้ถ้ามีคำขออ้างถึงระบบนั้นแล้ว
  async function rename(o: AccessSystemOption) {
    const nameTh = await prompt({ title: "แก้ชื่อระบบ", label: "ชื่อระบบ", defaultValue: o.nameTh, description: `รหัส ${o.code} แก้ไม่ได้ — คำขอเก่าอ้างถึงรหัสนี้` });
    if (nameTh == null || nameTh === o.nameTh) return;
    start(async () => {
      const r = await upsertSystemOption({ id: o.id, code: o.code, nameTh, isOther: o.isOther, forGrant: o.forGrant, forModify: o.forModify, forRevoke: o.forRevoke, isActive: o.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  async function remove(o: AccessSystemOption) {
    const ok = await confirm({ title: "ลบระบบนี้?", description: o.nameTh, tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await deleteSystemOption(o.id);
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-3">
      {options.map((o) => (
        <Card key={o.id} className="flex flex-wrap items-center gap-3 p-3.5 text-sm">
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">{o.nameTh}</span>
          <span className="font-mono text-xs text-muted-foreground">{o.code}</span>
          <label className="flex items-center gap-1"><input type="checkbox" checked={o.forGrant} onChange={() => toggleField(o, "forGrant")} disabled={pending} /> ขอสิทธิ์</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={o.forModify} onChange={() => toggleField(o, "forModify")} disabled={pending} /> แก้ไขสิทธิ์</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={o.forRevoke} onChange={() => toggleField(o, "forRevoke")} disabled={pending} /> ยกเลิกสิทธิ์</label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={o.isActive} onChange={() => toggleField(o, "isActive")} disabled={pending} /> เปิดใช้งาน</label>
          <button type="button" onClick={() => rename(o)} disabled={pending} aria-label={`แก้ชื่อ ${o.nameTh}`} title="แก้ชื่อ" className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => remove(o)} aria-label={`ลบ ${o.nameTh}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
          <VariantsEditor systemOptionId={o.id} variants={o.variants} />
        </Card>
      ))}
      <Card className="flex flex-wrap items-center gap-2 p-3.5">
        <input value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="รหัส เช่น his" className={`${inputCls()} max-w-[140px]`} />
        <input value={draft.nameTh} onChange={(e) => setDraft((d) => ({ ...d, nameTh: e.target.value }))} placeholder="ชื่อระบบ" className={inputCls()} />
        <Button size="sm" onClick={add} disabled={pending}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
      </Card>
      {dialog}
      {promptDialog}
    </div>
  );
}

function TaskTemplatesEditor({ tasks }: { tasks: AccessProvisionTaskTemplate[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [draft, setDraft] = useState<{ code: string; label: string; kind: AccessRequestKind }>({ code: "", label: "", kind: "grant" });
  const { prompt, dialog: promptDialog } = usePrompt();

  function add() {
    if (!draft.code.trim() || !draft.label.trim()) { toast.error("กรอกรหัสและชื่องานก่อน"); return; }
    start(async () => {
      const r = await upsertProvisionTaskTemplate({ code: draft.code, label: draft.label, kind: draft.kind, sortOrder: tasks.length + 1 });
      if (r.ok) { setDraft({ code: "", label: "", kind: "grant" }); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  function toggleActive(t: AccessProvisionTaskTemplate) {
    start(async () => {
      const r = await upsertProvisionTaskTemplate({ id: t.id, code: t.code, label: t.label, kind: t.kind, writesBackTo: t.writesBackTo, isActive: !t.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  async function rename(t: AccessProvisionTaskTemplate) {
    const label = await prompt({ title: "แก้ชื่องานในเช็คลิสต์", label: "ชื่องาน", defaultValue: t.label });
    if (label == null || label === t.label) return;
    start(async () => {
      const r = await upsertProvisionTaskTemplate({ id: t.id, code: t.code, label, kind: t.kind, writesBackTo: t.writesBackTo, isActive: t.isActive });
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }
  async function remove(t: AccessProvisionTaskTemplate) {
    const ok = await confirm({ title: "ลบเช็คลิสต์นี้?", description: t.label, tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await deleteProvisionTaskTemplate(t.id);
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      {KIND_TABS.map((kt) => (
        <div key={kt.key} className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">{kt.label}</p>
          {tasks.filter((t) => t.kind === kt.key).map((t) => (
            <Card key={t.id} className="flex flex-wrap items-center gap-3 p-3.5 text-sm">
              <span className="min-w-0 flex-1 truncate text-foreground">{t.label}</span>
              {t.writesBackTo && <span className="rounded-full bg-warm/10 px-2 py-0.5 text-2xs text-warm">เขียนกลับ: {t.writesBackTo}</span>}
              <label className="flex items-center gap-1"><input type="checkbox" checked={t.isActive} onChange={() => toggleActive(t)} disabled={pending} /> เปิดใช้งาน</label>
              <button type="button" onClick={() => rename(t)} disabled={pending} aria-label={`แก้ชื่อ ${t.label}`} title="แก้ชื่อ" className="text-muted-foreground hover:text-foreground"><Pencil className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => remove(t)} aria-label={`ลบ ${t.label}`} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
            </Card>
          ))}
        </div>
      ))}
      <Card className="flex flex-wrap items-center gap-2 p-3.5">
        <Select aria-label="ประเภท" value={draft.kind} onChange={(e) => setDraft((d) => ({ ...d, kind: e.target.value as AccessRequestKind }))} className={`${inputCls()} max-w-[180px]`}>
          {KIND_TABS.map((kt) => <option key={kt.key} value={kt.key}>{kt.label}</option>)}
        </Select>
        <input value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value }))} placeholder="รหัส" className={`${inputCls()} max-w-[140px]`} />
        <input value={draft.label} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))} placeholder="ชื่องาน" className={inputCls()} />
        <Button size="sm" onClick={add} disabled={pending}><Plus className="h-3.5 w-3.5" /> เพิ่ม</Button>
      </Card>
      {dialog}
      {promptDialog}
    </div>
  );
}

function DeptHeadEditor({ departments, employees }: { departments: DepartmentRow[]; employees: PersonOption[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  function update(deptId: number, employeeId: number | null) {
    start(async () => {
      const r = await setDepartmentHead(deptId, employeeId);
      if (r.ok) router.refresh(); else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">หัวหน้าแผนกใช้เป็นขั้น "ผู้บังคับบัญชา" ของคำขอสิทธิ์อัตโนมัติ — แผนกที่ยังไม่ตั้งจะค้างในขั้นนี้จนกว่าจะออกลิงก์อนุมัติเฉพาะกิจแทน</p>
      {departments.map((d) => (
        <Card key={d.id} className="flex flex-wrap items-center gap-3 p-3.5 text-sm">
          <span className="min-w-0 flex-1 truncate font-medium text-foreground">{d.name}</span>
          <Select
            aria-label={`หัวหน้าแผนก ${d.name}`} value={d.headEmployeeId ?? ""} disabled={pending}
            onChange={(e) => update(d.id, e.target.value ? Number(e.target.value) : null)}
            className={`${inputCls()} max-w-[240px]`}
          >
            <option value="">— ยังไม่ตั้งหัวหน้าแผนก —</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
          </Select>
        </Card>
      ))}
    </div>
  );
}

type LinkTarget = { kind: "employee"; id: number } | { kind: "appUser"; id: number };

function PersonLineRow({ person, target }: { person: PersonOption; target: LinkTarget }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { confirm, dialog } = useConfirm();

  function generate() {
    start(async () => {
      const r = await generateLineLinkCode(target.kind === "employee" ? { employeeId: target.id } : { appUserId: target.id });
      if (r.ok && r.code) setIssued({ code: r.code, expiresAt: r.expiresAt! });
      else toast.error(r.error ?? "สร้างรหัสไม่สำเร็จ");
    });
  }
  async function copyCode() {
    if (!issued) return;
    try { await navigator.clipboard.writeText(issued.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
  }
  async function unlink() {
    const ok = await confirm({ title: "เลิกผูกบัญชี LINE?", description: `${person.fullName} จะไม่ได้รับการ์ดอนุมัติผ่าน LINE อีกจนกว่าจะผูกใหม่`, tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await unlinkLine(target.kind === "employee" ? { employeeId: target.id } : { appUserId: target.id });
      if (r.ok) { toast.success("เลิกผูกบัญชีแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <Card className="space-y-2 p-3.5 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{person.fullName}</span>
        {person.lineUserId ? (
          <>
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-2xs font-medium text-primary">ผูกบัญชีแล้ว</span>
            <Button variant="outline" size="sm" onClick={unlink} disabled={pending}><Unlink className="h-3.5 w-3.5" /> เลิกผูก</Button>
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={generate} disabled={pending}><MessageCircle className="h-3.5 w-3.5" /> สร้างรหัสผูกบัญชี</Button>
        )}
      </div>
      {issued && (
        <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-2 text-xs">
          <span>ส่งรหัสนี้ให้ {person.fullName} พิมพ์คุยกับบอท LINE (หมดอายุใน 10 นาที):</span>
          <span className="font-mono text-base font-bold tracking-widest text-primary">{issued.code}</span>
          <Button variant="outline" size="sm" onClick={copyCode}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "คัดลอกแล้ว" : "คัดลอก"}</Button>
        </div>
      )}
      {dialog}
    </Card>
  );
}

function LineApproversEditor({ departments, employees, appUsers, templates }: {
  departments: DepartmentRow[]; employees: PersonOption[]; appUsers: PersonOption[]; templates: Template[];
}) {
  const headEmployees = departments
    .map((d) => (d.headEmployeeId ? employees.find((e) => e.id === d.headEmployeeId) : undefined))
    .filter((e): e is PersonOption => !!e);
  const uniqueHeads = Array.from(new Map(headEmployees.map((e) => [e.id, e])).values());

  const appUserIds = new Set(
    templates.flatMap((t) => t.steps).filter((s) => s.approverKind === "app_user" && s.appUserId != null).map((s) => s.appUserId!),
  );
  const linkedAppUsers = appUsers.filter((u) => appUserIds.has(u.id));

  return (
    <div className="space-y-5">
      <p className="text-xs text-muted-foreground">
        ผูกบัญชี LINE ให้หัวหน้าแผนก/ผู้อนุมัติที่เจาะจงตัวบุคคล (เช่นกรรมการผู้จัดการ) — คนเหล่านี้จะได้รับการ์ดอนุมัติ/ไม่อนุมัติส่งเข้า LINE อัตโนมัติทันทีที่ถึงคิว
        แทนการรอ IT ออกลิงก์เอง (ปุ่ม "ออกลิงก์อนุมัติ" ยังใช้ได้เสมอเป็นทางสำรอง) — สร้างรหัสแล้วส่งให้เจ้าตัวพิมพ์คุยกับบอท LINE ครั้งเดียว
      </p>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">หัวหน้าแผนก</p>
        {uniqueHeads.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีการตั้งหัวหน้าแผนกคนไหนเลย — ตั้งที่แท็บ "หัวหน้าแผนก" ก่อน</p>}
        {uniqueHeads.map((e) => <PersonLineRow key={e.id} person={e} target={{ kind: "employee", id: e.id }} />)}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-muted-foreground">ผู้อนุมัติเจาะจงตัวบุคคล (เช่น กรรมการผู้จัดการ)</p>
        {linkedAppUsers.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีขั้นแบบ "เจาะจงผู้ใช้งาน" ในสายอนุมัติเลย</p>}
        {linkedAppUsers.map((u) => <PersonLineRow key={u.id} person={u} target={{ kind: "appUser", id: u.id }} />)}
      </div>
    </div>
  );
}

export function AccessApprovalClient({ templates, systemOptions, taskTemplates, appUsers, employees, departments, capabilities }: {
  templates: Template[]; systemOptions: SystemOptionRow[]; taskTemplates: AccessProvisionTaskTemplate[];
  appUsers: PersonOption[]; employees: PersonOption[]; departments: DepartmentRow[]; capabilities: Capability[];
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("steps");
  const [kind, setKind] = useState<AccessRequestKind>("grant");

  return (
    <div className="space-y-5">
      {/* 6 แท็บรวมกันกว้างเกินจอ 412px — "ผูกบัญชี LINE"/"แบบฟอร์ม PDF" ล้นขอบขวา 57/150px แล้วโดน
          overflow-x-hidden ของ (main)/layout.tsx ตัดทิ้ง กดเข้า 2 แท็บท้ายไม่ได้เลยบนมือถือ
          (ผู้ใช้แจ้ง 2569-08-30) — ทำเป็นแถบเลื่อนแนวนอนแบบเดียวกับ PageSubnav แทนการตกบรรทัด
          (tabIndex+scroll-fade-x: เลื่อนได้ต้องกดคีย์บอร์ดได้ตาม axe scrollable-region-focusable
          และต้องมีคำใบ้ว่ายังมีแท็บต่อ) จอกว้างพอยังเรียงแถวเดียวเหมือนเดิมทุกพิกเซล */}
      <div
        className="flex max-w-full items-center gap-2 overflow-x-auto border-b border-border pb-2 scroll-fade-x"
        tabIndex={0}
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key} type="button" onClick={() => setTab(t.key)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${tab === t.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              <Icon className="h-4 w-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* แท็บสายอนุมัติและตัวแก้ไขของทั้ง 3 ฟอร์มอยู่ใน DOM ตลอด ซ่อนด้วย hidden — ตัวแก้ไขเก็บขั้นตอนไว้ใน state ของตัวเอง
          เดิมใช้ตัวเดียวสลับ prop kind: state ไม่ถูกตั้งใหม่ จึงยังโชว์ขั้นตอนของฟอร์มแรก แล้วกดบันทึกเขียนทับสายอนุมัติ
          ของฟอร์มที่เลือกอยู่ · แยกตัวละฟอร์มแล้ว ร่างที่ยังไม่บันทึกก็ไม่หายตอนสลับฟอร์มหรือสลับแท็บด้วย */}
      {(
        <div className="space-y-3" hidden={tab !== "steps"}>
          <div className="flex gap-2">
            {KIND_TABS.map((kt) => (
              <button
                key={kt.key} type="button" onClick={() => setKind(kt.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${kind === kt.key ? "border-primary/40 bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}
              >
                {kt.label}
              </button>
            ))}
          </div>
          {KIND_TABS.map((kt) => (
            <div key={kt.key} hidden={kind !== kt.key}>
              <StepEditor kind={kt.key} template={templates.find((t) => t.kind === kt.key)} capabilities={capabilities} appUsers={appUsers} employees={employees} />
            </div>
          ))}
        </div>
      )}
      {tab === "systems" && <SystemOptionsEditor options={systemOptions} />}
      {tab === "tasks" && <TaskTemplatesEditor tasks={taskTemplates} />}
      {tab === "heads" && <DeptHeadEditor departments={departments} employees={employees} />}
      {tab === "line" && <LineApproversEditor departments={departments} employees={employees} appUsers={appUsers} templates={templates} />}
      {tab === "forms" && <AccessFormLayoutTabs />}
    </div>
  );
}
