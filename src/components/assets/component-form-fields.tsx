"use client";

import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";

/**
 * ฟอร์มกรอกข้อมูลชิ้นส่วน (BOM) — แยกออกมาจาก component-bom.tsx เพื่อใช้ซ้ำได้ทั้งจากหน้า BOM
 * (เพิ่ม/แก้ไขชิ้นส่วนของเครื่อง) และจากหน้าใบซ่อม (เพิ่มชิ้นส่วนใหม่พร้อมผูกกับใบซ่อมทันที ไม่ต้อง
 * สลับไปหน้าอุปกรณ์ก่อน) ทั้งสองที่ต้องได้ฟอร์มครบทุกช่องเหมือนกัน ไม่ใช่เวอร์ชันย่อ
 */

export const TYPE_LABEL: Record<string, string> = {
  cpu: "CPU/หน่วยประมวลผล",
  ram: "RAM/หน่วยความจำ",
  storage: "Storage/SSD-HDD",
  gpu: "การ์ดจอ (GPU)",
  motherboard: "เมนบอร์ด",
  psu: "Power Supply",
  case_chassis: "เคส",
  cooler: "ระบบระบายความร้อน",
  monitor: "จอมอนิเตอร์ (ผูกกับเครื่อง)",
  other: "อื่นๆ",
};

/**
 * ยี่ห้อตั้งต้นแยกตามหมวด — เป็นแค่ "จุดเริ่ม" ไม่ใช่รายการปิด
 * ผู้ใช้เพิ่มยี่ห้อใหม่ได้จากช่องนี้เลย (ปุ่ม ＋ ใน Combobox) แล้วค่าที่กรอกจะถูก
 * ดึงกลับมาเป็นตัวเลือกให้เองในครั้งถัดไป เพราะหน้า asset ส่ง distinct brand จาก DB มารวมด้วย
 * — แพตเทิร์นเดียวกับ licenseTypes ในหน้า /software จึงไม่ต้องมีตารางยี่ห้อหรือหน้าจัดการแยก
 *
 * NB: CPU/GPU จงใจแยกกัน — Intel/AMD ทำทั้ง CPU และ GPU แต่การ์ดจอที่ซื้อจริง
 * มักเป็นยี่ห้อผู้ผลิตการ์ด (Gigabyte/ASUS/MSI) ไม่ใช่ชื่อชิป
 */
export const TYPE_BRANDS: Record<string, string[]> = {
  cpu: ["Intel", "AMD"],
  ram: ["Kingston", "Corsair", "G.Skill", "Crucial", "ADATA", "TeamGroup", "Samsung", "SK hynix"],
  storage: ["Samsung", "Western Digital", "Seagate", "Kingston", "Crucial", "ADATA", "Intel", "Micron"],
  gpu: ["ASUS", "Gigabyte", "MSI", "Zotac", "Palit", "Galax", "Sapphire", "PowerColor", "Colorful", "Inno3D"],
  motherboard: ["ASUS", "Gigabyte", "MSI", "ASRock", "Biostar"],
  psu: ["Seasonic", "Corsair", "Cooler Master", "Antec", "Thermaltake", "FSP", "be quiet!"],
  case_chassis: ["Cooler Master", "NZXT", "Corsair", "Lian Li", "Thermaltake", "Fractal Design"],
  cooler: ["Cooler Master", "Noctua", "Deepcool", "Thermalright", "Arctic", "be quiet!"],
  monitor: ["Dell", "HP", "ASUS", "Acer", "Samsung", "LG", "BenQ", "AOC", "ViewSonic", "Philips"],
  other: [],
};

export type VendorOpt = { id: number; name: string };

export type ComponentFormState = {
  id: number | null;
  componentType: string;
  brand: string;
  model: string;
  serialNo: string;
  spec: string;
  purchaseDate: string;
  warrantyEnd: string;
  warrantyAdvice: string;
  price: string;
  vendorId: string;
  installedDate: string;
  notes: string;
};

export function emptyComponentForm(): ComponentFormState {
  return {
    id: null,
    componentType: "cpu",
    brand: "",
    model: "",
    serialNo: "",
    spec: "",
    purchaseDate: "",
    warrantyEnd: "",
    warrantyAdvice: "",
    price: "",
    vendorId: "",
    installedDate: new Date().toISOString().slice(0, 10),
    notes: "",
  };
}

export function ComponentFormFields({
  form,
  set,
  vendors,
  knownBrands = {},
  knownModels = {},
}: {
  form: ComponentFormState;
  set: (k: keyof ComponentFormState, v: string) => void;
  vendors: VendorOpt[];
  knownBrands?: Record<string, string[]>;
  knownModels?: Record<string, string[]>;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="grid gap-1.5">
        <Label>ประเภทชิ้นส่วน</Label>
        <Select value={form.componentType} onChange={(e) => set("componentType", e.target.value)}>
          {Object.entries(TYPE_LABEL).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label>ยี่ห้อ</Label>
        {/* ตัวเลือกเปลี่ยนตามหมวดที่เลือก (CPU→Intel/AMD, GPU→Gigabyte/ASUS…)
            รวมยี่ห้อที่เคยกรอกไว้จริงใน DB ด้วย ค่าที่เพิ่มใหม่จะกลายเป็นตัวเลือกรอบหน้าเอง */}
        <Combobox
          value={form.brand}
          onChange={(v) => set("brand", v)}
          options={[...(TYPE_BRANDS[form.componentType] ?? []), ...(knownBrands[form.componentType] ?? [])]}
          placeholder="เลือกยี่ห้อ หรือพิมพ์เพิ่ม…"
          aria-label="ยี่ห้อชิ้นส่วน"
        />
      </div>
      <div className="grid gap-1.5">
        <Label>รุ่น / Model</Label>
        <Combobox
          value={form.model}
          onChange={(v) => set("model", v)}
          options={knownModels[form.componentType] ?? []}
          placeholder="เลือกรุ่น หรือพิมพ์เพิ่ม…"
          aria-label="รุ่นชิ้นส่วน"
        />
      </div>
      <div className="grid gap-1.5">
        <Label>Serial No.</Label>
        <Input value={form.serialNo} onChange={(e) => set("serialNo", e.target.value)} />
      </div>
      <div className="col-span-2 grid gap-1.5">
        <Label>สเปค (เช่น 16GB DDR4 3200MHz, 1TB NVMe SSD)</Label>
        <Input value={form.spec} onChange={(e) => set("spec", e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label>วันที่ซื้อ</Label>
        <DatePicker value={form.purchaseDate} onChange={(v) => set("purchaseDate", v)} />
      </div>
      <div className="grid gap-1.5">
        <Label>วันที่ติดตั้ง</Label>
        <DatePicker value={form.installedDate} onChange={(v) => set("installedDate", v)} />
      </div>
      <div className="grid gap-1.5">
        <Label>ประกันหมด</Label>
        <DatePicker value={form.warrantyEnd} onChange={(v) => set("warrantyEnd", v)} />
      </div>
      <div className="grid gap-1.5">
        <Label>Advice / รหัสเคลม</Label>
        <Input value={form.warrantyAdvice} onChange={(e) => set("warrantyAdvice", e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label>ราคา</Label>
        <Input type="number" value={form.price} onChange={(e) => set("price", e.target.value)} />
      </div>
      <div className="grid gap-1.5">
        <Label>ผู้จำหน่าย</Label>
        <Select value={form.vendorId} onChange={(e) => set("vendorId", e.target.value)}>
          <option value="">-</option>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>{v.name}</option>
          ))}
        </Select>
      </div>
      <div className="col-span-2 grid gap-1.5">
        <Label>หมายเหตุ</Label>
        <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} />
      </div>
    </div>
  );
}
