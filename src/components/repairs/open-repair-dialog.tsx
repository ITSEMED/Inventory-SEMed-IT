"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Loader2, Check, ImagePlus, X } from "lucide-react";
import { RepairCountBadge } from "@/components/assets/repair-count-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { searchAssetsByCategory } from "@/lib/actions/lookups";
import { openRepair } from "@/lib/actions/repairs";
import { createMaintenanceVisit } from "@/lib/actions/maintenance-visits";
import { uploadRepairAttachment } from "@/lib/actions/media";

type Cat = { code: string; nameTh: string };
type Found = { id: number; assetId: string; label: string; serialNo?: string | null; ipAddress?: string | null; user?: string | null; repairCount?: number };
type WorkType = "internal" | "repair" | "claim" | "visit";

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function OpenRepairDialog({ categories, prefillAsset, defaultType, triggerLabel, vendorNames = [] }: {
  categories: Cat[];
  prefillAsset?: { id: number; assetId: string; label: string };
  defaultType?: "repair" | "claim" | "internal";
  triggerLabel?: string;
  vendorNames?: string[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [cat, setCat] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Found | null>(prefillAsset ?? null);
  const [type, setType] = useState<WorkType>(defaultType ?? "repair");
  const [vendorName, setVendorName] = useState("");
  const [cost, setCost] = useState("");
  const [expected, setExpected] = useState("");
  const [symptom, setSymptom] = useState("");
  const [claimRef, setClaimRef] = useState("");
  const [claimOutcome, setClaimOutcome] = useState("pending");
  const [replacementSerial, setReplacementSerial] = useState("");
  const [visitDate, setVisitDate] = useState(todayISO());
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const isVisit = type === "visit";

  useEffect(() => {
    if (!cat) { setResults([]); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      const r = await searchAssetsByCategory(cat, query);
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [cat, query]);

  // สร้าง/เคลียร์ object URL preview ให้ตรงกับ photos ปัจจุบันเสมอ
  useEffect(() => {
    const urls = photos.map((f) => URL.createObjectURL(f));
    setPhotoPreviews(urls);
    return () => { urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [photos]);

  function addPhotos(list: FileList) {
    setPhotos((p) => [...p, ...Array.from(list)]);
  }
  function removePhoto(i: number) {
    setPhotos((p) => p.filter((_, idx) => idx !== i));
  }

  function reset() {
    setCat(""); setQuery(""); setResults([]); setPicked(prefillAsset ?? null); setType(defaultType ?? "repair");
    setVendorName(""); setCost(""); setExpected(""); setSymptom("");
    setClaimRef(""); setClaimOutcome("pending"); setReplacementSerial("");
    setVisitDate(todayISO());
    setPhotos([]);
  }

  function submit() {
    if (!picked) return;
    if (!isVisit && !symptom.trim()) { toast.error("กรุณากรอกอาการ/รายละเอียด"); return; }
    start(async () => {
      // ช่างเข้าหน้างาน (on-site) → คนละตารางกับใบซ่อม (MaintenanceVisit ไม่ใช่ RepairTicket)
      // รายละเอียดงาน/อะไหล่/ลายเซ็น กรอกต่อได้ที่หน้ารายละเอียดอุปกรณ์หลังสร้างแล้ว
      if (isVisit) {
        const r = await createMaintenanceVisit({ assetId: picked.id, visitDate, kind: "corrective", vendorName: vendorName || null });
        if (r.success) { toast.success("บันทึกการเข้าซ่อมแล้ว"); setOpen(false); reset(); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
        return;
      }
      const r = await openRepair({
        assetId: picked.id, type, vendorName: vendorName || null, symptom: symptom || null,
        cost: cost ? Number(cost) : null, expectedReturn: expected || null,
        ...(type === "claim" ? { claimRef: claimRef || null, claimOutcome, replacementSerial: replacementSerial || null } : {}),
      });
      if (r.ok) {
        let uploadFail = false;
        if (r.id) {
          for (const file of photos) {
            const fd = new FormData(); fd.append("file", file);
            const up = await uploadRepairAttachment(r.id, fd, "photo");
            if (!up.ok) uploadFail = true;
          }
        }
        if (uploadFail) toast.warning("เปิดใบซ่อมแล้ว แต่แนบรูปบางส่วนไม่สำเร็จ");
        else toast.success(`เปิดใบงาน ${r.ticketNo}`);
        setOpen(false); reset(); router.refresh();
      } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "เปิดใบงานซ่อม"}
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>เปิดใบงานซ่อม / เคลม / บันทึกช่างเข้าซ่อม</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label>ประเภทอุปกรณ์</Label>
                <Select value={cat} onChange={(e) => { setCat(e.target.value); setPicked(null); }}>
                  <option value="">— เลือกหมวด —</option>
                  {categories.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>งาน</Label>
                <Select value={type} onChange={(e) => setType(e.target.value as WorkType)}>
                  <option value="internal">ซ่อมภายใน (ทีม IT ทำเอง)</option>
                  <option value="repair">ส่งซ่อมภายนอก</option>
                  <option value="claim">เคลมประกัน</option>
                  <option value="visit">ช่างเข้าหน้างาน (on-site)</option>
                </Select>
              </div>
            </div>

            {cat && !picked && (
              <div className="grid gap-1.5">
                <Label>เลือกเครื่อง</Label>
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหา Asset ID, ชื่อ, serial..." />
                <div className="max-h-48 overflow-y-auto rounded-xl border border-border">
                  {loading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</div>}
                  {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์</div>}
                  {results.map((r) => (
                    <button key={r.id} onClick={() => setPicked(r)} className="flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                      <span className="flex w-full items-center gap-2">
                        <span className="min-w-0 flex-1 truncate"><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-xs text-muted-foreground">{r.label}</span></span>
                        <RepairCountBadge n={r.repairCount ?? 0} />
                      </span>
                      {(r.serialNo || r.ipAddress || r.user) && (
                        <span className="text-2xs text-muted-foreground/80">
                          {[r.serialNo && `S/N: ${r.serialNo}`, r.ipAddress && `IP: ${r.ipAddress}`, r.user && `ผู้ใช้: ${r.user}`].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {picked && (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-primary">{picked.assetId}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{picked.label}</span>
                      <RepairCountBadge n={picked.repairCount ?? 0} />
                    </div>
                    {(picked.serialNo || picked.ipAddress || picked.user) && (
                      <p className="mt-0.5 text-2xs text-muted-foreground/80">
                        {[picked.serialNo && `S/N: ${picked.serialNo}`, picked.ipAddress && `IP: ${picked.ipAddress}`, picked.user && `ผู้ใช้: ${picked.user}`].filter(Boolean).join("  ·  ")}
                      </p>
                    )}
                  </div>
                  <button onClick={() => setPicked(null)} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
                {isVisit ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="grid gap-1.5"><Label>วันที่ช่างเข้า</Label><DatePicker value={visitDate} onChange={setVisitDate} /></div>
                    <div className="grid gap-1.5"><Label>ร้าน/บริษัทช่าง (ถ้าจ้างนอก)</Label><Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate /></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {type !== "internal" && (
                      <div className="grid gap-1.5"><Label>ร้าน / ศูนย์ซ่อม</Label><Combobox value={vendorName} onChange={setVendorName} options={vendorNames} allowCreate /></div>
                    )}
                    <div className="grid gap-1.5"><Label>ค่าซ่อม / ค่าอะไหล่ (ประมาณ)</Label><Input type="number" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
                    {type !== "internal" && (
                      <div className="grid gap-1.5"><Label>คาดว่าจะได้คืน</Label><DatePicker value={expected} onChange={setExpected} /></div>
                    )}
                  </div>
                )}
                {isVisit && (
                  <p className="text-xs text-muted-foreground">
                    กรอกอาการ/อะไหล่/ค่าใช้จ่าย/ลายเซ็นช่างเพิ่มเติมได้ที่หน้ารายละเอียดอุปกรณ์ หลังบันทึกการเข้าซ่อมแล้ว
                  </p>
                )}
                {!isVisit && (
                  <>
                    <div className="grid gap-1.5"><Label>อาการ / รายละเอียด <span className="text-destructive">*</span></Label><Textarea value={symptom} onChange={(e) => setSymptom(e.target.value)} /></div>
                    <div className="grid gap-1.5">
                      <Label>แนบรูป (ไม่บังคับ)</Label>
                      <div className="flex flex-wrap gap-2">
                        {photos.map((_, i) => (
                          <div key={i} className="group relative h-16 w-16 overflow-hidden rounded-lg border border-border">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={photoPreviews[i]} alt={`รูปแนบ ${i + 1}`} className="h-full w-full object-cover" />
                            <button
                              type="button"
                              aria-label={`ลบรูปที่ ${i + 1}`}
                              onClick={() => removePhoto(i)}
                              className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm hover:text-destructive"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <label className="flex h-16 w-16 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border text-2xs text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary">
                          <ImagePlus className="h-5 w-5" />
                          เพิ่มรูป
                          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) addPhotos(e.target.files); e.target.value = ""; }} />
                        </label>
                      </div>
                    </div>
                  </>
                )}
                {type === "claim" && (
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.04] p-3">
                    <div className="col-span-2 text-xs font-semibold uppercase tracking-wider text-sky-500">ข้อมูลการเคลมประกัน</div>
                    <div className="grid gap-1.5"><Label>เลขอ้างอิงเคลม (Claim Ref)</Label><Input value={claimRef} onChange={(e) => setClaimRef(e.target.value)} /></div>
                    <div className="grid gap-1.5"><Label>ผลการเคลม</Label>
                      <Select value={claimOutcome} onChange={(e) => setClaimOutcome(e.target.value)}>
                        <option value="pending">รอผล</option>
                        <option value="approved">อนุมัติ</option>
                        <option value="rejected">ปฏิเสธ</option>
                        <option value="replaced">เปลี่ยนเครื่อง/ชิ้นส่วน</option>
                        <option value="repaired">ซ่อมภายใต้ประกัน</option>
                      </Select>
                    </div>
                    <div className="col-span-2 grid gap-1.5"><Label>S/N เครื่อง/ชิ้นส่วนที่ได้เปลี่ยนมา (ถ้ามี)</Label><Input value={replacementSerial} onChange={(e) => setReplacementSerial(e.target.value)} /></div>
                  </div>
                )}
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending} disabled={!picked || (!isVisit && !symptom.trim())}>{isVisit ? "บันทึกการเข้าซ่อม" : "เปิดใบงาน"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
