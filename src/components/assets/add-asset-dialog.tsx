"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { createAsset, nextAssetId, getAssetFieldOptions } from "@/lib/actions/assets";
import { assetFieldFlags } from "./asset-field-flags";

type Dept = { id: number; name: string };

// ชนิดคอมพิวเตอร์ (ตายตัว) — ใช้เป็น dropdown ในหมวดคอมพิวเตอร์
const DEVICE_TYPES = ["PC", "Notebook", "AIO", "Mini PC", "SERVER"];

const BLANK = {
  assetId: "", itemType: "", deviceName: "", brand: "", series: "", serialNo: "",
  location: "", departmentId: "", dateAdded: "", warrantyEnd: "", purchasePrice: "", vendorName: "", status: "spare",
  ipAddress: "", loginUser: "", loginPass: "", hikconnectPass: "",
  deskPhone: "", phoneNumber: "", imei: "", simPackage: "", simPackagePrice: "", simBillingCycle: "",
};

export function AddAssetDialog({ categoryCode, departments }: { categoryCode: string; departments: Dept[] }) {
  const { isComputer, showIp, showLogin, showHik } = assetFieldFlags(categoryCode);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [createdAssetId, setCreatedAssetId] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [f, setF] = useState({ ...BLANK });
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }));
  const [opts, setOpts] = useState<{ types: string[]; brands: string[]; series: string[]; vendors: string[] }>({ types: [], brands: [], series: [], vendors: [] });

  // เปิดฟอร์ม → เติม asset_id เลขล่าสุด+1 อัตโนมัติ (แก้ไขได้) + โหลดตัวเลือก combobox
  useEffect(() => {
    if (!open) return;
    let active = true;
    nextAssetId(categoryCode).then((id) => { if (active && id) setF((s) => (s.assetId ? s : { ...s, assetId: id })); });
    getAssetFieldOptions(categoryCode).then((o) => { if (active) setOpts(o); });
    return () => { active = false; };
  }, [open, categoryCode]);

  function submit() {
    start(async () => {
      const res = await createAsset({
        assetId: f.assetId.trim(),
        categoryCode,
        data: {
          itemType: f.itemType || null, deviceName: f.deviceName || null, brand: f.brand || null,
          series: f.series || null, serialNo: f.serialNo || null, location: f.location || null,
          departmentId: f.departmentId ? Number(f.departmentId) : null,
          dateAdded: f.dateAdded || null, warrantyEnd: f.warrantyEnd || null,
          purchasePrice: f.purchasePrice ? Number(f.purchasePrice) : null,
          vendorName: f.vendorName || null, status: f.status as "active" | "spare" | "repair" | "retired" | "lost",
          ipAddress: f.ipAddress || null,
          loginUser: f.loginUser || null, loginPass: f.loginPass || null, hikconnectPass: f.hikconnectPass || null,
          deviceType: isComputer ? (f.itemType || null) : null,
          deskPhone: f.deskPhone || null,
          phoneNumber: f.phoneNumber || null, imei: f.imei || null,
          simPackage: f.simPackage || null,
          simPackagePrice: f.simPackagePrice ? Number(f.simPackagePrice) : null,
          simBillingCycle: f.simBillingCycle || null,
        },
      });
      if (res.ok) {
        toast.success(`เพิ่มอุปกรณ์ ${res.assetId} แล้ว`);
        setOpen(false);
        setCreatedAssetId(res.assetId ?? f.assetId.trim());
        router.refresh();
        setF({ ...BLANK });
      } else toast.error(res.error ?? "เพิ่มไม่สำเร็จ");
    });
  }

  const field = (label: string, k: keyof typeof f, type = "text") => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Input type={type} value={f[k]} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  const combo = (label: string, k: keyof typeof f, options: string[]) => (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Combobox value={f[k] as string} onChange={(v) => set(k, v)} options={options} />
    </div>
  );

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มอุปกรณ์
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>เพิ่มอุปกรณ์ใหม่</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Asset ID *</Label>
              <Input value={f.assetId} onChange={(e) => set("assetId", e.target.value)} placeholder="เช่น 11001234" />
            </div>
            {isComputer ? (
              <div className="grid gap-1.5">
                <Label>ประเภท</Label>
                <Select value={f.itemType} onChange={(e) => set("itemType", e.target.value)}>
                  <option value="">— เลือกชนิด —</option>
                  {DEVICE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </Select>
              </div>
            ) : (
              combo("ประเภท", "itemType", opts.types)
            )}
            {field("ชื่ออุปกรณ์", "deviceName")}
            {combo("ยี่ห้อ", "brand", opts.brands)}
            {combo("รุ่น / Series", "series", opts.series)}
            {field("Serial No.", "serialNo")}
            {categoryCode === "06" && field("เบอร์โต๊ะ", "deskPhone")}
            {categoryCode === "09" && (
              <>
                {field("เบอร์โทรศัพท์", "phoneNumber")}
                {field("IMEI", "imei")}
                {field("แพ็คเกจซิม", "simPackage")}
                {field("ราคาแพ็คเกจ", "simPackagePrice", "number")}
                <div className="grid gap-1.5">
                  <Label>รอบบิล</Label>
                  <Select value={f.simBillingCycle} onChange={(e) => set("simBillingCycle", e.target.value)}>
                    <option value="">-</option>
                    <option value="monthly">รายเดือน</option>
                    <option value="yearly">รายปี</option>
                  </Select>
                </div>
              </>
            )}
            {showIp && (
              <div className="grid gap-1.5">
                <Label>IP Address</Label>
                <Input value={f.ipAddress} onChange={(e) => set("ipAddress", e.target.value)} placeholder="เช่น 192.168.1.50" className="font-mono" />
              </div>
            )}
            {showLogin && field("Username", "loginUser")}
            {showLogin && (
              <div className="grid gap-1.5">
                <Label>Password</Label>
                <Input type="password" value={f.loginPass} onChange={(e) => set("loginPass", e.target.value)} placeholder="รหัสเข้าอุปกรณ์ (เข้ารหัสเก็บ)" />
              </div>
            )}
            {showHik && (
              <div className="grid gap-1.5">
                <Label>Hikconnect Password</Label>
                <Input type="password" value={f.hikconnectPass} onChange={(e) => set("hikconnectPass", e.target.value)} placeholder="รหัส Hik-Connect (เข้ารหัสเก็บ)" />
              </div>
            )}
            {field("สถานที่", "location")}
            <div className="grid gap-1.5">
              <Label>แผนก</Label>
              <Select value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
                <option value="">— เลือกแผนก —</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            {field("วันที่เพิ่ม", "dateAdded", "date")}
            {field("ประกันหมด", "warrantyEnd", "date")}
            {field("ราคา", "purchasePrice", "number")}
            {combo("ผู้ขาย/Vendor", "vendorName", opts.vendors)}
            <div className="grid gap-1.5">
              <Label>สถานะ</Label>
              <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
                <option value="spare">สำรอง</option>
                <option value="active">ใช้งาน</option>
                <option value="repair">ส่งซ่อม</option>
                <option value="retired">ยกเลิก</option>
              </Select>
            </div>
          </div>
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
