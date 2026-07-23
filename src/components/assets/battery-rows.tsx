"use client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";

export type BatteryRow = { serialNo: string; warrantyEnd: string };

export function BatteryRows({ value, onChange }: { value: BatteryRow[]; onChange: (v: BatteryRow[]) => void }) {
  const set = (i: number, k: keyof BatteryRow, v: string) => onChange(value.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  return (
    <div className="grid gap-2">
      {value.map((r, i) => (
        <div key={i} className="flex items-end gap-2">
          <div className="grid flex-1 gap-1"><label className="text-xs text-muted-foreground">S/N ก้อน {i + 1}</label>
            <Input value={r.serialNo} onChange={(e) => set(i, "serialNo", e.target.value)} /></div>
          <div className="grid gap-1"><label className="text-xs text-muted-foreground">ประกันหมด</label>
            <Input type="date" value={r.warrantyEnd} onChange={(e) => set(i, "warrantyEnd", e.target.value)} /></div>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit gap-1" onClick={() => onChange([...value, { serialNo: "", warrantyEnd: "" }])}><Plus className="h-3.5 w-3.5" /> เพิ่มก้อน</Button>
    </div>
  );
}
