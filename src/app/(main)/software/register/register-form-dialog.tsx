"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, ImagePlus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createSoftwareRegisterEntry, updateSoftwareRegisterEntry, cancelSoftwareRegisterEntry, reactivateSoftwareRegisterEntry, uploadSoftwareRegisterLogo, removeSoftwareRegisterLogo, type SoftwareRegisterInput } from "@/lib/actions/software-register";
import { formatDate, todayISOInThailand } from "@/lib/utils";
import { LICENSE_TYPE_PRESETS } from "@/lib/utils/software-license-types";
import type { RegisterRow, RegisterLicenseOption } from "./register-types";

const EMPTY: SoftwareRegisterInput & { installedDate: string; expiryDate: string } = {
  type: "external", category: "APP", name: "", description: "", licenseType: "",
  installedDate: "", installedDateApprox: false, expiryDate: "", isPerpetual: false,
  priceNote: "", onPc: false, onCloud: false, onServer: false, softwareLicenseId: null,
  notes: "", renewalRequested: false, departmentIds: [],
};

export function RegisterFormDialog({
  init, departments, licenses, licenseTypes = [], trigger, triggerContent, open: openProp, onOpenChange,
}: {
  init?: RegisterRow;
  departments: { id: number; name: string }[];
  licenses: RegisterLicenseOption[];
  licenseTypes?: string[];
  trigger: "add" | "edit";
  triggerContent?: React.ReactNode;
  /** ส่ง open/onOpenChange = ให้หน้าที่เรียกเปิดปิดเอง (ไม่วาดปุ่มของตัวเอง) · ไม่ส่ง = วาดปุ่มเหมือนเดิม */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const editing = !!init?.id;
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (v: boolean) => { if (controlled) onOpenChange?.(v); else setOpenState(v); };
  const [pending, start] = useTransition();
  const [f, setF] = useState(() => init ? {
    type: init.type, category: init.category, name: init.name, description: init.description ?? "",
    licenseType: init.licenseType ?? "", installedDate: init.installedDate?.slice(0, 10) ?? "",
    installedDateApprox: init.installedDateApprox, expiryDate: init.expiryDate?.slice(0, 10) ?? "",
    isPerpetual: init.isPerpetual, priceNote: init.priceNote ?? "", onPc: init.onPc, onCloud: init.onCloud,
    onServer: init.onServer, softwareLicenseId: init.softwareLicenseId, notes: init.notes ?? "",
    renewalRequested: init.renewalRequested, departmentIds: init.departmentIds,
  } : EMPTY);
  const [initialF] = useState(f);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelDate, setCancelDate] = useState(todayISOInThailand());
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (JSON.stringify(f) !== JSON.stringify(initialF) || logoFile !== null);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function acceptLogo(file: File | null | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { setLogoError("รองรับเฉพาะ PNG / JPG / WEBP / GIF / SVG"); return; }
    if (file.size > 2 * 1024 * 1024) { setLogoError("ไฟล์ต้องไม่เกิน 2MB"); return; }
    setLogoError(null);
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }
  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) { acceptLogo(e.target.files?.[0]); }
  function onDropLogo(e: React.DragEvent) { e.preventDefault(); setDragOver(false); acceptLogo(e.dataTransfer.files?.[0]); }
  function onPasteLogo(e: React.ClipboardEvent) {
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (img) { e.preventDefault(); acceptLogo(img); }
  }
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));

  function toggleDept(id: number) {
    setF((s) => ({
      ...s,
      departmentIds: s.departmentIds.includes(id) ? s.departmentIds.filter((x) => x !== id) : [...s.departmentIds, id],
    }));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) { setErrors({ name: "กรุณาระบุชื่อโปรแกรม" }); document.getElementById("reg-name")?.focus(); return; }
    setErrors({});
    start(async () => {
      const res = editing
        ? await updateSoftwareRegisterEntry(init!.id, f)
        : await createSoftwareRegisterEntry(f);
      if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); return; }
      const id = editing ? init!.id : res.id;
      if (logoFile && id) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadSoftwareRegisterLogo(id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success(editing ? "แก้ไขทะเบียนแล้ว" : "เพิ่มทะเบียนแล้ว");
      setOpen(false);
      setLogoFile(null); setLogoPreview(null);
      router.refresh();
    });
  }

  function submitCancel() {
    if (!cancelReason.trim()) { setCancelError("กรุณาระบุเหตุผล"); return; }
    setCancelError(null);
    start(async () => {
      const res = await cancelSoftwareRegisterEntry(init!.id, cancelReason, cancelDate);
      if (!res.ok) { toast.error(res.error ?? "ยกเลิกไม่สำเร็จ"); return; }
      toast.success("ยกเลิกใช้งานแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  function submitReactivate() {
    start(async () => {
      const res = await reactivateSoftwareRegisterEntry(init!.id);
      if (!res.ok) { toast.error(res.error ?? "เปิดใช้งานไม่สำเร็จ"); return; }
      toast.success("เปิดใช้งานอีกครั้งแล้ว");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      {!controlled && (
      <Button type="button" variant="default" size={trigger === "add" ? "default" : triggerContent ? "sm" : "icon"} onClick={() => setOpen(true)}>
        {triggerContent ?? (trigger === "add" ? <><Plus className="mr-1 h-4 w-4" />เพิ่มรายการ</> : <Pencil className="h-4 w-4" />)}
      </Button>
      )}
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? `แก้ไข ${init!.registrationNo}` : "เพิ่มรายการทะเบียนซอฟต์แวร์"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDropLogo}
          onPaste={onPasteLogo}
          tabIndex={0}
          role="group"
          aria-label="โลโก้ซอฟต์แวร์ — ลากรูปมาวาง วางจากคลิปบอร์ด หรือคลิกเลือกไฟล์"
          className={`flex w-full items-center gap-4 rounded-xl border border-dashed p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${dragOver ? "border-primary/70 bg-primary/[0.08]" : "border-border hover:border-primary/35"}`}
        >
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
            {logoPreview || init?.logoUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={logoPreview ?? init?.logoUrl ?? ""} alt="โลโก้ซอฟต์แวร์" className="h-full w-full object-contain" />
              : <ImagePlus className="h-7 w-7 text-muted-foreground" />}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <input ref={inputRef} type="file" accept={LOGO_TYPES.join(",")} className="hidden" onChange={onPickLogo} />
            <p className="text-sm font-medium text-foreground">{logoPreview || init?.logoUrl ? "เปลี่ยนโลโก้" : "ลากรูปโลโก้มาวางที่นี่"}</p>
            <p className={logoError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {logoError ?? <>หรือวางจากคลิปบอร์ด (Ctrl+V) · PNG / JPG / WEBP / GIF / SVG ไม่เกิน 2MB
              {!editing && " · บันทึกแล้วโลโก้จะถูกอัปโหลด"}</>}
            </p>
            <div className="flex gap-1.5 pt-0.5">
              <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />} เลือกไฟล์
              </Button>
              {(logoPreview || init?.logoUrl) && (
                <Button type="button" variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending}
                  onClick={() => {
                    if (logoPreview) { URL.revokeObjectURL(logoPreview); setLogoFile(null); setLogoPreview(null); if (inputRef.current) inputRef.current.value = ""; return; }
                    if (init?.id) start(async () => { const r = await removeSoftwareRegisterLogo(init.id!); if (r.ok) router.refresh(); });
                  }}>
                  <Trash2 className="h-3 w-3" /> ลบ
                </Button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-4">
          {!editing && (
            <div className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              เลขทะเบียนจะออกให้อัตโนมัติเมื่อกดบันทึก ({f.type === "internal" ? "INT" : "EXT"}-{f.category}-{new Date().getFullYear() + 543}-xxxx)
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-type">ประเภท</Label>
              <Select id="reg-type" value={f.type} onChange={(e) => set("type", e.target.value as typeof f.type)} disabled={editing}>
                <option value="internal">ภายใน (พัฒนาเอง)</option>
                <option value="external">ภายนอก</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="reg-category">หมวด</Label>
              <Select id="reg-category" value={f.category} onChange={(e) => set("category", e.target.value as typeof f.category)} disabled={editing}>
                <option value="APP">Application</option>
                <option value="UTL">Utility</option>
                <option value="SYS">System</option>
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="reg-name">ชื่อโปรแกรม</Label>
            <Input id="reg-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="เช่น Microsoft 365" aria-invalid={!!errors.name} />
            {errors.name && <p className="mt-1 text-2xs text-destructive">{errors.name}</p>}
          </div>

          <div>
            <Label htmlFor="reg-desc">รายละเอียดการใช้งาน</Label>
            <Textarea id="reg-desc" value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={2} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-license-type">ประเภทสิทธิ์การใช้งาน</Label>
              <Combobox
                id="reg-license-type"
                value={f.licenseType ?? ""}
                onChange={(v) => set("licenseType", v)}
                options={[...LICENSE_TYPE_PRESETS, ...licenseTypes]}
                placeholder="เลือกหรือพิมพ์ใหม่…"
                aria-label="ประเภทสิทธิ์การใช้งาน"
              />
            </div>
            <div>
              <Label htmlFor="reg-price">ราคาค่าบริการ</Label>
              <Input id="reg-price" value={f.priceNote ?? ""} onChange={(e) => set("priceNote", e.target.value)} placeholder="เช่น 90,000 บาท/ปี" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="reg-installed">วันที่ติดตั้ง</Label>
              <DatePicker id="reg-installed" value={f.installedDate} onChange={(v) => set("installedDate", v)} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="reg-expiry">วันหมดอายุ</Label>
              <DatePicker id="reg-expiry" value={f.expiryDate} onChange={(v) => set("expiryDate", v)} disabled={f.isPerpetual} />
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f.isPerpetual} onChange={(e) => set("isPerpetual", e.target.checked)} />
                ตลอดชีพ / ไม่มีวันหมดอายุ
              </label>
            </div>
          </div>

          <Field label="ใช้งานบน" group>
            <div className="flex gap-4 pt-1">
              {(["onPc", "onCloud", "onServer"] as const).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-1.5 text-sm">
                  <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
                  {k === "onPc" ? "PC" : k === "onCloud" ? "Cloud" : "Server"}
                </label>
              ))}
            </div>
          </Field>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm">
            <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={f.renewalRequested} onChange={(e) => set("renewalRequested", e.target.checked)} />
            แจ้งขอต่ออายุแล้ว
          </label>

          <div>
            <Label htmlFor="reg-license-link">ผูกกับ License ที่มีอยู่ (ถ้ามี)</Label>
            <Select id="reg-license-link" value={f.softwareLicenseId ?? ""} onChange={(e) => set("softwareLicenseId", e.target.value ? Number(e.target.value) : null)}>
              <option value="">— ไม่ผูก —</option>
              {licenses.map((l) => <option key={l.id} value={l.id}>{l.softwareName}</option>)}
            </Select>
            {f.softwareLicenseId != null && (() => {
              const linked = licenses.find((l) => l.id === f.softwareLicenseId);
              if (!linked) return null;
              return (
                <div className="mt-1.5 rounded-lg border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
                  Seats: {linked.totalSeats ?? "—"} · ลงจริง {linked.installedCount} เครื่อง · หมดอายุ: {formatDate(linked.expiryDate)}
                </div>
              );
            })()}
          </div>

          <Field label="แผนกที่ใช้งาน" group>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg border p-2">
              {departments.map((d) => {
                const checked = f.departmentIds.includes(d.id);
                return (
                  <label key={d.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-muted/50">
                    <input type="checkbox" className="h-3.5 w-3.5 accent-primary" checked={checked} onChange={() => toggleDept(d.id)} />
                    {d.name}
                  </label>
                );
              })}
            </div>
          </Field>

          <div>
            <Label htmlFor="reg-notes">หมายเหตุ</Label>
            <Textarea id="reg-notes" value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={2} />
          </div>

          {editing && init!.status === "active" && (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
              <Label className="text-destructive">ยกเลิกใช้งาน</Label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <DatePicker value={cancelDate} onChange={setCancelDate} />
                <Input placeholder="เหตุผลที่ยกเลิก…" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} aria-invalid={!!cancelError} />
              </div>
              {cancelError && <p className="mt-1 text-2xs text-destructive">{cancelError}</p>}
              <Button type="button" variant="destructive" size="sm" className="mt-2" disabled={pending} onClick={submitCancel}>
                ยืนยันยกเลิกใช้งาน
              </Button>
            </div>
          )}
          {editing && init!.status === "cancelled" && (
            <div className="rounded-lg border p-3 text-sm text-muted-foreground">
              ยกเลิกใช้งานเมื่อ {formatDate(init!.cancelledAt)} — {init!.cancelledReason}
              <Button type="button" variant="outline" size="sm" className="mt-2 block" disabled={pending} onClick={submitReactivate}>
                เปิดใช้งานอีกครั้ง
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)}>ยกเลิก</Button>
          <Button type="submit" variant="primary" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
