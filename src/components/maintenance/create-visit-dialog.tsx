"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Check, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { SignaturePad } from "@/components/repairs/signature-pad";
import { createMaintenanceVisit, signVisitRound } from "@/lib/actions/maintenance-visits";

export type AssetOption = { id: number; assetId: string; label: string; categoryCode: string; categoryNameTh: string };
export type VendorOption = { id: number; name: string };

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function CreateVisitDialog({
  assets,
  vendors,
  prefillAsset,
  triggerLabel,
  triggerVariant = "primary",
}: {
  assets: AssetOption[];
  vendors: VendorOption[];
  prefillAsset?: AssetOption;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<AssetOption | null>(prefillAsset ?? null);
  const [visitDate, setVisitDate] = useState(todayISO());
  const [visitTime, setVisitTime] = useState("");
  const [kind, setKind] = useState<"corrective" | "preventive">("corrective");
  const [vendorName, setVendorName] = useState("");
  const [technicianName, setTechnicianName] = useState("");
  const [signature, setSignature] = useState<string | null>(null);

  const vendorNames = vendors.map((v) => v.name);
  const q = query.trim().toLowerCase();
  const results = q
    ? assets.filter((a) => a.assetId.toLowerCase().includes(q) || a.label.toLowerCase().includes(q)).slice(0, 30)
    : [];

  function reset() {
    setQuery(""); setPicked(prefillAsset ?? null); setVisitDate(todayISO()); setVisitTime(""); setKind("corrective");
    setVendorName(""); setTechnicianName(""); setSignature(null);
  }

  function submit() {
    if (!picked) { toast.error("กรุณาเลือกอุปกรณ์"); return; }
    if (!visitDate) { toast.error("กรุณาเลือกวันที่เข้าซ่อม"); return; }
    if (signature && !technicianName.trim()) { toast.error("กรุณากรอกชื่อช่างผู้เซ็น"); return; }
    start(async () => {
      const matchedVendor = vendors.find((v) => v.name === vendorName);
      const r = await createMaintenanceVisit({
        assetId: picked.id,
        visitDate,
        visitTime: visitTime || null,
        technicianName: technicianName || null,
        kind,
        vendorId: matchedVendor?.id ?? null,
        vendorName: vendorName || null,
      });
      if (!r.success || !r.id) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      if (signature && technicianName.trim() && r.roundId) {
        // ลายเซ็นผูกกับ "รอบที่ 1" ที่เพิ่งถูกสร้างพร้อมใบงาน ไม่ได้ลอยอยู่ที่ใบงานเหมือนเดิม
        const sigResult = await signVisitRound(r.roundId, signature, technicianName);
        if (!sigResult.success) toast.warning("บันทึกการเข้าซ่อมแล้ว แต่บันทึกลายเซ็นไม่สำเร็จ");
      }
      toast.success("บันทึกการเข้าซ่อมแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      <Button variant={triggerVariant} size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "บันทึกการเข้าซ่อม"}
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>บันทึกการเข้าซ่อมบำรุง (on-site)</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {!prefillAsset && (
              <Field label="อุปกรณ์" hint={picked ? undefined : "ค้นหาด้วย Asset ID, ชื่อเครื่อง, ยี่ห้อ"}>
                {picked ? (
                  <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-xs text-primary">{picked.assetId}</span>{" "}
                      <span className="text-xs text-muted-foreground">{picked.label}</span>
                    </div>
                    <button type="button" onClick={() => setPicked(null)} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ, ยี่ห้อ..." className="pl-9" />
                    </div>
                    {q && (
                      <div className="max-h-48 overflow-y-auto rounded-xl border border-border">
                        {results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                        {results.map((a) => (
                          <button key={a.id} type="button" onClick={() => { setPicked(a); setQuery(""); }}
                            className="flex w-full items-center gap-2 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                            <span className="font-mono text-xs text-primary">{a.assetId}</span>
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{a.label}</span>
                            <span className="shrink-0 text-2xs text-muted-foreground/70">{a.categoryNameTh}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </Field>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="วันที่เข้า"><DatePicker value={visitDate} onChange={setVisitDate} /></Field>
              {/* เวลานัดของรอบแรก — เว้นได้ ร้านหลายเจ้าไม่บอกเวลาแน่นอน */}
              <Field label="เวลานัด" hint="เว้นได้">
                <Input type="time" value={visitTime} onChange={(e) => setVisitTime(e.target.value)} />
              </Field>
              <Field label="ประเภทงาน">
                <Select value={kind} onChange={(e) => setKind(e.target.value as "corrective" | "preventive")}>
                  <option value="corrective">ซ่อมเสีย</option>
                  <option value="preventive">บำรุงรักษา</option>
                </Select>
              </Field>
            </div>
            <Field label="ร้าน / บริษัท" hint="ไม่บังคับ">
              <Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate />
            </Field>

            <div className="rounded-xl border border-border bg-foreground/[0.02] p-3">
              <p className="mb-2 text-xs font-semibold text-foreground">ลายเซ็นช่าง (ไม่บังคับ — เก็บภายหลังก็ได้)</p>
              <p className="mb-2 text-2xs text-muted-foreground">ถ้างานนี้ต้องเข้าหลายวัน/หลายช่าง เซ็นแค่คนแรกตอนนี้ก็พอ — เปิดใบงานภายหลังแล้วกด &ldquo;+ เพิ่มลายเซ็นช่าง&rdquo; ให้คนถัดไปเซ็นเพิ่มได้เรื่อยๆ</p>
              <Field label="ชื่อช่าง / ผู้เข้างาน" className="mb-2">
                <Input value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} placeholder="ชื่อ-นามสกุล" />
              </Field>
              {signature ? (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={signature} alt="ลายเซ็น" className="h-12 w-28 rounded-lg border border-border bg-white object-contain" />
                  <span className="flex-1 text-xs text-emerald-600 dark:text-emerald-400">เซ็นแล้ว — พร้อมบันทึก</span>
                  <button type="button" onClick={() => setSignature(null)} className="text-xs text-muted-foreground hover:text-foreground">เซ็นใหม่</button>
                </div>
              ) : (
                <SignaturePad onSave={setSignature} />
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending} disabled={!picked || !visitDate}>บันทึกการเข้าซ่อม</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
