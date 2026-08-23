"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Check, X, AlertTriangle, KeyRound, Link2, Copy, Check as CheckIcon, Printer, UserPlus, UserMinus, Pencil, Building2, IdCard, MessageSquareText, Eye, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { useConfirm } from "@/components/ui/use-confirm";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { buildAccessSteps, accessRequestKindLabel } from "@/lib/access-request-flow";
import { decideAccessStep, cancelAccessRequest, createRevokeFromGrant, revealAccessNationalId } from "@/lib/actions/access-requests";
import type { AccessRequestKind } from "@prisma/client";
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

// สีเดียวกับ access-requests-table.tsx (STATUS_CLASS) — สถานะต้องหน้าตาเหมือนกันทั้งตารางและหน้ารายละเอียด
const STATUS_CLASS: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-sky/15 text-sky",
  rejected: "bg-destructive/15 text-destructive",
  approved: "bg-primary/15 text-primary",
  provisioning: "bg-warm/15 text-warm",
  completed: "bg-primary/15 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};

// สีประจำประเภทคำขอ — จับคู่แนวคิดเดียวกับสีประจำฟอร์ม PDF (access-request-form-specs.ts): แยกสีต่อ
// kind ให้เห็นตั้งแต่แวบแรกว่ากำลังดูใบประเภทไหน (เขียว primary ของแอปเอง = ขอสิทธิ์/เชิงบวก, ม่วง
// violet ที่แอปใช้แยกสถานะที่ 3 อยู่แล้ว = แก้ไข, ส้ม warm = ยกเลิก)
const KIND_ACCENT: Record<AccessRequestKind, { bar: string; badge: string; avatar: string; icon: typeof UserPlus }> = {
  grant: { bar: "before:bg-primary", badge: "bg-primary/12 text-primary", avatar: "border-primary/25 bg-primary/10 text-primary", icon: UserPlus },
  modify: { bar: "before:bg-violet", badge: "bg-violet/12 text-violet", avatar: "border-violet/25 bg-violet/10 text-violet", icon: Pencil },
  revoke: { bar: "before:bg-warm", badge: "bg-warm/12 text-warm", avatar: "border-warm/25 bg-warm/10 text-warm", icon: UserMinus },
};

export function AccessRequestDetailView({ req, stepViews, canIssueLink, canProvision, canRevealSecret }: {
  req: Req; stepViews: StepView[]; canIssueLink: boolean; canProvision: boolean; canRevealSecret: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<"revoke" | "cancel" | null>(null);
  const [issuedUrl, setIssuedUrl] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nationalId, setNationalId] = useState<string | null>(null);
  const [revealingId, setRevealingId] = useState(false);
  const { confirm, dialog } = useConfirm();

  function revealNationalId() {
    setRevealingId(true);
    start(async () => {
      const r = await revealAccessNationalId(req.id);
      if (r.ok) setNationalId(r.value ?? "-"); else toast.error(r.error ?? "เปิดดูไม่สำเร็จ");
      setRevealingId(false);
    });
  }

  const stepStates = buildAccessSteps(req.steps);
  const trackerSteps: StepItem[] = stepStates.map((s, i) => {
    const row = req.steps[i];
    if (s.state === "rejected") return { key: s.key, label: s.label, state: "todo", icon: <X className="h-4 w-4" />, hint: "ไม่อนุมัติ" };
    return { key: s.key, label: s.label, state: s.state, hint: row?.decidedAt ? fmt(row.decidedAt) : undefined };
  });

  const activeStepView = stepViews.find((sv) => sv.step.decision === "pending");

  // ลิงก์ที่ออกไว้ผูกกับขั้นที่กำลัง active ตอนออกเท่านั้น — พอขั้นถัดไปขยับ (เช่นหัวหน้ากดอนุมัติผ่าน
  // ลิงก์จากอีกเครื่อง แล้วรีเฟรชหน้านี้) ต้องล้างไว้ ไม่งั้นแอดมินเห็นกล่อง "คัดลอกลิงก์" เดิมค้างอยู่
  // แล้วคัดลอกลิงก์ของขั้นก่อนหน้า (ที่ใช้ไปแล้ว) ไปส่งให้ผู้อนุมัติขั้นถัดไปโดยไม่รู้ตัว — บั๊กที่เจอจริง
  useEffect(() => {
    setIssuedUrl(null);
    setCopied(false);
  }, [activeStepView?.step.id]);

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
    setBusyAction("revoke");
    start(async () => {
      const r = await createRevokeFromGrant(req.id);
      if (r.ok && r.id) { toast.success(`สร้างใบยกเลิกสิทธิ์ ${r.requestNo} แล้ว`); router.push(`/access-requests/${r.id}`); }
      else { toast.error(r.error ?? "ผิดพลาด"); setBusyAction(null); }
    });
  }

  async function handleCancel() {
    const ok = await confirm({ title: "ยกเลิกคำขอ?", description: "ยกเลิกแล้วจะไม่สามารถเดินสายอนุมัติต่อได้", confirmLabel: "ยกเลิกคำขอ", tone: "destructive" });
    if (!ok) return;
    setBusyAction("cancel");
    start(async () => {
      const r = await cancelAccessRequest(req.id);
      if (r.ok) { toast.success("ยกเลิกคำขอแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setBusyAction(null);
    });
  }

  const accent = KIND_ACCENT[req.kind];
  const KindIcon = accent.icon;
  const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
  const metaLine = [req.jobTitle, req.department?.name ?? req.departmentName].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      {/* แถบสีบนสุดบอกประเภทเอกสารตั้งแต่แวบแรก — จับคู่กับสีประจำฟอร์ม PDF (access-request-form-specs.ts)
          ให้หน้าจอกับกระดาษที่พิมพ์ออกมาสื่อความหมายเดียวกัน (คนละเฉด แต่คนละ kind เท่ากันเสมอ) */}
      <Card className={`relative space-y-5 overflow-hidden p-5 before:absolute before:inset-x-0 before:top-0 before:h-1 before:content-[''] ${accent.bar}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs font-semibold ${accent.badge}`}>
              <KindIcon className="h-3 w-3" />
              {accessRequestKindLabel(req.kind)}
            </span>
            <span className="font-mono text-xs text-muted-foreground">{req.requestNo}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/access-requests/print/${req.id}`}><Printer className="h-3.5 w-3.5" /> พิมพ์ฟอร์ม</Link>
            </Button>
            {req.kind === "grant" && ["approved", "provisioning", "completed"].includes(req.status) && (
              <Button variant="outline" size="sm" onClick={handleCreateRevoke} loading={busyAction === "revoke"} disabled={pending && busyAction !== "revoke"}>ยื่นขอยกเลิกสิทธิ์</Button>
            )}
            {req.status === "pending" && (
              <Button variant="outline" size="sm" onClick={handleCancel} loading={busyAction === "cancel"} disabled={pending && busyAction !== "cancel"}>ยกเลิกคำขอ</Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={fullName} size={56} className={accent.avatar} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-lg font-semibold text-foreground">{fullName || "-"}</p>
              <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-medium ${STATUS_CLASS[req.status]}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />{STATUS_TH[req.status]}
              </span>
            </div>
            {metaLine && <p className="mt-0.5 text-sm text-muted-foreground">{metaLine}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MetaChip icon={<Building2 className="h-3.5 w-3.5" />} label="แผนก" value={req.department?.name ?? req.departmentName ?? "-"} />
          <MetaChip
            icon={<IdCard className="h-3.5 w-3.5" />}
            label="รหัสบัตรประชาชน"
            value={nationalId ?? (req.nationalIdLast4 ? `xxxxxxxxx${req.nationalIdLast4}` : "-")}
            action={canRevealSecret && req.nationalIdLast4 && !nationalId ? (
              <button
                type="button" onClick={revealNationalId} disabled={revealingId}
                aria-label="เปิดดูเลขบัตรประชาชนเต็ม"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50"
              >
                {revealingId ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Eye className="h-3.5 w-3.5" aria-hidden />}
              </button>
            ) : undefined}
          />
        </div>

        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">ระบบที่ขอ</p>
          <div className="flex flex-wrap gap-1.5">
            {req.systems.length > 0 ? req.systems.map((s) => (
              <span key={s.id} className="rounded-lg border border-border bg-muted/30 px-2.5 py-1 text-xs text-foreground">
                {s.labelSnapshot}{s.variantLabel ? ` · ${s.variantLabel}` : ""}
              </span>
            )) : <span className="text-xs text-muted-foreground">-</span>}
          </div>
        </div>

        {req.reason && (
          <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/10 px-3.5 py-2.5 text-sm text-muted-foreground">
            <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{req.reason}</span>
          </div>
        )}

        <p className="text-xs text-muted-foreground">ยื่นเมื่อ {fmt(req.submittedAt)}</p>

        <StepTracker steps={trackerSteps} />

        {stepViews.map((sv) => sv.unresolvedDepartmentHead && sv.step.decision === "pending" && (
          <div key={sv.step.id} className="flex items-start gap-2.5 rounded-xl border border-warm/25 bg-warm/[0.08] px-4 py-3 text-sm text-warm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>ยังไม่ได้ตั้งหัวหน้าแผนก &quot;{req.department?.name ?? req.departmentName}&quot; — ตั้งค่าที่หน้าแผนก หรือออกลิงก์อนุมัติเฉพาะกิจให้หัวหน้าแทน</span>
          </div>
        ))}

        {activeStepView?.canDecide && activeStepView.step.decision === "pending" && (
          <div className="flex gap-2">
            <Button
              onClick={() => decide(activeStepView.step.stepNo, true)}
              loading={pending && busyStep === activeStepView.step.stepNo}
              disabled={pending && busyStep !== activeStepView.step.stepNo}
            >
              <Check className="h-4 w-4" /> อนุมัติขั้นที่ {activeStepView.step.stepNo}
            </Button>
            {activeStepView.step.mode === "approve_reject" && (
              <Button
                variant="destructive"
                onClick={() => decide(activeStepView.step.stepNo, false)}
                loading={pending && busyStep === activeStepView.step.stepNo}
                disabled={pending && busyStep !== activeStepView.step.stepNo}
              >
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
                  {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} คัดลอก
                </Button>
                <span role="status" aria-live="polite" className="sr-only">{copied ? "คัดลอกลิงก์แล้ว" : ""}</span>
              </div>
            ) : (
              <Button variant="outline" size="sm" onClick={() => handleIssueLink(activeStepView.step.stepNo)} loading={issuing}>
                <Link2 className="h-3.5 w-3.5" /> ออกลิงก์อนุมัติ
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
        requestId={req.id} status={req.status} tasks={req.tasks} accounts={req.accounts} systems={req.systems}
        canProvision={canProvision}
      />
      {dialog}
    </div>
  );
}

function MetaChip({ icon, label, value, action }: { icon: ReactNode; label: string; value: string; action?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-2xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-medium text-foreground">{value}</p>
      </div>
      {action}
    </div>
  );
}
