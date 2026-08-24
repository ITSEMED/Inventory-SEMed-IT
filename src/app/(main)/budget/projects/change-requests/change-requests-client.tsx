"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FilePenLine, Check, X, Clock, Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatDate } from "@/lib/utils";
import { decideProjectChange } from "@/lib/actions/budget-projects";
import type { BudgetDocStatus, ProjectChangeRequestStatus } from "@prisma/client";

export type ChangeRequestRow = {
  id: number;
  projectId: number; projectName: string; projectDocStatus: BudgetDocStatus;
  reason: string;
  status: ProjectChangeRequestStatus;
  requestedByEmail: string; requestedAt: string;
  decidedByEmail: string | null; decidedAt: string | null; decisionNote: string | null;
};

const STATUS_META: Record<ProjectChangeRequestStatus, { label: string; badge: string }> = {
  pending: { label: "รอพิจารณา", badge: "border-warm/30 bg-warm/10 text-warm" },
  approved: { label: "อนุมัติให้แก้", badge: "border-primary/25 bg-primary/10 text-primary" },
  rejected: { label: "ไม่อนุมัติ", badge: "border-destructive/25 bg-destructive/10 text-destructive" },
};

export function ChangeRequestsClient({ rows, canApprove }: { rows: ChangeRequestRow[]; canApprove: boolean }) {
  const router = useRouter();
  const [decide, setDecide] = useState<{ row: ChangeRequestRow; approve: boolean } | null>(null);

  const pending = rows.filter((r) => r.status === "pending");
  const decided = rows.filter((r) => r.status !== "pending");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile label="รอพิจารณา" value={pending.length} tone={pending.length > 0 ? "warm" : undefined} icon={Clock} />
        <Tile label="อนุมัติให้แก้แล้ว" value={rows.filter((r) => r.status === "approved").length} icon={Check} />
        <Tile label="ไม่อนุมัติ" value={rows.filter((r) => r.status === "rejected").length} icon={X} />
      </div>

      {!canApprove && pending.length > 0 && (
        <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          คุณไม่มีสิทธิ์อนุมัติคำขอ — หน้านี้แสดงเพื่อติดตามสถานะเท่านั้น
        </p>
      )}

      <Section title="รอพิจารณา" count={pending.length} empty="ไม่มีคำขอค้าง">
        {pending.map((r) => (
          <RequestRow key={r.id} row={r} canApprove={canApprove} onDecide={(approve) => setDecide({ row: r, approve })} />
        ))}
      </Section>

      {decided.length > 0 && (
        <Section title="พิจารณาแล้ว" count={decided.length} empty="">
          {decided.map((r) => <RequestRow key={r.id} row={r} canApprove={false} onDecide={() => {}} />)}
        </Section>
      )}

      {decide && (
        <DecideDialog
          row={decide.row}
          approve={decide.approve}
          onClose={() => setDecide(null)}
          onSaved={() => { setDecide(null); router.refresh(); }}
        />
      )}
    </div>
  );
}

function Tile({ label, value, tone, icon: Icon }: { label: string; value: number; tone?: "warm"; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Card className="flex items-center justify-between p-4">
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={cn("mt-1 font-manrope text-xl font-bold tabular-nums", tone === "warm" ? "text-warm" : "text-foreground")}>{value}</p>
      </div>
      <Icon className={cn("h-5 w-5", tone === "warm" ? "text-warm" : "text-muted-foreground")} />
    </Card>
  );
}

function Section({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center gap-2">
        <FilePenLine className="h-4 w-4 text-muted-foreground" aria-hidden />
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-2xs font-semibold tabular-nums text-muted-foreground">{count}</span>
      </div>
      {count === 0 ? <p className="py-6 text-center text-xs text-muted-foreground">{empty}</p> : <div className="space-y-2">{children}</div>}
    </Card>
  );
}

function RequestRow({ row, canApprove, onDecide }: { row: ChangeRequestRow; canApprove: boolean; onDecide: (approve: boolean) => void }) {
  const meta = STATUS_META[row.status];
  return (
    <div className="rounded-lg border border-border px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/budget/projects/${row.projectId}`} className="truncate text-xs font-semibold text-foreground hover:text-primary hover:underline">
              {row.projectName}
            </Link>
            <span className={cn("whitespace-nowrap rounded-md border px-1.5 py-0.5 text-2xs font-medium", meta.badge)}>{meta.label}</span>
            {row.projectDocStatus === "approved" && (
              <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground">
                <Lock className="h-3 w-3" aria-hidden /> แผนยังล็อกอยู่
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{row.reason}</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">
            ยื่นโดย {row.requestedByEmail} · {formatDate(row.requestedAt)}
            {row.decidedAt && ` · พิจารณาโดย ${row.decidedByEmail ?? "-"} · ${formatDate(row.decidedAt)}`}
          </p>
          {row.decisionNote && <p className="mt-1 text-2xs text-muted-foreground">หมายเหตุ: {row.decisionNote}</p>}
        </div>
        {canApprove && row.status === "pending" && (
          <div className="flex shrink-0 gap-1.5">
            <Button size="sm" variant="primary" onClick={() => onDecide(true)}>
              <Check className="h-3.5 w-3.5" aria-hidden /> อนุมัติให้แก้
            </Button>
            <Button size="sm" variant="outline" onClick={() => onDecide(false)}>
              <X className="h-3.5 w-3.5" aria-hidden /> ไม่อนุมัติ
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function DecideDialog({ row, approve, onClose, onSaved }: {
  row: ChangeRequestRow; approve: boolean; onClose: () => void; onSaved: () => void;
}) {
  const [note, setNote] = useState("");
  const [saving, startSaving] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = note !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyClose = (o: boolean) => { if (!o) onClose(); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startSaving(async () => {
      const res = await decideProjectChange(row.id, approve, note.trim() || null);
      if (res.ok) { toast.success(approve ? "อนุมัติให้แก้แล้ว — โครงการถูกปลดล็อกกลับไปสถานะตรวจสอบ" : "บันทึกการไม่อนุมัติแล้ว"); onSaved(); }
      else toast.error(res.error ?? "ไม่สำเร็จ");
    });
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, applyClose); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{approve ? "อนุมัติให้แก้ไขโครงการ" : "ไม่อนุมัติคำขอแก้ไข"}</DialogTitle>
          <DialogDescription>
            {approve
              ? `“${row.projectName}” จะถูกปลดล็อกกลับไปสถานะ “ตรวจสอบ” เพื่อให้แก้แผนได้`
              : `“${row.projectName}” จะยังคงล็อกอยู่ตามเดิม`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <Field label="หมายเหตุการพิจารณา" hint="ไม่บังคับ">
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder={approve ? "เช่น อนุมัติให้ขยายกำหนด 3 สัปดาห์" : "เช่น ให้ทำตามแผนเดิมก่อน"} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyClose)} disabled={saving}>ยกเลิก</Button>
            <Button type="submit" variant={approve ? "primary" : "destructive"} loading={saving}>
              {approve ? "อนุมัติ" : "ไม่อนุมัติ"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}
