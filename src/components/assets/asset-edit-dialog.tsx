"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { updateAsset, updateComputerSpec, updateMobileDetail, updateNetworkDetail, updatePhoneDetail, getAssetFieldOptions } from "@/lib/actions/assets";
import { assetFieldFlags } from "./asset-field-flags";

type Init = {
  id: number;
  categoryCode: string;
  deviceName: string | null; brand: string | null; series: string | null; serialNo: string | null;
  itemType: string | null; location: string | null;
  dateAdded: string | null; warrantyEnd: string | null; purchasePrice: number | null;
  vendorName: string | null; status: string; remark: string | null;
  screenSize?: string | null;   // จอ (02) / ทีวี (08)
  // computer
  cpu?: string | null; ram?: string | null; vga?: string | null; deviceType?: string | null; edrInstalled?: boolean;
  monitorInfo?: string | null; osLicenseType?: string | null;
  anyDeskId?: string | null;
  // computer secrets (write-only) — ส่งเฉพาะ has* flag ไม่ส่งค่าจริงมา client
  hasOsProductKey?: boolean; hasMsProductKey?: boolean; hasAnyDeskPass?: boolean;
  hasUbuntuPass?: boolean; hasOmId?: boolean; hasOmPass?: boolean;
  // mobile
  phoneNumber?: string | null; imei?: string | null; simPackage?: string | null; simPackagePrice?: number | null; simBillingCycle?: string | null;
  // network / access-control
  ipAddress?: string | null; port?: number | null; deviceNumber?: number | null;
  // clinic network / credentials
  publicIp?: string | null; dhcpRange?: string | null; macAddress?: string | null; firmwareVersion?: string | null;
  loginUser?: string | null; hasLoginPass?: boolean; hasHikconnectPass?: boolean;
  // router ISP
  ispProvider?: string | null; ispPackage?: string | null; ispMonthlyPrice?: number | null;
  ispContractMonths?: number | null; ispContractEnd?: string | null; ispSpeedDown?: string | null; ispSpeedUp?: string | null;
  deskPhoneNumber?: string | null;   // เบอร์โต๊ะ (06)
};

const STATUS = [
  { v: "active", l: "ใช้งาน" }, { v: "spare", l: "สำรอง" }, { v: "repair", l: "ส่งซ่อม" },
  { v: "retired", l: "ยกเลิก" }, { v: "lost", l: "สูญหาย" },
];

// ชนิดคอมพิวเตอร์ (ตายตัว)
const DEVICE_TYPES = ["PC", "Notebook", "AIO", "Mini PC", "SERVER"];

// ลิขสิทธิ์ Windows (enum OsLicenseType)
const OS_LICENSE: { v: string; l: string }[] = [
  { v: "", l: "— ไม่ระบุ —" },
  { v: "OEM", l: "OEM (ติดมากับเครื่อง)" },
  { v: "FPP", l: "FPP (กล่อง)" },
  { v: "HOME", l: "Home" },
  { v: "HOME_OEM", l: "Home OEM" },
  { v: "PRO", l: "Pro" },
  { v: "VOLUME", l: "Volume License" },
  { v: "LINUX", l: "Linux" },
  { v: "NONE", l: "ไม่มีลิขสิทธิ์" },
];

const SCREEN_CATS = ["02", "08"];   // จอมอนิเตอร์ / ทีวี

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

export function AssetEditDialog({ init }: { init: Init }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [f, setF] = useState(() => ({
    ...init,
    dateAdded: toDateInput(init.dateAdded),
    warrantyEnd: toDateInput(init.warrantyEnd),
    ispContractEnd: toDateInput(init.ispContractEnd ?? null),
    loginPass: "", // ปล่อยว่าง = ไม่แก้รหัสเดิม
    hikconnectPass: "",
    anyDeskId: init.anyDeskId ?? "",
    // ความลับ (write-only) — ปล่อยว่าง = ไม่แก้ของเดิม
    osProductKey: "", msProductKey: "", anyDeskPass: "", ubuntuPass: "", omId: "", omPass: "",
    deskPhoneNumber: init.deskPhoneNumber ?? "",
  }));
  const set = (k: keyof typeof f, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const [opts, setOpts] = useState<{ types: string[]; brands: string[]; series: string[]; vendors: string[] }>({ types: [], brands: [], series: [], vendors: [] });
  useEffect(() => { if (open) getAssetFieldOptions(init.categoryCode).then(setOpts); }, [open, init.categoryCode]);

  const { isComputer, isMobile, showIp, showLogin, showHik } = assetFieldFlags(init.categoryCode);
  const isRouter = ["10", "11", "13"].includes(init.categoryCode); // มีบล็อก ISP
  const showScreen = SCREEN_CATS.includes(init.categoryCode);      // จอ/ทีวี → ช่องขนาดหน้าจอ
  const hasNetSection = showIp || showLogin || showHik;

  function submit() {
    start(async () => {
      const r1 = await updateAsset({
        assetId: init.id,
        data: {
          deviceName: f.deviceName || null, brand: f.brand || null, series: f.series || null,
          serialNo: f.serialNo || null, itemType: f.itemType || null, location: f.location || null,
          dateAdded: f.dateAdded || "", warrantyEnd: f.warrantyEnd || "",
          purchasePrice: f.purchasePrice != null && `${f.purchasePrice}` !== "" ? Number(f.purchasePrice) : null,
          vendorName: f.vendorName || null,
          ...(showScreen ? { screenSize: f.screenSize || null } : {}),
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost",
          remark: f.remark || null,
        },
      });
      if (!r1.ok) { toast.error(r1.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (isComputer) {
        await updateComputerSpec({
          assetId: init.id,
          data: {
            deviceType: f.deviceType, cpu: f.cpu, ram: f.ram, vga: f.vga, edrInstalled: f.edrInstalled,
            monitorInfo: f.monitorInfo || null,
            osLicenseType: (f.osLicenseType || null) as "OEM" | "FPP" | "HOME" | "HOME_OEM" | "PRO" | "VOLUME" | "LINUX" | "NONE" | null,
            anyDeskId: f.anyDeskId || null,
            // ความลับ: ส่งเฉพาะที่กรอกใหม่ (ว่าง = ไม่แตะของเดิม)
            ...(f.osProductKey ? { osProductKey: f.osProductKey } : {}),
            ...(f.msProductKey ? { msProductKey: f.msProductKey } : {}),
            ...(f.anyDeskPass ? { anyDeskPass: f.anyDeskPass } : {}),
            ...(f.ubuntuPass ? { ubuntuPass: f.ubuntuPass } : {}),
            ...(f.omId ? { omId: f.omId } : {}),
            ...(f.omPass ? { omPass: f.omPass } : {}),
          },
        });
      }
      if (isMobile) {
        await updateMobileDetail({ assetId: init.id, data: { phoneNumber: f.phoneNumber, imei: f.imei, simPackage: f.simPackage, simPackagePrice: f.simPackagePrice != null && `${f.simPackagePrice}` !== "" ? Number(f.simPackagePrice) : null, simBillingCycle: f.simBillingCycle } });
      }
      if (hasNetSection) {
        const num = (v: unknown) => (v != null && `${v}` !== "" ? Number(v) : null);
        await updateNetworkDetail({
          assetId: init.id,
          data: {
            ipAddress: f.ipAddress, macAddress: f.macAddress, firmwareVersion: f.firmwareVersion,
            port: num(f.port), deviceNumber: num(f.deviceNumber),
            loginUser: f.loginUser,
            // ส่งเฉพาะเมื่อกรอกรหัสใหม่ (ว่าง = ไม่แตะของเดิม)
            ...(f.loginPass ? { loginPass: f.loginPass } : {}),
            ...(f.hikconnectPass ? { hikconnectPass: f.hikconnectPass } : {}),
            ...(isRouter ? {
              publicIp: f.publicIp, dhcpRange: f.dhcpRange,
              ispProvider: f.ispProvider, ispPackage: f.ispPackage, ispMonthlyPrice: num(f.ispMonthlyPrice),
              ispContractMonths: num(f.ispContractMonths), ispContractEnd: f.ispContractEnd || null,
              ispSpeedDown: f.ispSpeedDown, ispSpeedUp: f.ispSpeedUp,
            } : {}),
          },
        });
      }
      if (init.categoryCode === "06") {
        await updatePhoneDetail({ assetId: init.id, phoneNumber: f.deskPhoneNumber || null });
      }
      toast.success("บันทึกข้อมูลเรียบร้อย");
      setOpen(false);
    });
  }

  const field = (label: string, k: keyof typeof f, type = "text") => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Input type={type} value={(f[k] as string | number | null) ?? ""} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  const combo = (label: string, k: keyof typeof f, options: string[]) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={(f[k] as string) ?? ""} onChange={(v) => set(k, v)} options={options} />
    </div>
  );

  // ช่องความลับ (write-only) — โชว์ placeholder ว่ามีค่าอยู่แล้วไหม, เว้นว่าง = ไม่เปลี่ยน
  const secretField = (label: string, k: keyof typeof f, has?: boolean) => (
    <div className="grid gap-1.5">
      <Label>{label}{has ? <span className="ml-1 text-2xs font-normal text-muted-foreground">· เว้นว่าง = ไม่เปลี่ยน</span> : ""}</Label>
      <Input type="text" value={(f[k] as string) ?? ""} placeholder={has ? "●●●●●● (มีค่าอยู่แล้ว)" : "กรอกค่า"} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Pencil className="h-3.5 w-3.5" /> แก้ไข
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>แก้ไขข้อมูลอุปกรณ์</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {field("ชื่ออุปกรณ์", "deviceName")}
            {isComputer ? field("ประเภท", "itemType") : combo("ประเภท", "itemType", opts.types)}
            {combo("ยี่ห้อ", "brand", opts.brands)}
            {combo("รุ่น / Series", "series", opts.series)}
            {field("Serial No.", "serialNo")}
            {field("สถานที่", "location")}
            {field("วันที่เพิ่ม", "dateAdded", "date")}
            {field("ประกันหมด", "warrantyEnd", "date")}
            {field("ราคา", "purchasePrice", "number")}
            {combo("ผู้ขาย/Vendor", "vendorName", opts.vendors)}
            {showScreen && field("ขนาดหน้าจอ (นิ้ว)", "screenSize")}
            {init.categoryCode === "06" && field("เบอร์โต๊ะ", "deskPhoneNumber")}
            <div className="grid gap-1.5">
              <Label>สถานะ</Label>
              <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
                {STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
              </Select>
            </div>
          </div>

          {isComputer && (
            <>
              <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
                <p className="col-span-2 text-xs font-semibold text-muted-foreground">สเปคเครื่อง</p>
                <div className="grid gap-1.5">
                  <Label>ชนิด (PC/Notebook/...)</Label>
                  <Select value={f.deviceType ?? ""} onChange={(e) => set("deviceType", e.target.value)}>
                    <option value="">— เลือกชนิด —</option>
                    {DEVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    {/* เผื่อค่าที่มีอยู่ไม่ตรงลิสต์ */}
                    {f.deviceType && !DEVICE_TYPES.includes(f.deviceType) && <option value={f.deviceType}>{f.deviceType}</option>}
                  </Select>
                </div>
                {field("CPU", "cpu")}
                {field("RAM", "ram")}
                {field("VGA", "vga")}
                {field("จอ / ข้อความ", "monitorInfo")}
                <div className="grid gap-1.5">
                  <Label>OS License</Label>
                  <Select value={f.osLicenseType ?? ""} onChange={(e) => set("osLicenseType", e.target.value)}>
                    {OS_LICENSE.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                    {f.osLicenseType && !OS_LICENSE.some((o) => o.v === f.osLicenseType) && <option value={f.osLicenseType}>{f.osLicenseType}</option>}
                  </Select>
                </div>
                <div className="col-span-2 flex items-center gap-2">
                  <input id="edr" type="checkbox" checked={!!f.edrInstalled} onChange={(e) => set("edrInstalled", e.target.checked)} />
                  <Label>ติดตั้ง EDR แล้ว</Label>
                </div>
              </div>

              <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
                <p className="col-span-2 text-xs font-semibold text-muted-foreground">
                  ลิขสิทธิ์ / รหัสเข้าถึง <span className="font-normal text-muted-foreground/70">(เข้ารหัสในฐานข้อมูล)</span>
                </p>
                {secretField("Windows Product Key", "osProductKey", init.hasOsProductKey)}
                {secretField("MS Product Key", "msProductKey", init.hasMsProductKey)}
                {field("AnyDesk ID", "anyDeskId")}
                {secretField("AnyDesk Password", "anyDeskPass", init.hasAnyDeskPass)}
                {secretField("Ubuntu Password", "ubuntuPass", init.hasUbuntuPass)}
                {secretField("OM ID", "omId", init.hasOmId)}
                {secretField("OM Password", "omPass", init.hasOmPass)}
              </div>
            </>
          )}

          {isMobile && (
            <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
              <p className="col-span-2 text-xs font-semibold text-muted-foreground">ซิม / เบอร์</p>
              {field("เบอร์โทรศัพท์", "phoneNumber")}
              {field("IMEI", "imei")}
              {field("แพ็คเกจซิม", "simPackage")}
              {field("ราคาแพ็คเกจ", "simPackagePrice", "number")}
              <div className="grid gap-1.5">
                <Label>รอบบิล</Label>
                <Select value={f.simBillingCycle ?? ""} onChange={(e) => set("simBillingCycle", e.target.value)}>
                  <option value="">-</option>
                  <option value="monthly">รายเดือน</option>
                  <option value="yearly">รายปี</option>
                </Select>
              </div>
            </div>
          )}

          {hasNetSection && (
            <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
              <p className="col-span-2 text-xs font-semibold text-muted-foreground">เครือข่าย</p>
              {showIp && field("IP Address", "ipAddress")}
              {showIp && field("MAC Address", "macAddress")}
              {isRouter && field("Firmware", "firmwareVersion")}
              {isRouter && field("Port", "port", "number")}
              {isRouter && field("Device No.", "deviceNumber", "number")}
              {showLogin && field("Username", "loginUser")}
              {showLogin && (
                <div className="grid gap-1.5">
                  <Label>Password {init.hasLoginPass ? "(เว้นว่าง = ไม่เปลี่ยน)" : ""}</Label>
                  <Input type="text" value={f.loginPass} placeholder={init.hasLoginPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("loginPass", e.target.value)} />
                </div>
              )}
              {showHik && (
                <div className="grid gap-1.5">
                  <Label>Hikconnect Password {init.hasHikconnectPass ? "(เว้นว่าง = ไม่เปลี่ยน)" : ""}</Label>
                  <Input type="text" value={f.hikconnectPass} placeholder={init.hasHikconnectPass ? "●●●●●● (มีรหัสอยู่แล้ว)" : "กรอกรหัส"} onChange={(e) => set("hikconnectPass", e.target.value)} />
                </div>
              )}
            </div>
          )}

          {isRouter && (
            <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
              <p className="col-span-2 text-xs font-semibold text-muted-foreground">อินเทอร์เน็ต / ISP (สำหรับ Router)</p>
              {field("Public IP", "publicIp")}
              {field("DHCP Range", "dhcpRange")}
              {field("ผู้ให้บริการ (ค่าย)", "ispProvider")}
              {field("แพ็คเกจ", "ispPackage")}
              {field("ราคา/เดือน (บาท)", "ispMonthlyPrice", "number")}
              {field("ระยะสัญญา (เดือน)", "ispContractMonths", "number")}
              {field("วันหมดสัญญา", "ispContractEnd", "date")}
              {field("ความเร็ว Download", "ispSpeedDown")}
              {field("ความเร็ว Upload", "ispSpeedUp")}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>หมายเหตุ</Label>
            <Textarea value={f.remark ?? ""} onChange={(e) => set("remark", e.target.value)} />
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
