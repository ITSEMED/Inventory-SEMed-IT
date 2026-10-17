"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, MoreHorizontal } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { formatDate } from "@/lib/utils";
import { upsertProjectIssue, deleteProjectIssue } from "@/lib/actions/budget-projects";
import type { BudgetProjectIssueStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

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

/** สีของป้ายสถานะในธีม nx (.nxbg-tone): กำลังแก้ = info · ค้าง/ล่าช้า = crit · ปิดแล้ว = ไม่มีสี */
const STATUS_META: Record<BudgetProjectIssueStatus, { label: string; tone: string }> = {
  ongoing: { label: "กำลังแก้", tone: "info" },
  closed: { label: "ปิดแล้ว", tone: "" },
  delayed: { label: "ค้าง/ล่าช้า", tone: "crit" },
};

/** ธีม nx (.nxpj-iss/.nxpj-ir ใน nx-budget-projects.css) — ต้องอยู่ใต้ .nasx > .nxbg ของหน้าโครงการ */
export function ProjectIssuesCard({ projectId, issues, canWrite, isDelayed }: {
  projectId: number; issues: IssueRow[]; canWrite: boolean; isDelayed: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<IssueRow | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<IssueRow | null>(null);
  const [pending, startTransition] = useTransition();

  const openCount = issues.filter((i) => i.status !== "closed").length;

  function doDelete(row: IssueRow) {
    setConfirmDel(null);
    startTransition(async () => {
      const res = await deleteProjectIssue(row.id);
      if (res.ok) { toast.success("ลบแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <section className="nx-card">
      <div className="nxbg-head">
        <h2>
          Remarks : Problem &amp; Countermeasure
          {openCount > 0 && <small><span className="nxbg-tone warn">ค้าง {openCount}</span></small>}
        </h2>
        {canWrite && (
          <button type="button" className="nxbg-btn" onClick={() => setEditing("new")} disabled={pending}>
            <Plus aria-hidden /> เพิ่มปัญหา
          </button>
        )}
      </div>

      {isDelayed && issues.length === 0 && (
        <div className="nxbg-banner" style={{ marginTop: 12 }}>
          <span className="nxbg-tone warn">โครงการนี้ต่ำกว่าแผน แต่ยังไม่มีการบันทึกปัญหาและมาตรการแก้</span>
          <span>ควรระบุว่าติดอะไรและจะแก้อย่างไร</span>
        </div>
      )}

      {issues.length === 0 ? (
        <p className="nxbg-empty">ยังไม่มีการบันทึกปัญหา</p>
      ) : (
        <div className="nxpj-iss" role="table" aria-label="ปัญหาและมาตรการแก้">
          <div className="nxpj-ir hd" role="row">
            <span role="columnheader">ปัญหา</span>
            <span role="columnheader">มาตรการแก้</span>
            <span role="columnheader">สถานะ</span>
            <span role="columnheader">ช่วงเวลา · ผู้รับผิดชอบ</span>
            <span role="columnheader">{canWrite && <span className="sr-only">จัดการ</span>}</span>
          </div>
          {issues.map((i) => (
            <div key={i.id} className="nxpj-ir" role="row">
              <b role="cell">{i.problem}</b>
              <span role="cell" data-l="มาตรการแก้:">{i.countermeasure || "—"}</span>
              <span role="cell" className={`nxbg-tone ${STATUS_META[i.status].tone}`}>{STATUS_META[i.status].label}</span>
              <span role="cell">
                {i.startDate || i.targetDate
                  ? `${i.startDate ? formatDate(i.startDate) : "—"} → ${i.targetDate ? formatDate(i.targetDate) : "—"}`
                  : "—"}
                <small>{i.responsibleEmail || "ยังไม่ระบุผู้รับผิดชอบ"}</small>
              </span>
              {canWrite ? (
                <span className="nxbg-rm" role="cell">
                  {/* หน้าต่างแก้ไข/ลบวาดอยู่ท้ายการ์ด นอกเมนู — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button type="button" className="nxbg-ib" aria-label={`การกระทำของปัญหา ${i.problem}`}><MoreHorizontal aria-hidden /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setEditing(i)}><Pencil className="h-4 w-4" aria-hidden /> แก้ไขปัญหา</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive" onSelect={() => setConfirmDel(i)}><Trash2 className="h-4 w-4" aria-hidden /> ลบ</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              ) : <span className="nxbg-rm" role="cell" />}
            </div>
          ))}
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
        <DialogContent className={`${NX_DLG} max-w-sm`}>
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
    </section>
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
      <DialogContent className={`${NX_DLG} max-w-lg`}>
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
