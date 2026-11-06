"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Printer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  createAsset, createAssetsBulk, nextAssetId, getAddAssetFormData, checkAssetIp,
  updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail, updatePrinterDetail, updateTvDetail,
} from "@/lib/actions/assets";
import { addBatteryReplacement } from "@/lib/actions/ups-battery";
import { ipv4FormatError } from "@/lib/assets/ip-format";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError, focusFieldByKey } from "@/lib/focus-first-error";
import type { ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { assetFieldFlags } from "./asset-field-flags";
import { AssetForm, type FieldOptions, type CustomFieldDef } from "./asset-form";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/lib/assets/asset-form-types";
import { assetIdTaken } from "@/lib/actions/assets";
import { incrementAssetId, usesDeptAssetId } from "@/lib/asset-id";
import { missingRequiredFields, type MissingField } from "@/lib/assets/required-check";
import { useFormDraft } from "@/lib/use-form-draft";
import { carryOverFields, readPrefill } from "@/lib/assets/asset-prefill";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";

/** ช่องบังคับที่เป็น dropdown ปิด (native <Select>) — ข้อความ error ใช้ "กรุณาเลือก..." แทน "กรุณากรอก..."
 * ให้ตรงกับวิธีที่ผู้ใช้ต้องโต้ตอบกับช่องนั้นจริง (ตามกติกา error-clarity ของฟอร์มอื่นในระบบ) */
const SELECT_LIKE_KEYS = new Set(["siteId", "location", "status"]);

/** MissingField[] (จาก missingRequiredFields + เช็คเพิ่มของไฟล์นี้) → Record<key, message> ให้
 * <FormErrorSummary>/<Field error> ใช้ร่วมกัน — ต้องเป็นฟังก์ชันเดียว ไม่ประกาศซ้ำที่ submit/submitBulk */
function toErrorMap(miss: MissingField[]): Record<string, string> {
  return Object.fromEntries(
    miss.map((m) => {
      const verb = SELECT_LIKE_KEYS.has(m.key) ? "กรุณาเลือก" : "กรุณากรอก";
      // ป้ายที่ขึ้นต้นด้วยอักษรละติน (Serial No., Asset ID) เว้นวรรคให้อ่านง่าย — ป้ายไทยล้วนไม่เว้น
      // ตามธรรมเนียมการเขียนไทยที่ไม่มีช่องว่างระหว่างคำ
      const needsSpace = /^[A-Za-z]/.test(m.label);
      return [m.key, `${verb}${needsSpace ? " " : ""}${m.label}`];
    })
  );
}

type Dept = { id: number; name: string };

// เดี่ยว/หลายชิ้นต้องได้ payload ชุดเดียวกันเป๊ะ — เดิมสองเส้นทางนี้ค่อย ๆ เพี้ยนกัน
// (bulk ไม่เคยส่ง osProductKey/msProductKey/anyDeskPass/ubuntuPass/omId/omPass เลย
// คีย์ Windows กับรหัสผ่านของทุกเครื่องที่เพิ่มพร้อมกันจึงหายเงียบ) ดึงมาเป็นฟังก์ชันเดียวกันกันไม่ให้ drift อีก
function buildComputerSpecData(f: AssetFormState) {
  return {
    deviceType: f.deviceType || f.itemType || null, cpu: f.cpu || null, ram: f.ram || null, vga: f.vga || null,
    monitorInfo: f.monitorInfo || null,
    osLicenseType: (f.osLicenseType || null) as "OEM" | "FPP" | "HOME" | "HOME_OEM" | "PRO" | "VOLUME" | "LINUX" | "NONE" | null,
    edrInstalled: f.edrInstalled,
    anyDeskId: f.anyDeskId || null,
    ubuntuId: f.ubuntuId || null,
    ...(f.osProductKey ? { osProductKey: f.osProductKey } : {}),
    ...(f.msProductKey ? { msProductKey: f.msProductKey } : {}),
    ...(f.anyDeskPass ? { anyDeskPass: f.anyDeskPass } : {}),
    ...(f.ubuntuPass ? { ubuntuPass: f.ubuntuPass } : {}),
    ...(f.omId ? { omId: f.omId } : {}),
    ...(f.omPass ? { omPass: f.omPass } : {}),
  };
}

function buildMobileDetailData(f: AssetFormState) {
  const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
  return {
    phoneNumber: f.phoneNumber || null, imei: f.imei || null, simPackage: f.simPackage || null,
    simPackagePrice: num(f.simPackagePrice), simBillingCycle: f.simBillingCycle || null,
    numberLabel: f.numberLabel || null,
    registerOrg: f.registerOrg || null, softwareVersion: f.softwareVersion || null, mdmEnrolled: f.mdmEnrolled,
    simExpiry: f.simExpiry || null, companyOwned: f.companyOwned,
  };
}

/**
 * แบตลูกแรกของ UPS ที่กรอกตอนเพิ่มเครื่อง → บันทึกเป็นรายการเปลี่ยนแบตครั้งแรก (ระบบประวัติแบตตัวเดิม คิดสรุป/แจ้งเตือนให้เอง)
 * เดิมฟอร์มไม่มีช่องแบตเลย UPS ใหม่จึงไม่มีวันครบกำหนดจนกว่าจะไปกดบันทึกที่หน้าเครื่อง (2569-10-26)
 * withSerial = false สำหรับชิ้นที่ 2 เป็นต้นไปของการเพิ่มหลายชิ้น (S/N แบตต่างกันทุกลูก ไม่คัดลอก)
 */
async function saveFirstUpsBattery(assetId: number, f: AssetFormState, withSerial: boolean): Promise<{ ok: boolean; error?: string }> {
  if (!f.upsBatteryDate) return { ok: true };
  const serial = withSerial ? f.upsBatterySerial.trim() : "";
  const r = await addBatteryReplacement({
    assetId, replacedDate: f.upsBatteryDate, nextDueDate: f.upsBatteryNext || null,
    batterySerialNo: serial || null, batteries: serial ? [{ serialNo: serial, slot: 1 }] : [],
    notes: "แบตลูกแรก (บันทึกตอนเพิ่มเครื่อง)",
  });
  return { ok: r.success, error: r.error };
}

/** ตรวจช่องที่ต้องรู้ก่อนสร้างเครื่อง (รูปแบบ IP · แบต UPS) — คืน key → ข้อความ ขึ้นใต้ช่อง */
function preflightErrors(categoryCode: string, f: AssetFormState, quantity: number): Record<string, string> {
  const out: Record<string, string> = {};
  const ipErr = ipv4FormatError(f.ipAddress);
  if (ipErr) out.ipAddress = ipErr;
  // IP ห้ามซ้ำกันระหว่างเครื่อง — เพิ่มหลายชิ้นพร้อมกันด้วย IP เดียวกัน ชิ้นที่ 2 จะบันทึกไม่ติด
  else if (quantity > 1 && f.ipAddress.trim()) out.ipAddress = "เพิ่มหลายชิ้นพร้อมกันใส่ IP ไม่ได้ (IP ห้ามซ้ำกัน) — เว้นว่างไว้แล้วใส่ทีละเครื่องภายหลัง";
  if (categoryCode === "05" && f.upsBatteryNext && !f.upsBatteryDate) out.upsBatteryDate = "กรุณากรอกวันที่ติดตั้งแบต (ใช้บันทึกประวัติแบต)";
  return out;
}

function buildNetworkDetailData(f: AssetFormState, isRouter: boolean) {
  const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
  return {
    ipAddress: f.ipAddress || null, macAddress: f.macAddress || null, firmwareVersion: f.firmwareVersion || null,
    port: num(f.port), deviceNumber: num(f.deviceNumber), label: f.label || null,
    loginUser: f.loginUser || null,
    ...(f.loginPass ? { loginPass: f.loginPass } : {}),
    ...(f.hikconnectPass ? { hikconnectPass: f.hikconnectPass } : {}),
    // เดิมไม่ส่งสองช่องนี้เลย — ฟอร์มเพิ่มเครื่องมีช่องเบอร์ซิมให้กรอกแต่ไม่ถูกบันทึก (ฟอร์มแก้ไขส่งอยู่แล้ว)
    simNumber: f.simNumber || null, simRenewalDate: f.simRenewalDate || null,
    ...(isRouter ? {
      publicIp: f.publicIp || null, dhcpRange: f.dhcpRange || null,
      ispProvider: f.ispProvider || null, ispPackage: f.ispPackage || null, ispMonthlyPrice: num(f.ispMonthlyPrice),
      ispContractMonths: num(f.ispContractMonths), ispContractEnd: f.ispContractEnd || null,
      ispSpeedDown: f.ispSpeedDown || null, ispSpeedUp: f.ispSpeedUp || null,
    } : {}),
  };
}

export function AddAssetDialog({ categoryCode, departments, triggerClassName }: {
  categoryCode: string; departments: Dept[];
  /** ส่งมา = ปุ่มเปิดเป็น <button> ธรรมดาด้วยคลาสนี้ (หน้าธีม nx ใช้ `nxas-btn pri`) แทนปุ่มกลางของธีมเดิม */
  triggerClassName?: string;
}) {
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const isRouter = ["10", "11", "13"].includes(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // รหัสที่เพิ่มสำเร็จรอบล่าสุด (พิมพ์ป้ายได้) — null = ไม่มี, array เพราะกด "บันทึกแล้วเพิ่มอีก" ได้หลายชิ้นก่อนปิด dialog
  const [createdAssetIds, setCreatedAssetIds] = useState<string[] | null>(null);
  const [pending, start] = useTransition();
  const [f, setF] = useState<AssetFormState>({ ...BLANK_ASSET_FORM });
  // นับจำนวนที่เพิ่มสำเร็จระหว่างกด "บันทึกแล้วเพิ่มอีก" ต่อเนื่อง — โชว์ตัวเลือกพิมพ์ป้ายรวมทีเดียวตอนปิด dialog
  // จริง แทนที่จะเด้ง modal ซ้อน modal ทุกครั้งที่บันทึก
  const [batchCreated, setBatchCreated] = useState<string[]>([]);
  const set = <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const [opts, setOpts] = useState<FieldOptions>({ types: [], brands: [], series: [], vendors: [], locations: [], ispProviders: [], sites: [] });
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);
  const [fieldConfig, setFieldConfig] = useState<ResolvedFieldConfig>();
  /** ช่องที่ขาดทั้งหมด — เก็บไว้แสดงรวมกัน ไม่ใช่ toast ทีละอันแล้วหายไป */
  const [missing, setMissing] = useState<MissingField[]>([]);
  /** error ที่ไม่ใช่ "ช่องว่าง" (รูปแบบ IP, IP ซ้ำ, แบต UPS) — ข้อความเฉพาะ ไม่ผ่าน toErrorMap */
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  /** รหัสซ้ำหรือยัง — เช็กขณะพิมพ์ ไม่ต้องรอกดบันทึก */
  const [idTaken, setIdTaken] = useState(false);
  /** หมวด 01/02: เลือกแผนกแล้วแต่แผนกนั้นยังไม่มีชุดรหัส → ช่อง Asset ID บอกให้พิมพ์เอง */
  const [deptNoScheme, setDeptNoScheme] = useState(false);

  // เพิ่มพร้อมกันหลายชิ้น (จำนวน > 1) — แถวแรกใช้ฟอร์มปกติ (assetId/serialNo/remark ของมัน)
  // แถวที่ 2 เป็นต้นไปกรอกแค่ SN/หมายเหตุในตารางเล็ก ๆ ช่องอื่นใช้ค่าจากฟอร์มร่วมกันทั้งชุด
  const [quantity, setQuantity] = useState(1);
  /** error ของแถวเสริม (bulk) — คนละก้อนจาก errorMap ของฟอร์มหลัก เพราะเป็นการตรวจข้าม
   * หลายแถวพร้อมกัน (ซ้ำกันเอง/ซ้ำกับ DB) ไม่ใช่ "ช่องนี้ว่าง" ที่ผูกกับ key เดียวได้ */
  const [bulkError, setBulkError] = useState<string | null>(null);
  // warrantyAdvice ต่อชิ้น: เลข Advice ของร้านต่างกันทุกเครื่อง (ผู้ใช้แจ้ง 2569-10-17) เหมือน SN
  // autoId: รหัสยังเป็นค่าที่ระบบรันให้ (ผู้ใช้ยังไม่แก้เอง) — เปลี่ยนรหัสแถวแรกแล้วรันใหม่ตาม
  type ExtraItem = { assetId: string; serialNo: string; warrantyAdvice: string; remark: string; autoId: boolean };
  const [extraItems, setExtraItems] = useState<ExtraItem[]>([]);
  const MAX_QTY = 20;

  // รันรหัสถัดไปให้แถวเสริมอัตโนมัติจากรหัสของแถวแรก (เลขท้ายบวกไปเรื่อย ๆ คงความกว้างเดิม)
  // เป็นแค่ค่าเสนอ แก้เองได้ — รหัสซ้ำจริงเช็คที่เซิร์ฟเวอร์ตอนบันทึกอีกที (createAssetsBulk)
  // รันใหม่ทุกครั้งที่รหัสแถวแรกเปลี่ยนด้วย (ผู้ใช้แจ้ง 2569-10-17: ตั้งจำนวนก่อนเลือกแผนก แถวเสริมค้างรหัสเก่า)
  useEffect(() => {
    const count = Math.max(0, quantity - 1);
    if (count === 0) { setExtraItems([]); return; }
    // บวกเลขท้ายสุดของรหัส — เดิมตัดเลขหมวดออกเป็น prefix ซึ่งผิดกับรหัสผูกแผนก (16002015 → 26002016)
    const base = f.assetId.trim();
    setExtraItems((prev) => Array.from({ length: count }, (_, i) => {
      const auto = incrementAssetId(base, i + 1);
      const it = prev[i];
      if (!it) return { assetId: auto, serialNo: "", warrantyAdvice: "", remark: "", autoId: true };
      return it.autoId ? { ...it, assetId: auto } : it;
    }));
  }, [quantity, f.assetId]);

  function setExtraItem<K extends keyof ExtraItem>(i: number, k: K, v: ExtraItem[K]) {
    setExtraItems((items) => items.map((it, idx) => (idx === i ? { ...it, [k]: v, ...(k === "assetId" ? { autoId: false } : {}) } : it)));
  }
  const showAdvice = fieldConfig?.warrantyAdvice?.visible !== false;
  const adviceLabel = fieldConfig?.warrantyAdvice?.label ?? "เลข Advice / เลขรับประกัน (ร้าน)";

  const { draft, applyDraft, clearDraft } = useFormDraft(
    open ? `asset-draft:${categoryCode}` : null,
    f,
    (v) => setF(v),
  );

  // เช็กรหัสซ้ำแบบหน่วง — ของเดิมรู้ตอนกดบันทึก คือหลังกรอกครบ 30–40 ช่องแล้ว
  useEffect(() => {
    const id = f.assetId.trim();
    if (!open || !id) { setIdTaken(false); return; }
    let active = true;
    const t = setTimeout(async () => {
      const taken = await assetIdTaken(id);
      if (active) setIdTaken(taken);
    }, 400);
    return () => { active = false; clearTimeout(t); };
  }, [open, f.assetId]);

  // เปิดฟอร์ม → เติม asset_id เลขล่าสุด+1 อัตโนมัติ (แก้ไขได้) + โหลดตัวเลือก combobox + custom fields
  // รวมเป็น server action เดียว (getAddAssetFormData) แทนที่จะยิงแยก 4 รอบ — เดิมแต่ละรอบมี overhead
  // คงที่จาก proxy+DB pooler ต่อ request ยิ่งแยกยิ่งสะสมจนฟอร์มขึ้นช้า
  useEffect(() => {
    if (!open) return;
    let active = true;
    getAddAssetFormData(categoryCode).then(({ nextId, options, customFields: cf, fieldConfig: c }) => {
      if (!active) return;
      if (nextId) setF((s) => { if (s.assetId) return s; autoIdRef.current = nextId; return { ...s, assetId: nextId }; });
      setOpts(options);
      setCustomFields(cf.filter((f) => f.active).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required })));
      setFieldConfig(c);
    });
    return () => { active = false; };
  }, [open, categoryCode]);

  /**
   * หมวด 01/02 รหัสผูกแผนก (16002014 = แผนก 1600) — เติมรหัสใหม่ทุกครั้งที่เปลี่ยนแผนก
   * ทับเฉพาะตอนช่องว่างหรือยังเป็นค่าที่ระบบเติมให้รอบก่อน ถ้าผู้ใช้พิมพ์รหัสเองแล้วไม่แตะ
   */
  const autoIdRef = useRef("");
  useEffect(() => {
    if (!open || !usesDeptAssetId(categoryCode)) return;
    let active = true;
    nextAssetId(categoryCode, f.departmentId ? Number(f.departmentId) : null).then((id) => {
      if (!active) return;
      setDeptNoScheme(!!f.departmentId && id === "");
      setF((s) => {
        if (s.assetId.trim() !== "" && s.assetId !== autoIdRef.current) return s;
        autoIdRef.current = id;
        return { ...s, assetId: id };
      });
    });
    return () => { active = false; };
  }, [open, categoryCode, f.departmentId]);

  // ปุ่ม "คัดลอก" จากหน้ารายละเอียดอุปกรณ์ (asset-copy-button.tsx) เก็บฟอร์มไว้ก่อนพาไปหน้านี้
  // เช็คตอน mount ครั้งเดียว — ใช้ sessionStorage ไม่ใช้ query string (กัน prerender ตอน build)
  useEffect(() => {
    const p = readPrefill(categoryCode);
    if (p) { setF((s) => ({ ...s, ...p })); setOpen(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isDirty = open && (
    JSON.stringify({ ...f, assetId: "" }) !== JSON.stringify({ ...BLANK_ASSET_FORM, assetId: "" }) ||
    quantity !== 1 ||
    extraItems.some((it) => it.serialNo || it.remark)
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(mode: "close" | "again" = "close") {
    const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
    // รวมช่องที่ขาด **ทั้งหมดในครั้งเดียว** — ของเดิมเตือนตัวแรกที่เจอแล้ว return
    // ผู้ใช้จึงต้องกดบันทึกวนหลายรอบกว่าจะรู้ว่าขาดอะไรบ้าง (ตรรกะอยู่ที่ required-check.ts มีเทสต์คุม)
    const miss = missingRequiredFields({
      categoryCode,
      values: f as unknown as Record<string, unknown>,
      fieldConfig: fieldConfig as Record<string, { label: string; required?: boolean; visible?: boolean }> | undefined,
      mode: "add",
    });
    // สาขาอยู่นอกระบบ fieldConfig (เหมือนแผนก) แต่ตอนนี้บังคับเลือกเสมอ — เดาจาก assetId ไม่ได้แล้ว
    // (มี 8 สาขา ถ้าปล่อยว่างจะ fallback ไปเดาแบบเดิมที่รองรับแค่ 3 อาคาร แล้วได้สาขาผิดแบบเงียบๆ)
    if (!f.siteId) miss.push({ key: "siteId", label: "สาขา" });
    // assetId ไม่ได้อยู่ใน BASE_FIELDS (ไม่ใช่ช่องที่ fieldConfig รู้จัก) เช็คแยกเองที่นี่ —
    // เดิมกันด้วย disabled={!f.assetId.trim()} ล้วนๆ ตอนนี้ปุ่มเปิดเสมอ ต้องขึ้นในกล่องสรุปแทน
    if (!f.assetId.trim()) miss.unshift({ key: "assetId", label: "รหัสอุปกรณ์ (Asset ID)" });
    setMissing(miss);
    const pre = preflightErrors(categoryCode, f, 1);
    setFieldErrors(pre);
    const errs = { ...toErrorMap(miss), ...pre };
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    if (idTaken) return;
    start(async () => {
      // IP ซ้ำต้องรู้ก่อนสร้างเครื่อง — เดิมสร้างไปแล้วค่อยล้มที่ IP = บันทึกได้ครึ่งเดียว
      if (f.ipAddress.trim()) {
        const ip = await checkAssetIp({ ipAddress: f.ipAddress });
        if (!ip.ok) {
          const e = { ipAddress: ip.error ?? "IP ใช้ไม่ได้" };
          setFieldErrors(e);
          focusFirstError(e, { summaryRef });
          return;
        }
      }
      const res = await createAsset({
        assetId: f.assetId.trim(),
        categoryCode,
        siteId: Number(f.siteId),
        data: {
          itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
          series: f.series || null, serialNo: f.serialNo || null,
          manufacturerBarcode: f.manufacturerBarcode || null,
          location: f.location || null,
          floorRoomId: f.floorRoomId ? Number(f.floorRoomId) : null,
          departmentId: f.departmentId ? Number(f.departmentId) : null,
          dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null, warrantyAdvice: f.warrantyAdvice || null,
          purchasePrice: num(f.purchasePrice), purchaseYearBE: f.purchaseYear, vendorName: f.vendorName || null,
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost", remark: f.remark || null,
          screenSize: f.screenSize || null, deviceType: isComputer ? (f.deviceType || f.itemType || null) : null,
          color: f.color || null, labelAttached: f.labelAttached,
          acquisitionSource: (f.acquisitionSource || "purchase") as "purchase" | "from_stock" | "donation" | "transfer",
          customData: f.customData,
        },
      });
      if (!res.ok || res.id == null) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      const id = res.id;
      const results: { ok: boolean; error?: string }[] = [];
      if (isComputer) {
        results.push(await updateComputerSpec({ assetId: id, data: buildComputerSpecData(f) }));
      }
      if (isMobile) {
        results.push(await updateMobileDetail({ assetId: id, data: buildMobileDetailData(f) }));
      }
      if (hasNetSection) {
        results.push(await updateNetworkDetail({ assetId: id, data: buildNetworkDetailData(f, isRouter) }));
      }
      if (categoryCode === "06") {
        results.push(await updatePhoneDetail({ assetId: id, phoneNumber: f.deskPhone || null }));
      }
      if (categoryCode === "14") {
        // printerType = ประเภท — ฟอร์มไม่มีช่องแยกแล้ว (ค่าเหมือน itemType ทุกเครื่อง 67/67, 2569-10-26)
        results.push(await updatePrinterDetail({ assetId: id, printerType: f.itemType || null, tonerCartridges: f.tonerCartridges || null }));
      }
      if (categoryCode === "08") {
        results.push(await updateTvDetail({ assetId: id, locationDesc: f.locationDesc || null }));
      }
      if (categoryCode === "05") results.push(await saveFirstUpsBattery(id, f, true));
      const failed = results.find((r) => r && !r.ok);
      const createdId = res.assetId ?? f.assetId.trim();
      if (failed) {
        toast.warning(`เพิ่มอุปกรณ์ ${createdId} แล้ว แต่บันทึกรายละเอียดบางส่วนไม่สำเร็จ: ${failed.error ?? ""}`);
      } else {
        toast.success(`เพิ่มอุปกรณ์ ${createdId} แล้ว`);
      }
      router.refresh();
      setMissing([]);
      clearDraft(); // บันทึกสำเร็จแล้ว ร่างไม่มีประโยชน์อีก

      if (mode === "again") {
        // ไม่ปิด dialog — คงยี่ห้อ/รุ่น/ผู้ขาย/สถานที่/แผนกไว้ ล้างแค่ช่องเอกลักษณ์ (SN/หมายเหตุ/รหัสลับ)
        // แล้วรันเลขรหัสถัดไปให้ทันที เก็บรหัสไว้ถามพิมพ์ป้ายรวมทีเดียวตอนปิด dialog จริง
        // (ไม่เด้ง modal พิมพ์ป้ายซ้อน modal เพิ่มอุปกรณ์ทุกรอบ)
        setBatchCreated((b) => [...b, createdId]);
        setF(carryOverFields(f));
        nextAssetId(categoryCode, f.departmentId ? Number(f.departmentId) : null).then((id) => {
          autoIdRef.current = id;
          setF((s) => ({ ...s, assetId: id }));
        });
      } else {
        setOpen(false);
        setF({ ...BLANK_ASSET_FORM });
        // เพิ่มชิ้นเดียวจบ หรือกด "บันทึกแล้วเพิ่มอีก" มาหลายรอบก่อนหน้า → ถามพิมพ์ป้ายรวมทีเดียวตอนปิดจริง
        setCreatedAssetIds([...batchCreated, createdId]);
        setBatchCreated([]);
      }
    });
  }

  // เพิ่มพร้อมกันหลายชิ้น (จำนวน > 1) — ใช้ createAssetsBulk แทน createAsset เดี่ยว
  // ยี่ห้อ/รุ่น/ผู้ขาย/สถานที่ ฯลฯ ใช้ค่าจากฟอร์มเดียวกันทั้งชุด ต่างกันแค่รหัส/SN/หมายเหตุต่อชิ้น
  function submitBulk() {
    const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
    const miss = missingRequiredFields({
      categoryCode,
      values: f as unknown as Record<string, unknown>,
      fieldConfig: fieldConfig as Record<string, { label: string; required?: boolean; visible?: boolean }> | undefined,
      mode: "add",
    });
    if (!f.siteId) miss.push({ key: "siteId", label: "สาขา" });
    if (!f.assetId.trim()) miss.unshift({ key: "assetId", label: "รหัสอุปกรณ์ (Asset ID)" });
    setMissing(miss);
    const pre = preflightErrors(categoryCode, f, quantity);
    setFieldErrors(pre);
    const errs = { ...toErrorMap(miss), ...pre };
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }

    const items = [
      { assetId: f.assetId.trim(), serialNo: f.serialNo || null, warrantyAdvice: f.warrantyAdvice || null, remark: f.remark || null },
      ...extraItems.map((it) => ({ assetId: it.assetId.trim(), serialNo: it.serialNo || null, warrantyAdvice: it.warrantyAdvice || null, remark: it.remark || null })),
    ];
    if (items.some((it) => !it.assetId)) {
      setBulkError("กรอกรหัสอุปกรณ์ให้ครบทุกแถว");
      focusFieldByKey("bulkRows");
      return;
    }
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const it of items) { if (seen.has(it.assetId)) dupes.add(it.assetId); seen.add(it.assetId); }
    if (dupes.size > 0) {
      setBulkError(`รหัสซ้ำกันในรายการนี้: ${[...dupes].join(", ")}`);
      focusFieldByKey("bulkRows");
      return;
    }
    setBulkError(null);

    start(async () => {
      // เดี่ยวเช็ครหัสซ้ำระหว่างพิมพ์ (useEffect debounce) แต่แถวเสริมของ bulk ไม่เคยถูกเช็คมาก่อนกดบันทึก
      // — เช็คที่นี่กันเผื่อผู้ใช้แก้รหัสแถวเสริมเป็นรหัสที่มีอยู่แล้วใน DB
      const takenChecks = await Promise.all(items.map((it) => assetIdTaken(it.assetId)));
      const takenIds = items.filter((_, i) => takenChecks[i]).map((it) => it.assetId);
      if (takenIds.length > 0) {
        setBulkError(`รหัสถูกใช้ไปแล้ว: ${takenIds.join(", ")}`);
        focusFieldByKey("bulkRows");
        return;
      }

      const res = await createAssetsBulk({
        categoryCode,
        items,
        siteId: Number(f.siteId),
        data: {
          itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
          series: f.series || null,
          manufacturerBarcode: f.manufacturerBarcode || null,
          location: f.location || null,
          floorRoomId: f.floorRoomId ? Number(f.floorRoomId) : null,
          departmentId: f.departmentId ? Number(f.departmentId) : null,
          dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null, warrantyAdvice: f.warrantyAdvice || null,
          purchasePrice: num(f.purchasePrice), purchaseYearBE: f.purchaseYear, vendorName: f.vendorName || null,
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost",
          screenSize: f.screenSize || null, deviceType: isComputer ? (f.deviceType || f.itemType || null) : null,
          color: f.color || null, labelAttached: f.labelAttached,
          acquisitionSource: (f.acquisitionSource || "purchase") as "purchase" | "from_stock" | "donation" | "transfer",
          customData: f.customData,
        },
      });
      if (!res.ok || !res.created) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }

      // เติมรายละเอียดเฉพาะหมวด (สเปคคอม/มือถือ/เครือข่าย/เบอร์โต๊ะ) ให้ทุกชิ้น — ค่าที่กรอกในฟอร์มใช้ร่วมกันทั้งชุด
      // เก็บผลลัพธ์ทุกตัว (เดิมทิ้งไป — คีย์ Windows/รหัส AnyDesk เขียนไม่ติดก็ยังขึ้น "เพิ่มสำเร็จ" เหมือนเดิม)
      // เดิม for-loop await ทีละแถว — เพิ่มพร้อมกันสูงสุด BULK_CREATE_LIMIT (20) ชิ้น = รอ 20 round-trip
      // เรียงกัน แต่ละแถวไม่ขึ้นต่อกันเลย (คนละ assetId) ยิงคู่ขนานทุกแถวแทน
      const rowResults = await Promise.all(res.created.map(async (row) => {
        const results: { ok: boolean; error?: string }[] = [];
        if (isComputer) results.push(await updateComputerSpec({ assetId: row.id, data: buildComputerSpecData(f) }));
        if (isMobile) results.push(await updateMobileDetail({ assetId: row.id, data: buildMobileDetailData(f) }));
        if (hasNetSection) results.push(await updateNetworkDetail({ assetId: row.id, data: buildNetworkDetailData(f, isRouter) }));
        if (categoryCode === "06") results.push(await updatePhoneDetail({ assetId: row.id, phoneNumber: f.deskPhone || null }));
        if (categoryCode === "14") results.push(await updatePrinterDetail({ assetId: row.id, printerType: f.itemType || null, tonerCartridges: f.tonerCartridges || null }));
        if (categoryCode === "08") results.push(await updateTvDetail({ assetId: row.id, locationDesc: f.locationDesc || null }));
        if (categoryCode === "05") results.push(await saveFirstUpsBattery(row.id, f, row.assetId === items[0].assetId));
        const failed = results.find((r) => r && !r.ok);
        return failed ? { assetId: row.assetId, ok: false as const, error: failed.error } : null;
      }));
      const detailResults = rowResults.filter((r): r is NonNullable<typeof r> => r != null);

      if (detailResults.length > 0) {
        toast.warning(`เพิ่มอุปกรณ์ ${res.created.length} ชิ้นแล้ว แต่บันทึกรายละเอียดบางส่วนไม่สำเร็จ: ${detailResults.map((d) => d.assetId).join(", ")}`);
      } else {
        toast.success(`เพิ่มอุปกรณ์ ${res.created.length} ชิ้นแล้ว`);
      }
      router.refresh();
      setMissing([]);
      clearDraft();
      setOpen(false);
      setF({ ...BLANK_ASSET_FORM });
      setQuantity(1);
      setExtraItems([]);
      setCreatedAssetIds(res.created.map((r) => r.assetId));
    });
  }

  // ยกเลิก/ปิด dialog กลางคัน — ถ้าเพิ่งกด "บันทึกแล้วเพิ่มอีก" มาก่อนหน้า (มีของสำเร็จแล้วในรอบนี้)
  // ยังถามพิมพ์ป้ายให้ ไม่ทิ้งไปเฉย ๆ (ของพวกนั้นถูกสร้างจริงใน DB แล้ว ไม่ใช่ร่าง)
  function cancelDialog() {
    setOpen(false);
    setF({ ...BLANK_ASSET_FORM });
    setQuantity(1);
    setExtraItems([]);
    if (batchCreated.length > 0) setCreatedAssetIds(batchCreated);
    setBatchCreated([]);
  }

  const errorMap = { ...toErrorMap(missing), ...fieldErrors };

  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} onClick={() => setOpen(true)}><Plus aria-hidden="true" /> เพิ่มอุปกรณ์</button>
      ) : (
        <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
        </Button>
      )}
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { if (!v) cancelDialog(); }); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-2xl overflow-y-auto`}>
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์ใหม่</DialogTitle></DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); if (quantity > 1) submitBulk(); else submit("close"); }} className="contents">

          {/* ร่างที่ค้างอยู่ — ไม่เติมให้เอง เพราะผู้ใช้จะงงว่าค่าพวกนี้มาจากไหน ให้กดเลือกเอง */}
          {draft && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2 text-xs">
              <span className="text-foreground">มีร่างที่กรอกค้างไว้</span>
              <button type="button" onClick={applyDraft} className="rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 font-medium text-primary hover:bg-primary/15">
                กู้คืนร่าง
              </button>
              <button type="button" onClick={clearDraft} className="rounded-lg px-2 py-1 text-muted-foreground hover:text-foreground">
                ทิ้งร่าง
              </button>
            </div>
          )}

          {/* รหัสซ้ำรู้ตั้งแต่ตอนพิมพ์ ไม่ต้องกรอกครบ 40 ช่องก่อนแล้วค่อยรู้ */}
          {idTaken && (
            <p className="rounded-xl border border-destructive/30 bg-destructive/[0.07] px-3 py-2 text-xs text-destructive">
              รหัส <span className="font-mono font-semibold">{f.assetId.trim()}</span> ถูกใช้ไปแล้ว — เปลี่ยนเป็นรหัสอื่นก่อนบันทึก
            </p>
          )}

          {/* ช่องที่ขาดแสดงรวมกันและค้างอยู่จนกว่าจะแก้ ไม่ใช่ toast ที่หายไปใน 4 วินาที — ใช้
              <FormErrorSummary> ตัวกลางเดียวกับไดอะล็อกอื่นทั้งระบบ (2569-09-16) กดรายการแล้ว jump
              ไปช่องนั้นตรง ๆ ผ่าน id={`f-${key}`} ที่ AssetForm ผูกไว้ให้แล้ว */}
          <FormErrorSummary ref={summaryRef} errors={errorMap} />

          {batchCreated.length > 0 && (
            <p className="rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2 text-xs text-foreground">
              เพิ่มไปแล้ว {batchCreated.length} ชิ้นในรอบนี้: <span className="font-mono">{batchCreated.join(", ")}</span>
            </p>
          )}
          <AssetForm mode="add" categoryCode={categoryCode} value={f} set={set} opts={opts} departments={departments} customFields={customFields} fieldConfig={fieldConfig} errors={errorMap} deptNoScheme={deptNoScheme} />

          {/* เพิ่มพร้อมกันหลายชิ้น — ไว้เผื่อกรณีของรุ่นเดียวกันหลายชิ้น (เช่น barcode scanner 4 ตัว)
              ต่างกันแค่ SN/หมายเหตุ ช่องอื่นทั้งหมดข้างบนใช้ค่าเดียวกันทั้งชุด แถวแรกคือฟอร์มข้างบนนี่เอง */}
          <Field label="จำนวนที่จะเพิ่มพร้อมกัน (แถวแรกคือฟอร์มข้างบน)" className="border-t border-border pt-3">
            <Input
              type="number" min={1} max={MAX_QTY} value={quantity}
              onChange={(e) => setQuantity(Math.min(MAX_QTY, Math.max(1, Number(e.target.value) || 1)))}
              className="max-w-[120px]"
            />
          </Field>

          {extraItems.length > 0 && (
            <div id="f-bulkRows" className="space-y-2 rounded-xl border border-border p-3">
              <p className="text-xs font-semibold text-muted-foreground">อีก {extraItems.length} ชิ้น (รหัสแก้ไขได้ ถ้าซ้ำจะแจ้งตอนบันทึก)</p>
              {bulkError && <p className="text-2xs text-destructive">{bulkError}</p>}
              <div className="space-y-2">
                {extraItems.map((it, i) => (
                  <div key={i} className={showAdvice
                    ? "grid grid-cols-1 gap-2 sm:grid-cols-2"
                    : "grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]"}>
                    <Input placeholder="รหัสอุปกรณ์" aria-label={`รหัสอุปกรณ์ ชิ้นที่ ${i + 2}`} value={it.assetId} onChange={(e) => setExtraItem(i, "assetId", e.target.value)} className="font-mono" />
                    <Input placeholder="Serial No." aria-label={`Serial No. ชิ้นที่ ${i + 2}`} value={it.serialNo} onChange={(e) => setExtraItem(i, "serialNo", e.target.value)} />
                    {showAdvice && (
                      <Input placeholder={adviceLabel} aria-label={`${adviceLabel} ชิ้นที่ ${i + 2}`} value={it.warrantyAdvice} onChange={(e) => setExtraItem(i, "warrantyAdvice", e.target.value)} />
                    )}
                    <div className="flex gap-2">
                      <Input placeholder="หมายเหตุ" aria-label={`หมายเหตุ ชิ้นที่ ${i + 2}`} value={it.remark} onChange={(e) => setExtraItem(i, "remark", e.target.value)} />
                      <Button
                        type="button" variant="ghost" size="icon" aria-label={`ลบแถว ${it.assetId || i + 2}`}
                        onClick={() => { setExtraItems((items) => items.filter((_, idx) => idx !== i)); setQuantity((q) => Math.max(1, q - 1)); }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { if (!v) cancelDialog(); })} disabled={pending}>ยกเลิก</Button>
            {quantity <= 1 && (
              <Button type="button" variant="outline" onClick={() => submit("again")} loading={pending}>บันทึกแล้วเพิ่มอีก</Button>
            )}
            <Button
              type="submit"
              variant="primary"
              loading={pending}
            >
              {quantity > 1 ? `เพิ่ม ${quantity} ชิ้น` : "เพิ่ม"}
            </Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
      <Dialog open={!!createdAssetIds} onOpenChange={(o) => !o && setCreatedAssetIds(null)}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์สำเร็จ</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {createdAssetIds && createdAssetIds.length > 1 ? (
              <>เพิ่มอุปกรณ์ {createdAssetIds.length} ชิ้นเรียบร้อยแล้ว: <span className="font-mono font-semibold text-foreground">{createdAssetIds.join(", ")}</span> ต้องการพิมพ์สติกเกอร์ป้ายทั้งหมดเลยไหม?</>
            ) : (
              <>เพิ่มอุปกรณ์ <span className="font-mono font-semibold text-foreground">{createdAssetIds?.[0]}</span> เรียบร้อยแล้ว ต้องการพิมพ์สติกเกอร์ป้ายอุปกรณ์นี้เลยไหม?</>
            )}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreatedAssetIds(null)}>ข้าม</Button>
            <Button
              variant="primary"
              className="gap-1.5"
              onClick={() => {
                const ids = createdAssetIds ?? [];
                setCreatedAssetIds(null);
                router.push(`/assets/labels?preselect=${encodeURIComponent(ids.join(","))}`);
              }}
            >
              <Printer className="h-3.5 w-3.5" /> พิมพ์ป้าย
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
