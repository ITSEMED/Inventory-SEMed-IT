"use client";
import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";
import { listTonerCartridgeModels } from "@/lib/actions/lookups";

export type TonerRow = { cartridgeModel: string; color: string; quantity: string; serialNo: string; price: string };

export const emptyToner: TonerRow = { cartridgeModel: "", color: "", quantity: "1", serialNo: "", price: "" };

/**
 * ฟอร์มกรอกหมึกที่เปลี่ยนแบบย่อ — คู่ขนานกับ <BatteryRows> ของ UPS
 * ใช้ตอนปิดงานซ่อมปริ้นเตอร์ (เก็บเท่าที่จำเป็น) ส่วนฟอร์มเต็ม (มิเตอร์/ผู้จำหน่าย/ผู้ดำเนินการ)
 * อยู่ที่ <PrinterTonerHistory> ในหน้ารายละเอียดเครื่อง
 */
export function TonerRows({ value, onChange }: { value: TonerRow[]; onChange: (v: TonerRow[]) => void }) {
  const set = (i: number, k: keyof TonerRow, v: string) => onChange(value.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const [cartridgeModels, setCartridgeModels] = useState<string[]>([]);
  useEffect(() => { listTonerCartridgeModels().then(setCartridgeModels).catch(() => {}); }, []);
  return (
    <div className="grid gap-2">
      {value.map((r, i) => (
        <div key={i} className="rounded-xl border border-border p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">ตลับ {i + 1}</span>
            {/* size="icon" ไม่ใช่ "sm" + h-6 w-6 p-0 เอง — เดิมเป้ากดเหลือ 24px ต่ำกว่าเกณฑ์มือถือ 44px (audit 2569-08-20) */}
            <Button type="button" variant="ghost" size="icon" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">รุ่นหมึก/ตลับ</label>
              <Combobox value={r.cartridgeModel} onChange={(v) => set(i, "cartridgeModel", v)} options={cartridgeModels} placeholder="เลือก/พิมพ์รุ่นหมึก เช่น TK-1175" /></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">สี</label>
              <Select value={r.color} onChange={(e) => set(i, "color", e.target.value)}>
                <option value="">-</option>
                <option value="Black">Black</option>
                <option value="Cyan">Cyan</option>
                <option value="Magenta">Magenta</option>
                <option value="Yellow">Yellow</option>
              </Select></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">จำนวน (ตลับ)</label>
              <Input type="number" inputMode="numeric" value={r.quantity} onChange={(e) => set(i, "quantity", e.target.value)} /></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">ราคารวม</label>
              <Input type="number" inputMode="numeric" value={r.price} onChange={(e) => set(i, "price", e.target.value)} /></div>
            <div className="col-span-2 grid content-start gap-1"><label className="text-2xs text-muted-foreground">S/N ตลับ</label>
              <Input value={r.serialNo} onChange={(e) => set(i, "serialNo", e.target.value)} /></div>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1" onClick={() => onChange([...value, { ...emptyToner }])}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มตลับ
      </Button>
    </div>
  );
}
