"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createSoftware, updateSoftware, uploadSoftwareLogo, removeSoftwareLogo, type SoftwareInput } from "@/lib/actions/software";

export type SoftwareFormInit = {
  id?: number;
  softwareName: string | null;
  publisher: string | null;
  version: string | null;
  licenseType: string | null;
  licenseKey: string | null;
  totalSeats: number | null;
  vendorName: string | null;
  vendorContact: string | null;
  departmentId: number | null;
  purchaseDate: string | null;
  expiryDate: string | null;
  purchasePrice: number | null;
  notes: string | null;
  logoUrl?: string | null;
};

function toDateInput(v: string | null): string {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

const EMPTY: SoftwareFormInit = {
  softwareName: "", publisher: "", version: "", licenseType: "", licenseKey: "", totalSeats: null,
  vendorName: "", vendorContact: "", departmentId: null, purchaseDate: "", expiryDate: "", purchasePrice: null, notes: "",
};

export function SoftwareFormDialog({
  init,
  departments,
  trigger,
}: {
  init?: SoftwareFormInit;
  departments: { id: number; name: string }[];
  trigger?: "add" | "edit";
}) {
  const router = useRouter();
  const editing = !!init?.id;
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const base = init ?? EMPTY;
  const [f, setF] = useState(() => ({
    ...base,
    purchaseDate: toDateInput(base.purchaseDate),
    expiryDate: toDateInput(base.expiryDate),
  }));
  const set = (k: keyof typeof f, v: unknown) => setF((s) => ({ ...s, [k]: v }));
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  function submit() {
    if (!f.softwareName?.trim()) { toast.error("กรุณาระบุชื่อซอฟต์แวร์"); return; }
    const num = (v: unknown) => (v != null && `${v}` !== "" ? Number(v) : null);
    const payload: SoftwareInput = {
      softwareName: f.softwareName.trim(),
      publisher: f.publisher, version: f.version, licenseType: f.licenseType, licenseKey: f.licenseKey,
      totalSeats: num(f.totalSeats), vendorName: f.vendorName, vendorContact: f.vendorContact,
      departmentId: f.departmentId ? Number(f.departmentId) : null,
      purchaseDate: f.purchaseDate || null, expiryDate: f.expiryDate || null,
      purchasePrice: num(f.purchasePrice), notes: f.notes,
    };
    start(async () => {
      const r = editing ? await updateSoftware(init!.id!, payload) : await createSoftware(payload);
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      const id = editing ? init!.id! : r.id;
      // อัปโหลดโลโก้ (ถ้าเลือกไฟล์ไว้) หลังบันทึกได้ id แล้ว
      if (logoFile && id) {
        const fd = new FormData();
        fd.append("file", logoFile);
        const up = await uploadSoftwareLogo(id, fd);
        if (!up.ok) toast.error(up.error ?? "อัปโหลดโลโก้ไม่สำเร็จ");
      }
      toast.success(editing ? "บันทึกแล้ว" : "เพิ่มซอฟต์แวร์แล้ว");
      setOpen(false);
      setLogoFile(null); setLogoPreview(null);
      router.refresh();
    });
  }

  function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error("ไฟล์ต้องไม่เกิน 2MB"); return; }
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  }

  return (
    <>
      {editing ? (
        <Button variant="outline" size="sm" className="gap-1 text-[11px]" onClick={() => setOpen(true)}>
          <Pencil className="h-3.5 w-3.5" /> แก้ไข
        </Button>
      ) : (
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> เพิ่ม Software
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? "แก้ไขซอฟต์แวร์" : "เพิ่มซอฟต์แวร์"}</DialogTitle></DialogHeader>

          {/* Logo — ใส่ได้ทั้งตอนเพิ่มและแก้ไข */}
          <div className="flex items-center gap-3 rounded-xl border border-border p-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
              {logoPreview || init?.logoUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={logoPreview ?? init?.logoUrl ?? ""} alt="logo" className="h-full w-full object-contain" />
                : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
            </div>
            <div className="flex flex-col gap-1">
              <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPickLogo} />
              <div className="flex gap-1.5">
                <Button variant="outline" size="sm" className="gap-1 text-[11px]" disabled={pending} onClick={() => inputRef.current?.click()}>
                  {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />} เลือกโลโก้
                </Button>
                {(logoPreview || init?.logoUrl) && (
                  <Button variant="ghost" size="sm" className="gap-1 text-[11px] text-destructive" disabled={pending}
                    onClick={() => {
                      if (logoPreview) { setLogoFile(null); setLogoPreview(null); if (inputRef.current) inputRef.current.value = ""; return; }
                      if (init?.id) start(async () => { const r = await removeSoftwareLogo(init.id!); if (r.ok) router.refresh(); });
                    }}>
                    <Trash2 className="h-3 w-3" /> ลบ
                  </Button>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground">PNG/JPG/SVG ไม่เกิน 2MB{!editing ? " · บันทึกแล้วโลโก้จะถูกอัปโหลด" : ""}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 grid gap-1.5">
              <Label>ชื่อซอฟต์แวร์ *</Label>
              <Input value={f.softwareName ?? ""} onChange={(e) => set("softwareName", e.target.value)} placeholder="เช่น Adobe Acrobat Pro" />
            </div>
            <div className="grid gap-1.5"><Label>ผู้ผลิต (Publisher)</Label><Input value={f.publisher ?? ""} onChange={(e) => set("publisher", e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>เวอร์ชัน</Label><Input value={f.version ?? ""} onChange={(e) => set("version", e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>ประเภทลิขสิทธิ์</Label><Input value={f.licenseType ?? ""} onChange={(e) => set("licenseType", e.target.value)} placeholder="Subscription / Perpetual / OEM" /></div>
            <div className="grid gap-1.5"><Label>จำนวน Seat</Label><Input type="number" value={f.totalSeats ?? ""} onChange={(e) => set("totalSeats", e.target.value)} /></div>
            <div className="col-span-2 grid gap-1.5"><Label>License Key</Label><Input value={f.licenseKey ?? ""} onChange={(e) => set("licenseKey", e.target.value)} /></div>

            <div className="grid gap-1.5"><Label>ผู้ขาย (Vendor)</Label><Input value={f.vendorName ?? ""} onChange={(e) => set("vendorName", e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>เบอร์ติดต่อ Vendor</Label><Input value={f.vendorContact ?? ""} onChange={(e) => set("vendorContact", e.target.value)} /></div>

            <div className="grid gap-1.5"><Label>วันที่ซื้อ</Label><Input type="date" value={f.purchaseDate} onChange={(e) => set("purchaseDate", e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>วันหมดอายุ</Label><Input type="date" value={f.expiryDate} onChange={(e) => set("expiryDate", e.target.value)} /></div>
            <div className="grid gap-1.5"><Label>ราคา (บาท)</Label><Input type="number" value={f.purchasePrice ?? ""} onChange={(e) => set("purchasePrice", e.target.value)} /></div>
            <div className="grid gap-1.5">
              <Label>แผนก</Label>
              <Select value={f.departmentId ?? ""} onChange={(e) => set("departmentId", e.target.value || null)}>
                <option value="">-</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </Select>
            </div>
            <div className="col-span-2 grid gap-1.5"><Label>หมายเหตุ</Label><Textarea value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} /></div>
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
