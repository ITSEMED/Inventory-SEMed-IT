"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, Check, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { FormPanel } from "@/components/ui/form-panel";
import { focusFirstError } from "@/lib/focus-first-error";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { AssetPicker, type AssetHit } from "@/components/assets/asset-picker";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { retireAsset, markLost } from "@/lib/actions/assets";
import { uploadAssetAttachment } from "@/lib/actions/media";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import type { WipeMethod } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const showDisposalForm = kind === "retire" && !!picked?.needsDisposal;

  function reset() {
    setCategoryId(""); setPicked(null); setKind("retire"); setReason("");
    setWipeMethod(""); setDestination(""); setVerifiedBy(""); setDisposalNotes(""); setEvidenceFile(null); setErrors({});
  }

  const isDirty = open && (
    categoryId !== "" || picked !== null || kind !== "retire" || reason !== "" ||
    wipeMethod !== "" || destination !== "" || verifiedBy !== "" || disposalNotes !== "" || evidenceFile !== null
  );
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function validate(): Record<string, string> {
    const next: Record<string, string> = {};
    if (!picked) next.picked = "กรุณาเลือกเครื่องก่อน — พิมพ์ค้นหาหรือเลือกจากรายการ";
    if (showDisposalForm && !wipeMethod) next.wipeMethod = "อุปกรณ์นี้เป็นคอมพิวเตอร์ — กรุณาเลือกวิธีล้างข้อมูลก่อนปลดระวางเครื่อง";
    return next;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    // validate() กันไว้แล้วว่า picked ไม่ null — TS มองไม่เห็นผ่าน closure ของ start() จึง narrow เองไม่ได้
    const asset = picked!;
    start(async () => {
      if (kind === "lost") {
        const r = await markLost({ assetId: asset.id, note: reason || null, revalidatePaths: ["/defects"] });
        if (r.ok) { toast.success("บันทึกอุปกรณ์สูญหาย"); setOpen(false); reset(); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
        return;
      }
      const r = await retireAsset({
        assetId: asset.id, note: reason || null, revalidatePaths: ["/defects"],
        disposal: showDisposalForm && wipeMethod ? {
          wipeMethod, destination: destination || null, verifiedByEmail: verifiedBy || null, notes: disposalNotes || null,
        } : undefined,
      });
      if (!r.ok) { toast.error(r.error ?? "ผิดพลาด"); return; }
      if (evidenceFile) {
        const fd = new FormData();
        fd.append("file", evidenceFile);
        const up = await uploadAssetAttachment(asset.id, fd, "disposal");
        if (!up.ok) toast.warning("บันทึกแล้ว แต่แนบหลักฐานไม่สำเร็จ");
      }
      toast.success("บันทึกอุปกรณ์ชำรุด"); setOpen(false); reset(); router.refresh();
    });
  }

  return (
    <>
      {/* ปุ่มธีม nx — หน้า /defects เป็นที่เดียวที่ใช้ไดอะล็อกนี้ */}
      <button type="button" className="nxr-btn pri nxdf-new" onClick={() => setOpen(true)}>
        <AlertTriangle aria-hidden="true" />แจ้งอุปกรณ์ชำรุด / สูญหาย
      </button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, (v) => { setOpen(v); if (!v) reset(); }); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto`}>
          <DialogHeader><DialogTitle>แจ้งอุปกรณ์ชำรุด / สูญหาย</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />

            {!picked ? (
              <Field label="เลือกเครื่อง" error={errors.picked} id="f-picked">
                <div className="grid gap-3">
                  <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : "")}>
                    <option value="">— เลือกหมวดอุปกรณ์ —</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
                  </Select>
                  {categoryId && (
                    <AssetPicker
                      categoryId={categoryId}
                      includeInactive
                      browseWhenEmpty
                      placeholder="ค้นหาในหมวดนี้... (ไม่พิมพ์ = แสดงทั้งหมด)"
                      onPick={setPicked}
                      renderMeta={(r) => (
                        <>
                          {r.category}{r.user ? ` · ${r.user}` : ""}
                          {r.status !== "active" && r.status !== "spare" && r.status !== "repair" ? ` · ${r.status === "retired" ? "ยกเลิกอยู่แล้ว" : "สูญหายอยู่แล้ว"}` : ""}
                        </>
                      )}
                    />
                  )}
                </div>
              </Field>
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
                <Field label="ประเภท">
                  <Select value={kind} onChange={(e) => setKind(e.target.value as "retire" | "lost")}>
                    <option value="retire">ชำรุด / เสีย (retired)</option>
                    <option value="lost">สูญหาย (lost)</option>
                  </Select>
                </Field>
                <Field label="สาเหตุ / รายละเอียด">
                  <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น จอเสีย เปิดไม่ติด, ตกน้ำ, ใช้งานหนักจนพัง..." />
                </Field>

                {showDisposalForm && (
                  <FormPanel tone="warm" title="หลักฐานการล้างข้อมูล — เครื่องนี้เป็นคอมพิวเตอร์">
                    <Field label="วิธีล้างข้อมูล" required error={errors.wipeMethod} id="f-wipeMethod">
                      <Select value={wipeMethod} onChange={(e) => { setWipeMethod(e.target.value as WipeMethod); setErrors((p) => ({ ...p, wipeMethod: "" })); }}>
                        <option value="">— เลือกวิธีล้างข้อมูล —</option>
                        {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                      </Select>
                    </Field>
                    <Field label="ปลายทาง (ผู้รับซาก/บริษัทกำจัด/เก็บคลังภายใน)">
                      <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="เช่น บริษัทรับซื้อซาก ABC, เก็บคลัง IT" />
                    </Field>
                    <Field label="ผู้ตรวจสอบ (ถ้ามี)">
                      <Input value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} placeholder="ชื่อ/อีเมลผู้ยืนยันว่าล้างข้อมูลแล้วจริง" />
                    </Field>
                    <Field label="หมายเหตุการปลดระวาง">
                      <Textarea value={disposalNotes} onChange={(e) => setDisposalNotes(e.target.value)} />
                    </Field>
                    <Field label="แนบหลักฐาน (ใบรับรองการทำลาย/รูปถ่าย — ถ้ามี)">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-primary/45 hover:text-primary">
                        <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                        {evidenceFile ? evidenceFile.name : "เลือกไฟล์"}
                        <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setEvidenceFile(e.target.files?.[0] ?? null)} />
                      </label>
                    </Field>
                  </FormPanel>
                )}

                <p className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                  ระบบจะตั้งสถานะอุปกรณ์เป็น “{kind === "lost" ? "สูญหาย" : "ชำรุด"}” ปลดผู้ใช้งาน และบันทึกลงประวัติ (นำไปออกรายงานได้)
                </p>
              </>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, (v) => { setOpen(v); if (!v) reset(); })} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
