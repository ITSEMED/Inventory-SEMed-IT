"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { updateAsset, updateComputerSpec, updateMobileDetail, updateNetworkDetail } from "@/lib/actions/assets";

type Init = {
  id: number;
  categoryCode: string;
  deviceName: string | null; brand: string | null; series: string | null; serialNo: string | null;
  itemType: string | null; location: string | null;
  dateAdded: string | null; warrantyEnd: string | null; purchasePrice: number | null;
  vendorName: string | null; status: string; remark: string | null;
  // computer
  cpu?: string | null; ram?: string | null; vga?: string | null; deviceType?: string | null; edrInstalled?: boolean;
  // mobile
  phoneNumber?: string | null; imei?: string | null; simPackage?: string | null; simPackagePrice?: number | null; simBillingCycle?: string | null;
  // network / access-control
  ipAddress?: string | null; port?: number | null; deviceNumber?: number | null;
};

const STATUS = [
  { v: "active", l: "ใช้งาน" }, { v: "spare", l: "สำรอง" }, { v: "repair", l: "ส่งซ่อม" },
  { v: "retired", l: "ยกเลิก" }, { v: "lost", l: "สูญหาย" },
];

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
  }));
  const set = (k: keyof typeof f, v: unknown) => setF((s) => ({ ...s, [k]: v }));

  const isComputer = init.categoryCode === "01";
  const isMobile = init.categoryCode === "09" || init.categoryCode === "07";
  const isNet = init.categoryCode === "10" || init.categoryCode === "13" || init.categoryCode === "11";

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
          status: f.status as "active" | "spare" | "repair" | "retired" | "lost",
          remark: f.remark || null,
        },
      });
      if (!r1.ok) { toast.error(r1.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (isComputer) {
        await updateComputerSpec({ assetId: init.id, data: { deviceType: f.deviceType, cpu: f.cpu, ram: f.ram, vga: f.vga, edrInstalled: f.edrInstalled } });
      }
      if (isMobile) {
        await updateMobileDetail({ assetId: init.id, data: { phoneNumber: f.phoneNumber, imei: f.imei, simPackage: f.simPackage, simPackagePrice: f.simPackagePrice != null && `${f.simPackagePrice}` !== "" ? Number(f.simPackagePrice) : null, simBillingCycle: f.simBillingCycle } });
      }
      if (isNet) {
        await updateNetworkDetail({ assetId: init.id, data: { ipAddress: f.ipAddress, port: f.port != null && `${f.port}` !== "" ? Number(f.port) : null, deviceNumber: f.deviceNumber != null && `${f.deviceNumber}` !== "" ? Number(f.deviceNumber) : null } });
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
            {field("ประเภท", "itemType")}
            {field("ยี่ห้อ", "brand")}
            {field("รุ่น / Series", "series")}
            {field("Serial No.", "serialNo")}
            {field("สถานที่", "location")}
            {field("วันที่เพิ่ม", "dateAdded", "date")}
            {field("ประกันหมด", "warrantyEnd", "date")}
            {field("ราคา", "purchasePrice", "number")}
            {field("ผู้ขาย/Vendor", "vendorName")}
            <div className="grid gap-1.5">
              <Label>สถานะ</Label>
              <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
                {STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
              </Select>
            </div>
          </div>

          {isComputer && (
            <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
              <p className="col-span-2 text-xs font-semibold text-muted-foreground">สเปคเครื่อง</p>
              {field("ประเภท (PC/NB/...)", "deviceType")}
              {field("CPU", "cpu")}
              {field("RAM", "ram")}
              {field("VGA", "vga")}
              <div className="col-span-2 flex items-center gap-2">
                <input id="edr" type="checkbox" checked={!!f.edrInstalled} onChange={(e) => set("edrInstalled", e.target.checked)} />
                <Label>ติดตั้ง EDR แล้ว</Label>
              </div>
            </div>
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

          {isNet && (
            <div className="mt-1 grid grid-cols-2 gap-3 border-t border-border pt-3">
              <p className="col-span-2 text-xs font-semibold text-muted-foreground">เครือข่าย</p>
              {field("IP Address", "ipAddress")}
              {field("Port", "port", "number")}
              {field("Device No.", "deviceNumber", "number")}
            </div>
          )}

          <div className="grid gap-1.5">
            <Label>หมายเหตุ</Label>
            <Textarea value={f.remark ?? ""} onChange={(e) => set("remark", e.target.value)} />
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} disabled={pending}>{pending ? "กำลังบันทึก..." : "บันทึก"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
