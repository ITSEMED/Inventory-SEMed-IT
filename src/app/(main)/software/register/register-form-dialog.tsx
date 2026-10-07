"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ImagePlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createSoftwareRegisterEntry, updateSoftwareRegisterEntry, cancelSoftwareRegisterEntry, reactivateSoftwareRegisterEntry, uploadSoftwareRegisterLogo, removeSoftwareRegisterLogo, type SoftwareRegisterInput } from "@/lib/actions/software-register";
import { formatDate, todayISOInThailand } from "@/lib/utils";
import { LICENSE_TYPE_PRESETS } from "@/lib/utils/software-license-types";
import type { RegisterRow, RegisterLicenseOption } from "./register-types";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn } from "@/lib/utils";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/software/nx-software-dialogs.css";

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
  const [fold, setFold] = useState<{ dept: boolean; more: boolean; off: boolean }>({ dept: false, more: false, off: false });
  const toggleFold = (k: keyof typeof fold) => setFold((s) => ({ ...s, [k]: !s[k] }));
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

  const regPrefix = `${f.type === "internal" ? "INT" : "EXT"}-${f.category}-${Number(todayISOInThailand().slice(0, 4)) + 543}-`;
  const pickedDepts = departments.filter((d) => f.departmentIds.includes(d.id));
  const deptSummary = pickedDepts.length === 0
    ? "ยังไม่ได้เลือกแผนก"
    : `${pickedDepts.slice(0, 3).map((d) => d.name).join(" · ")}${pickedDepts.length > 3 ? ` และอีก ${pickedDepts.length - 3} แผนก` : ""}`;
  const allDepts = departments.length > 0 && pickedDepts.length === departments.length;
  const linked = f.softwareLicenseId != null ? licenses.find((l) => l.id === f.softwareLicenseId) ?? null : null;
  const hasLogo = !!(logoPreview || init?.logoUrl);
  const moreSummary = [hasLogo && "มีโลโก้", linked && "ผูกใบสิทธิ์แล้ว", f.notes?.trim() && "มีหมายเหตุ"].filter(Boolean).join(" · ") || "ไม่บังคับ";
  const expiryText = f.isPerpetual ? "ตลอดชีพ" : f.expiryDate ? `หมดอายุ ${formatDate(f.expiryDate)}` : "ยังไม่ระบุวันหมดอายุ";

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
      {!controlled && (
      <Button type="button" variant="default" size={trigger === "add" ? "default" : triggerContent ? "sm" : "icon"} onClick={() => setOpen(true)}>
        {triggerContent ?? (trigger === "add" ? <><Plus className="mr-1 h-4 w-4" />เพิ่มรายการ</> : <Pencil className="h-4 w-4" />)}
      </Button>
      )}
      <DialogContent className={cn(NX_DIALOG, "nxpw nxsf max-w-[720px]")}>
        <DialogHeader>
          <DialogTitle>{editing ? `แก้ไข ${init!.registrationNo}` : "ขึ้นทะเบียนโปรแกรม"}</DialogTitle>
          <DialogDescription>{editing ? "แก้ข้อมูลของรายการในทะเบียนซอฟต์แวร์" : "แบบฟอร์มการจดทะเบียน Software (FM-IT-12)"}</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents" noValidate>
          <section className="nxpw-sec">
            <div className="nxpw-sh"><h3>โปรแกรม</h3></div>
            <div className="nxpw-g2">
              <Field label="ประเภท" group hint={editing ? "แก้ไม่ได้ เพราะเป็นส่วนหนึ่งของเลขทะเบียน" : undefined}>
                <div className="nxsf-seg full">
                  {([["external", "ภายนอก"], ["internal", "ภายใน (พัฒนาเอง)"]] as const).map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={f.type === v} disabled={editing} onClick={() => set("type", v)}>{l}</button>
                  ))}
                </div>
              </Field>
              <Field label="หมวด" group>
                <div className="nxsf-seg full">
                  {([["APP", "แอพพลิเคชั่น"], ["UTL", "Utility"], ["SYS", "SYSTEM"]] as const).map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={f.category === v} disabled={editing} onClick={() => set("category", v)}>{l}</button>
                  ))}
                </div>
              </Field>
            </div>
            {!editing && (
              <div className="nxsf-no">
                <code>{regPrefix}<i>xxxx</i></code>
                <span>เลขทะเบียนจะออกให้อัตโนมัติเมื่อบันทึก</span>
              </div>
            )}
            <Field label="ชื่อโปรแกรม" required error={errors.name} id="reg-name">
              <Input value={f.name} onChange={(e) => { set("name", e.target.value); if (errors.name) setErrors({}); }} placeholder="เช่น Microsoft 365" />
            </Field>
            <Field label="รายละเอียดการใช้งาน">
              <Textarea value={f.description ?? ""} onChange={(e) => set("description", e.target.value)} rows={2} placeholder="โปรแกรมนี้ใช้ทำอะไร" />
            </Field>
          </section>

          <section className="nxpw-sec">
            <div className="nxpw-sh"><h3>สิทธิ์การใช้งาน</h3></div>
            <div className="nxpw-g2">
              <Field label="ประเภทสิทธิ์การใช้งาน">
                <Combobox
                  value={f.licenseType ?? ""}
                  onChange={(v) => set("licenseType", v)}
                  options={[...LICENSE_TYPE_PRESETS, ...licenseTypes]}
                  placeholder="เลือกหรือพิมพ์ใหม่…"
                  aria-label="ประเภทสิทธิ์การใช้งาน"
                />
              </Field>
              <Field label="ราคาค่าบริการ">
                <Input value={f.priceNote ?? ""} onChange={(e) => set("priceNote", e.target.value)} placeholder="เช่น 90,000 บาท/ปี" />
              </Field>
              <div className="nxpw-sec">
                <Field label="วันที่ติดตั้ง">
                  <DatePicker value={f.installedDate} onChange={(v) => set("installedDate", v)} />
                </Field>
                <label className="nxsf-inline">
                  <input type="checkbox" checked={f.installedDateApprox} onChange={(e) => set("installedDateApprox", e.target.checked)} />
                  ทราบเฉพาะปี
                </label>
              </div>
              <Field label="วันหมดอายุ" group>
                <div className="nxsf-seg full">
                  <button type="button" aria-pressed={!f.isPerpetual} onClick={() => set("isPerpetual", false)}>มีวันหมดอายุ</button>
                  <button type="button" aria-pressed={f.isPerpetual} onClick={() => set("isPerpetual", true)}>ตลอดชีพ</button>
                </div>
              </Field>
              {!f.isPerpetual && (
                <>
                  <Field label="หมดอายุวันที่">
                    <DatePicker value={f.expiryDate} onChange={(v) => set("expiryDate", v)} />
                  </Field>
                  <Field label="การต่ออายุ" group>
                    <label className="nxsf-check">
                      <input type="checkbox" checked={f.renewalRequested} onChange={(e) => set("renewalRequested", e.target.checked)} />
                      แจ้งขอต่ออายุแล้ว
                    </label>
                  </Field>
                </>
              )}
            </div>
            <Field label="ใช้งานบน" group>
              <div className="nxsf-chips">
                {(["onPc", "onCloud", "onServer"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={f[k]} onClick={() => set(k, !f[k])}>
                    {k === "onPc" ? "PC" : k === "onCloud" ? "Cloud" : "Server"}
                  </button>
                ))}
              </div>
            </Field>
          </section>

          <section className="nxpw-sec">
            <div className="nxpw-sh"><h3>หน่วยงานที่ใช้โปรแกรม</h3></div>
            <button type="button" className="nxpw-dis" aria-expanded={fold.dept} onClick={() => toggleFold("dept")}>
              <span className="a"><b>{deptSummary}</b><small>กดเพื่อเลือกแผนก</small></span>
              <span className="n"><b>{pickedDepts.length}</b> จาก {departments.length}</span>
              <ChevronDown className="nxpw-ico" aria-hidden="true" />
            </button>
            {fold.dept && (
              <div className="nxsf-fold">
                <div className="nxpw-list scroll" role="group" aria-label="แผนกที่ใช้โปรแกรม">
                  {departments.map((d) => (
                    <label key={d.id} className="nxpw-row" style={{ gridTemplateColumns: "auto minmax(0, 1fr)" }}>
                      <input type="checkbox" checked={f.departmentIds.includes(d.id)} onChange={() => toggleDept(d.id)} />
                      <span className="t">{d.name}</span>
                    </label>
                  ))}
                </div>
                <div>
                  <button type="button" className="nxpw-more" onClick={() => set("departmentIds", allDepts ? [] : departments.map((d) => d.id))}>
                    {allDepts ? "ไม่เลือกเลย" : "เลือกทุกแผนก"}
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="nxpw-sec">
            <button type="button" className="nxpw-dis slim" aria-expanded={fold.more} onClick={() => toggleFold("more")}>
              <span className="a"><b>โลโก้ ใบสิทธิ์ที่ผูก และหมายเหตุ</b><small>{moreSummary}</small></span>
              <ChevronDown className="nxpw-ico" aria-hidden="true" />
            </button>
            {fold.more && (
              <div className="nxsf-fold">
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDropLogo}
                  onPaste={onPasteLogo}
                  tabIndex={0}
                  role="group"
                  aria-label="โลโก้ซอฟต์แวร์ — ลากรูปมาวาง วางจากคลิปบอร์ด หรือคลิกเลือกไฟล์"
                  className={cn("nxsf-logo", dragOver && "over")}
                >
                  <span className="pic">
                    {hasLogo
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={logoPreview ?? init?.logoUrl ?? ""} alt="โลโก้ซอฟต์แวร์" />
                      : <ImagePlus className="nxpw-ico" aria-hidden="true" />}
                  </span>
                  <div>
                    <input ref={inputRef} type="file" accept={LOGO_TYPES.join(",")} hidden onChange={onPickLogo} />
                    <p>{hasLogo ? "เปลี่ยนโลโก้" : "ลากรูปโลโก้มาวางที่นี่"}</p>
                    <small className={logoError ? "nxpw-err" : undefined}>
                      {logoError ?? <>หรือวางจากคลิปบอร์ด (Ctrl+V) · PNG JPG WEBP GIF SVG ไม่เกิน 2MB{!editing && " · บันทึกแล้วโลโก้จะถูกอัปโหลด"}</>}
                    </small>
                  </div>
                  <div className="btns">
                    <Button type="button" variant="outline" disabled={pending} onClick={() => inputRef.current?.click()}>
                      {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} เลือกไฟล์
                    </Button>
                    {hasLogo && (
                      <Button type="button" variant="ghost" disabled={pending}
                        onClick={() => {
                          if (logoPreview) { URL.revokeObjectURL(logoPreview); setLogoFile(null); setLogoPreview(null); if (inputRef.current) inputRef.current.value = ""; return; }
                          if (init?.id) start(async () => { const r = await removeSoftwareRegisterLogo(init.id!); if (r.ok) router.refresh(); });
                        }}>
                        <Trash2 className="h-4 w-4" /> ลบ
                      </Button>
                    )}
                  </div>
                </div>

                <Field label="ผูกกับใบสิทธิ์ในทะเบียนลิขสิทธิ์" hint="ผูกแล้วรายงาน Compliance จะนับว่าใบสิทธิ์นั้นมีทะเบียน ISO">
                  <Select value={f.softwareLicenseId ?? ""} onChange={(e) => set("softwareLicenseId", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">ไม่ผูก</option>
                    {licenses.map((l) => <option key={l.id} value={l.id}>{l.softwareName}</option>)}
                  </Select>
                </Field>
                {linked && (
                  <p className="nxsf-linked">
                    สิทธิ์ {linked.totalSeats ?? "ไม่ระบุ"} ที่นั่ง · ใช้อยู่ {linked.installedCount} · หมดอายุ {formatDate(linked.expiryDate)}
                  </p>
                )}
                <Field label="หมายเหตุ">
                  <Textarea value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={2} />
                </Field>
              </div>
            )}
          </section>

          {editing && init!.status === "active" && (
            <section className="nxpw-sec">
              <button type="button" className="nxpw-dis slim" aria-expanded={fold.off} onClick={() => toggleFold("off")}>
                <span className="a"><b>ยกเลิกใช้งานรายการนี้</b><small>เลิกใช้โปรแกรมนี้แล้ว รายการยังอยู่ในทะเบียน</small></span>
                <ChevronDown className="nxpw-ico" aria-hidden="true" />
              </button>
              {fold.off && (
                <div className="nxsf-danger">
                  <h3>ยกเลิกใช้งาน</h3>
                  <div className="nxpw-g2">
                    <Field label="วันที่ยกเลิก" required>
                      <DatePicker value={cancelDate} onChange={setCancelDate} />
                    </Field>
                    <Field label="เหตุผลที่ยกเลิก" required error={cancelError ?? undefined}>
                      <Input placeholder="เช่น เปลี่ยนไปใช้โปรแกรมอื่น" value={cancelReason} onChange={(e) => { setCancelReason(e.target.value); if (cancelError) setCancelError(null); }} />
                    </Field>
                  </div>
                  <p>รายการจะเปลี่ยนสถานะเป็น “ยกเลิกใช้งาน” และเปิดใช้งานอีกครั้งได้ภายหลัง</p>
                  <div>
                    <Button type="button" variant="destructive" disabled={pending} onClick={submitCancel}>ยืนยันยกเลิกใช้งาน</Button>
                  </div>
                </div>
              )}
            </section>
          )}
          {editing && init!.status === "cancelled" && (
            <section className="nxpw-sec">
              <div className="nxsf-danger quiet">
                <h3>รายการนี้ยกเลิกใช้งานแล้ว</h3>
                <p>ยกเลิกเมื่อ {init!.cancelledAt ? formatDate(init!.cancelledAt) : "ไม่ได้ระบุวันที่"} · เหตุผล: {init!.cancelledReason?.trim() || "ไม่ได้ระบุ"}</p>
                <div>
                  <Button type="button" variant="outline" disabled={pending} onClick={submitReactivate}>เปิดใช้งานอีกครั้ง</Button>
                </div>
              </div>
            </section>
          )}

          <div className="nxpw-foot">
            <div className="nxpw-out">
              {errors.name ? (
                <span className="no">ยังขาดชื่อโปรแกรม</span>
              ) : (
                <>
                  {editing ? <span>บันทึกการแก้ไขของ <b>{init!.registrationNo}</b></span> : <span>จะออกเลขทะเบียน <b>{regPrefix}xxxx</b></span>}
                  <span><b>{pickedDepts.length}</b> แผนก</span>
                  <span>{expiryText}</span>
                </>
              )}
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{editing ? "บันทึกการแก้ไข" : "ขึ้นทะเบียน"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
