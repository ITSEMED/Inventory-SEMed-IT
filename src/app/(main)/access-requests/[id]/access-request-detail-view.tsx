"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Check, X, AlertTriangle, KeyRound, Link2, Copy, Check as CheckIcon, Printer } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { buildAccessSteps, accessRequestKindLabel } from "@/lib/access-request-flow";
import { decideAccessStep, cancelAccessRequest, createRevokeFromGrant } from "@/lib/actions/access-requests";
import { issueApprovalLink } from "@/lib/actions/access-approval-links";
import { ProvisioningPanel } from "./provisioning-panel";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessRequest, AccessRequestStep, AccessRequestSystem, AccessSystemOption, AccessProvisionTask, AccessRequestAccount, Employee, Department } from "@prisma/client";

type Req = AccessRequest & {
  employee: Pick<Employee, "id" | "fullName"> | null;
  supervisor: Pick<Employee, "id" | "fullName"> | null;
  department: Pick<Department, "id" | "name"> | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  steps: AccessRequestStep[];
  tasks: AccessProvisionTask[];
  accounts: AccessRequestAccount[];
};

type StepView = { step: AccessRequestStep; canDecide: boolean; unresolvedDepartmentHead: boolean };

function fmt(d: Date | null): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

const STATUS_TH: Record<string, string> = {
  draft: "ร่าง", pending: "รออนุมัติ", rejected: "ไม่อนุมัติ", approved: "อนุมัติแล้ว",
  provisioning: "IT กำลังดำเนินการ", completed: "เสร็จสิ้น", cancelled: "ยกเลิกแล้ว",
};

export function AccessRequestDetailView({ req, stepViews, canIssueLink, canProvision, canRevealSecret }: {
  req: Req; stepViews: StepView[]; canIssueLink: boolean; canProvision: boolean; canRevealSecret: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [issuedUrl, setIssuedUrl] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [copied, setCopied] = useState(false);
  const { confirm, dialog } = useConfirm();

  const stepStates = buildAccessSteps(req.steps);
  const trackerSteps: StepItem[] = stepStates.map((s, i) => {
    const row = req.steps[i];
    if (s.state === "rejected") return { key: s.key, label: s.label, state: "todo", icon: <X className="h-4 w-4" />, hint: "ไม่อนุมัติ" };
    return { key: s.key, label: s.label, state: s.state, hint: row?.decidedAt ? fmt(row.decidedAt) : undefined };
  });

  const activeStepView = stepViews.find((sv) => sv.step.decision === "pending");

  function decide(stepNo: number, approve: boolean) {
    setBusyStep(stepNo);
    start(async () => {
      const r = await decideAccessStep({ requestId: req.id, stepNo, approve });
      if (r.ok) { toast.success(approve ? "อนุมัติแล้ว" : "บันทึกไม่อนุมัติแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      setBusyStep(null);
    });
  }

  function handleIssueLink(stepNo: number) {
    setIssuing(true);
    setIssuedUrl(null);
    start(async () => {
      const r = await issueApprovalLink({ requestId: req.id, stepNo });
      if (r.ok && r.url) { setIssuedUrl(r.url); router.refresh(); }
      else toast.error(r.error ?? "ออกลิงก์ไม่สำเร็จ");
      setIssuing(false);
    });
  }

  async function copyLink() {
    if (!issuedUrl) return;
    try {
      await navigator.clipboard.writeText(issuedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* ignore */ }
  }

  function handleCreateRevoke() {
    start(async () => {
      const r = await createRevokeFromGrant(req.id);
      if (r.ok && r.id) { toast.success(`สร้างใบยกเลิกสิทธิ์ ${r.requestNo} แล้ว`); router.push(`/access-requests/${r.id}`); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  async function handleCancel() {
    const ok = await confirm({ title: "ยกเลิกคำขอ?", description: "ยกเลิกแล้วจะไม่สามารถเดินสายอนุมัติต่อได้", confirmLabel: "ยกเลิกคำขอ", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await cancelAccessRequest(req.id);
      if (r.ok) { toast.success("ยกเลิกคำขอแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-mono text-sm font-semibold text-foreground">{req.requestNo}</p>
            <p className="text-sm text-muted-foreground">{accessRequestKindLabel(req.kind)} · สถานะ: <span className="font-medium text-foreground">{STATUS_TH[req.status]}</span></p>
          </div>
          <div className="flex gap-2">
            <Link href={`/access-requests/print/${req.id}`}>
              <Button variant="outline" size="sm"><Printer className="h-3.5 w-3.5" /> พิมพ์ฟอร์ม</Button>
            </Link>
            {req.kind === "grant" && ["approved", "provisioning", "completed"].includes(req.status) && (
              <Button variant="outline" size="sm" onClick={handleCreateRevoke} disabled={pending}>ยื่นขอยกเลิกสิทธิ์</Button>
            )}
            {req.status === "pending" && (
              <Button variant="outline" size="sm" onClick={handleCancel} disabled={pending}>ยกเลิกคำขอ</Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 rounded-xl border border-border bg-muted/20 p-4 text-sm sm:grid-cols-2">
          <Row label="ผู้ขอ" value={`${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim()} />
          <Row label="ตำแหน่ง" value={req.jobTitle ?? "-"} />
          <Row label="แผนก" value={req.department?.name ?? req.departmentName ?? "-"} />
          <Row label="รหัสบัตรประชาชน" value={req.nationalIdLast4 ? `xxxxxxxxx${req.nationalIdLast4}` : "-"} />
          <Row label="ระบบที่ขอ" value={req.systems.map((s) => s.labelSnapshot).join(", ") || "-"} />
          <Row label="ยื่นเมื่อ" value={fmt(req.submittedAt)} />
        </div>

        <StepTracker steps={trackerSteps} />

        {stepViews.map((sv) => sv.unresolvedDepartmentHead && sv.step.decision === "pending" && (
          <div key={sv.step.id} className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/[0.08] px-4 py-3 text-sm text-warm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>ยังไม่ได้ตั้งหัวหน้าแผนก &quot;{req.department?.name ?? req.departmentName}&quot; — ตั้งค่าที่หน้าแผนก หรือออกลิงก์อนุมัติเฉพาะกิจให้หัวหน้าแทน</span>
          </div>
        ))}

        {activeStepView?.canDecide && activeStepView.step.decision === "pending" && (
          <div className="flex gap-2">
            <Button onClick={() => decide(activeStepView.step.stepNo, true)} disabled={pending && busyStep === activeStepView.step.stepNo}>
              <Check className="h-4 w-4" /> อนุมัติขั้นที่ {activeStepView.step.stepNo}
            </Button>
            {activeStepView.step.mode === "approve_reject" && (
              <Button variant="destructive" onClick={() => decide(activeStepView.step.stepNo, false)} disabled={pending && busyStep === activeStepView.step.stepNo}>
                <X className="h-4 w-4" /> ไม่อนุมัติ
              </Button>
            )}
          </div>
        )}

        {canIssueLink && activeStepView && activeStepView.step.decision === "pending" && activeStepView.step.allowMagicLink && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/10 p-4">
            <p className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Link2 className="h-4 w-4" /> ลิงก์อนุมัติเฉพาะกิจสำหรับขั้นนี้
            </p>
            <p className="text-xs text-muted-foreground">คัดลอกลิงก์ไปส่งให้ผู้อนุมัติเองผ่าน LINE — ใช้ได้ครั้งเดียว หมดอายุใน 7 วัน</p>
            {issuedUrl ? (
              <div className="flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/[0.06] px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">{issuedUrl}</span>
                <Button variant="outline" size="sm" onClick={copyLink}>
                  {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "คัดลอกแล้ว" : "คัดลอก"}
                </Button>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => handleIssueLink(activeStepView.step.stepNo)} disabled={issuing}>
                <Link2 className="h-3.5 w-3.5" /> {issuing ? "กำลังออกลิงก์…" : "ออกลิงก์อนุมัติ"}
              </Button>
            )}
          </div>
        )}
      </Card>

      {req.status === "completed" && req.outcomeApproved != null && (
        <Card className="space-y-1 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold text-primary"><KeyRound className="h-4 w-4" /> แจ้งผลแล้ว</h2>
          <p className="text-sm text-muted-foreground">
            แจ้งผลเมื่อ {fmt(req.noticeIssuedAt)}{req.noticeIssuedByEmail ? ` โดย ${req.noticeIssuedByEmail}` : ""}
            {req.acknowledgedAt ? ` · พนักงานรับทราบแล้ว ${fmt(req.acknowledgedAt)}` : " · พนักงานยังไม่รับทราบ"}
          </p>
        </Card>
      )}

      <ProvisioningPanel
        requestId={req.id} status={req.status} tasks={req.tasks} accounts={req.accounts}
        canProvision={canProvision} canRevealSecret={canRevealSecret} nationalIdLast4={req.nationalIdLast4}
      />
      {dialog}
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
