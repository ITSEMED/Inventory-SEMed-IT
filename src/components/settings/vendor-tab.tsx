"use client";

import { useState, useMemo, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Merge, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { StarRating } from "@/components/ui/star-rating";
import { createVendor, renameVendor, deleteVendor, mergeVendors } from "@/lib/actions/masterdata";

export type VendorRow = {
  id: number;
  name: string;
  contact: string | null;
  phone: string | null;
  website: string | null;
  rating: number | null;
  email: string | null;
  taxId: string | null;
  address: string | null;
  serviceType: string | null;
  /** จำนวนของที่ผูกอยู่รวมทุกตาราง — 0 = ลบได้ */
  usage: number;
};

const EMPTY = { name: "", contact: "", phone: "", website: "", email: "", taxId: "", address: "", serviceType: "", rating: null as number | null };

export function VendorTab({ vendors }: { vendors: VendorRow[] }) {
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<VendorRow | null>(null);
  const [del, setDel] = useState<VendorRow | null>(null);
  const [from, setFrom] = useState<VendorRow | null>(null);
  const [toId, setToId] = useState("");

  const filtered = vendors.filter((v) =>
    [v.name, v.contact, v.phone].some((f) => (f ?? "").toLowerCase().includes(q.toLowerCase()))
  );
  const serviceTypes = useMemo(() => Array.from(new Set(vendors.map((v) => v.serviceType).filter((s): s is string => !!s))), [vendors]);

  // ชื่อที่ต่างกันนิดเดียวมักเป็นการพิมพ์ผิด (ระบบเคยมี "รัชชานนท์" กับ "รััชชานนท์" ปนกัน)
  // เตือนไว้ให้เห็น จะได้กด "รวม" แทนที่จะปล่อยให้ข้อมูลกระจายสองที่
  const normalized = (s: string) => s.toLowerCase().replace(/\s|-|\./g, "");
  const dupGroups = new Map<string, number>();
  for (const v of vendors) dupGroups.set(normalized(v.name), (dupGroups.get(normalized(v.name)) ?? 0) + 1);
  const looksDup = (v: VendorRow) =>
    vendors.some((o) => o.id !== v.id && (normalized(o.name) === normalized(v.name) || levClose(o.name, v.name)));

  const openAdd = () => { setForm(EMPTY); setAdding(true); };
  const openEdit = (v: VendorRow) => {
    setForm({
      name: v.name, contact: v.contact ?? "", phone: v.phone ?? "", website: v.website ?? "",
      email: v.email ?? "", taxId: v.taxId ?? "", address: v.address ?? "", serviceType: v.serviceType ?? "", rating: v.rating,
    });
    setEdit(v);
  };
  const closeForm = () => { setAdding(false); setEdit(null); };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          จัดการผู้จำหน่าย: เพิ่ม แก้ไข ลบ หรือรวมรายที่ซ้ำ (การรวมจะย้ายอุปกรณ์/ใบซ่อม/ชิ้นส่วน/รายจ่ายไปให้อัตโนมัติ)
        </p>
        <Button size="sm" className="shrink-0 gap-1" onClick={openAdd}><Plus className="h-4 w-4" /> เพิ่มผู้จำหน่าย</Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / ผู้ติดต่อ / เบอร์…" className="max-w-xs" />

      <Card className="max-h-96 overflow-y-auto">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-border">
            {filtered.length === 0 && (
              <tr><td className="px-4 py-6 text-center text-xs text-muted-foreground">ไม่พบผู้จำหน่ายที่ตรงกับคำค้น</td></tr>
            )}
            {filtered.map((v) => (
              <tr key={v.id} className="transition-colors hover:bg-primary/[0.05] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.5)]">
                <td className="px-4 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-foreground">{v.name}</span>
                    {looksDup(v) && (
                      <span title="มีชื่อคล้ายกันอยู่ในระบบ — อาจพิมพ์ผิด ลองใช้ปุ่ม “รวม”"
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-2xs font-medium text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> ชื่อคล้ายกัน
                      </span>
                    )}
                    <span className="text-2xs text-muted-foreground">
                      {v.usage > 0 ? `ผูกอยู่ ${v.usage} รายการ` : "ยังไม่มีการใช้งาน"}
                    </span>
                  </div>
                  {(v.contact || v.phone || v.website) && (
                    <p className="mt-0.5 text-2xs text-muted-foreground">
                      {[v.contact, v.phone, v.website].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => openEdit(v)}><Pencil className="h-3 w-3" /> แก้ไข</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs" onClick={() => { setFrom(v); setToId(""); }}><Merge className="h-3 w-3" /> รวม</Button>
                  <Button variant="ghost" size="sm" className="gap-1 text-xs text-red-500 hover:text-red-500" onClick={() => setDel(v)}><Trash2 className="h-3 w-3" /> ลบ</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* เพิ่ม / แก้ไข */}
      <Dialog open={adding || !!edit} onOpenChange={(o) => !o && closeForm()}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit ? `แก้ไข “${edit.name}”` : "เพิ่มผู้จำหน่าย"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">ชื่อผู้จำหน่าย *</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น Advice, JIB" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">ผู้ติดต่อ</label>
                <Input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-muted-foreground">เบอร์โทร</label>
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-muted-foreground">เว็บไซต์</label>
              <Input value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="https://…" />
            </div>
            {edit && (
              <>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">ประเภทบริการ</label>
                  <Combobox value={form.serviceType} onChange={(v) => setForm({ ...form, serviceType: v })} options={serviceTypes} placeholder="เลือก/พิมพ์ เช่น เช่าและซ่อมเครื่องพิมพ์" />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">อีเมล</label>
                  <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">เลขผู้เสียภาษี</label>
                  <Input value={form.taxId} onChange={(e) => setForm({ ...form, taxId: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">ที่อยู่</label>
                  <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} rows={2} />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">คะแนน</label>
                  <StarRating value={form.rating} onChange={(v) => setForm({ ...form, rating: v })} />
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={closeForm} disabled={pending}>ยกเลิก</Button>
            <Button disabled={pending || !form.name.trim()} onClick={() => start(async () => {
              const r = edit
                ? await renameVendor({ id: edit.id, ...form })
                : await createVendor(form);
              if (r.ok) { toast.success(edit ? "บันทึกแล้ว" : "เพิ่มแล้ว"); closeForm(); }
              else toast.error(r.error ?? "ผิดพลาด");
            })}>{edit ? "บันทึก" : "เพิ่ม"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ยืนยันลบ — กันลบเมื่อยังมีของผูกอยู่ เพราะ Vendor ไม่ได้ทำ soft-delete */}
      <Dialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>ลบ “{del?.name}”?</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">
            {del && del.usage > 0
              ? `ผู้จำหน่ายรายนี้ผูกอยู่กับ ${del.usage} รายการ — ลบไม่ได้ ให้ใช้ “รวม” เพื่อย้ายไปรายอื่นแทน`
              : "การลบนี้ย้อนกลับไม่ได้"}
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || (del?.usage ?? 0) > 0} onClick={() => start(async () => {
              const r = await deleteVendor(del!.id);
              if (r.ok) { toast.success("ลบแล้ว"); setDel(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* รวมรายซ้ำ */}
      <Dialog open={!!from} onOpenChange={(o) => !o && setFrom(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>รวม “{from?.name}” เข้ากับ</DialogTitle></DialogHeader>
          <Select value={toId} onChange={(e) => setToId(e.target.value)}>
            <option value="">— เลือกปลายทาง —</option>
            {vendors.filter((v) => v.id !== from?.id).map((v) => (
              <option key={v.id} value={v.id}>{v.name}{v.usage > 0 ? ` (${v.usage})` : ""}</option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            “{from?.name}” จะถูกลบ และของที่ผูกอยู่ {from?.usage ?? 0} รายการจะย้ายไปปลายทางทั้งหมด
          </p>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setFrom(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" disabled={pending || !toId} onClick={() => start(async () => {
              const r = await mergeVendors({ fromId: from!.id, toId: Number(toId) });
              if (r.ok) { toast.success("รวมเรียบร้อย"); setFrom(null); } else toast.error(r.error ?? "ผิดพลาด");
            })}>ยืนยันรวม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** ต่างกันไม่เกิน 1 ตัวอักษรและยาวพอสมควร → น่าจะพิมพ์ผิด (เช่น สระอาเกินมาหนึ่งตัว) */
function levClose(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
