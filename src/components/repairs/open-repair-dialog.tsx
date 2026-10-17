"use client";

import { VendorNameHint } from "@/components/vendors/vendor-name-hint";
import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check, ImagePlus, X } from "lucide-react";
import { RepairCountBadge } from "@/components/assets/repair-count-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { focusFirstError } from "@/lib/focus-first-error";
import { Textarea } from "@/components/ui/textarea";
import { listCategories, listVendors, listHandedOverByNames, searchEmployees, searchItTechnicians, getRepairAssetExtras } from "@/lib/actions/lookups";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { openRepair } from "@/lib/actions/repairs";
import { VisitFields, emptyVisitForm, validateVisitForm, submitVisitForm, type VisitForm, type VendorOption } from "@/components/maintenance/visit-fields";
import { uploadRepairAttachment } from "@/lib/actions/media";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import type { ClaimOutcome } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

type Cat = { id: number; code: string; nameTh: string };
type Found = { id: number; assetId: string; label: string; serialNo?: string | null; ipAddress?: string | null; user?: string | null; repairCount?: number; hasComponents?: boolean };
type WorkType = "internal" | "repair" | "claim" | "visit";

export function OpenRepairDialog({
  categories: categoriesProp,
  prefillAsset,
  defaultType,
  triggerLabel,
  triggerVariant = "primary",
  triggerClassName,
  vendorNames: vendorNamesProp,
  vendors: vendorsProp,
  departments = [],
  open: openProp,
  onOpenChange,
  hideTrigger = false,
  defaultSymptom,
  onCreated,
}: {
  /** ไม่ส่ง = ดึงเองตอนเปิด dialog (ไม่ต้องร้อย prop ผ่านทุกหน้าหมวดอุปกรณ์) */
  categories?: Cat[];
  prefillAsset?: { id: number; assetId: string; label: string };
  defaultType?: "repair" | "claim" | "internal";
  triggerLabel?: string;
  triggerVariant?: "primary" | "ghost";
  triggerClassName?: string;
  vendorNames?: string[];
  /** ต้องมี id ด้วย ไม่ใช่แค่ชื่อ — โหมด on-site ใช้ resolve vendorId ให้ใบงานผูกกับ Vendor จริง */
  vendors?: VendorOption[];
  /** ของกลางที่เป็นของแผนกแต่ไม่สังกัดใครสักคน (เช่น ปริ้นเตอร์ใช้ร่วมกัน) — เลือกแผนกได้โดยไม่ต้องมีผู้ส่งเป็นคน */
  departments?: { id: number; name: string }[];
  /** โหมดควบคุมจากภายนอก — ใช้เมื่อเปิดจากเมนู "…" แทนปุ่มในตัว (คู่กับ hideTrigger) */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** ไม่ต้อง render ปุ่ม trigger ในตัว (ผู้เรียกมีปุ่ม/เมนูของตัวเองแล้ว) */
  hideTrigger?: boolean;
  /** เติมช่อง "อาการ" ให้ตอนเปิดไดอะล็อก (เช่น เปิดจากข้อตรวจ PM ที่ไม่ผ่าน) — ช่างยังแก้เองได้ */
  defaultSymptom?: string;
  /** เรียกหลังเปิดใบซ่อมสำเร็จ (ใบซ่อมเครื่อง ไม่รวมโหมดช่างเข้าหน้างาน) — ผู้เรียกใช้ผูกใบกับต้นเรื่องของมัน */
  onCreated?: (ticket: { id: number; ticketNo: string }) => void;
}) {
  const router = useRouter();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (o: boolean) => { setOpenState(o); onOpenChange?.(o); };
  // หน้าที่มีข้อมูลอยู่แล้วส่งมาเป็น prop ได้ (ไม่ต้องยิงซ้ำ) ที่เหลือดึงเองตอนเปิด
  const [lookups, setLookups] = useState<{ categories: Cat[]; vendors: VendorOption[] } | null>(null);
  const categories = categoriesProp ?? lookups?.categories ?? [];
  const vendors = vendorsProp ?? lookups?.vendors ?? [];
  const vendorNames = vendorNamesProp ?? vendors.map((v) => v.name);
  const needsLookups = !categoriesProp || !vendorsProp;

  useEffect(() => {
    if (!open || !needsLookups || lookups) return;
    let active = true;
    (async () => {
      const [cats, vs] = await Promise.all([listCategories(), listVendors()]);
      if (active) setLookups({ categories: cats, vendors: vs });
    })();
    return () => { active = false; };
  }, [open, needsLookups, lookups]);
  const [pending, start] = useTransition();
  // ตัวกรองหมวดช่วยแคบผลค้นหาเท่านั้น (optional) — ไม่บังคับเลือกก่อนค้นหาเหมือนเดิมอีกต่อไป เพราะ
  // AssetPicker ค้นทุกหมวดพร้อมกันได้อยู่แล้ว (docs/adr/0008-asset-picker-owns-search-and-scan.md)
  const [cat, setCat] = useState("");
  const [picked, setPicked] = useState<Found | null>(prefillAsset ?? null);
  const [type, setType] = useState<WorkType>(defaultType ?? "repair");
  const [vendorName, setVendorName] = useState("");
  // ผู้ซ่อม (IT) ตอน "ซ่อมภายใน" — เดิมเป็นช่องพิมพ์อิสระผูกกับรายชื่อที่เคยมีคนพิมพ์มาก่อน (ปนช่างร้าน
  // นอกจาก MaintenanceVisit + คำพิมพ์ผิดสะสม) เปลี่ยนเป็นเลือกจากทะเบียนพนักงานแผนก IT ที่มีบัญชี
  // ล็อกอินเท่านั้น (searchItTechnicians) ตามคำขอผู้ใช้ 2569-09-05 — เลือกได้อย่างเดียว พิมพ์เองไม่ได้
  const [technicianEmp, setTechnicianEmp] = useState<Emp | null>(null);
  const [cost, setCost] = useState("");
  const [expected, setExpected] = useState("");
  const [symptom, setSymptom] = useState("");
  const [claimRef, setClaimRef] = useState("");
  const [claimOutcome, setClaimOutcome] = useState<ClaimOutcome>("pending");
  const [replacementSerial, setReplacementSerial] = useState("");
  const [handedOverBy, setHandedOverBy] = useState<Emp | null>(null);
  const [handedOverDeptId, setHandedOverDeptId] = useState("");
  const [handedOverByNames, setHandedOverByNames] = useState<string[]>([]);
  // เช็ค open ก่อนยิง — component นี้ mount ต่อแถวที่มี action ส่งซ่อม (เป็นสิบ/ร้อยแถวในหน้ารายการ)
  // ยิงตอน mount เฉยๆ (deps ว่าง) จะทำให้ทุกแถวยิง server action พร้อมกันทั้งที่ dialog ยังไม่เปิดเลย
  useEffect(() => { if (!open) return; listHandedOverByNames().then(setHandedOverByNames).catch(() => {}); }, [open]);
  // เติมอาการตั้งต้นทุกครั้งที่เปิด (reset() ล้างช่องตอนปิด) — ไม่ทับถ้าผู้ใช้พิมพ์ไว้แล้ว
  useEffect(() => { if (open && defaultSymptom) setSymptom((cur) => cur || defaultSymptom); }, [open, defaultSymptom]);
  // "ผู้ส่งซ่อม" มักไม่ใช่พนักงานในระบบ (เช่น ญาติผู้ป่วย/บุคคลภายนอก) — searchEmployees อย่างเดียวหาไม่เจอ
  // ต้องรวมชื่อ free-text ที่เคยพิมพ์เองไว้ก่อนเข้าด้วย ไม่งั้นพิมพ์ชื่อเดิมซ้ำทุกใบซ่อม
  async function searchHandedOverBy(query: string): Promise<Emp[]> {
    const emps = await searchEmployees(query);
    const q = query.trim().toLowerCase();
    const historyMatches = handedOverByNames
      .filter((n) => (!q || n.toLowerCase().includes(q)) && !emps.some((e) => e.fullName === n))
      .map((n) => ({ id: null, fullName: n, department: null, custom: true }));
    return [...emps, ...historyMatches];
  }
  // เลือกผู้ส่งซ่อมแล้วดึงแผนกมาเติมให้อัตโนมัติ (ผู้ใช้แจ้ง 2569-09-03 ว่าช่องนี้ไม่เคยตามชื่อที่เลือกเลยทุกจุด
  // ในระบบ) — ผู้ส่งซ่อม custom/free-text (ญาติผู้ป่วย ฯลฯ) ไม่มีแผนกอยู่แล้ว ปล่อยว่างตามเดิม ไม่ต้องเช็คแยก
  function pickHandedOverBy(e: Emp | null) {
    setHandedOverBy(e);
    const dept = e?.department ? departments.find((d) => d.name === e.department) : undefined;
    if (dept) setHandedOverDeptId(String(dept.id));
  }
  const [intakeSignature, setIntakeSignature] = useState<string | null>(null);
  const [visitForm, setVisitForm] = useState<VisitForm>(emptyVisitForm);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const isVisit = type === "visit";

  // เลือกเครื่องจาก AssetPicker แล้ว (พิมพ์ค้นหาหรือสแกนก็เข้าทางนี้ทางเดียวกัน) — AssetHit ไม่มี
  // repairCount/hasComponents/serialNo/ipAddress (เป็นข้อมูลเฉพาะหน้านี้ ไม่ยัดเข้า AssetHit กลาง
  // ที่ใช้ร่วมกับอีก 4 จุด) ต้องดึงเพิ่มเองทุกครั้งหลังเลือก — docs/adr/0008-asset-picker-owns-search-and-scan.md
  async function handlePick(asset: AssetHit) {
    setPicked({ id: asset.id, assetId: asset.assetId, label: asset.label, user: asset.user });
    const extra = await getRepairAssetExtras(asset.id);
    if (extra) setPicked((p) => (p && p.id === asset.id ? { ...p, ...extra } : p));
  }

  // สร้าง/เคลียร์ object URL preview ให้ตรงกับ photos ปัจจุบันเสมอ
  useEffect(() => {
    const urls = photos.map((f) => URL.createObjectURL(f));
    setPhotoPreviews(urls);
    return () => { urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [photos]);

  function addPhotos(list: FileList) {
    setPhotos((p) => [...p, ...Array.from(list)]);
  }
  function removePhoto(i: number) {
    setPhotos((p) => p.filter((_, idx) => idx !== i));
  }

  function reset() {
    setCat(""); setPicked(prefillAsset ?? null); setType(defaultType ?? "repair");
    setVendorName(""); setTechnicianEmp(null); setCost(""); setExpected(""); setSymptom("");
    setClaimRef(""); setClaimOutcome("pending"); setReplacementSerial(""); setErrors({});
    setHandedOverBy(null); setHandedOverDeptId(""); setIntakeSignature(null);
    setVisitForm(emptyVisitForm());
    setPhotos([]);
  }

  const isDirty = open && (
    picked !== (prefillAsset ?? null) ||
    type !== (defaultType ?? "repair") ||
    vendorName !== "" ||
    technicianEmp !== null ||
    cost !== "" ||
    expected !== "" ||
    symptom !== (defaultSymptom ?? "") ||
    claimRef !== "" ||
    claimOutcome !== "pending" ||
    replacementSerial !== "" ||
    handedOverBy !== null ||
    handedOverDeptId !== "" ||
    intakeSignature !== null ||
    JSON.stringify(visitForm) !== JSON.stringify(emptyVisitForm()) ||
    photos.length > 0
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { setOpen(v); if (!v) reset(); };

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!picked) next.picked = "กรุณาเลือกเครื่องก่อน — พิมพ์ค้นหาหรือกดสแกน";
    if (!isVisit && !symptom.trim()) next.symptom = "กรุณากรอกอาการ/รายละเอียดปัญหา";
    if (isVisit) {
      const err = validateVisitForm(visitForm);
      if (err) next.visitForm = err;
    }
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    // validate() กันไว้แล้วว่า picked ไม่ null (คืน error ถ้าไม่มี) — TS มองไม่เห็นผ่าน closure ของ
    // start() จึง narrow เองไม่ได้ ยืนยันด้วยมือแทน
    const asset = picked!;
    start(async () => {
      // ช่างเข้าหน้างาน (on-site) → คนละตารางกับใบซ่อม (MaintenanceVisit ไม่ใช่ RepairTicket)
      // ใช้ฟอร์ม + ตัวส่งข้อมูลชุดเดียวกับหน้า /maintenance เพื่อให้ใบงานที่ได้เหมือนกันทุกฟิลด์
      if (isVisit) {
        const r = await submitVisitForm(asset.id, visitForm, vendors);
        if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
        if (r.warn) toast.warning(r.warn);
        else toast.success("บันทึกการเข้าซ่อมแล้ว");
        setOpen(false); reset(); router.refresh();
        return;
      }
      const r = await openRepair({
        assetId: asset.id, type, vendorName: vendorName || null, technicianName: technicianEmp?.fullName || null, symptom: symptom || null,
        estimatedCost: cost ? Number(cost) : null, expectedReturn: expected || null,
        ...(type === "claim" ? { claimRef: claimRef || null, claimOutcome, replacementSerial: replacementSerial || null } : {}),
        handedOverByEmployeeId: handedOverBy?.id ?? null,
        handedOverByName: handedOverBy?.id ? null : handedOverBy?.fullName || null,
        handedOverDepartmentId: handedOverDeptId ? Number(handedOverDeptId) : null,
        signatureDataUrl: intakeSignature,
      });
      if (r.ok) {
        let uploadFail = false;
        if (r.id) {
          for (const file of photos) {
            const fd = new FormData(); fd.append("file", file);
            const up = await uploadRepairAttachment(r.id, fd, "photo");
            if (!up.ok) uploadFail = true;
          }
        }
        if (uploadFail) toast.warning("เปิดใบซ่อมแล้ว แต่แนบรูปบางส่วนไม่สำเร็จ");
        else toast.success(`เปิดใบงาน ${r.ticketNo}`);
        if (r.id && r.ticketNo) onCreated?.({ id: r.id, ticketNo: r.ticketNo });
        setOpen(false); reset(); router.refresh();
      } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      {!hideTrigger && (
        <Button variant={triggerVariant} size="sm" className={triggerClassName ?? "gap-1.5 text-xs"} onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "เปิดใบงานซ่อม"}
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader><DialogTitle>เปิดใบงานซ่อม / เคลม / บันทึกช่างเข้าซ่อม</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            {/* มีเครื่องมาแล้ว (เปิดจากหน้าอุปกรณ์) ไม่ต้องถามหมวดเพื่อค้นหาอีก */}
            <div className={prefillAsset ? "grid gap-3" : "grid grid-cols-1 gap-3 sm:grid-cols-2"}>
              {/* คำอธิบายอยู่ใน hint ไม่ใช่ใน label — label ยาวจะตัดเป็น 2 บรรทัดแล้วดันช่องนี้ต่ำกว่า
                  ช่อง "งาน" ที่อยู่ข้างกัน 22px (hint อยู่ใต้ control จึงไม่กระทบระดับของช่อง) */}
              {!prefillAsset && (
                <Field label="ประเภทอุปกรณ์" hint="ไม่บังคับ — ช่วยแคบผลค้นหา">
                  <Select value={cat} onChange={(e) => { setCat(e.target.value); setPicked(null); }}>
                    <option value="">— ทุกหมวด —</option>
                    {categories.map((c) => <option key={c.code} value={c.id}>{c.code} · {c.nameTh}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="งาน">
                <Select value={type} onChange={(e) => setType(e.target.value as WorkType)}>
                  <option value="internal">ซ่อมภายใน (ทีม IT ทำเอง)</option>
                  <option value="repair">ส่งซ่อมภายนอก</option>
                  <option value="claim">เคลมประกัน</option>
                  <option value="visit">ช่างเข้าหน้างาน (on-site)</option>
                </Select>
              </Field>
            </div>

            {/* กล่องเคลม — ย้ายขึ้นมาติดกับ Select "งาน" (DESIGN.md §7: ฟิลด์ที่ถูกเปิดโดยตัวเลือกข้อ 1
                ต้องอยู่ติดกันทันที เดิมอยู่ท้ายสุดหลังอาการ/รูป/ผู้ส่งซ่อม/ลายเซ็น) */}
            {type === "claim" && (
              <FormPanel tone="violet" title="ข้อมูลการเคลมประกัน">
                <Field label="เลขอ้างอิงเคลม (Claim Ref)"><Input value={claimRef} onChange={(e) => setClaimRef(e.target.value)} /></Field>
                {/* เหลือแค่ 3 ค่า (สถานะอนุมัติเคลมกับร้าน) ตรงกับ CLAIM_OUTCOMES ใน repair-edit-dialog.tsx
                    เดิมมี "เปลี่ยนเครื่อง/ชิ้นส่วน"/"ซ่อมภายใต้ประกัน" ปนอยู่ด้วย ซึ่งเป็นคำถามคนละมิติ
                    กับ "ผลการซ่อม" (RepairOutcome) — ผลลัพธ์ทางกายภาพจริงกรอกตอน "รับคืน" แทน
                    (ดู docs/adr/0006-unify-repair-resolution-vocabulary.md + CONTEXT.md) */}
                <Field label="ผลเคลม (สถานะอนุมัติกับร้าน)"
                  hint="แค่สถานะคุยกับร้าน — ผลลัพธ์จริงกับอุปกรณ์ (ซ่อมได้/เปลี่ยนใหม่/ซ่อมไม่ได้) กรอกตอน &quot;รับคืน&quot; แทน">
                  <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value as ClaimOutcome)}>
                    <option value="pending">รอผล</option>
                    <option value="approved">อนุมัติ</option>
                    <option value="rejected">ปฏิเสธ</option>
                  </Select>
                </Field>
                <Field label="S/N เครื่อง/ชิ้นส่วนที่ได้เปลี่ยนมา (ถ้ามี)"><Input value={replacementSerial} onChange={(e) => setReplacementSerial(e.target.value)} spellCheck={false} autoCapitalize="off" /></Field>
              </FormPanel>
            )}

            {!picked && (
              <Field label="เลือกเครื่อง" error={errors.picked} id="f-picked">
                <AssetPicker
                  categoryId={cat ? Number(cat) : undefined}
                  placeholder="ค้นหา Asset ID, ชื่อ, serial... (หรือกดสแกน)"
                  onPick={handlePick}
                  renderMeta={(r) => <>{r.category}{r.user ? ` · ${r.user}` : ""}</>}
                />
              </Field>
            )}

            {picked && (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary">{picked.assetId}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{picked.label}</span>
                      <RepairCountBadge n={picked.repairCount ?? 0} />
                    </div>
                    {(picked.serialNo || picked.ipAddress || picked.user) && (
                      <p className="mt-0.5 text-2xs text-muted-foreground">
                        {[picked.serialNo && `S/N: ${picked.serialNo}`, picked.ipAddress && `IP: ${picked.ipAddress}`, picked.user && `ผู้ใช้: ${picked.user}`].filter(Boolean).join("  ·  ")}
                      </p>
                    )}
                  </div>
                  {/* type="button" สำคัญมาก — ปุ่มนี้อยู่ใน <form onSubmit={submit}> ถ้าไม่ระบุ type
                      เบราว์เซอร์ถือเป็น submit: กดแล้ว setPicked(null) ถูกคิวไว้ แต่ submit ยิงในจังหวะ
                      เดียวกันโดยยังปิดทับ picked ตัวเก่าอยู่ → เปิดใบซ่อมให้ "เครื่องที่กำลังจะเปลี่ยนทิ้ง"
                      จริง ๆ (ลำดับที่คนทำกันคือ เลือกเครื่อง → พิมพ์อาการ → เพิ่งรู้ว่าเลือกผิด → กดเปลี่ยน
                      ซึ่งตอนนั้นข้อมูลครบพอให้ผ่าน validation แล้ว) — เจอตอนรีวิวมือถือ 2569-08-30
                      เพิ่มพื้นที่กดเป็น 44px ด้วย ปุ่มนี้เดิมสูงราว 19px อยู่มุมขวาบนพอดีที่นิ้วโป้งลง */}
                  <button type="button" onClick={() => setPicked(null)} className="-mr-2 inline-flex min-h-[44px] shrink-0 touch-manipulation items-center px-2 text-xs text-muted-foreground hover:text-foreground sm:mr-0 sm:min-h-0 sm:px-0">เปลี่ยน</button>
                </div>
                {/* เตือนก่อนเปิดใบซ่อมทั้งเครื่อง — ถ้าจริงๆ แล้วปัญหามาจากชิ้นส่วนเดียว (SSD/RAM/...) ควรเปิดจาก
                    การ์ด "ชิ้นส่วนคอมพิวเตอร์ (BOM)" ที่หน้าอุปกรณ์แทน เพราะจะได้ผูก S/N เก่า→ใหม่ + ประวัติเคลม
                    ให้อัตโนมัติ ใบที่เปิดจากตรงนี้ (ทั้งเครื่อง) ทำแบบนั้นย้อนหลังไม่ได้ */}
                {picked.hasComponents && !isVisit && (
                  <div className="rounded-xl border border-warm/30 bg-warm/5 px-3 py-2 text-xs text-muted-foreground">
                    เครื่องนี้มีชิ้นส่วนที่ติดตามแยกอยู่ (เช่น SSD/RAM) — ถ้าจะเปลี่ยนเฉพาะชิ้นส่วน แนะนำเปิดใบซ่อมจากการ์ด
                    &quot;ชิ้นส่วนคอมพิวเตอร์ (BOM)&quot; ที่{" "}
                    <a href={`/assets/item/${picked.assetId}`} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
                      หน้าอุปกรณ์
                    </a>{" "}
                    แทน จะได้บันทึก S/N เก่า→ใหม่ให้อัตโนมัติ
                  </div>
                )}
                {isVisit ? (
                  <div id="f-visitForm">
                    {errors.visitForm && <p className="mb-1.5 text-2xs text-destructive">{errors.visitForm}</p>}
                    <VisitFields value={visitForm} onChange={setVisitForm} vendorNames={vendorNames} />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {type !== "internal" && (
                      <Field label="ร้าน / ศูนย์ซ่อม"><Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate /><VendorNameHint value={vendorName} options={vendorNames} onPick={setVendorName} /></Field>
                    )}
                    {type === "internal" && (
                      <Field label="ผู้ซ่อม (IT)">
                        <EmployeeCombobox value={technicianEmp} onChange={setTechnicianEmp} search={searchItTechnicians} allowCustom={false} placeholder="เลือกเจ้าหน้าที่ IT..." />
                      </Field>
                    )}
                    <Field label="ค่าซ่อม / ค่าอะไหล่ (ประมาณ)"><Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
                    {type !== "internal" && (
                      // sm:col-span-2 — เป็นช่องที่ 3 ของแถว (ร้าน/ศูนย์ซ่อม + ค่าซ่อม + วันที่นี้)
                      // ไม่งั้นจะเหลือช่องว่างข้าง ๆ ไม่สมมาตร (ผู้ใช้แจ้ง 2569-09-18)
                      <Field label="คาดว่าจะได้คืน" className="sm:col-span-2"><DatePicker value={expected} onChange={setExpected} /></Field>
                    )}
                  </div>
                )}
                {isVisit && (
                  <p className="text-xs text-muted-foreground">
                    เพิ่มรอบเข้างาน/อะไหล่/ค่าใช้จ่าย และให้ช่างคนถัดไปเซ็นเพิ่ม ทำต่อได้ที่ใบงานหลังบันทึกแล้ว
                  </p>
                )}
                {!isVisit && (
                  <>
                    <Field label="อาการ / รายละเอียด" required error={errors.symptom} id="f-symptom"><Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} /></Field>
                    <Field label="แนบรูป (ไม่บังคับ)">
                      <div className="flex flex-wrap gap-2">
                        {photos.map((_, i) => (
                          <div key={i} className="group relative h-16 w-16 overflow-hidden rounded-lg border border-border">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photoPreviews[i]} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                            <button
                              type="button"
                              aria-label={`ลบรูปที่ ${i + 1}`}
                              onClick={() => removePhoto(i)}
                              className="absolute right-0.5 top-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm hover:text-destructive"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-2xs text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary">
                          <ImagePlus className="h-5 w-5" />
                          เพิ่มรูป
                          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) addPhotos(e.target.files); e.target.value = ""; }} />
                        </label>
                      </div>
                    </Field>
                    {/* หลักฐาน ISO ว่าใครส่งเครื่องมาซ่อม/แผนกไหน — ทั้งหมดออปชัน ไม่บังคับ กันบล็อกงานด่วน */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Field label="ผู้ส่งซ่อม (ถ้ามี)">
                        <EmployeeCombobox value={handedOverBy} onChange={pickHandedOverBy} placeholder="เลือกหรือพิมพ์ชื่อผู้ส่งซ่อม..." search={searchHandedOverBy} />
                      </Field>
                      {departments.length > 0 && (
                        <Field label="แผนก (ถ้ามี)">
                          <Select value={handedOverDeptId} onChange={(e) => setHandedOverDeptId(e.target.value)}>
                            <option value="">— ไม่ระบุ —</option>
                            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </Select>
                        </Field>
                      )}
                    </div>
                    <Field label="ลายเซ็นผู้ส่งซ่อม (ถ้ามี)">
                      <SignaturePad onSave={setIntakeSignature} />
                      {intakeSignature && <p className="mt-1 text-2xs text-primary">บันทึกลายเซ็นแล้ว</p>}
                    </Field>
                  </>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>{isVisit ? "บันทึกการเข้าซ่อม" : "เปิดใบงาน"}</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
