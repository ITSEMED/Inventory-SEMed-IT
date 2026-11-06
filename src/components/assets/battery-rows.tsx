"use client";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, X, Copy } from "lucide-react";

export type BatteryRow = { serialNo: string; warrantyNo: string; warrantyEnd: string; price: string };

export const emptyBattery: BatteryRow = { serialNo: "", warrantyNo: "", warrantyEnd: "", price: "" };

export function BatteryRows({ value, onChange }: { value: BatteryRow[]; onChange: (v: BatteryRow[]) => void }) {
  const set = (i: number, k: keyof BatteryRow, v: string) => onChange(value.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  // ก้อนส่วนใหญ่ (ยกเว้น S/N) ซื้อมาพร้อมกัน ราคา/วันหมดประกันเลยเหมือนกันทุกก้อน —
  // คัดลอกจากก้อนแรกให้ทุกก้อนถัดไป เหลือแก้แค่ S/N ทีละก้อน
  const copyFirstToRest = () => {
    if (value.length < 2) return;
    const { warrantyNo, warrantyEnd, price } = value[0];
    onChange(value.map((r, j) => (j === 0 ? r : { ...r, warrantyNo, warrantyEnd, price })));
  };
  return (
    <div className="grid gap-2">
      {value.length > 1 && (
        <Button type="button" variant="outline" size="sm" className="w-fit gap-1" onClick={copyFirstToRest}>
          <Copy className="h-3.5 w-3.5" /> คัดลอกเลขประกัน/วันหมดประกัน/ราคาจากก้อนแรกไปก้อนอื่นๆ
        </Button>
      )}
      {value.map((r, i) => (
        <div key={i} className="rounded-xl border border-border p-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">ก้อน {i + 1}</span>
            {/* size="icon" ไม่ใช่ "sm" + h-6 w-6 p-0 เอง — เดิมเป้ากดเหลือ 24px ต่ำกว่าเกณฑ์มือถือ 44px
                (audit 2569-08-20) size="icon" ให้ 44px มือถือ/36px เดสก์ท็อปแทน */}
            <Button type="button" variant="ghost" size="icon" onClick={() => onChange(value.filter((_, j) => j !== i))}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">S/N</label>
              <Input value={r.serialNo} onChange={(e) => set(i, "serialNo", e.target.value)} /></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">เลขประกัน</label>
              <Input value={r.warrantyNo} onChange={(e) => set(i, "warrantyNo", e.target.value)} placeholder="ถ้ามีแยกจาก S/N" /></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">ประกันหมด</label>
              <DatePicker value={r.warrantyEnd} onChange={(nv: string) => set(i, "warrantyEnd", nv)} quick="future" /></div>
            <div className="grid content-start gap-1"><label className="text-2xs text-muted-foreground">ราคา/ก้อน</label>
              <Input type="number" inputMode="numeric" value={r.price} onChange={(e) => set(i, "price", e.target.value)} /></div>
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1" onClick={() => onChange([...value, { ...emptyBattery }])}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มก้อน
      </Button>
    </div>
  );
}
