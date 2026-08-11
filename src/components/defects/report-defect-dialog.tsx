"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Check, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { searchAssetsAny } from "@/lib/actions/lookups";
import { retireAsset, markLost } from "@/lib/actions/assets";
import { uploadAssetAttachment } from "@/lib/actions/media";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import type { WipeMethod } from "@prisma/client";

type Found = { id: number; assetId: string; label: string; category: string; status: string; user: string | null; needsDisposal: boolean };
type Category = { id: number; code: string; nameTh: string };

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["clear", "purge", "destroy"];

export function ReportDefectDialog({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [categoryId, setCategoryId] = useState<number | "">("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<Found | null>(null);
  const [kind, setKind] = useState<"retire" | "lost">("retire");
  const [reason, setReason] = useState("");
  // ── disposal (เฉพาะ retire + เครื่องที่เป็นคอม) ──
  const [wipeMethod, setWipeMethod] = useState<WipeMethod | "">("");
  const [destination, setDestination] = useState("");
  const [verifiedBy, setVerifiedBy] = useState("");
  const [disposalNotes, setDisposalNotes] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const showDisposalForm = kind === "retire" && !!picked?.needsDisposal;

  // ต้องเลือกหมวดก่อนถึงจะค้นหาได้ — ผู้ใช้ไอทีมักจำเลข asset ไม่ได้ แต่รู้แน่ๆ ว่าเป็นอุปกรณ์หมวดไหน
  // (คีย์บอร์ด/จอ/คอม ฯลฯ) แยกหมวดก่อนแล้วค่อยไล่ดูในหมวดนั้นง่ายกว่าพิมพ์ค้นหาทั้งระบบเยอะ
  useEffect(() => {
    if (!open || !categoryId) { setResults([]); return; }
    let active = true;
    setLoading(true);
    const t = setTimeout(async () => {
      // includeInactive: true — จุดที่ต่างจาก picker อื่นที่ใช้ searchAssetsAny ร่วมกัน (เปิดใบซ่อม/นัด PM/เบิกทดแทน)
      // เพราะที่นี่ต้อง "หาเครื่องที่ถูกยกเลิก (retired/lost) ไปแล้ว" ให้เจอ เพื่อย้อนกลับมากรอกฟอร์มปลดระวางที่ถูกต้อง
      const r = await searchAssetsAny(query, { includeInactive: true, categoryId });
      if (active) { setResults(r); setLoading(false); }
    }, 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, open, categoryId]);

  function reset() {
    setCategoryId(""); setQuery(""); setResults([]); setPicked(null); setKind("retire"); setReason("");
    setWipeMethod(""); setDestination(""); setVerifiedBy(""); setDisposalNotes(""); setEvidenceFile(null);
  }

  function submit() {
    if (!picked) return;
    if (showDisposalForm && !wipeMethod) { toast.error("กรุณาเลือกวิธีล้างข้อมูลก่อนปลดระวางเครื่อง"); return; }
    start(async () => {
      if (kind === "lost") {
        const r = await markLost({ assetId: picked.id, note: reason || null, revalidatePaths: ["/defects"] });
        if (r.ok) { toast.success("บันทึกอุปกรณ์สูญหาย"); setOpen(false); reset(); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
        return;
      }
      const r = await retireAsset({
        assetId: picked.id, note: reason || null, revalidatePaths: ["/defects"],
        disposal: showDisposalForm && wipeMethod ? {
          wipeMethod, destination: destination || null, verifiedByEmail: verifiedBy || null, notes: disposalNotes || null,
        } : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      if (evidenceFile) {
        const fd = new FormData();
        fd.append("file", evidenceFile);
        const up = await uploadAssetAttachment(picked.id, fd, "disposal");
        if (!up.ok) toast.warning("บันทึกแล้ว แต่แนบหลักฐานไม่สำเร็จ");
      }
      toast.success("บันทึกอุปกรณ์ชำรุด"); setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      <Button variant="primary" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <AlertTriangle className="h-3.5 w-3.5" /> แจ้งอุปกรณ์ชำรุด / สูญหาย
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>แจ้งอุปกรณ์ชำรุด / สูญหาย</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {!picked ? (
              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <Label>หมวดอุปกรณ์</Label>
                  <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")}>
                    <option value="">— เลือกหมวดอุปกรณ์ —</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
                  </Select>
                </div>
                {categoryId && (
                  <div className="grid gap-1.5">
                    <Label>ค้นหาในหมวดนี้ (ไม่พิมพ์ = แสดงทั้งหมด)</Label>
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Asset ID, ชื่อ, serial, ผู้ใช้..." />
                    <div className="max-h-56 overflow-y-auto rounded-xl border border-border">
                      {loading && <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังค้นหา...</div>}
                      {!loading && results.length === 0 && <div className="px-3 py-2 text-xs text-muted-foreground">ไม่พบอุปกรณ์ในหมวดนี้</div>}
                      {results.map((r) => (
                        <button key={r.id} onClick={() => setPicked(r)} className="flex w-full flex-col items-start gap-0.5 border-b border-border px-3 py-2 text-left last:border-0 hover:bg-foreground/[0.04]">
                          <span><span className="font-mono text-xs text-primary">{r.assetId}</span> <span className="text-xs text-muted-foreground">{r.label}</span></span>
                          <span className="text-2xs text-muted-foreground/80">{r.category}{r.user ? ` · ${r.user}` : ""}{r.status !== "active" && r.status !== "spare" && r.status !== "repair" ? ` · ${r.status === "retired" ? "ยกเลิกอยู่แล้ว" : "สูญหายอยู่แล้ว"}` : ""}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs text-primary">{picked.assetId}</span> <span className="text-xs text-muted-foreground">{picked.label}</span>
                    <p className="text-2xs text-muted-foreground/80">{picked.category}{picked.user ? ` · ${picked.user}` : ""}</p>
                  </div>
                  <button onClick={() => setPicked(null)} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
                </div>
                <div className="grid gap-1.5">
                  <Label>ประเภท</Label>
                  <Select value={kind} onChange={(e) => setKind(e.target.value as "retire" | "lost")}>
                    <option value="retire">ชำรุด / เสีย (retired)</option>
                    <option value="lost">สูญหาย (lost)</option>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>สาเหตุ / รายละเอียด</Label>
                  <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น จอเสีย เปิดไม่ติด, ตกน้ำ, ใช้งานหนักจนพัง..." />
                </div>

                {showDisposalForm && (
                  <div className="grid gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      หลักฐานการล้างข้อมูล (บังคับ — เครื่องนี้เป็นคอมพิวเตอร์)
                    </p>
                    <div className="grid gap-1.5">
                      <Label>วิธีล้างข้อมูล <span className="text-destructive">*</span></Label>
                      <Select value={wipeMethod} onChange={(e) => setWipeMethod(e.target.value as WipeMethod)}>
                        <option value="">— เลือกวิธีล้างข้อมูล —</option>
                        {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                      </Select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>ปลายทาง (ผู้รับซาก/บริษัทกำจัด/เก็บคลังภายใน)</Label>
                      <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="เช่น บริษัทรับซื้อซาก ABC, เก็บคลัง IT" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>ผู้ตรวจสอบ (ถ้ามี)</Label>
                      <Input value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} placeholder="ชื่อ/อีเมลผู้ยืนยันว่าล้างข้อมูลแล้วจริง" />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>หมายเหตุการปลดระวาง</Label>
                      <Textarea value={disposalNotes} onChange={(e) => setDisposalNotes(e.target.value)} />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>แนบหลักฐาน (ใบรับรองการทำลาย/รูปถ่าย — ถ้ามี)</Label>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary">
                        <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                        {evidenceFile ? evidenceFile.name : "เลือกไฟล์"}
                        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)} />
                      </label>
                    </div>
                  </div>
                )}

                <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                  ระบบจะตั้งสถานะอุปกรณ์เป็น “{kind === "lost" ? "สูญหาย" : "ชำรุด"}” ปลดผู้ใช้งาน และบันทึกลงประวัติ (นำไปออกรายงานได้)
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" onClick={submit} loading={pending} disabled={!picked || (showDisposalForm && !wipeMethod)}>บันทึก</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
