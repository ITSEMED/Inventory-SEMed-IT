"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, AlertTriangle, MessagesSquare } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate } from "@/lib/utils";
import { upsertProjectIssue, deleteProjectIssue } from "@/lib/actions/budget-projects";
import type { BudgetProjectIssueStatus } from "@prisma/client";

/**
 * Problem & Countermeasure — วินัยแบบ Obeya/A3: โครงการที่ล่าช้าต้องมีมาตรการแก้ที่เขียนไว้เป็นลายลักษณ์
 * ไม่ใช่แค่ติดธงแดงแล้วปล่อยผ่าน จึงมีแบนเนอร์เตือนเมื่อ "ต่ำกว่าแผนแต่ยังไม่มีใครบันทึกปัญหาไว้เลย"
 */

export type IssueRow = {
  id: number;
  problem: string;
  countermeasure: string | null;
  status: BudgetProjectIssueStatus;
  startDate: string | null;
  targetDate: string | null;
  responsibleEmail: string | null;
};

const STATUS_META: Record<BudgetProjectIssueStatus, { label: string; badge: string }> = {
  ongoing: { label: "กำลังแก้", badge: "border-primary/25 bg-primary/10 text-primary" },
  closed: { label: "ปิดแล้ว", badge: "border-border bg-muted text-muted-foreground" },
  delayed: { label: "ค้าง/ล่าช้า", badge: "border-destructive/25 bg-destructive/10 text-destructive" },
};

export function ProjectIssuesCard({ projectId, issues, canWrite, isDelayed }: {
  projectId: number; issues: IssueRow[]; canWrite: boolean; isDelayed: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<IssueRow | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<IssueRow | null>(null);
  const [pending, startTransition] = useTransition();

  const open = issues.filter((i) => i.status !== "closed").length;

  function doDelete(row: IssueRow) {
    setConfirmDel(null);
    startTransition(async () => {
      const res = await deleteProjectIssue(row.id);
      if (res.ok) { toast.success("ลบแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessagesSquare className="h-4 w-4 text-muted-foreground" aria-hidden />
          <h3 className="text-sm font-semibold text-foreground">Remarks : Problem &amp; Countermeasure</h3>
          {open > 0 && (
            <span className="rounded-full border border-warm/30 bg-warm/10 px-2 py-0.5 text-2xs font-semibold tabular-nums text-warm">
              ค้าง {open}
            </span>
          )}
        </div>
        {canWrite && (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")} disabled={pending}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> เพิ่มปัญหา
          </Button>
        )}
      </div>

      {isDelayed && issues.length === 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-warm/40 bg-warm/10 px-3 py-2 text-xs text-warm">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          โครงการนี้ต่ำกว่าแผน แต่ยังไม่มีการบันทึกปัญหาและมาตรการแก้ — ควรระบุว่าติดอะไรและจะแก้อย่างไร
        </p>
      )}

      {issues.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">ยังไม่มีการบันทึกปัญหา</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead>
              <tr className="border-b border-border-strong text-2xs uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="px-3 py-2 text-left">ปัญหา</th>
                <th scope="col" className="px-3 py-2 text-left">มาตรการแก้</th>
                <th scope="col" className="px-3 py-2 text-left">สถานะ</th>
                <th scope="col" className="px-3 py-2 text-left">เริ่ม</th>
                <th scope="col" className="px-3 py-2 text-left">เป้าหมาย</th>
                <th scope="col" className="px-3 py-2 text-left">ผู้รับผิดชอบ</th>
                {canWrite && <th scope="col" className="px-3 py-2 text-right">จัดการ</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {issues.map((i) => (
                <tr key={i.id} className="transition-colors hover:bg-primary/[0.04]">
                  <td className="px-3 py-2 align-top text-foreground">{i.problem}</td>
                  <td className="px-3 py-2 align-top text-muted-foreground">{i.countermeasure || "—"}</td>
                  <td className="px-3 py-2 align-top">
                    <span className={cn("whitespace-nowrap rounded-md border px-1.5 py-0.5 text-2xs font-medium", STATUS_META[i.status].badge)}>
                      {STATUS_META[i.status].label}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 align-top text-muted-foreground">{i.startDate ? formatDate(i.startDate) : "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 align-top text-muted-foreground">{i.targetDate ? formatDate(i.targetDate) : "—"}</td>
                  <td className="px-3 py-2 align-top text-muted-foreground">{i.responsibleEmail || "—"}</td>
                  {canWrite && (
                    <td className="whitespace-nowrap px-3 py-2 text-right align-top">
                      <button type="button" aria-label={`แก้ไขปัญหา ${i.problem}`} title="แก้ไข" onClick={() => setEditing(i)}
                        className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                      </button>
                      <button type="button" aria-label={`ลบปัญหา ${i.problem}`} title="ลบ" onClick={() => setConfirmDel(i)}
                        className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <IssueDialog
          projectId={projectId}
          row={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); router.refresh(); }}
        />
      )}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>ลบรายการปัญหา</DialogTitle>
            <DialogDescription>ลบ “{confirmDel?.problem}”? กู้คืนไม่ได้</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function IssueDialog({ projectId, row, onClose, onSaved }: {
  projectId: number; row: IssueRow | null; onClose: () => void; onSaved: () => void;
}) {
  const [problem, setProblem] = useState(row?.problem ?? "");
  const [countermeasure, setCountermeasure] = useState(row?.countermeasure ?? "");
  const [status, setStatus] = useState<BudgetProjectIssueStatus>(row?.status ?? "ongoing");
  const [startDate, setStartDate] = useState(row?.startDate?.slice(0, 10) ?? "");
  const [targetDate, setTargetDate] = useState(row?.targetDate?.slice(0, 10) ?? "");
  const [responsibleEmail, setResponsibleEmail] = useState(row?.responsibleEmail ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty =
    problem !== (row?.problem ?? "") ||
    countermeasure !== (row?.countermeasure ?? "") ||
    status !== (row?.status ?? "ongoing") ||
    startDate !== (row?.startDate?.slice(0, 10) ?? "") ||
    targetDate !== (row?.targetDate?.slice(0, 10) ?? "") ||
    responsibleEmail !== (row?.responsibleEmail ?? "");
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyClose = (o: boolean) => { if (!o) onClose(); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!problem.trim()) { setError("กรุณาระบุปัญหา"); return; }
    setError(undefined);
    setSaving(true);
    const res = await upsertProjectIssue({
      id: row?.id, projectId, problem: problem.trim(), countermeasure: countermeasure.trim() || null,
      status, startDate: startDate || null, targetDate: targetDate || null,
      responsibleEmail: responsibleEmail.trim() || null,
    });
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "เพิ่มแล้ว"); onSaved(); }
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, applyClose); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{row ? "แก้ไขปัญหา" : "เพิ่มปัญหา"}</DialogTitle>
          <DialogDescription>บันทึกว่าติดอะไร และจะแก้อย่างไร ใครรับผิดชอบ</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <div className="grid gap-3">
            <Field label="ปัญหา" required error={error}>
              <Textarea value={problem} onChange={(e) => { setProblem(e.target.value); if (error) setError(undefined); }} rows={2} placeholder="เช่น ผู้ขายส่งอุปกรณ์ล่าช้า 2 สัปดาห์" />
            </Field>
            <Field label="มาตรการแก้ (Countermeasure)" hint="ไม่บังคับ"><Textarea value={countermeasure} onChange={(e) => setCountermeasure(e.target.value)} rows={2} placeholder="เช่น เร่งผู้ขาย + ยืมเครื่องสำรองมาใช้ระหว่างรอ" /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="สถานะ">
                <Select value={status} onChange={(e) => setStatus(e.target.value as BudgetProjectIssueStatus)}>
                  <option value="ongoing">กำลังแก้</option>
                  <option value="delayed">ค้าง/ล่าช้า</option>
                  <option value="closed">ปิดแล้ว</option>
                </Select>
              </Field>
              <Field label="เริ่ม" hint="ไม่บังคับ"><DatePicker value={startDate} onChange={setStartDate} /></Field>
              <Field label="เป้าหมาย" hint="ไม่บังคับ"><DatePicker value={targetDate} onChange={setTargetDate} /></Field>
            </div>
            <Field label="ผู้รับผิดชอบ (อีเมล)" hint="ไม่บังคับ">
              <Input type="email" value={responsibleEmail} onChange={(e) => setResponsibleEmail(e.target.value)} spellCheck={false} placeholder="name@semed.co.th" />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyClose)} disabled={saving}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
