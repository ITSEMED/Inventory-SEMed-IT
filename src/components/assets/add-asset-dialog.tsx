"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  createAsset, nextAssetId, getAssetFieldOptions,
  updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail,
} from "@/lib/actions/assets";
import { listCustomFields } from "@/lib/actions/custom-fields";
import { resolveBaseFieldConfig, type ResolvedFieldConfig } from "@/lib/actions/field-defs";
import { assetFieldFlags } from "./asset-field-flags";
import { AssetForm, BLANK_ASSET_FORM, type AssetFormState, type FieldOptions, type CustomFieldDef } from "./asset-form";

type Dept = { id: number; name: string };

export function AddAssetDialog({ categoryCode, departments }: { categoryCode: string; departments: Dept[] }) {
  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const isRouter = ["10", "11", "13"].includes(categoryCode);
  const hasNetSection = showIp || showLogin || showHik;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [createdAssetId, setCreatedAssetId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [f, setF] = useState<AssetFormState>({ ...BLANK_ASSET_FORM });
  const set = <K extends keyof AssetFormState>(k: K, v: AssetFormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const [opts, setOpts] = useState<FieldOptions>({ types: [], brands: [], series: [], vendors: [] });
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);
  const [fieldConfig, setFieldConfig] = useState<ResolvedFieldConfig>();

  // เปิดฟอร์ม → เติม asset_id เลขล่าสุด+1 อัตโนมัติ (แก้ไขได้) + โหลดตัวเลือก combobox + custom fields
  useEffect(() => {
    if (!open) return;
    let active = true;
    nextAssetId(categoryCode).then((id) => { if (active && id) setF((s) => (s.assetId ? s : { ...s, assetId: id })); });
    getAssetFieldOptions(categoryCode).then((o) => { if (active) setOpts(o); });
    listCustomFields(categoryCode).then((r) => { if (active) setCustomFields(r.filter((f) => f.active).map((f) => ({ key: f.key, label: f.label, type: f.type, options: f.options, required: f.required }))); });
    resolveBaseFieldConfig(categoryCode).then((c) => { if (active) setFieldConfig(c); });
    return () => { active = false; };
  }, [open, categoryCode]);

  function submit() {
    const num = (v: string) => (v.trim() !== "" ? Number(v) : null);
    if (fieldConfig) {
      const checks: { key: keyof AssetFormState; cfgKey: string }[] = [
        { key: "deviceName", cfgKey: "deviceName" }, { key: "itemType", cfgKey: "itemType" },
        { key: "brand", cfgKey: "brand" }, { key: "series", cfgKey: "series" },
        { key: "serialNo", cfgKey: "serialNo" }, { key: "location", cfgKey: "location" },
        { key: "dateAdded", cfgKey: "dateAdded" }, { key: "warrantyEnd", cfgKey: "warrantyEnd" },
        { key: "purchasePrice", cfgKey: "purchasePrice" }, { key: "vendorName", cfgKey: "vendorName" },
        { key: "screenSize", cfgKey: "screenSize" }, { key: "deskPhone", cfgKey: "deskPhone" },
        { key: "status", cfgKey: "status" },
      ];
      for (const c of checks) {
        if (c.key === "screenSize" && !["02", "08"].includes(categoryCode)) continue;
        if (c.key === "deskPhone" && categoryCode !== "06") continue;
        const conf = fieldConfig[c.cfgKey];
        if (conf?.required && conf?.visible) {
          const v = f[c.key];
          if (v == null || String(v).trim() === "") {
            toast.error(`กรุณากรอก "${conf.label}"`);
            return;
          }
        }
      }
    }
    start(async () => {
      const res = await createAsset({
        assetId: f.assetId.trim(),
        categoryCode,
        data: {
          itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
          series: f.series || null, serialNo: f.serialNo || null, location: f.location || null,
          departmentId: f.departmentId ? Number(f.departmentId) : null,
          dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null,
          purchasePrice: num(f.purchasePrice), vendorName: f.vendorName || null,
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost", remark: f.remark || null,
          screenSize: f.screenSize || null, deviceType: isComputer ? (f.deviceType || f.itemType || null) : null,
          acquisitionSource: (f.acquisitionSource || "purchase") as "purchase" | "from_stock" | "donation" | "transfer",
          customData: f.customData,
        },
      });
      if (!res.ok || res.id == null) { toast.error(res.error ?? "เพิ่มไม่สำเร็จ"); return; }
      const id = res.id;
      const results: { ok: boolean; error?: string }[] = [];
      if (isComputer) {
        results.push(await updateComputerSpec({
          assetId: id,
          data: {
            deviceType: f.deviceType || f.itemType || null, cpu: f.cpu || null, ram: f.ram || null, vga: f.vga || null,
            monitorInfo: f.monitorInfo || null,
            osLicenseType: (f.osLicenseType || null) as "OEM" | "FPP" | "HOME" | "HOME_OEM" | "PRO" | "VOLUME" | "LINUX" | "NONE" | null,
            edrInstalled: f.edrInstalled,
            anyDeskId: f.anyDeskId || null,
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
        results.push(await updateMobileDetail({
          assetId: id,
          data: {
            phoneNumber: f.phoneNumber || null, imei: f.imei || null, simPackage: f.simPackage || null,
            simPackagePrice: num(f.simPackagePrice), simBillingCycle: f.simBillingCycle || null,
          },
        }));
      }
      if (hasNetSection) {
        results.push(await updateNetworkDetail({
          assetId: id,
          data: {
            ipAddress: f.ipAddress || null, macAddress: f.macAddress || null, firmwareVersion: f.firmwareVersion || null,
            port: num(f.port), deviceNumber: num(f.deviceNumber),
            loginUser: f.loginUser || null,
            ...(f.loginPass ? { loginPass: f.loginPass } : {}),
            ...(f.hikconnectPass ? { hikconnectPass: f.hikconnectPass } : {}),
            ...(isRouter ? {
              publicIp: f.publicIp || null, dhcpRange: f.dhcpRange || null,
              ispProvider: f.ispProvider || null, ispPackage: f.ispPackage || null, ispMonthlyPrice: num(f.ispMonthlyPrice),
              ispContractMonths: num(f.ispContractMonths), ispContractEnd: f.ispContractEnd || null,
              ispSpeedDown: f.ispSpeedDown || null, ispSpeedUp: f.ispSpeedUp || null,
            } : {}),
          },
        }));
      }
      if (categoryCode === "06") {
        results.push(await updatePhoneDetail({ assetId: id, phoneNumber: f.deskPhone || null }));
      }
      const failed = results.find((r) => r && !r.ok);
      if (failed) {
        toast.warning(`เพิ่มอุปกรณ์ ${res.assetId} แล้ว แต่บันทึกรายละเอียดบางส่วนไม่สำเร็จ: ${failed.error ?? ""}`);
      } else {
        toast.success(`เพิ่มอุปกรณ์ ${res.assetId} แล้ว`);
      }
      setOpen(false);
      setCreatedAssetId(res.assetId ?? f.assetId.trim());
      router.refresh();
      setF({ ...BLANK_ASSET_FORM });
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์ใหม่</DialogTitle></DialogHeader>
          <AssetForm mode="add" categoryCode={categoryCode} value={f} set={set} opts={opts} departments={departments} customFields={customFields} fieldConfig={fieldConfig} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending} disabled={!f.assetId.trim()}>เพิ่ม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!createdAssetId} onOpenChange={(o) => !o && setCreatedAssetId(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์สำเร็จ</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            เพิ่มอุปกรณ์ <span className="font-mono font-semibold text-foreground">{createdAssetId}</span> เรียบร้อยแล้ว
            ต้องการพิมพ์สติกเกอร์ป้ายอุปกรณ์นี้เลยไหม?
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreatedAssetId(null)}>ข้าม</Button>
            <Button
              variant="primary"
              className="gap-1.5"
              onClick={() => {
                const id = createdAssetId;
                setCreatedAssetId(null);
                router.push(`/assets/labels?preselect=${encodeURIComponent(id ?? "")}`);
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
