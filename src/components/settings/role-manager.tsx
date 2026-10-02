"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, Check, Pencil, Plus, Save, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { CAPABILITIES, CAPABILITY_CATEGORY_LABEL, CAPABILITY_CATEGORY_ORDER, type CapabilityCategory } from "@/lib/permissions";
import { createRole, deleteRole, setRoleCapabilities, updateRole, type RoleRow } from "@/lib/actions/permissions";

const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((v) => b.has(v));
const diffCount = (a: Set<string>, b: Set<string>) => [...a].filter((v) => !b.has(v)).length + [...b].filter((v) => !a.has(v)).length;

export function RoleManager({ roles }: { roles: RoleRow[] }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [selectedId, setSelectedId] = useState(roles[0]?.id ?? 0);
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState<Record<number, Set<string>>>(() => Object.fromEntries(roles.map((r) => [r.id, new Set(r.caps)])));
  const [edits, setEdits] = useState<Record<number, Set<string>>>(() => Object.fromEntries(roles.map((r) => [r.id, new Set(r.caps)])));
  const [dialog, setDialog] = useState<"create" | "edit" | null>(null);

  const role = roles.find((r) => r.id === selectedId) ?? roles[0];
  // บทบาทที่เพิ่งสร้าง (มาจาก props หลัง refresh) ยังไม่อยู่ใน state — ใช้สิทธิ์จาก server เป็นค่าตั้งต้น
  const savedOf = (r: RoleRow) => saved[r.id] ?? new Set(r.caps);
  const editOf = (r: RoleRow) => edits[r.id] ?? savedOf(r);
  const dirtyRoles = roles.filter((r) => !r.isSystemAdmin && !sameSet(editOf(r), savedOf(r)));
  const totalChanges = dirtyRoles.reduce((n, r) => n + diffCount(editOf(r), savedOf(r)), 0);
  const exitDialog = usePageExitGuard(dirtyRoles.length > 0);

  const needle = q.trim().toLowerCase();
  const groups = useMemo(() => {
    const list = needle ? CAPABILITIES.filter((c) => c.label.toLowerCase().includes(needle) || c.key.toLowerCase().includes(needle)) : CAPABILITIES;
    const by = new Map<CapabilityCategory, typeof CAPABILITIES>();
    for (const cat of CAPABILITY_CATEGORY_ORDER) by.set(cat, []);
    for (const c of list) by.get(c.category)!.push(c);
    return CAPABILITY_CATEGORY_ORDER.map((cat) => ({ cat, items: by.get(cat) ?? [] })).filter((g) => g.items.length > 0);
  }, [needle]);

  if (!role) return <p className="text-sm text-muted-foreground">ยังไม่มีบทบาทในระบบ</p>;
  const current = editOf(role);
  const locked = role.isSystemAdmin;

  const setCaps = (fn: (s: Set<string>) => Set<string>) => setEdits((e) => ({ ...e, [role.id]: fn(new Set(e[role.id] ?? savedOf(role))) }));
  const toggle = (key: string) => setCaps((s) => { if (s.has(key)) s.delete(key); else s.add(key); return s; });
  const setGroup = (keys: string[], on: boolean) => setCaps((s) => { for (const k of keys) { if (on) s.add(k); else s.delete(k); } return s; });

  function saveAll() {
    start(async () => {
      for (const r of dirtyRoles) {
        const res = await setRoleCapabilities(r.id, [...editOf(r)]);
        if (!res.ok) { toast.error(`${r.name}: ${res.error}`); router.refresh(); return; }
        setSaved((s) => ({ ...s, [r.id]: new Set(editOf(r)) }));
      }
      toast.success(`บันทึกสิทธิ์แล้ว (${dirtyRoles.length} บทบาท)`);
      router.refresh();
    });
  }
  const resetAll = () => setEdits(() => Object.fromEntries(roles.map((r) => [r.id, new Set(savedOf(r))])));

  async function remove() {
    const ok = await confirm({ title: `ลบบทบาท "${role.name}"?`, description: "ลบได้เฉพาะบทบาทที่ไม่มีผู้ใช้ผูกอยู่", confirmLabel: "ลบ", tone: "destructive" });
    if (!ok) return;
    const res = await deleteRole(role.id);
    if (!res.ok) { toast.error(res.error); return; }
    toast.success("ลบบทบาทแล้ว");
    setSelectedId(roles[0].id);
    router.refresh();
  }

  return (
    <div className="space-y-4 pb-4">
      <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        {/* รายการบทบาท — มือถือเป็น dropdown (RB5) */}
        <div className="space-y-2">
          <div className="md:hidden">
            <Select aria-label="เลือกบทบาท" value={role.id} onChange={(e) => setSelectedId(Number(e.target.value))}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.userCount} คน)</option>)}
            </Select>
          </div>
          <div className="hidden space-y-1.5 md:block" role="listbox" aria-label="บทบาท">
            {roles.map((r) => {
              const dirty = dirtyRoles.some((d) => d.id === r.id);
              return (
                <button key={r.id} type="button" role="option" aria-selected={r.id === role.id} onClick={() => setSelectedId(r.id)}
                  className={cn("w-full rounded-xl border px-3 py-2.5 text-left transition-colors", r.id === role.id ? "border-primary/40 bg-primary/[0.08]" : "border-border hover:bg-muted/50")}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{r.name}</span>
                    {dirty && <span className="h-2 w-2 shrink-0 rounded-full bg-warm" title="มีการแก้ไขที่ยังไม่บันทึก" />}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 text-2xs text-muted-foreground">
                    <Users className="h-3 w-3" aria-hidden="true" /> {r.userCount} คน
                    {r.isSystemAdmin && <span className="text-primary">ได้ทุกสิทธิ์</span>}
                    {r.isSystem && !r.isSystemAdmin && <span>ตั้งต้น</span>}
                  </span>
                </button>
              );
            })}
          </div>
          <Button type="button" variant="outline" size="sm" className="w-full gap-1.5" onClick={() => setDialog("create")}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> สร้างบทบาทใหม่
          </Button>
        </div>

        {/* สิทธิ์ของบทบาทที่เลือก */}
        <div className="min-w-0 space-y-3">
          <Card className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-base font-bold">{role.name}</h2>
                <p className="text-xs text-muted-foreground">{role.description || "ไม่มีคำอธิบาย"} · {role.userCount} คนใช้บทบาทนี้</p>
              </div>
              <div className="flex gap-1.5">
                <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => setDialog("edit")}><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ชื่อ</Button>
                {!role.isSystem && <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-destructive" onClick={remove}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบ</Button>}
              </div>
            </div>
            {locked && (
              <p className="flex items-center gap-1.5 rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> ผู้ดูแลระบบได้ทุกสิทธิ์เสมอ แก้ไขไม่ได้
              </p>
            )}
          </Card>

          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสิทธิ์…" className="pl-9" aria-label="ค้นหาสิทธิ์" />
          </div>

          {groups.length === 0 && <p className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">ไม่พบสิทธิ์ที่ตรงกับ &ldquo;{q}&rdquo;</p>}
          {groups.map(({ cat, items }) => {
            const keys = items.map((c) => c.key as string);
            const on = keys.filter((k) => current.has(k)).length;
            return (
              <Card key={cat} className="overflow-hidden p-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-primary/[0.06] px-4 py-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground/90">
                    {CAPABILITY_CATEGORY_LABEL[cat]} <span className="ml-1 font-normal normal-case text-muted-foreground">เลือก {on}/{keys.length}</span>
                  </h3>
                  {!locked && (
                    <div className="flex gap-1">
                      <Button type="button" size="sm" variant="ghost" className="tap-target h-7 px-2 text-xs" onClick={() => setGroup(keys, true)}>เลือกทั้งกลุ่ม</Button>
                      <Button type="button" size="sm" variant="ghost" className="tap-target h-7 px-2 text-xs" onClick={() => setGroup(keys, false)}>ล้าง</Button>
                    </div>
                  )}
                </div>
                <ul className="divide-y divide-border">
                  {items.map((c) => (
                    <li key={c.key}>
                      <label className={cn("flex min-h-11 items-start gap-3 px-4 py-2.5", locked ? "cursor-default" : "cursor-pointer hover:bg-primary/[0.04]")}>
                        {locked ? (
                          <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-primary/15 text-primary"><Check className="h-3 w-3" aria-hidden="true" /></span>
                        ) : (
                          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary" checked={current.has(c.key)} onChange={() => toggle(c.key)} />
                        )}
                        <span className="min-w-0">
                          <span className="block break-words text-sm">{c.label}</span>
                          <span className="font-mono text-2xs text-muted-foreground">{c.key}</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      </div>

      {/* ปุ่มบันทึกเดียวทุกบทบาท (RB2) — โผล่เมื่อมีการแก้ไขเท่านั้น (ไม่กินที่หน้าจอตอนยังไม่แก้อะไร) ลอยเหนือแถบเมนูล่างของมือถือ */}
      {dirtyRoles.length > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card/95 p-3 backdrop-blur-md md:bottom-4">
          <span className="flex items-center gap-1.5 text-xs font-medium text-warm">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไขที่ยังไม่บันทึก {dirtyRoles.length} บทบาท
          </span>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={resetAll} disabled={pending}>ยกเลิก</Button>
            <Button type="button" size="sm" variant="primary" className="gap-1.5" loading={pending} onClick={saveAll}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" /> บันทึก ({totalChanges})
            </Button>
          </div>
        </div>
      )}

      <RoleFormDialog mode={dialog} role={role} roles={roles} onClose={() => setDialog(null)} onCreated={(id) => { setSelectedId(id); router.refresh(); }} />
      {confirmDialog}
      {exitDialog}
    </div>
  );
}

function RoleFormDialog({ mode, role, roles, onClose, onCreated }: { mode: "create" | "edit" | null; role: RoleRow; roles: RoleRow[]; onClose: () => void; onCreated: (id: number) => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const [seeded, setSeeded] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const dirty = mode !== null && (name !== (mode === "edit" ? role.name : "") || desc !== (mode === "edit" ? role.description ?? "" : "") || copyFrom !== "");
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const key = mode ? `${mode}:${role.id}` : null;
  if (key !== seeded) {
    setSeeded(key);
    setName(mode === "edit" ? role.name : "");
    setDesc(mode === "edit" ? role.description ?? "" : "");
    setCopyFrom("");
    setErrors({});
  }

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) { const errs = { name: "กรอกชื่อบทบาท" }; setErrors(errs); focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = mode === "create"
        ? await createRole({ name, description: desc, copyFromRoleId: copyFrom ? Number(copyFrom) : null })
        : await updateRole(role.id, { name, description: desc });
      if (!r.ok) { setErrors({ name: r.error }); return; }
      toast.success(mode === "create" ? "สร้างบทบาทแล้ว" : "บันทึกแล้ว");
      onClose();
      if (mode === "create" && "id" in r) onCreated(Number(r.id)); else router.refresh();
    });
  }

  return (
    <>
    <Dialog open={mode !== null} onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "สร้างบทบาทใหม่" : "แก้ชื่อ/คำอธิบายบทบาท"}</DialogTitle>
          <DialogDescription>{mode === "create" ? "สร้างแล้วไปติ๊กสิทธิ์ที่ต้องการ แล้วกดบันทึก" : "สิทธิ์ของบทบาทแก้ที่หน้าหลัก"}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field id="f-name" label="ชื่อบทบาท" required error={errors.name}>
              <Input value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setErrors({}); }} placeholder="เช่น ผู้จัดการ IT" />
            </Field>
            <Field id="f-desc" label="คำอธิบาย" hint="ไม่บังคับ">
              <Textarea value={desc} rows={2} onChange={(e) => setDesc(e.target.value)} />
            </Field>
            {mode === "create" && (
              <Field id="f-copy" label="คัดลอกสิทธิ์จาก" hint="ไม่บังคับ — เริ่มจากสิทธิ์ของบทบาทที่มีอยู่แล้วแล้วแก้ต่อ">
                <Select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                  <option value="">เริ่มจากไม่มีสิทธิ์เลย</option>
                  {roles.filter((r) => !r.isSystemAdmin).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (x) => { if (!x) onClose(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{mode === "create" ? "สร้างบทบาท" : "บันทึก"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
