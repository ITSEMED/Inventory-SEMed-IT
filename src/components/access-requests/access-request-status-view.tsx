"use client";

import { useState, useTransition } from "react";
import { Clock, ShieldCheck, XCircle, KeyRound, X } from "lucide-react";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { RefreshButton } from "@/components/ui/refresh-button";
import { buildAccessSteps, accessRequestKindLabel } from "@/lib/access-request-flow";
import { acknowledgeAccessRequest } from "@/lib/actions/access-requests";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessRequestKind, AccessRequestStatus, AccessStepDecision } from "@prisma/client";

type StepRow = { stepNo: number; label: string; decision: AccessStepDecision; decidedAt: Date | null; decidedByName: string | null };

export type AccessReqView = {
  requestNo: string;
  kind: AccessRequestKind;
  status: AccessRequestStatus;
  firstName: string;
  lastName: string;
  departmentName: string | null;
  systems: { labelSnapshot: string }[];
  steps: StepRow[];
  outcomeApproved: boolean | null;
  outcomeReason: string | null;
  acknowledgedAt: Date | null;
  trackToken: string | null;
};

function fmt(d: Date | null): string {
  if (!d) return "-";
  return d.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

const STATUS_TH: Record<AccessRequestStatus, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};

export function AccessRequestStatusView({ req }: { req: AccessReqView }) {
  const [pending, start] = useTransition();
  const [acked, setAcked] = useState(!!req.acknowledgedAt);
  const negative = req.status === "rejected" || req.status === "cancelled";
  const done = req.status === "completed";

  const stepStates = buildAccessSteps(req.steps);
  const steps: StepItem[] = stepStates.map((s, i) => {
    const row = req.steps[i];
    if (s.state === "rejected") {
      return { key: s.key, label: s.label, state: "todo", icon: <X className="h-4 w-4" />, hint: "ไม่อนุมัติ" };
    }
    return { key: s.key, label: s.label, state: s.state, hint: row?.decidedAt ? fmt(row.decidedAt) : undefined };
  });

  function handleAck() {
    if (!req.trackToken) return;
    start(async () => {
      const r = await acknowledgeAccessRequest(req.trackToken!);
      if (r.ok) setAcked(true);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`flex h-14 w-14 items-center justify-center rounded-2xl border ${done ? "border-primary/25 bg-primary/10" : negative ? "border-destructive/25 bg-destructive/10" : "border-sky/25 bg-sky/10"}`}>
            {done ? <ShieldCheck className="h-7 w-7 text-primary" /> : negative ? <XCircle className="h-7 w-7 text-destructive" /> : <Clock className="h-7 w-7 text-sky" />}
          </div>
          <div>
            <p className="font-mono text-sm font-semibold text-foreground">{req.requestNo}</p>
            <p className="text-sm text-muted-foreground">{accessRequestKindLabel(req.kind)} · สถานะ: <span className="font-medium text-foreground">{STATUS_TH[req.status]}</span></p>
          </div>
        </div>
        <RefreshButton />
      </div>

      <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
        <Row label="ผู้ขอ" value={`${req.firstName} ${req.lastName}${req.departmentName ? ` · ${req.departmentName}` : ""}`} />
        <Row label="ระบบที่ขอ" value={req.systems.map((s) => s.labelSnapshot).join(", ") || "-"} />
      </div>

      <StepTracker steps={steps} />

      {req.outcomeApproved != null && (
        <div className={`rounded-xl border p-4 text-sm ${req.outcomeApproved ? "border-primary/25 bg-primary/[0.06]" : "border-destructive/25 bg-destructive/[0.06]"}`}>
          <p className="flex items-center gap-2 font-medium text-foreground">
            <KeyRound className="h-4 w-4" /> {req.outcomeApproved ? "อนุมัติแล้ว" : "ไม่อนุมัติ"}
          </p>
          {!req.outcomeApproved && req.outcomeReason && <p className="mt-1 text-muted-foreground">เหตุผล: {req.outcomeReason}</p>}
          {req.outcomeApproved && !acked && req.trackToken && (
            <button
              type="button" disabled={pending} onClick={handleAck}
              className="mt-3 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              {pending ? "กำลังบันทึก…" : "รับทราบแล้ว"}
            </button>
          )}
          {req.outcomeApproved && acked && <p className="mt-2 text-xs text-primary">✓ รับทราบแล้ว</p>}
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words text-right text-foreground">{value}</span>
    </div>
  );
}
