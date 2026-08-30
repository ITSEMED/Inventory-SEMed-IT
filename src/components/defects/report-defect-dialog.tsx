"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { retireAsset, markLost } from "@/lib/actions/assets";
import { uploadAssetAttachment } from "@/lib/actions/media";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import type { WipeMethod } from "@prisma/client";

type Found = AssetHit;
type Category = { id: number; code: string; nameTh: string };

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["clear", "purge", "destroy"];

export function ReportDefectDialog({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [categoryId, setCategoryId] = useState<number | "">("");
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

  function reset() {
    setCategoryId(""); setPicked(null); setKind("retire"); setReason("");
    setWipeMethod(""); setDestination(""); setVerifiedBy(""); setDisposalNotes(""); setEvidenceFile(null);
  }

  const isDirty = open && (
    categoryId !== "" || picked !== null || kind !== "retire" || reason !== "" ||
    wipeMethod !== "" || destination !== "" || verifiedBy !== "" || disposalNotes !== "" || evidenceFile !== null
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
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
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>แจ้งอุปกรณ์ชำรุด / สูญหาย</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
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
                    <AssetPicker
                      categoryId={categoryId}
                      includeInactive
                      browseWhenEmpty
                      onPick={setPicked}
                      renderMeta={(r) => (
                        <>
                          {r.category}{r.user ? ` · ${r.user}` : ""}
                          {r.status !== "active" && r.status !== "spare" && r.status !== "repair" ? ` · ${r.status === "retired" ? "ยกเลิกอยู่แล้ว" : "สูญหายอยู่แล้ว"}` : ""}
                        </>
                      )}
                    />
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs text-primary">{picked.assetId}</span> <span className="text-xs text-muted-foreground">{picked.label}</span>
                    <p className="text-2xs text-muted-foreground">{picked.category}{picked.user ? ` · ${picked.user}` : ""}</p>
                  </div>
                  <button type="button" onClick={() => setPicked(null)} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">เปลี่ยน</button>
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
                  <div className="grid gap-3 rounded-xl border border-warm/25 bg-warm/[0.04] p-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-warm">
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
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending} disabled={!picked || (showDisposalForm && !wipeMethod)}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
