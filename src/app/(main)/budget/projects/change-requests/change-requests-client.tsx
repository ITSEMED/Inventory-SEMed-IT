"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X, Lock } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import "@/components/budget/nx-budget-projects.css";
import { NxFx } from "@/components/nx/nx-fx";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { formatDate } from "@/lib/utils";
import { decideProjectChange } from "@/lib/actions/budget-projects";
import { decidePlanChange } from "@/lib/actions/budget";
import type { BudgetDocStatus, ProjectChangeRequestStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * คำขอแก้ไข — ธีม nx แบบ A (docs/mockups/budget-admin-nx-minimal.html ฟังก์ชัน cr())
 *
 * รวม 2 แหล่ง (คำขอแก้ไขโครงการ + คำขอแก้ไขแผนงบรายปี) ในหน้าเดียว — คนละ Prisma model/action
 * แต่ workflow เดียวกันเป๊ะ (wayfinder ticket #13 — แผนงบเพิ่งได้เส้นทางขอแก้ไข มิเรอร์โครงการ)
 * แยกด้วย `kind` แทนที่จะทำหน้าคู่ขนาน 2 หน้า
 */
export type ChangeRequestRow = {
  id: number;
  kind: "project" | "plan";
  targetId: number; // projectId หรือ fiscalYearBE แล้วแต่ kind
  targetLabel: string;
  targetHref: string;
  docStatus: BudgetDocStatus;
  reason: string;
  status: ProjectChangeRequestStatus;
  requestedByEmail: string; requestedAt: string;
  decidedByEmail: string | null; decidedAt: string | null; decisionNote: string | null;
};

const STATUS_META: Record<ProjectChangeRequestStatus, { label: string; tone: string }> = {
  pending: { label: "รอพิจารณา", tone: "warn" },
  approved: { label: "อนุมัติให้แก้", tone: "ok" },
  rejected: { label: "ไม่อนุมัติ", tone: "crit" },
};

const KIND_LABEL: Record<ChangeRequestRow["kind"], string> = { project: "โครงการ", plan: "แผนงบ" };
/** คำสั้นในป้าย "…ยังล็อกอยู่" */
const KIND_LOCK_LABEL: Record<ChangeRequestRow["kind"], string> = { project: "โครงการ", plan: "แผน" };

type Filter = "all" | ProjectChangeRequestStatus;

export function ChangeRequestsClient({ rows, canApprove, year }: { rows: ChangeRequestRow[]; canApprove: boolean; year: number }) {
  const router = useRouter();
  const [decide, setDecide] = useState<{ row: ChangeRequestRow; approve: boolean } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const count = (k: ProjectChangeRequestStatus) => rows.filter((r) => r.status === k).length;
  const nPending = count("pending"), nApproved = count("approved"), nRejected = count("rejected");

  // รอพิจารณาขึ้นก่อนเสมอ แล้วเรียงตามวันที่ยื่น ใหม่ → เก่า
  const shown = useMemo(() => rows
    .filter((r) => filter === "all" || r.status === filter)
    .sort((a, b) => {
      const pa = a.status === "pending" ? 0 : 1, pb = b.status === "pending" ? 0 : 1;
      return pa - pb || b.requestedAt.localeCompare(a.requestedAt);
    }), [rows, filter]);

  const cell = (key: Filter, label: string, n: number, swatch: string, sub: string) => (
    <button type="button" className={`nxbg-cell${n ? "" : " z"}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
      <span>{swatch && <i className={swatch} />}{label}</span>
      <b>{n}</b>
      <small>{sub}</small>
    </button>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <div className="nxpl-strip" role="group" aria-label="กรองคำขอตามสถานะ">
            {cell("all", "คำขอทั้งหมด", rows.length, "", `ปีงบ ${year} · โครงการและแผนงบ`)}
            {cell("pending", "รอพิจารณา", nPending, nPending ? "s-late" : "", nPending ? "รอผู้มีสิทธิ์อนุมัติงบ" : "ไม่มีคำขอค้าง")}
            {cell("approved", "อนุมัติให้แก้แล้ว", nApproved, "s-done", "เอกสารถูกปลดล็อก")}
            {cell("rejected", "ไม่อนุมัติ", nRejected, "", "เอกสารยังล็อกตามเดิม")}
          </div>

          {!canApprove && nPending > 0 && (
            <div className="nxbg-banner">
              <span className="nxbg-tone warn">คุณไม่มีสิทธิ์อนุมัติคำขอ</span>
              <span>หน้านี้แสดงเพื่อติดตามสถานะเท่านั้น</span>
            </div>
          )}

          <div className="nxcr-list">
            {shown.length > 0 ? shown.map((r) => (
              <RequestRow key={`${r.kind}-${r.id}`} row={r} canApprove={canApprove} onDecide={(approve) => setDecide({ row: r, approve })} />
            )) : (
              <section className="nx-card">
                <p className="nxbg-empty">
                  {rows.length > 0
                    ? "ไม่มีคำขอในสถานะนี้"
                    : "ยังไม่มีคำขอแก้ไขในปีงบนี้ — คำขอจะเข้ามาเมื่อมีคนกด “ขอแก้ไข” ที่โครงการหรือแผนงบที่อนุมัติแล้ว"}
                </p>
              </section>
            )}
          </div>
          <p className="nx-note">คำขอยื่นจากหน้าโครงการหรือหน้าวางแผนงบที่อนุมัติ (ล็อก) แล้ว · หน้านี้ใช้พิจารณาและติดตามเท่านั้น</p>
        </div>
      </div>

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

function RequestRow({ row, canApprove, onDecide }: { row: ChangeRequestRow; canApprove: boolean; onDecide: (approve: boolean) => void }) {
  const meta = STATUS_META[row.status];
  return (
    <section className="nx-card nxcr-item">
      <div>
        <div className="nxcr-hd">
          <span className="nxbg-tag">{KIND_LABEL[row.kind]}</span>
          <Link href={row.targetHref}>{row.targetLabel}</Link>
          <span className={`nxbg-tone ${meta.tone}`}>{meta.label}</span>
          {row.docStatus === "approved" && (
            <span className="nxbg-tone"><Lock width={14} height={14} aria-hidden /> {KIND_LOCK_LABEL[row.kind]}ยังล็อกอยู่</span>
          )}
        </div>
        <p className="nxcr-why">{row.reason}</p>
        <p className="nxcr-meta">
          ยื่นโดย {row.requestedByEmail} · {formatDate(row.requestedAt)}
          {row.decidedAt && ` · พิจารณาโดย ${row.decidedByEmail ?? "-"} · ${formatDate(row.decidedAt)}`}
        </p>
        {row.decisionNote && <p className="nxcr-note">หมายเหตุ: {row.decisionNote}</p>}
      </div>
      {canApprove && row.status === "pending" && (
        <div className="nxcr-acts">
          <button type="button" className="nxbg-btn solid" onClick={() => onDecide(true)}>
            <Check aria-hidden /> อนุมัติให้แก้
          </button>
          <button type="button" className="nxbg-btn" onClick={() => onDecide(false)}>
            <X aria-hidden /> ไม่อนุมัติ
          </button>
          <small>อนุมัติ = ปลดล็อก{KIND_LABEL[row.kind]}กลับไปขั้น “ตรวจสอบ” เพื่อให้แก้ได้</small>
        </div>
      )}
    </section>
  );
}

/** หน้าต่างยืนยันการพิจารณา — ตัวเดิมของระบบ (วาดนอก .nasx ผ่าน portal ใช้ชิ้นส่วนกลาง) */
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
      const res = row.kind === "project"
        ? await decideProjectChange(row.id, approve, note.trim() || null)
        : await decidePlanChange(row.id, approve, note.trim() || null);
      if (res.ok) { toast.success(approve ? `อนุมัติให้แก้แล้ว — ${KIND_LABEL[row.kind]}ถูกปลดล็อกกลับไปสถานะตรวจสอบ` : "บันทึกการไม่อนุมัติแล้ว"); onSaved(); }
      else toast.error(res.error ?? "ไม่สำเร็จ");
    });
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, applyClose); }}>
      <DialogContent className={`${NX_DLG} max-w-md`}>
        <DialogHeader>
          <DialogTitle>{approve ? `อนุมัติให้แก้ไข${KIND_LABEL[row.kind]}` : "ไม่อนุมัติคำขอแก้ไข"}</DialogTitle>
          <DialogDescription>
            {approve
              ? `"${row.targetLabel}" จะถูกปลดล็อกกลับไปสถานะ "ตรวจสอบ" เพื่อให้แก้ได้`
              : `"${row.targetLabel}" จะยังคงล็อกอยู่ตามเดิม`}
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
