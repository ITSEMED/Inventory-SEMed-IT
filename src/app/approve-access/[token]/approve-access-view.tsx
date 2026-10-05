"use client";

import { useState, useTransition } from "react";
import { Check, X, CheckCircle2, XCircle, AlertCircle } from "lucide-react";
import { decideByToken, type PublicApprovalView } from "@/lib/actions/access-approval-public";
import { TH_TIME_ZONE } from "@/lib/utils";

function fmt(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

export function ApproveAccessView({ token, view }: { token: string; view: PublicApprovalView }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<"approved" | "rejected" | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  function decide(approve: boolean) {
    setError("");
    // ไม่อนุมัติต้องบอกเหตุผล — ผู้ขอและ IT ต้องรู้ว่าต้องแก้อะไรก่อนยื่นใหม่ (server เช็คซ้ำอีกชั้น)
    if (!approve && !note.trim()) { setError("กรอกเหตุผลที่ไม่อนุมัติในช่องหมายเหตุก่อน"); return; }
    start(async () => {
      const r = await decideByToken({ rawToken: token, approve, note: note.trim() || undefined });
      if (r.ok) setResult(approve ? "approved" : "rejected");
      else setError(r.error ?? "เกิดข้อผิดพลาด");
    });
  }

  if (result) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <div className={`flex h-16 w-16 items-center justify-center rounded-2xl border ${result === "approved" ? "border-primary/25 bg-primary/10" : "border-destructive/25 bg-destructive/10"}`}>
          {result === "approved" ? <CheckCircle2 className="h-8 w-8 text-primary" /> : <XCircle className="h-8 w-8 text-destructive" />}
        </div>
        <div>
          <h2 className="font-manrope text-lg font-semibold text-foreground">{result === "approved" ? "อนุมัติแล้ว" : "บันทึกไม่อนุมัติแล้ว"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">ขอบคุณครับ ระบบจะดำเนินการขั้นถัดไปเอง</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm">
        <Row label="เลขที่คำขอ" value={view.requestNo} />
        <Row label="ประเภท" value={view.kindLabel} />
        <Row label="ผู้ขอ" value={`${view.fullName}${view.departmentName ? ` · ${view.departmentName}` : ""}`} />
        <Row label="ระบบที่ขอ" value={view.systems.join(", ") || "-"} />
        {view.reason && <Row label="เหตุผล" value={view.reason} />}
      </div>

      {view.priorSteps.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">ผ่านการอนุมัติมาแล้ว</p>
          <ul className="space-y-1 text-sm">
            {view.priorSteps.map((s, i) => (
              <li key={i} className="flex items-center justify-between gap-2 text-muted-foreground">
                <span>✓ {s.label}{s.decidedByName ? ` — ${s.decidedByName}` : ""}</span>
                <span className="tabular-nums text-xs">{fmt(s.decidedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-xl border border-sky/25 bg-sky/[0.06] p-4">
        <p className="text-sm font-semibold text-foreground">ขั้นของคุณ: {view.stepLabel}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {view.mode === "sign_only" ? "กดยืนยันเพื่อลงนามรับทราบ" : "กดอนุมัติหรือไม่อนุมัติคำขอนี้"}
        </p>
      </div>

      <textarea
        value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={view.mode === "approve_reject" ? "หมายเหตุ (ไม่บังคับ · ต้องกรอกถ้ากดไม่อนุมัติ)" : "หมายเหตุ (ไม่บังคับ)"}
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-sky/40 focus:outline-none focus:ring-2 focus:ring-sky/20"
      />

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-2.5">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" /><p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button" onClick={() => decide(true)} disabled={pending}
          className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Check className="h-4 w-4" /> {view.mode === "sign_only" ? "ยืนยันรับทราบ" : "อนุมัติ"}
        </button>
        {view.mode === "approve_reject" && (
          <button
            type="button" onClick={() => decide(false)} disabled={pending}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 py-3 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/15 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <X className="h-4 w-4" /> ไม่อนุมัติ
          </button>
        )}
      </div>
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
