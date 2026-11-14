"use client";

import { useRef, useState, useEffect, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, ChevronDown, ImagePlus, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { cn, formatDate } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { createSoftware, updateSoftware, uploadSoftwareLogo, removeSoftwareLogo, type SoftwareInput } from "@/lib/actions/software";
import { listSoftwarePublishers, listVendors } from "@/lib/actions/lookups";
import { annualCost, costBase, VAT_PERCENT } from "@/lib/software/annual-cost";
import { LICENSE_TYPE_PRESETS } from "@/lib/utils/software-license-types";
import { NX_DIALOG } from "@/components/design/design-actions";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/software/nx-software-dialogs.css";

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
  /** ราคาที่กรอกรวม VAT แล้ว */
  priceIncludesVat: boolean;
  notes: string | null;
  logoUrl?: string | null;
};

const SEAT_SOURCES = [
  { v: "", l: "บันทึกมือเท่านั้น" },
  { v: "edr", l: "เครื่องที่ติดตั้ง EDR" },
  { v: "m365_basic", l: "พนักงานที่ใช้ Microsoft 365 Basic" },
  { v: "m365_standard", l: "พนักงานที่ใช้ Microsoft 365 Standard" },
  { v: "license_keys", l: "คีย์ในคลังที่ผูกกับเครื่องแล้ว" },
];

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const EMPTY: SoftwareFormInit = {
  softwareName: "", publisher: "", version: "", licenseType: "", hasLicenseKey: false, totalSeats: null,
  vendorName: "", vendorContact: "", departmentId: null, assignedAsset: null, purchaseDate: "", expiryDate: "", purchasePrice: null,
  pricePerSeat: null, seatSource: "", parentLicenseId: null, billingCycle: "", priceIncludesVat: false, notes: "",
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
    // คิดราคา: ต่อที่นั่ง (pricePerSeat) หรือเหมาทั้งแพ็ก (purchasePrice) — ใบที่มีแต่ยอดรวมเปิดมาเป็นแบบเหมา
    priceMode: base.pricePerSeat == null && base.purchasePrice != null ? "flat" : "seat",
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
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    listSoftwarePublishers().then(setPublishers).catch(() => {});
    listVendors().then((vs) => setVendorNames(vs.map((v) => v.name))).catch(() => {});
  }, []);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (JSON.stringify(f) !== JSON.stringify(initialF) || licenseKeyInput !== "" || logoFile !== null);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  // ค่าใช้จ่ายต่อปีโดยประมาณ — ช่วยให้เห็นผลของ "รายเดือน vs รายปี" ทันทีตอนกรอก
  // สูตรอยู่ที่ lib/software/annual-cost.ts แหล่งเดียว (หน้ารายละเอียดลิขสิทธิ์ใช้ตัวเดียวกัน)
  const flat = f.priceMode === "flat";
  const costInput = {
    pricePerSeat: flat ? null : Number(f.pricePerSeat) || null,
    totalSeats: Number(f.totalSeats) || null,
    purchasePrice: flat ? Number(f.purchasePrice) || null : null,
    billingCycle: f.billingCycle,
    includesVat: f.priceIncludesVat,
  };
  const yearlyCost = annualCost(costInput);
  // ซื้อขาดไม่มี "ค่าใช้จ่ายรายปี" แต่ยังอยากบอกยอดที่จ่ายครั้งเดียว
  const oneTimeCost = f.billingCycle === "perpetual" ? costBase(costInput) || null : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.softwareName?.trim()) { setNameError("กรุณาระบุชื่อซอฟต์แวร์"); document.getElementById("sw-name")?.focus(); return; }
    setNameError("");
    const num = (v: unknown) => (v != null && `${v}` !== "" ? Number(v) : null);
    const payload: SoftwareInput = {
      softwareName: f.softwareName.trim(),
      publisher: f.publisher, version: f.version, licenseType: f.licenseType,
      licenseKey: licenseKeyInput.trim() ? licenseKeyInput.trim() : undefined,
      totalSeats: num(f.totalSeats), vendorName: f.vendorName, vendorContact: f.vendorContact,
      departmentId: f.departmentId ? Number(f.departmentId) : null,
      assignedAsset: f.assignedAsset ? Number(f.assignedAsset) : null,
      purchaseDate: f.purchaseDate || null,
      // ซื้อขาดไม่มีวันหมดอายุ — ช่องถูกปิดในฟอร์ม จึงไม่ส่งค่าที่ค้างอยู่ไปบันทึก
      expiryDate: f.billingCycle === "perpetual" ? null : f.expiryDate || null,
      // เหมาทั้งแพ็ก: ไม่มีราคาต่อที่นั่ง ยอดรวมคือราคาที่กรอก · ต่อที่นั่ง: server คูณจำนวนที่นั่งให้
      purchasePrice: flat ? num(f.purchasePrice) : null, pricePerSeat: flat ? null : num(f.pricePerSeat), seatSource: f.seatSource || null,
      parentLicenseId: f.parentLicenseId ? Number(f.parentLicenseId) : null,
      billingCycle: f.billingCycle || null,
      priceIncludesVat: !!f.priceIncludesVat,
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

  const hasLogo = !!(logoPreview || init?.logoUrl);
  const seats = Number(f.totalSeats) || 0;
  const perSeat = Number(f.pricePerSeat) || 0;
  // ยอดตามที่กรอก (ยังไม่หัก VAT) — ยอดก่อน VAT อยู่ใน yearlyCost/oneTimeCost
  const total = flat ? Number(f.purchasePrice) || 0 : seats * perSeat;
  const perpetual = f.billingCycle === "perpetual";
  const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 0 })}`;
  const moreSummary = [hasLogo && "มีโลโก้", (f.hasLicenseKey || licenseKeyInput.trim()) && "มีคีย์", f.departmentId && "ระบุแผนกเจ้าของ", f.assignedAsset && "ผูกเครื่อง", f.notes?.trim() && "มีหมายเหตุ"].filter(Boolean).join(" · ") || "ไม่บังคับ";
  const expiryText = perpetual ? "ไม่มีวันหมดอายุ" : f.expiryDate ? `หมดอายุ ${formatDate(f.expiryDate)}` : "ยังไม่ระบุวันหมดอายุ";

  return (
    <>
      {controlled ? null : editing ? (
        <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> แก้ไข
        </Button>
      ) : (
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> เพิ่มลิขสิทธิ์
        </Button>
      )}
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={cn(NX_DIALOG, "nxpw nxsf max-w-[720px]")}>
          <DialogHeader>
            <DialogTitle>{editing ? "แก้ไขลิขสิทธิ์" : "เพิ่มลิขสิทธิ์"}</DialogTitle>
            <DialogDescription>
              {editing ? [init?.softwareName, init?.version ? `แผน ${init.version}` : null].filter(Boolean).join(" · ") : "สิทธิ์ที่ซื้อ จำนวนที่นั่ง และอายุของสิทธิ์"}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="contents" noValidate>
            <section className="nxpw-sec">
              <div className="nxpw-sh">
                <h3>ซอฟต์แวร์</h3>
                {/* หน้าต่างใส่ข้อมูลได้ไม่หมด (คลังคีย์ / บัญชีที่นั่ง) — ทางไปหน้าเต็มของใบสิทธิ์ */}
                {editing && init?.id != null && (
                  <Link href={`/software/${init.id}`} className="nxsf-link">เปิดหน้าใบสิทธิ์ <ArrowRight className="nxpw-ico" aria-hidden="true" /></Link>
                )}
              </div>
              <Field label="ชื่อซอฟต์แวร์" required error={nameError} id="sw-name">
                <Input value={f.softwareName ?? ""} onChange={(e) => { set("softwareName", e.target.value); if (nameError) setNameError(""); }} placeholder="เช่น Adobe Acrobat Pro" />
              </Field>
              <div className="nxpw-g2">
                <Field label="ผู้ผลิต"><Combobox value={f.publisher ?? ""} onChange={(v) => set("publisher", v)} options={publishers} placeholder="เลือกหรือพิมพ์ผู้ผลิต" aria-label="ผู้ผลิต" /></Field>
                <Field label="รุ่น / ชื่อแผน"><Input value={f.version ?? ""} onChange={(e) => set("version", e.target.value)} placeholder="เช่น Basic, Pro, 2021" /></Field>
              </div>
              <Field label="ประเภทลิขสิทธิ์" hint="ได้สิทธิ์มาแบบไหน เช่น Subscription, OEM, Volume">
                <Combobox
                  value={f.licenseType ?? ""}
                  onChange={(v) => set("licenseType", v)}
                  options={[...LICENSE_TYPE_PRESETS, ...licenseTypes]}
                  placeholder="เลือกหรือพิมพ์ใหม่…"
                  aria-label="ประเภทลิขสิทธิ์"
                />
              </Field>
            </section>

            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>สิทธิ์และการนับ</h3></div>
              <div className="nxpw-g2">
                <Field label="จำนวนที่นั่งที่ซื้อ" hint="เว้นว่าง = ไม่ได้ระบุจำนวนสิทธิ์">
                  <Input type="number" min={0} value={f.totalSeats ?? ""} onChange={(e) => set("totalSeats", e.target.value)} placeholder="เช่น 25" />
                </Field>
                <Field label="นับที่นั่งที่ใช้จาก" hint="ที่นั่งที่บันทึกมือจะถูกนับเพิ่มเสมอ">
                  <Select value={f.seatSource ?? ""} onChange={(e) => set("seatSource", e.target.value)}>
                    {SEAT_SOURCES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
                  </Select>
                </Field>
              </div>
              {parentOptions.length > 0 && (
                <Field label="เป็นแผนย่อยของ" hint="ใช้กับซับสคริปชันที่ซื้อหลายแผน เช่น Microsoft 365 Basic + Standard หน้าทะเบียนจะรวมเป็นใบเดียว">
                  <Select value={f.parentLicenseId ?? ""} onChange={(e) => set("parentLicenseId", e.target.value ? Number(e.target.value) : null)}>
                    <option value="">ไม่ใช่แผนย่อยของใบไหน</option>
                    {parentOptions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                  </Select>
                </Field>
              )}
            </section>

            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>สัญญาและราคา</h3></div>
              {/* รอบการจ่าย — คนละเรื่องกับ "ประเภทลิขสิทธิ์" ข้างบน (ได้สิทธิ์มายังไง) ตัวนี้บอกว่าจ่ายเป็นรอบยังไง ใช้คิดค่าใช้จ่ายต่อปี */}
              <Field label="รอบการจ่าย" group>
                <div className="nxsf-seg full">
                  {([["", "ยังไม่ระบุ"], ["perpetual", "ซื้อขาด"], ["annual", "รายปี"], ["monthly", "รายเดือน"]] as const).map(([v, l]) => (
                    <button key={v} type="button" aria-pressed={(f.billingCycle ?? "") === v} onClick={() => set("billingCycle", v)}>{l}</button>
                  ))}
                </div>
              </Field>
              <div className="nxpw-g2">
                <Field label="วันเริ่มสิทธิ์ (วันที่ซื้อ)"><DatePicker value={f.purchaseDate} onChange={(v) => set("purchaseDate", v)} /></Field>
                <Field label="วันหมดอายุ" hint={perpetual ? "ซื้อขาด ไม่มีวันหมดอายุ" : undefined}>
                  <DatePicker value={perpetual ? "" : f.expiryDate} onChange={(v) => set("expiryDate", v)} disabled={perpetual} />
                </Field>
                <Field label="คิดราคา" group>
                  <div className="nxsf-seg full">
                    {([["seat", "ต่อที่นั่ง"], ["flat", "เหมาทั้งแพ็ก"]] as const).map(([v, l]) => (
                      <button key={v} type="button" aria-pressed={f.priceMode === v} onClick={() => set("priceMode", v)}>{l}</button>
                    ))}
                  </div>
                </Field>
                {flat ? (
                  <Field label="ราคาทั้งแพ็ก (บาท)" hint={f.billingCycle === "monthly" ? "ต่อเดือน" : f.billingCycle === "annual" ? "ต่อปี" : undefined}>
                    <Input type="number" min={0} value={f.purchasePrice ?? ""} onChange={(e) => set("purchasePrice", e.target.value)} placeholder="เช่น 12000" />
                  </Field>
                ) : (
                  <Field label="ราคาต่อที่นั่ง (บาท)" hint={f.billingCycle === "monthly" ? "ราคาต่อเดือน" : f.billingCycle === "annual" ? "ราคาต่อปี" : undefined}>
                    <Input type="number" min={0} value={f.pricePerSeat ?? ""} onChange={(e) => set("pricePerSeat", e.target.value)} placeholder="เช่น 1050" />
                  </Field>
                )}
              </div>
              <label className="nxsf-vat">
                <input type="checkbox" checked={!!f.priceIncludesVat} onChange={(e) => set("priceIncludesVat", e.target.checked)} />
                <span>ราคานี้รวม VAT แล้ว<small>ระบบหัก VAT {VAT_PERCENT}% ออกก่อนคิดค่าใช้จ่ายต่อปี</small></span>
              </label>
              {total > 0 && (
                <div className="nxsf-sum" aria-live="polite">
                  <span>ยอดรวม <b>{baht(total)}</b> ({flat ? `เหมา${seats ? ` ${seats} ที่นั่ง · เฉลี่ย ${baht(total / seats)} ต่อที่นั่ง` : "ทั้งแพ็ก"}` : `${seats} ที่นั่ง × ${baht(perSeat)}`}){f.priceIncludesVat && " รวม VAT"}</span>
                  {oneTimeCost != null
                    ? <span>จ่ายครั้งเดียว ไม่นับเป็นค่าใช้จ่ายประจำปี</span>
                    : yearlyCost != null
                      ? <span>ค่าใช้จ่ายต่อปี <b>{baht(yearlyCost)}</b>{f.billingCycle === "monthly" && " (รายเดือน × 12)"} ก่อน VAT</span>
                      : <span>เลือกรอบการจ่ายเพื่อคิดค่าใช้จ่ายต่อปี</span>}
                </div>
              )}
            </section>

            <section className="nxpw-sec">
              <div className="nxpw-sh"><h3>ผู้ขาย</h3></div>
              <div className="nxpw-g2">
                <Field label="ผู้ขาย"><Combobox value={f.vendorName ?? ""} onChange={(v) => set("vendorName", v)} options={vendorNames} placeholder="เลือกหรือพิมพ์ผู้ขาย" aria-label="ผู้ขาย" /></Field>
                <Field label="เบอร์ติดต่อผู้ขาย"><Input value={f.vendorContact ?? ""} onChange={(e) => set("vendorContact", e.target.value)} /></Field>
              </div>
            </section>

            <section className="nxpw-sec">
              <button type="button" className="nxpw-dis slim" aria-expanded={moreOpen} onClick={() => setMoreOpen((v) => !v)}>
                <span className="a"><b>โลโก้ คีย์ แผนกเจ้าของ และหมายเหตุ</b><small>{moreSummary}</small></span>
                <ChevronDown className="nxpw-ico" aria-hidden="true" />
              </button>
              {moreOpen && (
                <div className="nxsf-fold">
                  {/* โลโก้ — ลากวาง / วางจากคลิปบอร์ด / คลิกเลือก */}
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
                            if (init?.id) start(async () => { const r = await removeSoftwareLogo(init.id!); if (r.ok) router.refresh(); });
                          }}>
                          <Trash2 className="h-4 w-4" /> ลบ
                        </Button>
                      )}
                    </div>
                  </div>

                  <Field label="คีย์ลิขสิทธิ์" hint={editing && f.hasLicenseKey ? "เว้นว่าง = ไม่เปลี่ยน · คีย์หลายอันให้เพิ่มในคลังคีย์ของใบสิทธิ์" : "คีย์หลายอันให้เพิ่มในคลังคีย์ของใบสิทธิ์แทน"}>
                    <Input
                      value={licenseKeyInput}
                      onChange={(e) => setLicenseKeyInput(e.target.value)}
                      placeholder={editing && f.hasLicenseKey ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกคีย์"}
                    />
                  </Field>
                  <div className="nxpw-g2">
                    <Field label="แผนกเจ้าของ">
                      <Select value={f.departmentId ?? ""} onChange={(e) => set("departmentId", e.target.value || null)}>
                        <option value="">ไม่ระบุ</option>
                        {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                      </Select>
                    </Field>
                    <Field label="ผูกกับเครื่องเดียว" hint="เฉพาะลิขสิทธิ์รายเครื่อง เช่น dongle ไม่มีผลต่อการนับที่นั่ง">
                      <Select value={f.assignedAsset ?? ""} onChange={(e) => set("assignedAsset", e.target.value || null)}>
                        <option value="">ไม่ผูก</option>
                        {computers.map((c) => <option key={c.id} value={c.id}>{c.assetId} {c.deviceName ? `— ${c.deviceName}` : ""}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <Field label="หมายเหตุ"><Textarea value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={2} /></Field>
                </div>
              )}
            </section>

            <div className="nxpw-foot">
              <div className="nxpw-out">
                {nameError ? (
                  <span className="no">ยังขาดชื่อซอฟต์แวร์</span>
                ) : (
                  <>
                    <span>{seats > 0 ? <><b>{seats}</b> ที่นั่ง</> : "ไม่ได้ระบุจำนวนสิทธิ์"}</span>
                    {yearlyCost != null && total > 0 && <span><b>{baht(yearlyCost)}</b> ต่อปี</span>}
                    <span>{expiryText}</span>
                  </>
                )}
              </div>
              <div className="nxpw-acts">
                <Button type="button" variant="outline" onClick={() => guardClose(false, setOpen)} disabled={pending}>ยกเลิก</Button>
                <Button type="submit" variant="primary" loading={pending}>{editing ? "บันทึกการแก้ไข" : "เพิ่มลิขสิทธิ์"}</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
