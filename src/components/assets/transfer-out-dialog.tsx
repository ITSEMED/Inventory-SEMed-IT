"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, Check, LogOut, Monitor, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { transferOutAsset } from "@/lib/actions/assets";
import { getTransferOutFacts } from "@/lib/actions/lookups";
import { uploadAssetAttachment } from "@/lib/actions/media";
import { WIPE_METHOD_LABEL } from "@/lib/wipe-method";
import type { WipeMethod } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

const WIPE_METHOD_OPTIONS: WipeMethod[] = ["clear", "purge", "destroy"];
type Facts = NonNullable<Awaited<ReturnType<typeof getTransferOutFacts>>>;
type Kind = "give" | "sell";

/**
 * หน้าต่าง "โอนอุปกรณ์ออกนอกองค์กร" (ยกให้ / ขาย) — แบบ A "ใบส่งมอบ" (docs/mockups/asset-transfer-out-nx-minimal.html)
 * เรียงตามใบส่งมอบของจริง: ของชิ้นไหน → ให้ใคร → ล้างข้อมูลแล้วหรือยัง → หลักฐาน
 * กติกาจริงอยู่ที่ transferOutAsset (server) — ที่นี่ตรวจซ้ำเพื่อชี้ช่องที่ผิดให้เห็นทันที
 * ข้อมูลของเครื่องดึงตอนเปิด (getTransferOutFacts) เพราะหน้ารายการมี AssetActions เป็นร้อยแถว
 */
export function TransferOutDialog({
  assetId, open, onOpenChange, revalidatePaths, needsDisposal = false,
}: {
  assetId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revalidatePaths: string[];
  /** เป็นคอมพิวเตอร์ (มี computerSpecs) — ใช้ก่อนข้อมูลของเครื่องโหลดเสร็จ */
  needsDisposal?: boolean;
}) {
  const [facts, setFacts] = useState<Facts | null>(null);
  const [pending, startTransition] = useTransition();
  const [org, setOrg] = useState("");
  const [person, setPerson] = useState("");
  const [kind, setKind] = useState<Kind>("give");
  const [price, setPrice] = useState("");
  const [date, setDate] = useState("");
  const [documentNo, setDocumentNo] = useState("");
  const [wipeMethod, setWipeMethod] = useState<WipeMethod | "">("");
  const [verifiedBy, setVerifiedBy] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || facts) return;
    let alive = true;
    getTransferOutFacts(assetId).then((f) => { if (alive && f) { setFacts(f); setDate((d) => d || f.todayISO); } }).catch(() => {});
    return () => { alive = false; };
  }, [open, facts, assetId]);

  const isComputer = facts?.isComputer ?? needsDisposal;
  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && (org !== "" || person !== "" || price !== "" || documentNo !== "" || wipeMethod !== "" || verifiedBy !== "" || note !== "" || file !== null);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setOrg(""); setPerson(""); setKind("give"); setPrice(""); setDate(facts?.todayISO ?? ""); setDocumentNo("");
    setWipeMethod(""); setVerifiedBy(""); setNote(""); setFile(null); setErrors({});
  }
  const clearError = (key: string) => setErrors((p) => (p[key] ? { ...p, [key]: "" } : p));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!org.trim()) errs.org = "กรอกชื่อหน่วยงานที่รับเครื่อง";
    if (!date) errs.date = "เลือกวันที่ส่งมอบ";
    if (kind === "sell" && price !== "" && !(Number(price) >= 0)) errs.price = "ราคาขายต้องเป็นตัวเลขไม่ติดลบ";
    if (isComputer && !wipeMethod) errs.wipeMethod = "เลือกวิธีที่ใช้ล้างข้อมูลในเครื่อง";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const r = await transferOutAsset({
        assetId, kind, recipientOrg: org, recipientPerson: person || null, handoverDate: date || null,
        documentNo: documentNo || null, salePrice: kind === "sell" && price !== "" ? Number(price) : null,
        note: note || null, wipeMethod: isComputer && wipeMethod ? wipeMethod : null, verifiedByEmail: verifiedBy || null,
        revalidatePaths,
      });
      if (!r.ok) { toast.error(r.error ?? "เกิดข้อผิดพลาด"); return; }
      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const up = await uploadAssetAttachment(assetId, fd, "transfer_out");
        if (!up.ok) toast.warning("บันทึกแล้ว แต่แนบหลักฐานไม่สำเร็จ แนบใหม่ได้ที่หน้าของเครื่อง");
      }
      toast.success("บันทึกการโอนออกแล้ว");
      onOpenChange(false);
      reset();
    });
  }

  const factRows: [string, string][] = facts ? [
    ...(facts.addedOn ? [["ได้มาเมื่อ", facts.addedOn] as [string, string]] : []),
    ...(facts.price ? [["ราคาซื้อ", facts.price] as [string, string]] : []),
    ...(facts.warrantyEnd ? [["ประกันถึง", facts.warrantyEnd] as [string, string]] : []),
    ["ผู้ถือครอง", facts.holder ?? "ไม่มี"],
  ] : [];

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, onOpenChange); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto sm:max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>โอนอุปกรณ์ออกนอกองค์กร</DialogTitle>
            <DialogDescription>ใช้เมื่อยกให้หรือขายเครื่องที่ยังใช้งานได้ให้หน่วยงานอื่น เครื่องจะออกจากทะเบียนใช้งาน แต่ประวัติทั้งหมดยังอยู่</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-4">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              {/* ของชิ้นไหน */}
              <div className="grid gap-3">
                <div className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-border bg-foreground/[0.03] p-3">
                  <span className="grid h-12 w-12 place-items-center rounded-xl border border-border bg-foreground/[0.05] text-muted-foreground"><Monitor className="h-5 w-5" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-base font-medium text-foreground">{facts?.name ?? "กำลังโหลดข้อมูลเครื่อง…"}</p>
                    {facts && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{[facts.model, facts.place].filter(Boolean).join(" · ")}</p>}
                    {facts && <p className="font-mono text-sm text-muted-foreground [overflow-wrap:anywhere]">{[facts.assetId, facts.serialNo ? `S/N ${facts.serialNo}` : null].filter(Boolean).join(" · ")}</p>}
                  </div>
                </div>
                {factRows.length > 0 && (
                  <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    {factRows.map(([k, v]) => (
                      <div key={k} className="flex items-baseline gap-2"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums text-foreground">{v}</dd></div>
                    ))}
                  </dl>
                )}
              </div>

              {/* ให้ใคร */}
              <section className="grid gap-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-foreground">ให้ใคร</h3>
                <Field label="หน่วยงานผู้รับ" required error={errors.org} id="f-org">
                  <Input value={org} onChange={(e) => { setOrg(e.target.value); clearError("org"); }} maxLength={200} placeholder="เช่น โรงเรียน มูลนิธิ บริษัท" />
                </Field>
                <Field label="ผู้รับมอบ (ไม่บังคับ)">
                  <Input value={person} onChange={(e) => setPerson(e.target.value)} maxLength={160} placeholder="ชื่อและตำแหน่งของคนที่มารับเครื่อง" />
                </Field>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="ลักษณะการโอน" required group>
                    <div className="grid grid-cols-2 gap-1 rounded-xl border border-input p-1">
                      {([["give", "ยกให้", "ไม่คิดมูลค่า"], ["sell", "ขาย", "มีราคาขาย"]] as const).map(([k, label, sub]) => (
                        <button
                          key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                          className={cn(
                            "grid min-h-11 justify-items-start rounded-lg px-3 py-1.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            kind === k ? "bg-foreground/10 font-medium text-foreground shadow-[inset_0_0_0_1px_hsl(var(--border-strong))]" : "text-muted-foreground hover:bg-foreground/[0.05]",
                          )}
                        >
                          {label}<span className="text-xs font-normal text-muted-foreground">{sub}</span>
                        </button>
                      ))}
                    </div>
                  </Field>
                  <Field label="วันที่ส่งมอบ" required error={errors.date} id="f-date">
                    <DatePicker value={date} onChange={(v) => { setDate(v); clearError("date"); }} max={facts?.todayISO} clearable={false} />
                  </Field>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="เลขที่หนังสือ / เอกสาร (ไม่บังคับ)">
                    <Input value={documentNo} onChange={(e) => setDocumentNo(e.target.value)} maxLength={50} placeholder={kind === "sell" ? "เลขที่ใบเสร็จหรือหนังสือ" : "เลขที่หนังสือส่งมอบ"} />
                  </Field>
                  {kind === "sell" && (
                    <Field label="ราคาขาย บาท (ไม่บังคับ)" error={errors.price} id="f-price">
                      <Input type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => { setPrice(e.target.value); clearError("price"); }} placeholder="0" />
                    </Field>
                  )}
                </div>
              </section>

              {/* ล้างข้อมูล — เฉพาะคอมพิวเตอร์ */}
              {isComputer && (
                <section className="grid gap-3 border-t border-border pt-4">
                  <h3 className="text-sm font-semibold text-foreground">ล้างข้อมูลก่อนส่งมอบ <span className="font-normal text-muted-foreground">· บังคับ เพราะเครื่องนี้เป็นคอมพิวเตอร์</span></h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field label="วิธีล้างข้อมูล" required error={errors.wipeMethod} id="f-wipeMethod">
                      <Select value={wipeMethod} onChange={(e) => { setWipeMethod(e.target.value as WipeMethod); clearError("wipeMethod"); }}>
                        <option value="">— เลือกวิธีล้างข้อมูล —</option>
                        {WIPE_METHOD_OPTIONS.map((m) => <option key={m} value={m}>{WIPE_METHOD_LABEL[m]}</option>)}
                      </Select>
                    </Field>
                    <Field label="ผู้ตรวจสอบ (ไม่บังคับ)">
                      <Input value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} maxLength={120} placeholder="คนที่ยืนยันว่าล้างแล้วจริง" />
                    </Field>
                  </div>
                </section>
              )}

              {/* หลักฐาน */}
              <section className="grid gap-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-foreground">หลักฐาน</h3>
                <Field label="หนังสือส่งมอบ หรือใบรับของที่ผู้รับเซ็น (ไม่บังคับ)">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-input px-3 py-2 text-sm text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground">
                    <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 truncate">{file ? file.name : "เลือกไฟล์รูปหรือ PDF"}</span>
                    <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  </label>
                </Field>
                <Field label="หมายเหตุ (ไม่บังคับ)">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ยกให้ตามมติผู้บริหาร" />
                </Field>
              </section>

              {/* เมื่อกดบันทึก */}
              <ul className="grid gap-2 rounded-2xl border border-border bg-foreground/[0.03] p-3 text-sm text-muted-foreground" aria-label="เมื่อกดบันทึก">
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>สถานะเปลี่ยนเป็น <b className="font-medium text-foreground">โอนออก</b> ผู้ถือครองถูกปลด และลงประวัติการเคลื่อนย้าย</span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span><b className="font-medium text-foreground">ไม่นับ</b>เป็นทรัพย์สินขององค์กร ไม่อยู่ในรายงานชำรุด/สูญหายและรายการตรวจนับ แจ้งเตือนของเครื่องนี้หยุด</span></li>
                {facts?.warrantyActive && facts.warrantyEnd && (
                  <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><AlertTriangle className="mt-0.5 h-4 w-4 text-warm" aria-hidden="true" /><span>ประกันยังเหลือถึง <b className="font-medium text-foreground">{facts.warrantyEnd}</b> แจ้งผู้รับได้ว่ายังเคลมกับผู้ผลิตได้</span></li>
                )}
              </ul>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending} className="gap-1.5"><LogOut className="h-4 w-4" aria-hidden="true" /> บันทึกการโอนออก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
