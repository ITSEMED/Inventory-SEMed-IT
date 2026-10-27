"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { updateAsset, updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail, updatePrinterDetail, updateTvDetail, getEditAssetFormData, checkAssetIp } from "@/lib/actions/assets";
import { ipv4FormatError } from "@/lib/assets/ip-format";
import type { ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { assetFieldFlags } from "./asset-field-flags";
import { AssetForm, type FieldOptions, type CustomFieldDef } from "./asset-form";
import { BLANK_ASSET_FORM, type AssetFormState } from "@/lib/assets/asset-form-types";
import { missingRequiredFields } from "@/lib/assets/required-check";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DLG } from "@/styles/nx-fonts";

/** ช่องบังคับที่เป็น dropdown ปิด (native <Select>) — เหมือน add-asset-dialog.tsx ทุกประการ
 * (ตั้งใจแยกไฟล์ ไม่ import ร่วม เพราะ add/edit มีชุดฟิลด์บังคับต่างกันเล็กน้อย — add มี siteId, edit ไม่มี) */
const SELECT_LIKE_KEYS = new Set(["location", "status"]);

type Init = {
  id: number;
  categoryCode: string;
  deviceName: string | null; brand: string | null; series: string | null; serialNo: string | null;
  manufacturerBarcode?: string | null;
  itemType: string | null; location: string | null;
  floorRoomId?: number | null;
  dateAdded: string | null; warrantyEnd: string | null; purchasePrice: number | null; purchaseYear?: number | null;
  vendorName: string | null; status: string; remark: string | null; acquisitionSource?: string | null;
  siteId?: number | null;
  warrantyAdvice?: string | null;
  screenSize?: string | null;   // จอ (02) / ทีวี (08)
  color?: string | null;
  labelAttached?: boolean;
  pmRequired?: boolean;
  // computer
  cpu?: string | null; ram?: string | null; vga?: string | null; deviceType?: string | null; edrInstalled?: boolean;
  storage?: string | null; motherboard?: string | null; psu?: string | null; caseChassis?: string | null;
  cooler?: string | null; otherSpec?: string | null;
  monitorInfo?: string | null; osLicenseType?: string | null;
  anyDeskId?: string | null; ubuntuId?: string | null;
  inspection2567?: string | null; inspection2568?: string | null; etcNote?: string | null;
  // computer secrets (write-only) — ส่งเฉพาะ has* flag ไม่ส่งค่าจริงมา client
  hasOsProductKey?: boolean; hasMsProductKey?: boolean; hasAnyDeskPass?: boolean;
  hasUbuntuPass?: boolean; hasOmId?: boolean; hasOmPass?: boolean;
  // mobile
  phoneNumber?: string | null; imei?: string | null; simPackage?: string | null; simPackagePrice?: number | null; simBillingCycle?: string | null;
  numberLabel?: string | null;
  registerOrg?: string | null; softwareVersion?: string | null; mdmEnrolled?: boolean;
  simExpiry?: string | null; companyOwned?: boolean;
  // network / access-control
  ipAddress?: string | null; port?: number | null; deviceNumber?: number | null; label?: string | null;
  // เครื่องพิมพ์ (14)
  printerType?: string | null; tonerCartridges?: string | null;
  // ทีวี (08) — AssetTvDetail.locationDesc คือ "สถานที่" จริง ไม่ใช่ Asset.location
  locationDesc?: string | null;
  // clinic network / credentials
  publicIp?: string | null; dhcpRange?: string | null; macAddress?: string | null; firmwareVersion?: string | null;
  loginUser?: string | null; hasLoginPass?: boolean; hasHikconnectPass?: boolean;
  // router ISP
  ispProvider?: string | null; ispPackage?: string | null; ispMonthlyPrice?: number | null;
  ispContractMonths?: number | null; ispContractEnd?: string | null; ispSpeedDown?: string | null; ispSpeedUp?: string | null;
  // เบอร์ซิม (network/access-point/access-control ที่มีซิมในตัว)
  simNumber?: string | null; simRenewalDate?: string | null;
  deskPhoneNumber?: string | null;   // เบอร์โต๊ะ (06)
  customData?: Record<string, string> | null;
};

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export function AssetEditDialog({ init, triggerClassName, defaultOpen = false }: {
  init: Init;
  /** เปิดหน้าต่างทันทีเมื่อเข้าหน้า — มาจากเมนู "…" > "แก้ไข" ในหน้ารายการ (ลิงก์ ?edit=1) */
  defaultOpen?: boolean;
  /** คลาสเพิ่มให้ปุ่ม "แก้ไข" — ผู้เรียกใช้จัดลำดับปุ่มในแถวของตัวเองได้ (เช่น order-* บนมือถือ) */
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  // ลบ ?edit=1 ออกจาก URL หลังเปิดแล้ว — กดรีเฟรชหรือกดย้อนกลับมาจะได้ไม่เด้งหน้าต่างซ้ำ
  useEffect(() => {
    if (!defaultOpen) return;
    const u = new URL(window.location.href);
    if (u.searchParams.has("edit")) { u.searchParams.delete("edit"); window.history.replaceState(window.history.state, "", u); }
  }, [defaultOpen]);
  const [pending, start] = useTransition();
  const initialForm: AssetFormState = useMemo(() => ({
    ...BLANK_ASSET_FORM,
    itemType: init.itemType ?? "",
    deviceName: init.deviceName ?? "",
    brand: init.brand ?? "",
    series: init.series ?? "",
    serialNo: init.serialNo ?? "",
    manufacturerBarcode: init.manufacturerBarcode ?? "",
    location: init.location ?? "",
    floorRoomId: init.floorRoomId != null ? String(init.floorRoomId) : "",
    dateAdded: toDateInput(init.dateAdded),
    warrantyEnd: toDateInput(init.warrantyEnd),
    purchasePrice: init.purchasePrice != null ? String(init.purchasePrice) : "",
    purchaseYear: init.purchaseYear != null ? String(init.purchaseYear + 543) : "",
    vendorName: init.vendorName ?? "",
    status: init.status,
    remark: init.remark ?? "",
    acquisitionSource: init.acquisitionSource ?? "purchase",
    siteId: init.siteId != null ? String(init.siteId) : "",
    warrantyAdvice: init.warrantyAdvice ?? "",
    screenSize: init.screenSize ?? "",
    color: init.color ?? "",
    labelAttached: !!init.labelAttached,
    pmRequired: !!init.pmRequired,
    ipAddress: init.ipAddress ?? "",
    loginUser: init.loginUser ?? "",
    loginPass: "",
    hikconnectPass: "",
    macAddress: init.macAddress ?? "",
    firmwareVersion: init.firmwareVersion ?? "",
    port: init.port != null ? String(init.port) : "",
    deviceNumber: init.deviceNumber != null ? String(init.deviceNumber) : "",
    label: init.label ?? "",
    deskPhone: init.deskPhoneNumber ?? "",
    phoneNumber: init.phoneNumber ?? "",
    imei: init.imei ?? "",
    simPackage: init.simPackage ?? "",
    simPackagePrice: init.simPackagePrice != null ? String(init.simPackagePrice) : "",
    simBillingCycle: init.simBillingCycle ?? "",
    numberLabel: init.numberLabel ?? "",
    registerOrg: init.registerOrg ?? "",
    softwareVersion: init.softwareVersion ?? "",
    mdmEnrolled: !!init.mdmEnrolled,
    simExpiry: toDateInput(init.simExpiry ?? null),
    companyOwned: init.companyOwned ?? true,
    printerType: init.printerType ?? "",
    tonerCartridges: init.tonerCartridges ?? "",
    locationDesc: init.locationDesc ?? "",
    cpu: init.cpu ?? "",
    ram: init.ram ?? "",
    vga: init.vga ?? "",
    storage: init.storage ?? "",
    motherboard: init.motherboard ?? "",
    psu: init.psu ?? "",
    caseChassis: init.caseChassis ?? "",
    cooler: init.cooler ?? "",
    otherSpec: init.otherSpec ?? "",
    deviceType: init.deviceType ?? "",
    monitorInfo: init.monitorInfo ?? "",
    osLicenseType: init.osLicenseType ?? "",
    anyDeskId: init.anyDeskId ?? "",
    ubuntuId: init.ubuntuId ?? "",
    edrInstalled: !!init.edrInstalled,
    inspection2567: init.inspection2567 ?? "",
    inspection2568: init.inspection2568 ?? "",
    etcNote: init.etcNote ?? "",
    osProductKey: "", msProductKey: "", anyDeskPass: "", ubuntuPass: "", omId: "", omPass: "",
    publicIp: init.publicIp ?? "",
    dhcpRange: init.dhcpRange ?? "",
    ispProvider: init.ispProvider ?? "",
    ispPackage: init.ispPackage ?? "",
    ispMonthlyPrice: init.ispMonthlyPrice != null ? String(init.ispMonthlyPrice) : "",
    ispContractMonths: init.ispContractMonths != null ? String(init.ispContractMonths) : "",
    ispContractEnd: toDateInput(init.ispContractEnd ?? null),
    ispSpeedDown: init.ispSpeedDown ?? "",
    ispSpeedUp: init.ispSpeedUp ?? "",
    simNumber: init.simNumber ?? "",
    simRenewalDate: toDateInput(init.simRenewalDate ?? null),
    customData: init.customData ?? {},
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [init]);
  const [f, setF] = useState<AssetFormState>(initialForm);
  const set = <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const isDirty = open && JSON.stringify(f) !== JSON.stringify(initialForm);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const [opts, setOpts] = useState<FieldOptions>({ types: [], brands: [], series: [], vendors: [], locations: [], ispProviders: [], sites: [] });
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);
  const [fieldConfig, setFieldConfig] = useState<ResolvedFieldConfig>();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  // เดิมยิงแยก 3 รอบจาก client (getAssetFieldOptions/listCustomFields/resolveBaseFieldConfig) —
  // ปัญหาเดียวกับฟอร์มเพิ่มอุปกรณ์ (ดู add-asset-dialog.tsx) รวมเป็น server action เดียวเหมือนกัน
  useEffect(() => {
    if (!open) return;
    let active = true;
    getEditAssetFormData(init.categoryCode).then(({ options, customFields: cf, fieldConfig: c }) => {
      if (!active) return;
      setOpts(options);
      setCustomFields(cf.filter((f) => f.active).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required })));
      setFieldConfig(c);
    });
    return () => { active = false; };
  }, [open, init.categoryCode]);

  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(init.categoryCode);
  const isRouter = ["10", "11", "13"].includes(init.categoryCode); // มีบล็อก ISP
  const showScreen = ["02", "08"].includes(init.categoryCode);      // จอ/ทีวี → ช่องขนาดหน้าจอ
  const hasNetSection = showIp || showLogin || showHik;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
    // ตรรกะเดียวกับ add-asset-dialog.tsx — required-check.ts เป็นแหล่งเดียวของกฎ "ช่องไหนบังคับ"
    // เดิมไฟล์นี้ก๊อปเช็คซ้ำเอง คืนแค่ช่องแรกที่ผิดแล้ว toast ทันที ตอนนี้รวมทุกช่องแล้วขึ้น inline
    const miss = missingRequiredFields({
      categoryCode: init.categoryCode,
      values: f as unknown as Record<string, unknown>,
      fieldConfig: fieldConfig as Record<string, { label: string; required?: boolean; visible?: boolean }> | undefined,
      mode: "edit",
    });
    const errs: Record<string, string> = Object.fromEntries(
      miss.map((m) => [m.key, `${SELECT_LIKE_KEYS.has(m.key) ? "กรุณาเลือก" : "กรุณากรอก"}${/^[A-Za-z]/.test(m.label) ? " " : ""}${m.label}`])
    );
    const ipErr = hasNetSection ? ipv4FormatError(f.ipAddress) : null;
    if (ipErr) errs.ipAddress = ipErr;
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      // IP ซ้ำกับเครื่องอื่น — รู้ก่อนบันทึกข้อมูลหลัก ไม่ให้บันทึกได้ครึ่งเดียว
      if (hasNetSection && f.ipAddress.trim() && f.ipAddress.trim() !== (init.ipAddress ?? "")) {
        const ip = await checkAssetIp({ ipAddress: f.ipAddress, excludeAssetId: init.id });
        if (!ip.ok) {
          const e = { ipAddress: ip.error ?? "IP ใช้ไม่ได้" };
          setErrors(e);
          focusFirstError(e, { summaryRef });
          return;
        }
      }
      const r1 = await updateAsset({
        assetId: init.id,
        data: {
          deviceName: f.deviceName || null, brand: f.brand || null, series: f.series || null,
          serialNo: f.serialNo || null, manufacturerBarcode: f.manufacturerBarcode || null,
          itemType: f.itemType || null, location: f.location || null,
          floorRoomId: f.floorRoomId ? Number(f.floorRoomId) : null,
          dateAdded: f.dateAdded || "", warrantyEnd: f.warrantyEnd || "",
          warrantyAdvice: f.warrantyAdvice || null,
          purchasePrice: num(f.purchasePrice),
          purchaseYearBE: f.purchaseYear,
          vendorName: f.vendorName || null,
          siteId: f.siteId ? Number(f.siteId) : null,
          ...(showScreen ? { screenSize: f.screenSize || null } : {}),
          color: f.color || null, labelAttached: f.labelAttached, pmRequired: f.pmRequired,
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost",
          acquisitionSource: (f.acquisitionSource || "purchase") as "purchase" | "from_stock" | "donation" | "transfer",
          remark: f.remark || null,
          customData: f.customData,
        },
      });
      if (!r1.ok) { toast.error(r1.error ?? "บันทึกไม่สำเร็จ"); return; }

      // เก็บผลลัพธ์ทุกตัว — เดิมทิ้ง await เปล่า ๆ แล้วขึ้น "บันทึกเรียบร้อย" เสมอ
      // ต่อให้สเปคคอม/มือถือ/เครือข่ายเขียนไม่ติด ผู้ใช้จึงไม่มีทางรู้ว่าข้อมูลไม่ได้อัปเดตจริง
      const detailResults: { ok: boolean; error?: string }[] = [];
      if (isComputer) {
        detailResults.push(await updateComputerSpec({
          assetId: init.id,
          data: {
            deviceType: f.deviceType, cpu: f.cpu, ram: f.ram, vga: f.vga, edrInstalled: f.edrInstalled,
            storage: f.storage || null, motherboard: f.motherboard || null, psu: f.psu || null,
            caseChassis: f.caseChassis || null, cooler: f.cooler || null, otherSpec: f.otherSpec || null,
            monitorInfo: f.monitorInfo || null,
            osLicenseType: (f.osLicenseType || null) as "OEM" | "FPP" | "HOME" | "HOME_OEM" | "PRO" | "VOLUME" | "LINUX" | "NONE" | null,
            anyDeskId: f.anyDeskId || null, ubuntuId: f.ubuntuId || null,
            inspection2567: f.inspection2567 || null, inspection2568: f.inspection2568 || null, etcNote: f.etcNote || null,
            // ความลับ: ส่งเฉพาะที่กรอกใหม่ (ว่าง = ไม่แตะของเดิม)
            ...(f.osProductKey ? { osProductKey: f.osProductKey } : {}),
            ...(f.msProductKey ? { msProductKey: f.msProductKey } : {}),
            ...(f.anyDeskPass ? { anyDeskPass: f.anyDeskPass } : {}),
            ...(f.ubuntuPass ? { ubuntuPass: f.ubuntuPass } : {}),
            ...(f.omId ? { omId: f.omId } : {}),
            ...(f.omPass ? { omPass: f.omPass } : {}),
          },
        }));
      }
      if (isMobile) {
        detailResults.push(await updateMobileDetail({ assetId: init.id, data: {
          phoneNumber: f.phoneNumber || null, imei: f.imei || null, simPackage: f.simPackage || null,
          simPackagePrice: num(f.simPackagePrice), simBillingCycle: f.simBillingCycle || null, numberLabel: f.numberLabel || null,
          registerOrg: f.registerOrg || null, softwareVersion: f.softwareVersion || null, mdmEnrolled: f.mdmEnrolled,
          simExpiry: f.simExpiry || null, companyOwned: f.companyOwned,
        } }));
      }
      let netWarning: string | undefined;
      if (hasNetSection) {
        const netResult = await updateNetworkDetail({
          assetId: init.id,
          data: {
            ipAddress: f.ipAddress || null, macAddress: f.macAddress || null, firmwareVersion: f.firmwareVersion || null,
            port: num(f.port), deviceNumber: num(f.deviceNumber), label: f.label || null,
            loginUser: f.loginUser || null,
            // ส่งเฉพาะเมื่อกรอกรหัสใหม่ (ว่าง = ไม่แตะของเดิม)
            ...(f.loginPass ? { loginPass: f.loginPass } : {}),
            ...(f.hikconnectPass ? { hikconnectPass: f.hikconnectPass } : {}),
            simNumber: f.simNumber || null, simRenewalDate: f.simRenewalDate || null,
            ...(isRouter ? {
              publicIp: f.publicIp || null, dhcpRange: f.dhcpRange || null,
              ispProvider: f.ispProvider || null, ispPackage: f.ispPackage || null, ispMonthlyPrice: num(f.ispMonthlyPrice),
              ispContractMonths: num(f.ispContractMonths), ispContractEnd: f.ispContractEnd || null,
              ispSpeedDown: f.ispSpeedDown || null, ispSpeedUp: f.ispSpeedUp || null,
            } : {}),
          },
        });
        detailResults.push(netResult);
        netWarning = netResult.warning;
      }
      if (init.categoryCode === "06") {
        detailResults.push(await updatePhoneDetail({ assetId: init.id, phoneNumber: f.deskPhone || null }));
      }
      if (init.categoryCode === "14") {
        // printerType = ประเภท — ฟอร์มไม่มีช่องแยกแล้ว (ค่าเหมือน itemType ทุกเครื่อง 67/67, 2569-10-26)
        detailResults.push(await updatePrinterDetail({ assetId: init.id, printerType: f.itemType || null, tonerCartridges: f.tonerCartridges || null }));
      }
      if (init.categoryCode === "08") {
        detailResults.push(await updateTvDetail({ assetId: init.id, locationDesc: f.locationDesc || null }));
      }
      const failed = detailResults.find((r) => !r.ok);
      if (failed) {
        toast.warning(`บันทึกข้อมูลหลักแล้ว แต่รายละเอียดบางส่วนไม่สำเร็จ: ${failed.error ?? ""}`);
      } else if (netWarning) {
        toast.warning(`บันทึกเรียบร้อย — ${netWarning}`);
      } else {
        toast.success("บันทึกข้อมูลเรียบร้อย");
      }
      setOpen(false);
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className={cn("gap-1.5 text-xs", triggerClassName)} onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" /> แก้ไข
      </Button>
      <Dialog open={open} onOpenChange={(v) => { if (!pending) guardClose(v, setOpen); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-2xl overflow-y-auto`}>
          <DialogHeader><DialogTitle>แก้ไขข้อมูลอุปกรณ์</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <FormErrorSummary ref={summaryRef} errors={errors} />
          <AssetForm
            mode="edit"
            categoryCode={init.categoryCode}
            assetDbId={init.id}
            value={f}
            set={set}
            opts={opts}
            customFields={customFields}
            fieldConfig={fieldConfig}
            errors={errors}
            secretFlags={{
              hasOsProductKey: init.hasOsProductKey, hasMsProductKey: init.hasMsProductKey,
              hasAnyDeskPass: init.hasAnyDeskPass, hasUbuntuPass: init.hasUbuntuPass,
              hasOmId: init.hasOmId, hasOmPass: init.hasOmPass,
              hasLoginPass: init.hasLoginPass, hasHikconnectPass: init.hasHikconnectPass,
            }}
          />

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
