"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { createStockItem } from "@/lib/actions/stock";

type Category = { id: number; code: string; nameTh: string };

export function NewStockItem({ categories }: { categories: Category[] }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [unit, setUnit] = useState("ชิ้น");
  const [reorderLevel, setReorderLevel] = useState("");
  const [location, setLocation] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [initialQty, setInitialQty] = useState("");
  const [canConvertToAsset, setCanConvertToAsset] = useState(false);

  function submit() {
    startTransition(async () => {
      const res = await createStockItem({
        name,
        brand: brand || null,
        model: model || null,
        sku: sku || null,
        categoryId: categoryId ? Number(categoryId) : null,
        unit: unit || "ชิ้น",
        reorderLevel: reorderLevel ? Number(reorderLevel) : 0,
        location: location || null,
        unitPrice: unitPrice ? Number(unitPrice) : null,
        initialQty: initialQty ? Number(initialQty) : 0,
        canConvertToAsset,
      });
      if (res.ok) {
        toast.success("เพิ่มรายการสต๊อกเรียบร้อย");
        setOpen(false);
        setName(""); setBrand(""); setModel(""); setSku(""); setCategoryId(""); setReorderLevel(""); setLocation(""); setUnitPrice(""); setInitialQty(""); setCanConvertToAsset(false);
      } else toast.error(res.error ?? "เกิดข้อผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> เพิ่มรายการ
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>เพิ่มรายการสต๊อกสิ้นเปลือง</DialogTitle>
            <DialogDescription>ของที่นับเป็นจำนวน (เช่น สายไฟ, USB, หัวชาร์จ)</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>ชื่อรายการ *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น สาย HDMI 1.5m" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>ยี่ห้อ</Label>
                <Input value={brand} onChange={(e) => setBrand(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>รุ่น</Label>
                <Input value={model} onChange={(e) => setModel(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>รหัส (SKU)</Label>
                <Input value={sku} onChange={(e) => setSku(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>หน่วย</Label>
                <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>หมวดหมู่</Label>
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">— ไม่ระบุ —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label>ยอดเริ่มต้น</Label>
                <Input type="number" min={0} value={initialQty} onChange={(e) => setInitialQty(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>จุดสั่งซื้อ</Label>
                <Input type="number" min={0} value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>ราคา/หน่วย</Label>
                <Input type="number" min={0} value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>ที่จัดเก็บ</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น ตู้ IT ชั้น 2" />
            </div>
            <label className="flex items-start gap-2 rounded-lg border border-border bg-muted/20 p-3">
              <input
                type="checkbox"
                checked={canConvertToAsset}
                onChange={(e) => setCanConvertToAsset(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">แปลงเป็น Asset ได้เมื่อเบิกใช้ในองค์กร</span>
                <br />
                เหมาะกับของที่ใช้ซ้ำได้ เช่น แฟลชไดร์ฟ — เมื่อพนักงานเบิกไปใช้เอง (ไม่ใช่ให้ลูกค้า) ระบบจะสร้าง Asset ID ให้อัตโนมัติ
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" disabled={pending || !name.trim()} onClick={submit}>
              {pending ? "กำลังบันทึก..." : "เพิ่มรายการ"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
