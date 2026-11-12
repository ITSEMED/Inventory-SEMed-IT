"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useRef, useState, useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";
import { toast } from "sonner";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Plus, Pencil, X, Paperclip, FileText, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createContract, updateContract, deleteContract } from "@/lib/actions/contracts";
import { uploadContractAttachment, removeContractAttachment } from "@/lib/actions/media";
import { CONTRACT_KIND_LABEL, type ContractKind } from "@/lib/contract-kind";
import { NX_DLG } from "@/styles/nx-fonts";

/** ค่าที่ Contract.billingCycle ตั้งใจให้เป็น (ดูคอมเมนต์ที่ schema) — ชุดค่าปิด ไม่ใช่คำที่มีหลากหลาย จึงเป็น Select ไม่ใช่ Combobox */
const BILLING_CYCLES: { value: string; label: string }[] = [
  { value: "monthly", label: "รายเดือน" },
  { value: "yearly", label: "รายปี" },
  { value: "biennial", label: "ทุก 2 ปี" }, // ค่าจดโดเมนแบบเหมา 2 ปี (2569-11-12)
  { value: "one-time", label: "จ่ายครั้งเดียว" },
];

export type AssetOption = { id: number; assetId: string; label: string };
export type VendorOption = { id: number; name: string };
export type SiteOption = { id: number; name: string };
export type ContractAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

export type ContractDetail = {
  id: number;
  contractNo: string;
  title: string;
  kind: ContractKind;
  vendorId: number | null;
  vendorName: string | null;
  siteId: number | null;
  slaTerms: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  contactNote: string | null;
  value: number | null;
  billingCycle: string | null;
  startDate: string;
  endDate: string;
  autoRenew: boolean;
  notes: string | null;
  assetIds: number[];
  attachments: ContractAttachmentItem[];
};

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ContractDialog({
  assets, vendors, sites, contract, triggerLabel, triggerVariant = "primary", defaultVendorId, trigger, triggerClassName,
}: {
  /** ปุ่มเปิดแบบคลาสของธีม nx (เช่น "nxr-btn") — สำหรับหน้าที่เป็น server component ซึ่งส่งฟังก์ชัน `trigger` ข้ามมาไม่ได้ */
  triggerClassName?: string;
  /** ปุ่มเปิดของหน้า (หน้าธีม nx วาดปุ่มเอง) — ไม่ส่ง = ปุ่มมาตรฐานตาม triggerLabel/triggerVariant */
  trigger?: (open: () => void) => React.ReactNode;
  assets: AssetOption[]; vendors: VendorOption[]; sites: SiteOption[];
  contract?: ContractDetail;
  triggerLabel?: string; triggerVariant?: "primary" | "outline";
  /** ตั้งผู้ให้บริการเริ่มต้นไว้ให้เลย — ใช้ตอนเปิดจากแท็บสัญญาของหน้าร้าน (โหมดสร้างใหม่เท่านั้น
   *  ไม่มีผลตอนแก้ไขสัญญาเดิม เพราะ contract?.vendorName ต้องชนะเสมอ) */
  defaultVendorId?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isEdit = !!contract;
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const attachInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(contract?.title ?? "");
  const [kind, setKind] = useState<ContractKind>(contract?.kind ?? "ma");
  const [vendorName, setVendorName] = useState(
    contract?.vendorName ?? (vendors.find((v) => v.id === (contract?.vendorId ?? defaultVendorId))?.name ?? "")
  );
  const [siteId, setSiteId] = useState(contract?.siteId != null ? String(contract.siteId) : "");
  const [slaTerms, setSlaTerms] = useState(contract?.slaTerms ?? "");
  const [contactName, setContactName] = useState(contract?.contactName ?? "");
  const [contactPhone, setContactPhone] = useState(contract?.contactPhone ?? "");
  const [contactEmail, setContactEmail] = useState(contract?.contactEmail ?? "");
  const [contactNote, setContactNote] = useState(contract?.contactNote ?? "");
  const [value, setValue] = useState(contract?.value != null ? String(contract.value) : "");
  const [billingCycle, setBillingCycle] = useState(contract?.billingCycle ?? "");
  const [startDate, setStartDate] = useState(contract?.startDate?.slice(0, 10) ?? todayISO());
  const [endDate, setEndDate] = useState(contract?.endDate?.slice(0, 10) ?? "");
  const [autoRenew, setAutoRenew] = useState(contract?.autoRenew ?? false);
  const [notes, setNotes] = useState(contract?.notes ?? "");
  const [pickedAssets, setPickedAssets] = useState<AssetOption[]>(
    contract ? assets.filter((a) => contract.assetIds.includes(a.id)) : []
  );
  // ค้นหา/เพิ่มเครื่องผ่าน AssetPicker กลาง (มีสถานที่/แผนกให้แยกเครื่องรุ่นเดียวกันออก) — `assets` ที่หน้าแม่
  // ส่งมาใช้แค่แปลง contract.assetIds ของสัญญาเดิมเป็นป้ายชื่อตอนเปิดแก้ไขเท่านั้น
  function addPicked(a: AssetHit) {
    if (pickedAssets.some((p) => p.id === a.id)) { toast.info(`${a.assetId} อยู่ในรายการแล้ว`); return; }
    setPickedAssets((p) => [...p, { id: a.id, assetId: a.assetId, label: a.label }]);
  }

  const vendorNames = vendors.map((v) => v.name);

  // ยกเลิก/ปิดไดอะล็อกต้องคืนค่ากลับของเดิมเสมอ ไม่ว่าจะโหมดแก้ไขหรือสร้างใหม่ — ก่อนหน้านี้โหมดแก้ไข reset()
  // เป็น no-op ทำให้แก้ไขแล้วกด "ยกเลิก" ข้อมูลที่พิมพ์ค้างอยู่ เปิดสัญญาเดิมอีกครั้งเห็นของที่ยังไม่ได้บันทึกอยู่ดี
  function reset() {
    if (isEdit && contract) {
      setTitle(contract.title); setKind(contract.kind);
      setVendorName(contract.vendorName ?? (vendors.find((v) => v.id === contract.vendorId)?.name ?? ""));
      setSiteId(contract.siteId != null ? String(contract.siteId) : ""); setSlaTerms(contract.slaTerms ?? "");
      setContactName(contract.contactName ?? ""); setContactPhone(contract.contactPhone ?? "");
      setContactEmail(contract.contactEmail ?? ""); setContactNote(contract.contactNote ?? "");
      setValue(contract.value != null ? String(contract.value) : ""); setBillingCycle(contract.billingCycle ?? "");
      setStartDate(contract.startDate?.slice(0, 10) ?? todayISO()); setEndDate(contract.endDate?.slice(0, 10) ?? "");
      setAutoRenew(contract.autoRenew); setNotes(contract.notes ?? "");
      setPickedAssets(assets.filter((a) => contract.assetIds.includes(a.id)));
      return;
    }
    setTitle(""); setKind("ma"); setVendorName(""); setSiteId(""); setSlaTerms("");
    setContactName(""); setContactPhone(""); setContactEmail(""); setContactNote("");
    setValue(""); setBillingCycle(""); setStartDate(todayISO()); setEndDate(""); setAutoRenew(false);
    setNotes(""); setPickedAssets([]);
  }

  function applyOpen(o: boolean) { setOpen(o); if (!o) reset(); }

  const initialVendorName = contract?.vendorName ?? (vendors.find((v) => v.id === contract?.vendorId)?.name ?? "");
  const initialPickedIds = (contract ? assets.filter((a) => contract.assetIds.includes(a.id)).map((a) => a.id) : [])
    .slice().sort((a, b) => a - b).join(",");
  const pickedIds = pickedAssets.map((a) => a.id).slice().sort((a, b) => a - b).join(",");
  const isDirty = open && (
    title !== (contract?.title ?? "") ||
    kind !== (contract?.kind ?? "ma") ||
    vendorName !== initialVendorName ||
    siteId !== (contract?.siteId != null ? String(contract.siteId) : "") ||
    slaTerms !== (contract?.slaTerms ?? "") ||
    contactName !== (contract?.contactName ?? "") ||
    contactPhone !== (contract?.contactPhone ?? "") ||
    contactEmail !== (contract?.contactEmail ?? "") ||
    contactNote !== (contract?.contactNote ?? "") ||
    value !== (contract?.value != null ? String(contract.value) : "") ||
    billingCycle !== (contract?.billingCycle ?? "") ||
    startDate !== (contract?.startDate?.slice(0, 10) ?? todayISO()) ||
    endDate !== (contract?.endDate?.slice(0, 10) ?? "") ||
    autoRenew !== (contract?.autoRenew ?? false) ||
    notes !== (contract?.notes ?? "") ||
    pickedIds !== initialPickedIds
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรุณากรอกชื่อสัญญา";
    if (!endDate) errs.endDate = "กรุณาเลือกวันสิ้นสุดสัญญา";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    const matchedVendor = vendors.find((v) => v.name === vendorName);
    const payload = {
      title, kind,
      vendorId: matchedVendor?.id ?? null, vendorName: vendorName || null,
      siteId: siteId ? Number(siteId) : null,
      slaTerms: slaTerms || null,
      contactName: contactName || null, contactPhone: contactPhone || null, contactEmail: contactEmail || null, contactNote: contactNote || null,
      value: value.trim() === "" ? null : Number(value),
      billingCycle: billingCycle || null,
      startDate, endDate, autoRenew, notes: notes || null,
      assetIds: pickedAssets.map((a) => a.id),
    };
    start(async () => {
      const r = isEdit ? await updateContract(contract!.id, payload) : await createContract(payload);
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(isEdit ? "แก้ไขสัญญาแล้ว" : "สร้างสัญญาแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  async function onDelete() {
    if (!contract) return;
    // ลบแล้วไปอยู่ถังขยะ (/settings/trash) กู้คืนได้ — ข้อความเดิมบอกว่า "ไม่มีถังขยะ" ซึ่งไม่จริงแล้วตั้งแต่
    // เพิ่มสัญญาเข้าถังขยะ (2569-09-23) · ยังบอกจำนวนเครื่องที่ผูกอยู่ เพราะกระทบวงกว้างกว่าที่ตาเห็น
    const assetWarning = contract.assetIds.length > 0 ? ` สัญญานี้ผูกกับ ${contract.assetIds.length} เครื่องอยู่` : "";
    if (!(await confirm({
      title: `ลบสัญญา ${contract.contractNo}?`,
      description: `สัญญาจะถูกย้ายไปถังขยะ — ผู้ดูแลกู้คืนได้ที่ ตั้งค่า › ถังขยะ${assetWarning}`,
      confirmLabel: "ลบสัญญา",
      tone: "destructive",
    }))) return;
    start(async () => {
      const r = await deleteContract(contract.id);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ย้ายสัญญาไปถังขยะแล้ว");
      setOpen(false);
      // ลบจากหน้าของสัญญาเอง → refresh จะได้หน้า 404 ต้องพากลับทะเบียนสัญญา
      if (pathname === `/contracts/${contract.contractNo}`) router.push("/contracts");
      else router.refresh();
    });
  }

  function onPickAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !contract) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadContractAttachment(contract.id, fd);
      if (r.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      if (attachInputRef.current) attachInputRef.current.value = "";
    });
  }
  function removeAttachment(id: number) {
    start(async () => {
      const r = await removeContractAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      {confirmDialog}
      {trigger ? trigger(() => setOpen(true)) : triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}>
          {isEdit ? <Pencil aria-hidden="true" /> : <Plus aria-hidden="true" />}{triggerLabel ?? (isEdit ? "แก้ไข" : "เพิ่มสัญญา")}
        </button>
      ) : (
        <Button variant={triggerVariant} size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          {isEdit ? triggerLabel ?? "แก้ไข" : <><Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "เพิ่มสัญญา"}</>}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[88dvh] max-w-xl overflow-y-auto`}>
          <DialogHeader><DialogTitle>{isEdit ? `แก้ไขสัญญา ${contract!.contractNo}` : "เพิ่มสัญญาใหม่"}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field id="f-title" label="ชื่อสัญญา" required error={errors.title}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น สัญญา MA เครื่องพิมพ์ Kyocera 5054ci" /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="ประเภทสัญญา">
                <Select value={kind} onChange={(e) => setKind(e.target.value as ContractKind)}>
                  {Object.entries(CONTRACT_KIND_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </Select>
              </Field>
              <Field label="สาขา" hint="ไม่บังคับ">
                <Select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                  <option value="">ไม่ระบุ</option>
                  {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="ร้าน/บริษัทคู่สัญญา" hint="ไม่บังคับ">
              <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate />
              <VendorNameHint value={vendorName} options={vendorNames} onPick={setVendorName} />
            </Field>
            <Field label="เงื่อนไข SLA" hint="ไม่บังคับ">
              <Textarea value={slaTerms} onChange={(e) => setSlaTerms(e.target.value)} placeholder="เช่น ช่างมาถึงหน้างานภายใน 4 ชั่วโมง" rows={2} />
            </Field>

            <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
              <p className="mb-2 text-xs font-semibold text-foreground">ผู้ติดต่อ (กดโทร/อีเมลจากหน้าเครื่องได้)</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="ชื่อผู้ติดต่อ"><Input value={contactName} onChange={(e) => setContactName(e.target.value)} /></Field>
                <Field label="เบอร์โทร"><Input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} type="tel" autoComplete="tel" /></Field>
              </div>
              <Field label="อีเมล" className="mt-3"><Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} type="email" autoComplete="email" spellCheck={false} /></Field>
              <Field label="หมายเหตุผู้ติดต่อ" className="mt-3"><Input value={contactNote} onChange={(e) => setContactNote(e.target.value)} /></Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="วันเริ่มสัญญา"><DatePicker value={startDate} onChange={setStartDate} /></Field>
              <Field id="f-endDate" label="วันสิ้นสุดสัญญา" required error={errors.endDate}><DatePicker value={endDate} onChange={setEndDate} /></Field>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="มูลค่าสัญญา" hint="บาท ไม่บังคับ"><Input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
              <Field label="รอบบิล">
                <Select value={billingCycle} onChange={(e) => setBillingCycle(e.target.value)}>
                  <option value="">— ไม่ระบุ —</option>
                  {BILLING_CYCLES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                  {/* ค่าเดิมที่กรอกไว้ก่อนเปลี่ยนเป็น Select (ยุคที่ยังเป็นช่องพิมพ์เอง) — กันข้อมูลหายเงียบๆ ตอนเปิดฟอร์มนี้ */}
                  {billingCycle && !BILLING_CYCLES.some((c) => c.value === billingCycle) && (
                    <option value={billingCycle}>{billingCycle} (ค่าเดิม)</option>
                  )}
                </Select>
              </Field>
            </div>
            {/* group=true (fieldset/legend) — ไม่ใช้โหมดปกติของ Field เพราะ Field ปกติจะสร้าง
                <Label htmlFor> ชี้ id ที่ input ข้างในต้องอ่านผ่าน useFieldControl() คู่กัน ถ้าไม่ใช้
                group จะได้ label for ที่ชี้ id ไม่มีจริง (แย่กว่าไม่ครอบเลย) — checkbox เดี่ยวแบบนี้
                จึงใช้ pattern เดียวกับกลุ่ม checkbox/radio */}
            <Field label="การต่ออายุ" size="sm" group>
              <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-foreground">
                <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} />
                ต่ออายุอัตโนมัติเมื่อครบกำหนด
              </label>
            </Field>

            <Field label="อุปกรณ์ที่ผูกกับสัญญานี้" hint="ไม่บังคับ — ผูกได้หลายเครื่อง">
              {pickedAssets.length > 0 && (
                <ul className="mb-2 divide-y divide-border rounded-xl border border-primary/30 bg-primary/5">
                  {pickedAssets.map((a) => (
                    <li key={a.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                      <span className="shrink-0 font-mono text-primary">{a.assetId}</span>
                      <span className="min-w-0 flex-1 truncate text-foreground">{a.label}</span>
                      <button type="button" onClick={() => setPickedAssets((p) => p.filter((x) => x.id !== a.id))} aria-label={`เอา ${a.assetId} ออก`}
                        className="tap-target shrink-0 rounded p-1 text-muted-foreground hover:text-destructive">
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <AssetPicker onPick={addPicked} placeholder="ค้นหา Asset ID, ชื่อ, สถานที่, แผนก — เลือกได้หลายเครื่อง" />
            </Field>

            <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>

            {isEdit && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-foreground">ไฟล์แนบสัญญา — {contract!.attachments.length}</p>
                  <input ref={attachInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPickAttachment} />
                  <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => attachInputRef.current?.click()}>
                    {pending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Paperclip className="h-3 w-3" aria-hidden="true" />} แนบไฟล์
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {contract!.attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
                  {contract!.attachments.map((a) => {
                    const isPdf = a.contentType === "application/pdf";
                    return (
                      <div key={a.id} className="group relative">
                        <ImagePopupLink href={a.url} images={viewerImages(contract!.attachments)} className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                          {isPdf || !a.url
                            ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                            // eslint-disable-next-line @next/next/no-img-element
                            : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-contain" />}
                        </ImagePopupLink>
                        <button type="button" onClick={() => removeAttachment(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                          className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="items-center sm:justify-between">
            {isEdit ? (
              <button type="button" onClick={onDelete} disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" /> ลบสัญญา
              </button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </div>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
