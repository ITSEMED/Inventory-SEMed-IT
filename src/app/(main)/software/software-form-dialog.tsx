"use client";

import { useRef, useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, ImagePlus, Loader2, Trash2, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createSoftware, updateSoftware, uploadSoftwareLogo, removeSoftwareLogo, type SoftwareInput } from "@/lib/actions/software";
import { listSoftwarePublishers, listVendors } from "@/lib/actions/lookups";
import { annualCost, costBase } from "@/lib/software/annual-cost";
import { LICENSE_TYPE_PRESETS } from "@/lib/utils/software-license-types";

export type SoftwareFormInit = {
  id?: number;
  softwareName: string | null;
  publisher: string | null;
  version: string | null;
  licenseType: string | null;
  /** ไม่ส่งค่าจริง (เข้ารหัสอยู่) มาแค่บอกว่ามีคีย์ตั้งไว้แล้วหรือไม่ — ฟอร์มแก้ไขเว้นว่างช่องนี้เสมอ */
  hasLicenseKey: boolean;
  totalSeats: number | null;
  vendorName: string | null;
  vendorContact: string | null;
  departmentId: number | null;
  /** ผูกลิขสิทธิ์นี้กับอุปกรณ์เครื่องเดียว (Asset.id) — เก่าจากยุคก่อนมีระบบนับ seat แบบยืดหยุ่น
   *  (seatSource/LicenseManualSeat) เหลือไว้สำหรับลิขสิทธิ์แบบ per-device จริงๆ (เช่น dongle เฉพาะเครื่อง)
   *  ไม่มีผลต่อการนับ seat เลย เป็นแค่บันทึกอ้างอิงว่าเครื่องไหน */
  assignedAsset: number | null;
  purchaseDate: string | null;
  expiryDate: string | null;
  purchasePrice: number | null;
  pricePerSeat: number | null;
  seatSource: string | null;
  /** แผนแม่ (ถ้าเป็นแผนย่อยของซับสคริปชันเดียวกัน) — null = ไม่ใช่แผนย่อยของใคร */
  parentLicenseId: number | null;
  billingCycle: string | null;
  notes: string | null;
  logoUrl?: string | null;
};

const SEAT_SOURCES = [
  { v: "", l: "กรอกเอง / จาก License Key" },
  { v: "edr", l: "นับจากเครื่องที่ติดตั้ง EDR" },
  { v: "m365_basic", l: "นับจากพนักงานที่ใช้ Microsoft 365 Basic" },
  { v: "m365_standard", l: "นับจากพนักงานที่ใช้ Microsoft 365 Standard" },
];

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const EMPTY: SoftwareFormInit = {
  softwareName: "", publisher: "", version: "", licenseType: "", hasLicenseKey: false, totalSeats: null,
  vendorName: "", vendorContact: "", departmentId: null, assignedAsset: null, purchaseDate: "", expiryDate: "", purchasePrice: null,
  pricePerSeat: null, seatSource: "", parentLicenseId: null, billingCycle: "", notes: "",
};

export function SoftwareFormDialog({
  init,
  departments,
  licenseTypes = [],
  trigger,
  parentOptions = [],
  computers = [],
  open: openProp,
  onOpenChange,
}: {
  init?: SoftwareFormInit;
  departments: { id: number; name: string }[];
  licenseTypes?: string[];
  trigger?: "add" | "edit";
  /** ลิขสิทธิ์ที่เลือกเป็น "แผนแม่" ได้ — เฉพาะรายการที่ไม่ใช่แผนย่อยของใครอยู่แล้ว และไม่ใช่ตัวเอง */
  parentOptions?: { id: number; label: string }[];
  /** ตัวเลือกผูกกับอุปกรณ์เครื่องเดียว (assignedAsset) — คอมพิวเตอร์เท่านั้น เหมือน LicenseKeysDialog */
  computers?: { id: number; assetId: string; deviceName: string | null }[];
  /** ส่งมา = ผู้เรียกคุมการเปิดปิดเอง (เปิดจากเมนูของใบสิทธิ์ในหน้า /software) และไม่วาดปุ่มเปิดของตัวเอง */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const editing = !!init?.id;
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (v: boolean) => { if (!controlled) setOpenState(v); onOpenChange?.(v); };
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const base = init ?? EMPTY;
  const [f, setF] = useState(() => ({
    ...base,
    purchaseDate: toDateInput(base.purchaseDate),
    expiryDate: toDateInput(base.expiryDate),
  }));
  const [initialF] = useState(f);
  const set = (k: keyof typeof f, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  // ช่อง license key แยกออกจาก f — ค่าจริงเข้ารหัสอยู่ ไม่ส่งกลับมาที่ client เลย ฟอร์มแก้ไขจึง
  // เว้นว่างเสมอ (เห็นแค่ placeholder "มีอยู่แล้ว") พิมพ์ใหม่เมื่อต้องการเปลี่ยนเท่านั้น
  const [licenseKeyInput, setLicenseKeyInput] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [publishers, setPublishers] = useState<string[]>([]);
  const [vendorNames, setVendorNames] = useState<string[]>([]);
  const [nameError, setNameError] = useState("");
  useEffect(() => {
    listSoftwarePublishers().then(setPublishers).catch(() => {});
    listVendors().then((vs) => setVendorNames(vs.map((v) => v.name))).catch(() => {});
  }, []);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (JSON.stringify(f) !== JSON.stringify(initialF) || licenseKeyInput !== "" || logoFile !== null);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // ค่าใช้จ่ายต่อปีโดยประมาณ — ช่วยให้เห็นผลของ "รายเดือน vs รายปี" ทันทีตอนกรอก
  // สูตรอยู่ที่ lib/software/annual-cost.ts แหล่งเดียว (หน้ารายละเอียดลิขสิทธิ์ใช้ตัวเดียวกัน)
  const costInput = {
    pricePerSeat: Number(f.pricePerSeat) || null,
    totalSeats: Number(f.totalSeats) || null,
    purchasePrice: Number(f.purchasePrice) || null,
    billingCycle: f.billingCycle,
  };
  const yearlyCost = annualCost(costInput);
  // ซื้อขาดไม่มี "ค่าใช้จ่ายรายปี" แต่ยังอยากบอกยอดที่จ่ายครั้งเดียว
  const oneTimeCost = f.billingCycle === "perpetual" ? costBase(costInput) || null : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.softwareName?.trim()) { setNameError("กรุณาระบุชื่อซอฟต์แวร์"); return; }
    setNameError("");
    const num = (v: unknown) => (v != null && `${v}` !== "" ? Number(v) : null);
    const payload: SoftwareInput = {
      softwareName: f.softwareName.trim(),
      publisher: f.publisher, version: f.version, licenseType: f.licenseType,
      licenseKey: licenseKeyInput.trim() ? licenseKeyInput.trim() : undefined,
      totalSeats: num(f.totalSeats), vendorName: f.vendorName, vendorContact: f.vendorContact,
      departmentId: f.departmentId ? Number(f.departmentId) : null,
      assignedAsset: f.assignedAsset ? Number(f.assignedAsset) : null,
      purchaseDate: f.purchaseDate || null, expiryDate: f.expiryDate || null,
      purchasePrice: num(f.purchasePrice), pricePerSeat: num(f.pricePerSeat), seatSource: f.seatSource || null,
      parentLicenseId: f.parentLicenseId ? Number(f.parentLicenseId) : null,
      billingCycle: f.billingCycle || null,
      notes: f.notes,
    };
    start(async () => {
      const r = editing ? await updateSoftware(init!.id!, payload) : await createSoftware(payload);
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      const id = editing ? init!.id! : r.id;
      // อัปโหลดโลโก้ (ถ้าเลือกไฟล์ไว้) หลังบันทึกได้ id แล้ว
      if (logoFile && id) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadSoftwareLogo(id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success(editing ? "บันทึกแล้ว" : "เพิ่มซอฟต์แวร์แล้ว");
      setOpen(false);
      setLogoFile(null); setLogoPreview(null);
      router.refresh();
    });
  }

  // ชนิดไฟล์ต้องตรงกับ IMAGE_TYPES ฝั่ง server (software.ts) — เดิมเช็คแค่ขนาด
  // ทำให้ลากไฟล์ .pdf มาวางได้ ผ่านหน้าบ้าน แล้วไปเด้ง error ตอนอัปโหลดหลังกดบันทึก
  const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

  function acceptLogo(file: File | null | undefined) {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) { setLogoError("รองรับเฉพาะ PNG / JPG / WEBP / GIF / SVG"); return; }
    if (file.size > 2 * 1024 * 1024) { setLogoError("ไฟล์ต้องไม่เกิน 2MB"); return; }
    setLogoError(null);
    setLogoFile(file);
    setLogoPreview((prev) => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(file); });
  }

  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    acceptLogo(e.target.files?.[0]);
  }
  function onDropLogo(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    acceptLogo(e.dataTransfer.files?.[0]);
  }
  /** วางจากคลิปบอร์ด — สะดวกเวลาแคปโลโก้จากเว็บผู้ผลิตมาตรง ๆ */
  function onPasteLogo(e: React.ClipboardEvent) {
    const img = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (img) { e.preventDefault(); acceptLogo(img); }
  }

  return (
    <>
      {controlled ? null : editing ? (
        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> แก้ไข
        </Button>
      ) : (
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> เพิ่ม Software
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {editing ? "แก้ไขซอฟต์แวร์" : "เพิ่มซอฟต์แวร์"}
              {/* ป็อปอัปใส่ข้อมูลได้ไม่หมด (คลังคีย์ / รายชื่อ seat / ค่าใช้จ่ายต่อปี) — เปิดหน้าเต็มดูได้
                  แพตเทิร์นเดียวกับ repair-detail-dialog ที่รีโปนี้ใช้อยู่ */}
              {editing && init?.id != null && (
                <Link href={`/software/${init.id}`} className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-primary hover:underline">
                  เปิดหน้าเต็ม <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              )}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={submit} className="contents">
          {/* Logo — ลากวาง / วางจากคลิปบอร์ด / คลิกเลือก · กล่องเต็มความกว้างให้สมส่วนกับฟอร์ม */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={onDropLogo}
            onPaste={onPasteLogo}
            tabIndex={0}
            role="group"
            aria-label="โลโก้ซอฟต์แวร์ — ลากรูปมาวาง วางจากคลิปบอร์ด หรือคลิกเลือกไฟล์"
            className={cn(
              "flex w-full items-center gap-4 rounded-xl border border-dashed p-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
              dragOver ? "border-primary/70 bg-primary/[0.08]" : "border-border hover:border-primary/35"
            )}
          >
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted">
              {logoPreview || init?.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={logoPreview ?? init?.logoUrl ?? ""} alt="โลโก้ซอฟต์แวร์" className="h-full w-full object-contain" />
                : <ImagePlus className="h-7 w-7 text-muted-foreground" />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <input ref={inputRef} type="file" accept={LOGO_TYPES.join(",")} className="hidden" onChange={onPickLogo} />
              <p className="text-sm font-medium text-foreground">
                {logoPreview || init?.logoUrl ? "เปลี่ยนโลโก้" : "ลากรูปโลโก้มาวางที่นี่"}
              </p>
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
                      if (init?.id) start(async () => { const r = await removeSoftwareLogo(init.id!); if (r.ok) router.refresh(); });
                    }}>
                    <Trash2 className="h-3 w-3" /> ลบ
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="ชื่อซอฟต์แวร์" required error={nameError} className="col-span-2">
              <Input value={f.softwareName ?? ""} onChange={(e) => { set("softwareName", e.target.value); if (nameError) setNameError(""); }} placeholder="เช่น Adobe Acrobat Pro" />
            </Field>
            <Field label="ผู้ผลิต (Publisher)"><Combobox value={f.publisher ?? ""} onChange={(v) => set("publisher", v)} options={publishers} placeholder="เลือก/พิมพ์ผู้ผลิต" /></Field>
            <Field label="เวอร์ชัน"><Input value={f.version ?? ""} onChange={(e) => set("version", e.target.value)} /></Field>
            {/* เดิมเป็น <Input list> + <datalist> ซึ่ง Chrome กรองรายการตามค่าที่ค้างอยู่ในช่อง
                พอมีค่าเดิมอยู่แล้วกดเปิดจะเหลือตัวเลือกเดียว และ id ของ datalist ซ้ำกันทุกแถวในตาราง */}
            <Field label="ประเภทลิขสิทธิ์">
              <Combobox
                value={f.licenseType ?? ""}
                onChange={(v) => set("licenseType", v)}
                options={[...LICENSE_TYPE_PRESETS, ...licenseTypes]}
                placeholder="เลือกหรือพิมพ์ใหม่…"
                aria-label="ประเภทลิขสิทธิ์"
              />
            </Field>
            <Field label="จำนวน Seat"><Input type="number" value={f.totalSeats ?? ""} onChange={(e) => set("totalSeats", e.target.value)} /></Field>

            <Field
              label="แหล่งนับ seat ที่ใช้"
              hint='EDR = นับเครื่องคอมพ์ที่ติ๊ก "ติดตั้ง EDR" · M365 = นับพนักงานที่ตั้งค่า Microsoft 365 ในหน้าพนักงาน'
              className="col-span-2"
            >
              <Select value={f.seatSource ?? ""} onChange={(e) => set("seatSource", e.target.value)}>
                {SEAT_SOURCES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
              </Select>
            </Field>

            {parentOptions.length > 0 && (
              <Field
                label="เป็นแผนย่อยของ"
                hint="สำหรับซับสคริปชันที่ซื้อหลายแผน เช่น Microsoft 365 Basic + Standard — เลือกแล้วหน้ารายการจะจัดกลุ่มให้อยู่ใต้แผนแม่"
                className="col-span-2"
              >
                <Select value={f.parentLicenseId ?? ""} onChange={(e) => set("parentLicenseId", e.target.value ? Number(e.target.value) : null)}>
                  <option value="">— ไม่ใช่แผนย่อยของใคร —</option>
                  {parentOptions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </Select>
              </Field>
            )}

            {/* ช่วงสัญญา — คนละเรื่องกับ "ประเภทลิขสิทธิ์" ข้างบน
                ประเภทลิขสิทธิ์ = ได้สิทธิ์มายังไง (OEM / Volume / Subscription)
                ช่วงสัญญา      = จ่ายเป็นรอบยังไง (ถาวร / รายปี / รายเดือน) → ใช้คิดค่าใช้จ่ายต่อปีได้ */}
            <Field
              label="ช่วงสัญญา"
              hint={
                oneTimeCost != null
                  ? <>จ่ายครั้งเดียว <b className="text-foreground">{oneTimeCost.toLocaleString("th-TH")} ฿</b> — ไม่นับเป็นค่าใช้จ่ายประจำปี</>
                  : yearlyCost != null
                  ? <>ค่าใช้จ่ายประมาณ <b className="text-foreground">{yearlyCost.toLocaleString("th-TH")} ฿/ปี</b>{f.billingCycle === "monthly" && " (คิดจากรายเดือน × 12)"}</>
                  : undefined
              }
              className="col-span-2"
            >
              <Select value={f.billingCycle ?? ""} onChange={(e) => set("billingCycle", e.target.value)}>
                <option value="">— ยังไม่ระบุ —</option>
                <option value="perpetual">ถาวร (จ่ายครั้งเดียว)</option>
                <option value="annual">รายปี</option>
                <option value="monthly">เช่ารายเดือน</option>
              </Select>
            </Field>

            <Field
              label="License Key"
              hint={editing && f.hasLicenseKey ? "เว้นว่าง = ไม่เปลี่ยน" : undefined}
              className="col-span-2"
            >
              <Input
                value={licenseKeyInput}
                onChange={(e) => setLicenseKeyInput(e.target.value)}
                placeholder={editing && f.hasLicenseKey ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกคีย์"}
              />
            </Field>

            <Field label="ผู้ขาย (Vendor)"><Combobox value={f.vendorName ?? ""} onChange={(v) => set("vendorName", v)} options={vendorNames} placeholder="เลือก/พิมพ์ผู้ขาย" /></Field>
            <Field label="เบอร์ติดต่อ Vendor"><Input value={f.vendorContact ?? ""} onChange={(e) => set("vendorContact", e.target.value)} /></Field>

            <Field label="วันที่ซื้อครั้งแรก"><DatePicker value={f.purchaseDate} onChange={(v) => set("purchaseDate", v)} /></Field>
            <Field label="วันหมดอายุ"><DatePicker value={f.expiryDate} onChange={(v) => set("expiryDate", v)} /></Field>
            <Field
              label="ราคา/seat (บาท)"
              hint={
                f.pricePerSeat && f.totalSeats
                  ? `ยอดรวม ≈ ฿${(Number(f.pricePerSeat) * Number(f.totalSeats)).toLocaleString("th-TH", { maximumFractionDigits: 0 })} (${f.totalSeats} seat)`
                  : "ยอดรวมจะคำนวณให้อัตโนมัติ = ราคา/seat × จำนวน seat"
              }
            >
              <Input type="number" value={f.pricePerSeat ?? ""} onChange={(e) => set("pricePerSeat", e.target.value)} placeholder="เช่น 1050" />
            </Field>
            <Field label="แผนก">
              <Select value={f.departmentId ?? ""} onChange={(e) => set("departmentId", e.target.value || null)}>
                <option value="">-</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </Field>
            {/* col-span-2 — เป็นช่องที่ 7 (คี่) ของแถวครึ่งคอลัมน์ตั้งแต่ "ผู้ขาย" ลงมา ไม่งั้นจะเหลือ
                ช่องว่างข้าง ๆ ก่อนถึงแถว "หมายเหตุ" ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18) */}
            <Field label="ผูกกับอุปกรณ์เครื่องเดียว" className="col-span-2" hint="เฉพาะลิขสิทธิ์แบบ per-device เช่น dongle — ไม่กระทบการนับ seat">
              <Select value={f.assignedAsset ?? ""} onChange={(e) => set("assignedAsset", e.target.value || null)}>
                <option value="">— ไม่ผูก —</option>
                {computers.map((c) => <option key={c.id} value={c.id}>{c.assetId} {c.deviceName ? `— ${c.deviceName}` : ""}</option>)}
              </Select>
            </Field>
            <Field label="หมายเหตุ" className="col-span-2"><Textarea value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></Field>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
