"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { AlertTriangle, Check, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { cn } from "@/lib/utils";
import { applyBulkRecode, previewBulkRecode, type BulkRecodeRow } from "@/lib/actions/asset-recode";
import { NX_DLG } from "@/styles/nx-fonts";

type Dept = { id: number; name: string };
const ACTION_LABEL: Record<BulkRecodeRow["action"], string> = { recode: "เปลี่ยนรหัส", move: "ย้ายแผนก คงรหัส", skip: "ข้าม" };

/**
 * เปลี่ยนรหัสหลายเครื่องพร้อมกัน (แผนกถูกยุบรวม) — เปิดจากแถบ "เลือกไว้ N เครื่อง" ของหน้าทะเบียน · เฉพาะผู้ดูแลระบบ
 * แบบ A หน้าจอ "หลายเครื่อง" (docs/mockups/asset-recode-nx-a.html) · ตารางตัวอย่างมาจาก server (previewBulkRecode)
 * ตอนกดบันทึกส่งเลขที่เห็นกลับไปด้วย ถ้าเลขเปลี่ยนไประหว่างนั้น server ไม่บันทึก (applyBulkRecode)
 */
export function BulkRecodeDialog({ open, onOpenChange, assetIds, departments, onDone }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assetIds: number[];
  departments: Dept[];
  onDone: () => void;
}) {
  const [deptId, setDeptId] = useState("");
  const [skipInactive, setSkipInactive] = useState(true);
  const [rows, setRows] = useState<BulkRecodeRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const summaryRef = useRef<HTMLDivElement>(null);
  const idsKey = assetIds.join(",");

  useEffect(() => {
    if (!open || !deptId) { setRows(null); return; }
    let alive = true;
    setLoading(true);
    previewBulkRecode({ assetIds: idsKey.split(",").map(Number), targetDepartmentId: Number(deptId), skipInactive })
      .then((r) => { if (!alive) return; if (r.ok) setRows(r.rows); else { setRows(null); toast.error(r.error); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, deptId, skipInactive, idsKey]);

  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(open && (deptId !== "" || reason !== ""), confirm);
  function close(v: boolean) {
    onOpenChange(v);
    if (!v) { setDeptId(""); setSkipInactive(true); setRows(null); setReason(""); setErrors({}); }
  }

  const n = (a: BulkRecodeRow["action"]) => rows?.filter((r) => r.action === a).length ?? 0;
  const recodeRows = rows?.filter((r) => r.action === "recode") ?? [];
  const range = recodeRows.length > 0 ? `${recodeRows[0].newAssetId} – ${recodeRows.at(-1)!.newAssetId}` : null;
  const willChange = n("recode") + n("move");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!deptId) errs.bdept = "เลือกแผนกปลายทาง";
    else if (rows && willChange === 0) errs.bdept = "ไม่มีเครื่องที่ต้องเปลี่ยนในชุดนี้";
    if (!reason.trim()) errs.breason = "กรอกเหตุผลที่เปลี่ยนรหัส";
    setErrors(errs);
    if (Object.keys(errs).length > 0 || !rows) { focusFirstError(errs, { summaryRef }); return; }
    startTransition(async () => {
      const r = await applyBulkRecode({
        assetIds, targetDepartmentId: Number(deptId), skipInactive, reason,
        expected: rows.map((x) => ({ id: x.id, newAssetId: x.newAssetId })),
      });
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`เปลี่ยนรหัส ${r.recoded} · ย้ายแผนกอย่างเดียว ${r.moved} · ข้าม ${r.skipped}`);
      onDone();
      close(false);
    });
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) guardClose(o, close); }}>
        <DialogContent className={`${NX_DLG} max-h-[85dvh] overflow-y-auto sm:max-w-3xl`}>
          <DialogHeader>
            <DialogTitle>เปลี่ยนรหัส {assetIds.length} เครื่อง</DialogTitle>
            <DialogDescription>ระบบออกเลขใหม่เรียงต่อจากเลขล่าสุดของแผนกปลายทางให้ทีละหมวด และย้ายแผนกของทุกเครื่องที่เปลี่ยนไปที่นั่น</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-4">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <Field label="แผนกปลายทาง" required error={errors.bdept} id="f-bdept">
                <Select value={deptId} onChange={(e) => { setDeptId(e.target.value); setErrors((p) => ({ ...p, bdept: "" })); }}>
                  <option value="">— เลือกแผนก —</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border px-3.5 py-2.5 text-sm text-muted-foreground">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[hsl(var(--sky))]" checked={skipInactive} onChange={(e) => setSkipInactive(e.target.checked)} />
                <span><b className="font-medium text-foreground">ข้ามเครื่องที่ชำรุด / โอนออก / สูญหาย</b> · คงรหัสเดิมไว้ เพราะไม่ได้ใช้งานแล้ว</span>
              </label>

              {deptId && (
                loading && !rows ? <p className="text-sm text-muted-foreground">กำลังคำนวณเลขใหม่…</p> : rows && (
                  <>
                    <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                      <span>จะเปลี่ยนรหัส <b className="font-semibold text-foreground tabular-nums">{n("recode")}</b></span>
                      {n("move") > 0 && <span>ย้ายแผนกอย่างเดียว <b className="font-semibold text-foreground tabular-nums">{n("move")}</b></span>}
                      <span>ข้าม <b className="font-semibold text-foreground tabular-nums">{n("skip")}</b></span>
                      {range && <span>รหัสใหม่ <b className="font-mono font-semibold text-foreground">{range}</b></span>}
                    </p>
                    <div className={cn("max-h-80 overflow-auto rounded-2xl border border-border", loading && "opacity-60")}>
                      <table className="w-full min-w-[560px] border-collapse text-sm">
                        <thead className="sticky top-0 bg-card">
                          <tr className="text-left text-xs text-muted-foreground">
                            <th className="px-3 py-2 font-medium">ชื่อเครื่อง</th>
                            <th className="px-3 py-2 font-medium">รหัสเดิม</th>
                            <th className="px-3 py-2 font-medium">รหัสใหม่</th>
                            <th className="px-3 py-2 font-medium">ผล</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr key={r.id} className={cn("border-t border-border", r.action === "skip" && "opacity-55")}>
                              <td className="px-3 py-2 font-mono">{r.deviceName ?? "—"}</td>
                              <td className={cn("px-3 py-2 font-mono tabular-nums", r.action === "recode" ? "text-muted-foreground line-through" : "text-foreground")}>{r.assetId}</td>
                              <td className="px-3 py-2 font-mono font-medium tabular-nums text-foreground">{r.newAssetId ?? "—"}</td>
                              <td className="px-3 py-2 text-muted-foreground" title={r.note ?? undefined}>
                                {ACTION_LABEL[r.action]}{r.note && r.action !== "recode" ? <span className="block text-xs">{r.note}</span> : null}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )
              )}

              <Field label="เหตุผล" required error={errors.breason} id="f-breason">
                <Textarea value={reason} onChange={(e) => { setReason(e.target.value); setErrors((p) => ({ ...p, breason: "" })); }} maxLength={500}
                  placeholder="เช่น แผนกส่งเสริมสุขภาพยุบรวมกับแผนก IT ตามคำสั่งที่ …" />
              </Field>

              <ul className="grid gap-2 rounded-2xl border border-border bg-foreground/[0.03] p-3 text-sm text-muted-foreground">
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>บันทึกพร้อมกันทั้งชุด ถ้ามีเครื่องไหนบันทึกไม่ได้ จะไม่เปลี่ยนสักเครื่อง</span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><Check className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" /><span>รหัสเดิมค้นหาและสแกนป้ายเก่ายังเจอ · ดูสรุปได้ที่ <Link href="/assets/recodes" className="text-foreground underline underline-offset-2">ประวัติเปลี่ยนรหัส</Link></span></li>
                <li className="grid grid-cols-[1rem_minmax(0,1fr)] gap-2.5"><AlertTriangle className="mt-0.5 h-4 w-4 text-warm" aria-hidden="true" /><span>ชื่อเครื่องไม่เปลี่ยนในโหมดนี้ แก้ทีละเครื่องได้ภายหลัง · ต้องพิมพ์ป้ายใหม่ติดเครื่อง</span></li>
              </ul>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, close)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending} className="gap-1.5">
                <Tag className="h-4 w-4" aria-hidden="true" /> {rows ? `บันทึก ${willChange} เครื่อง` : "เปลี่ยนรหัส"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
