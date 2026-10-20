"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Check, Printer, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { recodeAsset, suggestRecode, type RecodeSuggestion } from "@/lib/actions/asset-recode";
import { NX_DLG } from "@/styles/nx-fonts";

type Dept = { id: number; name: string };

/**
 * ปุ่ม + หน้าต่าง "เปลี่ยนรหัสทรัพย์สิน" ของหน้ารายละเอียดเครื่อง — แบบ A "ป้ายเดิม → ป้ายใหม่"
 * (docs/mockups/asset-recode-nx-a.html, ผู้ใช้อนุมัติ 2569-10-20) · เฉพาะผู้ดูแลระบบ (หน้าเรียกส่ง canRecode)
 * เป็นปุ่มของตัวเองในแถบปุ่ม ไม่อยู่ในเมนู "…" — หน้าต่างที่เปิดจาก DropdownMenuItem เปิดแล้วหาย (CLAUDE.md)
 * กติกาจริงอยู่ที่ recodeAsset (server) — ที่นี่ตรวจซ้ำเพื่อชี้ช่องที่ผิดทันที
 */
export function RecodeAssetButton({ asset, departments }: {
  asset: {
    id: number; assetId: string; deviceName: string | null; model: string | null; serialNo: string | null;
    place: string | null; holder: string | null; departmentId: number | null;
  };
  departments: Dept[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [deptId, setDeptId] = useState(asset.departmentId ? String(asset.departmentId) : "");
  const [code, setCode] = useState("");
  const [codeTouched, setCodeTouched] = useState(false);
  const [suggestion, setSuggestion] = useState<RecodeSuggestion | null>(null);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  // เลขที่เสนอตามแผนกที่เลือก — ถ้าผู้ใช้พิมพ์รหัสเองแล้ว ไม่ทับ
  useEffect(() => {
    if (!open || !deptId) return;
    let alive = true;
    setLoadingSuggest(true);
    suggestRecode({ assetId: asset.id, targetDepartmentId: Number(deptId) })
      .then((r) => {
        if (!alive) return;
        if (r.ok) {
          setSuggestion(r.suggestion);
          if (!codeTouched) setCode(r.suggestion.newAssetId);
        } else toast.error(r.error);
      })
      .finally(() => { if (alive) setLoadingSuggest(false); });
    return () => { alive = false; };
  }, [open, deptId, asset.id, codeTouched]);

  const { confirm, dialog: confirmDialog } = useConfirm();
  const isDirty = open && !done && (codeTouched || name !== "" || reason !== "" || deptId !== String(asset.departmentId ?? ""));
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function reset() {
    setDeptId(asset.departmentId ? String(asset.departmentId) : ""); setCode(""); setCodeTouched(false);
    setSuggestion(null); setName(""); setReason(""); setErrors({}); setDone(null);
  }
  function close(v: boolean) {
    if (v) { setOpen(true); return; }
    setOpen(false);
    if (done) router.replace(`/assets/item/${encodeURIComponent(done)}`);
    reset();
  }
  const clearError = (k: string) => setErrors((p) => (p[k] ? { ...p, [k]: "" } : p));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const c = code.trim();
    if (!deptId) errs.dept = "เลือกแผนกของรหัสใหม่";
    if (!c) errs.code = "กรอกรหัสใหม่";
    else if (!/^[A-Za-z0-9-]{1,20}$/.test(c)) errs.code = "ใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด ไม่เกิน 20 ตัว";
    else if (c === asset.assetId) errs.code = "รหัสใหม่ต้องไม่ซ้ำกับรหัสปัจจุบัน";
    if (!reason.trim()) errs.reason = "กรอกเหตุผลที่เปลี่ยนรหัส";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const r = await recodeAsset({ assetId: asset.id, newAssetId: c, targetDepartmentId: Number(deptId), newDeviceName: name.trim() || null, reason });
      if (!r.ok) {
        // รหัสชนเป็นข้อผิดพลาดของช่องรหัส — ชี้ที่ช่อง ไม่ใช่แค่ toast
        if (r.error.includes("รหัส")) setErrors({ code: r.error }); else toast.error(r.error);
        return;
      }
      toast.success(`เปลี่ยนรหัสแล้ว ${asset.assetId} → ${r.newAssetId}`);
      setDone(r.newAssetId);
    });
  }

  const newDeptName = departments.find((d) => String(d.id) === deptId)?.name ?? "";
  const shownCode = code.trim() || "—";

  return (
    <>
      <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Tag className="h-3.5 w-3.5" aria-hidden="true" /> เปลี่ยนรหัส
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) (done ? close(o) : guardClose(o, close)); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto sm:max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>เปลี่ยนรหัสทรัพย์สิน</DialogTitle>
            <DialogDescription>ใช้เมื่อเครื่องย้ายไปแผนกอื่นถาวร หรือแผนกเดิมถูกยุบรวม ให้รหัสเรียงต่อกับแผนกใหม่ ประวัติทั้งหมดของเครื่องตามไปด้วย</DialogDescription>
          </DialogHeader>

          {done ? (
            <div className="grid gap-4">
              <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3 rounded-2xl border border-primary/40 bg-primary/[0.07] p-4 text-sm text-muted-foreground">
                <Check className="mt-0.5 h-5 w-5 text-primary" aria-hidden="true" />
                <span><b className="font-medium text-foreground">เปลี่ยนรหัสแล้ว {asset.assetId} → {done}</b> · พิมพ์ป้ายใหม่ไปติดเครื่องได้เลย ป้ายเก่ายังสแกนเจอเครื่องนี้</span>
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => close(false)}>เปิดหน้าเครื่อง</Button>
                <Button asChild variant="primary" className="gap-1.5">
                  <Link href={`/assets/labels?preselect=${encodeURIComponent(done)}`}><Printer className="h-4 w-4" aria-hidden="true" /> พิมพ์ป้ายใหม่</Link>
                </Button>
              </DialogFooter>
            </div>
          ) : (
          <form onSubmit={submit} className="contents">
            <div className="grid gap-4">
              <FormErrorSummary ref={summaryRef} errors={errors} />

              <p className="text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                <b className="font-medium text-foreground">{asset.deviceName ?? asset.assetId}</b>
                {[asset.model, asset.serialNo ? `S/N ${asset.serialNo}` : null].filter(Boolean).map((t) => ` · ${t}`).join("")}
                {(asset.place || asset.holder) && <><br />{[asset.place, asset.holder ? `ผู้ถือครอง ${asset.holder}` : null].filter(Boolean).join(" · ")}</>}
              </p>

              {/* ป้ายเดิม → ป้ายใหม่ */}
              <div className="grid grid-cols-1 items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)]">
                <div className="grid content-start gap-1 rounded-2xl border border-border bg-foreground/[0.03] p-3.5">
                  <span className="text-xs text-muted-foreground">รหัสเดิม</span>
                  <b className="font-mono text-2xl font-medium tracking-wide text-muted-foreground line-through decoration-1">{asset.assetId}</b>
                </div>
                <span className="grid place-items-center text-muted-foreground" aria-hidden="true"><ArrowRight className="h-5 w-5 rotate-90 sm:rotate-0" /></span>
                <div className="grid content-start gap-1 rounded-2xl border border-sky/45 bg-sky/[0.07] p-3.5">
                  <span className="text-xs text-muted-foreground">รหัสใหม่</span>
                  <b className="font-mono text-2xl font-medium tracking-wide text-foreground">{loadingSuggest && !codeTouched ? "…" : shownCode}</b>
                  {newDeptName && <span className="text-sm text-muted-foreground">{suggestion?.prefix ? `ชุดเลข ${suggestion.prefix} · ` : ""}{newDeptName}</span>}
                </div>
              </div>

              <section className="grid gap-3 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-foreground">ไปที่แผนก</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="แผนกของรหัสใหม่" required error={errors.dept} id="f-dept"
                    hint={String(asset.departmentId ?? "") === deptId ? "ตอนนี้เครื่องอยู่แผนกนี้แล้ว" : "ระบบจะย้ายแผนกของเครื่องให้ด้วย"}>
                    <Select value={deptId} onChange={(e) => { setDeptId(e.target.value); clearError("dept"); }}>
                      <option value="">— เลือกแผนก —</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="รหัสใหม่" required error={errors.code} id="f-code"
                    hint={suggestion?.note
                      ? suggestion.note
                      : suggestion?.deptScheme
                        ? `ระบบเสนอเลขถัดไปของแผนกนี้${suggestion.latest ? ` (ล่าสุด ${suggestion.latest})` : ""} แก้เองได้`
                        : "หมวดนี้รหัสไม่ผูกกับแผนก พิมพ์รหัสใหม่เอง"}>
                    <Input value={code} className="font-mono" maxLength={20}
                      onChange={(e) => { setCode(e.target.value.toUpperCase()); setCodeTouched(true); clearError("code"); }} />
                  </Field>
                </div>
                <Field label="ชื่อเครื่องใหม่ (ไม่บังคับ)" id="f-name"
                  hint="ถ้าเปลี่ยน ให้เปลี่ยนชื่อเครื่องใน Windows ให้ตรงกันด้วย ไม่งั้นระบบ Agent จะจับคู่เครื่องไม่ได้">
                  <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100}
                    placeholder={`เดิม ${asset.deviceName ?? "-"} · เว้นว่าง = ใช้ชื่อเดิม`} />
                </Field>
                <Field label="เหตุผล" required error={errors.reason} id="f-reason">
                  <Textarea value={reason} onChange={(e) => { setReason(e.target.value); clearError("reason"); }} maxLength={500}
                    placeholder="เช่น แผนกส่งเสริมสุขภาพยุบรวมกับแผนก…" />
                </Field>
              </section>

              <ul className="grid gap-2 rounded-2xl border border-border bg-foreground/[0.03] p-3 text-sm text-muted-foreground" aria-label="เมื่อกดบันทึก">
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>ประวัติซ่อม PM การยืม และใบรับประกัน <b className="font-medium text-foreground">ตามเครื่องไปทั้งหมด</b></span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>เก็บ <b className="font-medium text-foreground">{asset.assetId}</b> เป็นรหัสเดิม: ค้นหาหรือสแกนป้ายเก่ายังเจอเครื่องนี้ ลิงก์เก่าพาไปหน้าใหม่ให้เอง</span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>ลงประวัติ “เปลี่ยนรหัส” พร้อมเหตุผลและชื่อผู้ทำ ดูสรุปได้ที่หน้าประวัติเปลี่ยนรหัส</span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><AlertTriangle className="mt-0.5 h-4 w-4 text-warm" aria-hidden="true" /><span>ต้อง <b className="font-medium text-foreground">พิมพ์ป้ายใหม่</b> ติดเครื่อง</span></li>
              </ul>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, close)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending} className="gap-1.5"><Tag className="h-4 w-4" aria-hidden="true" /> เปลี่ยนรหัส</Button>
            </DialogFooter>
          </form>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
