"use client";

import { useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft, Check, X, Link2, Printer, FileText } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { searchEmployees } from "@/lib/actions/lookups";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TITLE_PREFIXES } from "@/lib/public-form-options";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { accessDocMetaForKind } from "@/lib/utils/access-request-doc-meta";
import { ACCESS_STATUS_TONE, isAccessWithIt } from "@/lib/access-request-view";
import { formatTrackToken } from "@/lib/track-token";
import {
  decideAccessStep, cancelAccessRequest, createRevokeFromGrant, revealAccessNationalId,
  linkAccessRequestEmployee, softDeleteAccessRequest, getAccessRequestPulse, updateAccessRequestName,
  updateAccessRequestSystems, moveAccessRequestToItRequest,
} from "@/lib/actions/access-requests";
import { issueApprovalLink, revokeApprovalLink, type ApprovalTokenSummary } from "@/lib/actions/access-approval-links";
import { AccessStatusBadge } from "@/components/access-requests/access-list-view";
import { ItTasksCard, AccountsCard, hasItCard, hasAccountsCard } from "./provisioning-panel";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import type { AccessRequest, AccessRequestStep, AccessRequestSystem, AccessSystemOption, AccessSystemOptionVariant, AccessProvisionTask, AccessRequestAccount, Employee, Department } from "@prisma/client";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import "@/components/access-requests/nx-access.css";
import "@/components/pm/nx-pm-dialogs.css";
import "@/components/access-requests/nx-access-link.css";
import { OnboardingDialog } from "@/components/settings/onboarding-dialog";

type Req = AccessRequest & {
  employee: Pick<Employee, "id" | "fullName"> | null;
  supervisor: Pick<Employee, "id" | "fullName"> | null;
  department: Pick<Department, "id" | "name"> | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  steps: AccessRequestStep[];
  tasks: AccessProvisionTask[];
  accounts: AccessRequestAccount[];
  movedToRequest: { id: number; requestNo: string } | null;
};

type SystemOptionWithVariants = AccessSystemOption & { variants: AccessSystemOptionVariant[] };

type StepView = { step: AccessRequestStep; canDecide: boolean; unresolvedDepartmentHead: boolean; approverName: string | null };

function fmt(d: Date | null): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

function fmtIso(s: string | null): string {
  return s ? fmt(new Date(s)) : "-";
}

/** ป้าย KPI M1 — คำนวณไว้แล้วฝั่ง server (page.tsx) ส่งลงมาเป็นข้อมูลสำเร็จรูป */
export type M1Badge = { approvedAt: string | null; completedAt: string | null; dueAt: string | null; ontime: boolean | null } | null;

type Open = "name" | "employee" | "systems" | "reject" | "move" | null;

/**
 * หน้ารายละเอียดคำขอสิทธิ์ในธีม nx — โครงเดียวกับหน้ารายละเอียดคำร้อง (แถบข้อมูล → สายอนุมัติ + ขั้นถัดไป | ระบบที่ขอ
 * → งานของ IT | บัญชีและลิงก์ → หลักฐาน ISO → การจัดการอื่น) · แบบที่อนุมัติ: docs/mockups/access-requests-nx-minimal.html
 */
export function AccessRequestDetailView({ req, stepViews, canIssueLink, canProvision, canRevealSecret, approvalLinks, systemOptions, m1, requesterSignatureUrl }: {
  req: Req; stepViews: StepView[]; canIssueLink: boolean; canProvision: boolean; canRevealSecret: boolean;
  approvalLinks: ApprovalTokenSummary[]; systemOptions: SystemOptionWithVariants[]; m1?: M1Badge;
  /** ลายเซ็นสดของผู้ขอ ณ ตอนส่งฟอร์มสาธารณะ */
  requesterSignatureUrl?: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [issuedUrl, setIssuedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState<"url" | "track" | null>(null);
  const [nationalId, setNationalId] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const { confirm, dialog } = useConfirm();

  // nowMs เซ็ตหลัง mount เท่านั้น (ห้ามเรียก Date.now() ตอน render — กัน hydration mismatch)
  useEffect(() => { setNowMs(Date.now()); }, []);

  // มีคนอนุมัติผ่านช่องทางอื่น (เช่นกดลิงก์ใน LINE จากอีกเครื่อง) ระหว่างที่หน้านี้เปิดค้างไว้ — poll เบา ๆ
  // (แค่ status + fingerprint ของ step ผ่าน getAccessRequestPulse) ทุก 10 วิ หยุดตอนแท็บไม่ได้โฟกัส
  // เจอความเปลี่ยนแปลง → ไม่ refresh ให้เงียบ ๆ (อาจมีหน้าต่างที่ผู้ใช้กำลังกรอกอยู่) แค่ขึ้นแถบให้กดเอง
  const fingerprintRef = useRef(`${req.status}|${req.steps.map((s) => `${s.stepNo}:${s.decision}`).join(",")}`);
  const [hasLiveUpdate, setHasLiveUpdate] = useState(false);

  useEffect(() => {
    fingerprintRef.current = `${req.status}|${req.steps.map((s) => `${s.stepNo}:${s.decision}`).join(",")}`;
    setHasLiveUpdate(false);
  }, [req]);

  useEffect(() => {
    if (req.status !== "pending") return; // สายอนุมัติจบแล้ว/ยกเลิกแล้ว ไม่มีอะไรให้ตามต่อ
    let cancelled = false;
    async function tick() {
      const r = await getAccessRequestPulse(req.id);
      if (cancelled || !r) return;
      if (`${r.status}|${r.stepsFingerprint}` !== fingerprintRef.current) setHasLiveUpdate(true);
    }
    const interval = setInterval(() => { if (!document.hidden) tick(); }, 10_000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; clearInterval(interval); document.removeEventListener("visibilitychange", onVisible); };
  }, [req.id, req.status]);

  const steps = req.steps;
  const n = steps.length;
  const isPending = req.status === "pending";
  const rejected = steps.find((s) => s.decision === "rejected");
  const activeStepView = isPending ? stepViews.find((sv) => sv.step.decision === "pending") : undefined;
  const active = activeStepView?.step;
  const doneCount = steps.filter((s) => s.decision === "approved").length;
  const allApproved = n > 0 && doneCount === n;
  const headMissing = !!activeStepView?.unresolvedDepartmentHead;
  const deptName = req.department?.name ?? req.departmentName;
  // ยื่นผิดช่อง (ไม่ใช่การขอสิทธิ์) → ย้ายไปเป็นคำร้อง IT ได้ จนกว่าจะมีขั้นไหนตัดสิน (moveAccessRequestToItRequest)
  const canMove = canIssueLink && isPending && !req.movedToRequestId && steps.every((s) => s.decision === "pending");

  // ลิงก์ที่ออกไว้ผูกกับขั้นที่กำลัง active ตอนออกเท่านั้น — พอขั้นถัดไปขยับต้องล้างไว้ ไม่งั้นแอดมินจะ
  // คัดลอกลิงก์ของขั้นก่อนหน้า (ที่ใช้ไปแล้ว) ไปส่งให้ผู้อนุมัติขั้นถัดไปโดยไม่รู้ตัว — บั๊กที่เคยเจอจริง
  useEffect(() => { setIssuedUrl(null); setCopied(null); }, [active?.id]);

  /** รัน action หนึ่งตัว: ล็อกปุ่มอื่นระหว่างรอ แจ้งผลด้วย toast แล้วโหลดข้อมูลใหม่ */
  function exec<T extends { ok: boolean; error?: string }>(key: string, fn: () => Promise<T>, done: string | ((r: T) => void)) {
    setBusy(key);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        if (typeof done === "string") { toast.success(done); router.refresh(); } else done(r);
      } else toast.error(r.error ?? "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");
      setBusy(null);
    });
  }

  async function copy(text: string, what: "url" | "track") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1500);
    } catch { /* เบราว์เซอร์ไม่ให้คัดลอก — ผู้ใช้ยังเลือกข้อความคัดลอกเองได้ */ }
  }

  async function handleCancel() {
    const ok = await confirm({ title: "ยกเลิกคำขอนี้?", description: "ยกเลิกแล้วจะเดินสายอนุมัติต่อไม่ได้ ถ้าต้องการอีกต้องสร้างใบใหม่", confirmLabel: "ยกเลิกคำขอ", tone: "destructive" });
    if (ok) exec("cancel", () => cancelAccessRequest(req.id), "ยกเลิกคำขอแล้ว");
  }

  async function handleDelete() {
    const ok = await confirm({ title: "ลบคำขอนี้?", description: `ใบ ${req.requestNo} จะถูกย้ายไปถังขยะ กู้คืนได้จาก ตั้งค่า → ถังขยะ`, confirmLabel: "ลบคำขอ", tone: "destructive" });
    if (ok) exec("delete", () => softDeleteAccessRequest(req.id), () => { toast.success("ลบคำขอแล้ว"); router.push("/access-requests"); });
  }

  const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
  // แก้รายการระบบได้เฉพาะก่อนสายอนุมัติจบ (ดูเหตุผลใน updateAccessRequestSystems) และต้องมีสิทธิ์ access:update
  const canEditSystems = canIssueLink && (req.status === "draft" || req.status === "pending");
  const canRevoke = req.kind === "grant" && ["approved", "provisioning", "completed"].includes(req.status);
  const printAllHref = req.employeeId != null
    ? `/api/access-request/print-all?employeeId=${req.employeeId}`
    : `/api/access-request/print-all?firstName=${encodeURIComponent(req.firstName)}&lastName=${encodeURIComponent(req.lastName)}`;

  const tone = allApproved ? "var(--nx-ok)" : ACCESS_STATUS_TONE[req.status];
  const railIdx = rejected ? rejected.stepNo - 1 : active ? steps.indexOf(active) : Math.max(0, doneCount - 1);
  const railDone = !active;

  const m1Tag = m1?.approvedAt
    ? m1.ontime === true ? { c: "var(--nx-ok)", t: "เปิดสิทธิ์ทันเวลา", full: `เปิดสิทธิ์ทันเวลา (นับใน KPI M1) เสร็จ ${fmtIso(m1.completedAt)}` }
      : m1.ontime === false ? (m1.completedAt
        ? { c: "var(--nx-crit)", t: "เปิดสิทธิ์เกินเกณฑ์", full: `เปิดสิทธิ์เกินเกณฑ์ (นับใน KPI M1) เสร็จ ${fmtIso(m1.completedAt)} กำหนด ${fmtIso(m1.dueAt)}` }
        : { c: "var(--nx-crit)", t: "เกินเกณฑ์แล้ว ยังเปิดสิทธิ์ไม่ครบ", full: `เกินเกณฑ์แล้วและยังไม่เปิดสิทธิ์ครบ (นับใน KPI M1) กำหนด ${fmtIso(m1.dueAt)}` })
        : { c: "var(--nx-warn)", t: `ต้องเปิดสิทธิ์ภายใน ${fmtIso(m1.dueAt)}`, full: `อยู่ในกรอบเวลาที่กำหนด กำหนด ${fmtIso(m1.dueAt)}` }
    : null;

  const canDecide = !!activeStepView?.canDecide && !!active;
  const canLink = canIssueLink && !!active && active.allowMagicLink;
  const waitFor = activeStepView ? (activeStepView.approverName ?? active!.label) : "";

  const stageMsg: ReactNode = isPending && active
    ? canDecide ? <p><b>ขั้นถัดไป</b> ใบนี้รอคุณตัดสินใจ</p>
      : <p><b>ขั้นถัดไป</b> รอ {waitFor} {active.mode === "sign_only" ? "ลงนาม" : "ตัดสินใจ"}</p>
    : isAccessWithIt(req.status) ? <p><b>อนุมัติครบทุกขั้นแล้ว</b> งานต่อไปคือเช็คลิสต์ของ IT ด้านล่าง</p>
    : req.status === "completed" ? (
      <p>
        <b>ปิดใบแล้ว</b> แจ้งผลเมื่อ {fmt(req.noticeIssuedAt)}{req.noticeIssuedByEmail ? ` โดย ${req.noticeIssuedByEmail}` : ""} ·{" "}
        {req.acknowledgedAt ? `พนักงานรับทราบแล้ว ${fmt(req.acknowledgedAt)}` : "พนักงานยังไม่กดรับทราบ"}
      </p>
    )
    : req.status === "rejected" ? (
      <p>
        <b>ไม่อนุมัติ</b> {rejected?.decidedByName ? `โดย ${rejected.decidedByName} ` : ""}เมื่อ {fmt(rejected?.decidedAt ?? null)}
        {rejected?.note ? <> · เหตุผล: <span className="nxp-why">{rejected.note}</span></> : null} · ถ้าจะยื่นใหม่ต้องสร้างเป็นใบใหม่
      </p>
    )
    : req.status === "cancelled" ? <p><b>ยกเลิกแล้ว</b> ใบนี้ไม่เดินสายอนุมัติต่อ</p>
    : <p><b>ร่าง</b> ใบนี้ยังไม่ได้ส่งเข้าสายอนุมัติ</p>;

  const showIt = hasItCard({ status: req.status, tasks: req.tasks, canProvision });
  const showAcc = hasAccountsCard({ accounts: req.accounts, links: canIssueLink ? approvalLinks : [] });
  const decided = steps.filter((s) => s.decidedAt);

  return (
    <div className="nxr nxp">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href="/access-requests" className="nxr-link"><ArrowLeft aria-hidden="true" />กลับรายการคำขอ</Link>
          <span className="no" translate="no">{req.requestNo}</span>
          <div className="nxp-heads">
            <Link href={`/access-requests/print/${req.id}`} className="nxr-link" aria-label="พิมพ์ฟอร์มของใบนี้"><Printer aria-hidden="true" /><span>พิมพ์ฟอร์ม</span></Link>
            {/* รวมทุกใบขอ/แก้ไข/ยกเลิกสิทธิ์ของคนนี้เป็น PDF เดียว — ใช้ตอน audit (ดู access-form-merge.ts) */}
            <a href={printAllHref} target="_blank" rel="noopener noreferrer" className="nxr-link" aria-label="พิมพ์ทุกใบของคนนี้"><FileText aria-hidden="true" /><span>พิมพ์ทุกใบของคนนี้</span></a>
          </div>
        </div>

        {hasLiveUpdate && (
          <div className="nx-banner nxp-banner" style={{ "--bc": "var(--nx-info)" } as CSSProperties} role="status" aria-live="polite">
            <span>มีความเคลื่อนไหวใหม่ในใบนี้ เช่น มีคนอนุมัติผ่านลิงก์ใน LINE ข้อมูลบนหน้านี้อาจไม่ล่าสุด</span>
            <button type="button" className="nxr-btn nxp-btn44" onClick={() => router.refresh()}>โหลดข้อมูลใหม่</button>
          </div>
        )}

        <div className="nxr-title">
          <small>{accessRequestKindLabel(req.kind)} · {accessDocMetaForKind(req.kind).formCode}</small>
          <h1>{fullName || "-"}</h1>
          <div>
            {req.movedToRequestId
              ? <span className="nxr-tag sig" style={{ "--c": "var(--nx-info)" } as CSSProperties}>ย้ายไปคำร้อง IT</span>
              : <AccessStatusBadge status={req.status} />}
            <span className="nxr-tag strong">{isPending && active ? `ขั้นที่ ${active.stepNo} จาก ${n}` : `อนุมัติ ${doneCount} จาก ${n} ขั้น`}</span>
            {m1Tag && <span className="nxr-tag sig" style={{ "--c": m1Tag.c } as CSSProperties} title={m1Tag.full}>{m1Tag.t}</span>}
            {headMissing && <span className="nxr-tag sig" style={{ "--c": "var(--nx-warn)" } as CSSProperties}>ยังไม่ได้ตั้งหัวหน้าแผนก</span>}
          </div>
        </div>

        {req.movedToRequest && (
          <div className="nx-banner nxp-banner" style={{ "--bc": "var(--nx-info)" } as CSSProperties} role="status">
            <span>
              ย้ายไปเป็นคำร้อง <b className="mono" translate="no">{req.movedToRequest.requestNo}</b> แล้ว
              {req.movedAt && <> · {req.movedByEmail ?? "-"} · {fmt(req.movedAt)}</>}
            </span>
            <Link className="nxr-btn nxp-btn44" href={`/repairs/requests/${req.movedToRequest.id}`}>เปิดคำร้อง</Link>
          </div>
        )}

        <dl className="nxr-info">
          <div><dt>ตำแหน่ง</dt><dd>{req.jobTitle || "-"}</dd></div>
          <div><dt>แผนก</dt><dd>{deptName ?? "-"}</dd></div>
          <div><dt>ยื่นเมื่อ</dt><dd>{fmt(req.submittedAt)}</dd></div>
          <div><dt>ช่องทาง</dt><dd>{req.source === "public" ? "ผู้ขอยื่นเองทางฟอร์ม" : "IT คีย์แทน"}</dd></div>
          <div>
            <dt>เลขบัตรประชาชน</dt>
            <dd className="act">
              <span className="mono" translate="no">{nationalId ?? (req.nationalIdLast4 ? `xxxxxxxxx${req.nationalIdLast4}` : "-")}</span>
              {canRevealSecret && req.nationalIdLast4 && !nationalId && (
                <button type="button" disabled={pending} aria-label="เปิดดูเลขบัตรประชาชนเต็ม"
                  onClick={() => exec("reveal", () => revealAccessNationalId(req.id), (r) => setNationalId(r.value ?? "-"))}>
                  {busy === "reveal" ? "กำลังเปิด…" : "เปิดดู"}
                </button>
              )}
            </dd>
          </div>
          {/* ผูกคำขอกับพนักงานจริงในทะเบียน — พนักงานใหม่มักยังไม่มีแถวในทะเบียนตอนยื่นคำขอ ต้องมาผูกทีหลัง
              ไม่ผูกแล้วรายงาน "คนออกแล้วสิทธิ์ยังไม่ปิด" ใช้ไม่ได้ (ดูคอมเมนต์ linkAccessRequestEmployee) */}
          <div>
            <dt>พนักงานในทะเบียน</dt>
            <dd className="act">
              <span>{req.employee?.fullName ?? <span className="nxp-none">ยังไม่ได้ผูก</span>}</span>
              {canIssueLink && <button type="button" onClick={() => setOpen("employee")}>{req.employee ? "เปลี่ยน" : "ผูกพนักงาน"}</button>}
              {canIssueLink && !req.employee && req.kind === "grant" && !["rejected", "cancelled"].includes(req.status) && <button type="button" onClick={() => setOnboardOpen(true)}>ตั้งเป็นพนักงานใหม่</button>}
            </dd>
          </div>
          {req.trackToken && (
            <div>
              <dt>รหัสติดตามของผู้ขอ</dt>
              <dd className="code">
                <span translate="no">{formatTrackToken(req.trackToken)}</span>
                <button type="button" onClick={() => copy(`${window.location.origin}/track-access/${req.trackToken}`, "track")}>{copied === "track" ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
              </dd>
            </div>
          )}
        </dl>

        <div className="nxr-dt">
          <section className="nx-card stage">
            <h2>สายอนุมัติ</h2>
            <div className={cn("nxr-rail nxp-rail", railDone && "done")} style={{ "--c": tone, "--n": n, "--f": `${n > 1 ? (railIdx / (n - 1)) * 100 : 100}%` } as CSSProperties}>
              <div className="track" aria-hidden="true"><span className="fill" /></div>
              <ol>
                {steps.map((s, i) => {
                  const now = s.id === active?.id;
                  const cls = s.decision === "approved" ? (allApproved && i === n - 1 ? "ok now" : "ok") : s.decision === "rejected" ? "now rej" : now ? "now" : undefined;
                  // ขั้นที่ตัดสินใจแล้วโชว์ชื่อคนที่กดจริง · ขั้นที่ยังไม่ถึงโชว์ชื่อคนที่ "ควรจะ" กด (resolve มาจากฝั่ง server)
                  const who = s.decision !== "pending" ? (s.decidedByName ?? "ไม่ได้บันทึกชื่อ") : (stepViews[i]?.approverName ?? null);
                  const when = s.decision === "approved" ? fmt(s.decidedAt)
                    : s.decision === "rejected" ? `ไม่อนุมัติ ${fmt(s.decidedAt)}`
                    : now ? (s.mode === "sign_only" ? "รอลงนาม" : "รอตัดสินใจ")
                    : rejected || req.status === "cancelled" ? "ไม่ได้ถึงขั้นนี้" : "ยังไม่ถึง";
                  return (
                    <li key={s.id} className={cls} aria-current={now || s.decision === "rejected" ? "step" : undefined}>
                      <i aria-hidden="true" />
                      <div className="lab"><b>{s.label}</b>{who && <em>{who}</em>}<span>{when}</span></div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {headMissing && (
              <div className="nxp-warn">
                <span><b>ยังไม่ได้ตั้งหัวหน้าแผนก &quot;{deptName}&quot;</b> ตั้งได้ที่หน้าแผนก หรือออกลิงก์อนุมัติส่งให้หัวหน้าโดยตรง</span>
              </div>
            )}

            <div className="nxr-acts">
              {stageMsg}
              {canDecide && active && (
                <>
                  <button type="button" className="nxr-do pri" disabled={pending}
                    onClick={() => exec("approve", () => decideAccessStep({ requestId: req.id, stepNo: active.stepNo, approve: true }), active.mode === "sign_only" ? "ลงนามแล้ว" : "อนุมัติแล้ว")}>
                    <span className="ic"><Check aria-hidden="true" /></span>
                    <span><b>{busy === "approve" ? "กำลังบันทึก…" : active.mode === "sign_only" ? `ลงนามรับทราบขั้นที่ ${active.stepNo}` : `อนุมัติขั้นที่ ${active.stepNo}`}</b><span className="d">ในนามของ {active.label} ชื่อและเวลาของคุณจะถูกบันทึกลงใบ</span></span>
                    <span className="go" aria-hidden="true" />
                  </button>
                  {active.mode === "approve_reject" && (
                    <button type="button" className="nxr-do" disabled={pending} onClick={() => setOpen("reject")}>
                      <span className="ic"><X aria-hidden="true" /></span>
                      <span><b>ไม่อนุมัติ</b><span className="d">ต้องระบุเหตุผล · ใบนี้จะจบทันที ถ้าจะยื่นใหม่ต้องสร้างเป็นใบใหม่</span></span>
                      <span className="go" aria-hidden="true" />
                    </button>
                  )}
                </>
              )}
              {canLink && active && !issuedUrl && (
                <button type="button" className={cn("nxr-do", !canDecide && "pri")} disabled={pending}
                  onClick={() => exec("issue", () => issueApprovalLink({ requestId: req.id, stepNo: active.stepNo }), (r) => { if (r.url) setIssuedUrl(r.url); router.refresh(); })}>
                  <span className="ic"><Link2 aria-hidden="true" /></span>
                  <span><b>{busy === "issue" ? "กำลังออกลิงก์…" : "ออกลิงก์อนุมัติสำหรับขั้นนี้"}</b><span className="d">ได้ลิงก์ไปส่งให้ผู้อนุมัติทาง LINE ใช้ได้ครั้งเดียว หมดอายุใน 7 วัน</span></span>
                  <span className="go" aria-hidden="true" />
                </button>
              )}
              {issuedUrl && (
                <div className="nxp-url">
                  <code translate="no">{issuedUrl}</code>
                  <button type="button" className="nxr-btn pri nxp-btn44" onClick={() => copy(issuedUrl, "url")}>{copied === "url" ? "คัดลอกแล้ว" : "คัดลอก"}</button>
                  <small>ลิงก์นี้แสดงครั้งเดียว ส่งให้ {waitFor} ทาง LINE ใช้ได้ครั้งเดียว หมดอายุใน 7 วัน</small>
                  <span role="status" aria-live="polite" className="nx-sr">{copied === "url" ? "คัดลอกลิงก์แล้ว" : ""}</span>
                </div>
              )}
            </div>
          </section>

          <div className="nxr-side nxp-side1">
            <section className="nx-card">
              <div className="nxp-h2row">
                <h2>ระบบที่{req.kind === "revoke" ? "ขอยกเลิก" : "ขอ"} {req.systems.length} ระบบ</h2>
                {canEditSystems && <button type="button" className="nxr-btn nxp-btn44" onClick={() => setOpen("systems")}>แก้ไข</button>}
              </div>
              {req.systems.length > 0 ? (
                <ul className="nxp-sys">
                  {req.systems.map((s) => (
                    <li key={s.id}>
                      <span>{s.option.isOther && req.otherSystemText ? `${s.labelSnapshot}: ${req.otherSystemText}` : s.labelSnapshot}</span>
                      {s.variantLabel && <em>{s.variantLabel}</em>}
                    </li>
                  ))}
                </ul>
              ) : <p className="nxp-none">ไม่ได้ระบุระบบ</p>}
              {req.kind === "modify" && <p className="nx-note">ใบแก้ไขสิทธิ์ระบุรายการสุดท้ายที่ควรมีทั้งหมด ไม่ใช่เฉพาะส่วนที่เปลี่ยน</p>}
              <h2>{req.kind === "modify" ? "วัตถุประสงค์" : "เหตุผล"}</h2>
              <p className="nxp-reason">{req.reason || <span className="nxp-none">ผู้ขอไม่ได้ระบุ</span>}</p>
              {requesterSignatureUrl && (
                <>
                  <h2>ลายเซ็นผู้ขอ (ตอนส่งฟอร์ม)</h2>
                  {/* signed URL อายุสั้นจาก Storage — ImageLightbox ใช้ <img> ตรง ไม่ผ่าน next/image */}
                  <ImageLightbox src={requesterSignatureUrl} alt="ลายเซ็นผู้ขอ" caption={fullName ? `ลายเซ็นของ ${fullName}` : undefined} className="nxp-sig" />
                </>
              )}
            </section>
          </div>
        </div>

        {(showIt || showAcc) && (
          <div className={cn("nxr-dt", !(showIt && showAcc) && "nxp-dt1")}>
            {showIt && <ItTasksCard requestId={req.id} status={req.status} tasks={req.tasks} accounts={req.accounts} systems={req.systems} canProvision={canProvision} />}
            {showAcc && (
              <AccountsCard
                requestId={req.id} status={req.status} accounts={req.accounts} steps={steps} canProvision={canProvision}
                links={canIssueLink ? approvalLinks : []} nowMs={nowMs}
                revokingId={busy?.startsWith("revoke:") ? Number(busy.slice(7)) : null} locked={pending}
                onRevokeLink={(id) => exec(`revoke:${id}`, () => revokeApprovalLink(id), "เพิกถอนลิงก์แล้ว")}
              />
            )}
          </div>
        )}

        {/* หลักฐาน e-approval (ISO) — decidedVia/decidedIp ถูกเขียนทุกครั้งที่มีการอนุมัติ พับไว้เพราะเป็นข้อมูล
            สำหรับผู้ตรวจ ISO · templateVersion = เวอร์ชันสายอนุมัติที่ snapshot ไว้ตอนสร้างคำขอ */}
        {(decided.length > 0 || req.templateVersion != null) && (
          <details className="nx-card nxr-other">
            <summary><b>หลักฐานการอนุมัติ</b><span>สำหรับผู้ตรวจ ISO · ผู้อนุมัติ ตำแหน่ง ช่องทาง เวลา และที่อยู่ IP ของแต่ละขั้น</span></summary>
            <div className="in">
              <ul className="nxp-iso">
                {decided.map((s) => (
                  <li key={s.id}>
                    {/* ตำแหน่ง: snapshot ตอนกด ถ้าไม่มีใช้ตำแหน่งที่พิมพ์ในฟอร์ม — ลำดับเดียวกับ access-request-form-specs.ts */}
                    <b>ขั้นที่ {s.stepNo} · {s.decidedByName ?? "ไม่ได้บันทึกชื่อ"}{(s.decidedByTitle ?? s.printedTitle) && <> · {s.decidedByTitle ?? s.printedTitle}</>}</b>
                    <em>{fmt(s.decidedAt)}</em>
                    <span>
                      {s.decidedVia === "link" ? "ผ่านลิงก์เฉพาะกิจ" : s.decidedVia === "app" ? "ผ่านการเข้าสู่ระบบ" : "ไม่ระบุช่องทาง"}
                      {s.decidedIp && <> · IP <span translate="no">{s.decidedIp}</span></>}
                      {s.decision === "rejected" && s.note && <> · เหตุผล: {s.note}</>}
                    </span>
                  </li>
                ))}
                {req.templateVersion != null && <li><span>สายอนุมัติที่ใช้: เวอร์ชัน {req.templateVersion}</span></li>}
              </ul>
            </div>
          </details>
        )}

        {(canIssueLink || canRevoke || isPending) && (
          // ใบที่ยังย้ายไปเป็นคำร้อง IT ได้ — กางการ์ดไว้ให้เห็นปุ่มย้ายทันที (mockup access-move-to-it-nx-minimal)
          <details className="nx-card nxr-other" open={canMove || undefined}>
            <summary>
              <b>การจัดการอื่น</b>
              <span>{[canMove && "ย้ายไปเป็นคำร้อง IT", canIssueLink && "แก้ชื่อผู้ขอ", canRevoke && "ยื่นขอยกเลิกสิทธิ์", isPending && "ยกเลิกคำขอ", canIssueLink && "ลบคำขอ"].filter(Boolean).join(" · ")}</span>
            </summary>
            <div className="in">
              {canMove && (
                <div className="nxr-set nxp-move">
                  <div><b>ย้ายไปเป็นคำร้อง IT</b><span>ใช้เมื่อเรื่องนี้ไม่ใช่การขอสิทธิ์ เช่น ลืมรหัสผ่าน ติดตั้งโปรแกรม เครื่องเสีย — ปิดใบนี้แล้วสร้างคำร้อง IT ให้แทน</span></div>
                  <div className="ctl"><button type="button" className="nxr-btn" disabled={pending} onClick={() => setOpen("move")}>ย้ายไปเป็นคำร้อง IT</button></div>
                </div>
              )}
              {canIssueLink && (
                <div className="nxr-set">
                  <div><b>แก้ชื่อผู้ขอ</b><span>ใช้เมื่อสะกดชื่อหรือคำนำหน้าผิด ชื่อนี้จะพิมพ์ลงฟอร์ม</span></div>
                  <div className="ctl"><button type="button" className="nxr-btn" disabled={pending} onClick={() => setOpen("name")}>แก้ชื่อ</button></div>
                </div>
              )}
              {canRevoke && (
                <div className="nxr-set">
                  <div><b>ยื่นขอยกเลิกสิทธิ์</b><span>สร้างใบ FM-IT-10 จากใบนี้ ระบบที่เคยเปิดให้จะถูกติ๊กไว้ให้ครบ</span></div>
                  <div className="ctl">
                    <button type="button" className="nxr-btn" disabled={pending}
                      onClick={() => exec("revoke", () => createRevokeFromGrant(req.id), (r) => { if (r.id) { toast.success(`สร้างใบยกเลิกสิทธิ์ ${r.requestNo} แล้ว`); router.push(`/access-requests/${r.id}`); } })}>
                      {busy === "revoke" ? "กำลังสร้าง…" : "สร้างใบยกเลิกสิทธิ์"}
                    </button>
                  </div>
                </div>
              )}
              {isPending && (
                <div className="nxr-set">
                  <div><b>ยกเลิกคำขอ</b><span>ใช้เมื่อผู้ขอไม่ต้องการสิทธิ์นี้แล้ว ยกเลิกแล้วเดินสายอนุมัติต่อไม่ได้</span></div>
                  <div className="ctl"><button type="button" className="nxr-btn" disabled={pending} onClick={handleCancel}>{busy === "cancel" ? "กำลังยกเลิก…" : "ยกเลิกคำขอนี้"}</button></div>
                </div>
              )}
              {canIssueLink && (
                <div className="nxr-set">
                  <div><b>ลบคำขอ</b><span>สำหรับใบที่คีย์ผิดหรือใบทดสอบ ย้ายไปถังขยะ กู้คืนได้ที่ ตั้งค่า → ถังขยะ</span></div>
                  <div className="ctl"><button type="button" className="nxr-btn nxr-danger" disabled={pending} onClick={handleDelete}>{busy === "delete" ? "กำลังลบ…" : "ลบคำขอนี้"}</button></div>
                </div>
              )}
            </div>
          </details>
        )}
      </div>

      <Dialog open={open === "move"} onOpenChange={(v) => { if (!v && !pending) setOpen(null); }}>
        <DialogContent className={NX_DIALOG}>
          {open === "move" && (
            <MoveForm req={req} deptName={deptName} pending={pending} onCancel={() => setOpen(null)}
              onSubmit={(v) => exec("move", () => moveAccessRequestToItRequest({ id: req.id, ...v }), (r) => {
                toast.success(`ย้ายไปเป็นคำร้อง ${r.requestNo} แล้ว`);
                setOpen(null);
                router.refresh();
              })} />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open === "name"} onOpenChange={(v) => { if (!v) setOpen(null); }}>
        <DialogContent className={NX_DIALOG}>
          {open === "name" && (
            <NameForm req={req} pending={pending} onCancel={() => setOpen(null)}
              onSubmit={(v) => exec("name", () => updateAccessRequestName({ requestId: req.id, ...v }), () => { toast.success("แก้ชื่อผู้ขอแล้ว"); setOpen(null); router.refresh(); })} />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open === "reject"} onOpenChange={(v) => { if (!v) setOpen(null); }}>
        <DialogContent className={NX_DIALOG}>
          {open === "reject" && active && (
            <RejectForm stepLabel={active.label} pending={pending} onCancel={() => setOpen(null)}
              onSubmit={(note) => exec("reject", () => decideAccessStep({ requestId: req.id, stepNo: active.stepNo, approve: false, note }), () => { toast.success("บันทึกไม่อนุมัติแล้ว"); setOpen(null); router.refresh(); })} />
          )}
        </DialogContent>
      </Dialog>
      {onboardOpen && <OnboardingDialog grantId={req.id} onClose={() => setOnboardOpen(false)} onDone={() => { setOnboardOpen(false); router.refresh(); }} />}
      <Dialog open={open === "employee"} onOpenChange={(v) => { if (!v) setOpen(null); }}>
        <DialogContent className={cn(NX_DIALOG, "nxpw nxpe max-w-[600px]")}>
          {open === "employee" && (
            <EmployeeForm req={req} deptName={deptName ?? null} current={req.employee} pending={pending} onCancel={() => setOpen(null)}
              onSubmit={(employeeId) => exec("employee", () => linkAccessRequestEmployee(req.id, employeeId), () => { toast.success("ผูกคำขอกับพนักงานแล้ว"); setOpen(null); router.refresh(); })} />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={open === "systems"} onOpenChange={(v) => { if (!v) setOpen(null); }}>
        <DialogContent className={NX_DIALOG}>
          {open === "systems" && (
            <SystemsForm req={req} systemOptions={systemOptions} pending={pending} onCancel={() => setOpen(null)}
              onSubmit={(v) => exec("systems", () => updateAccessRequestSystems({ requestId: req.id, ...v }), () => { toast.success("แก้รายการระบบที่ขอแล้ว"); setOpen(null); router.refresh(); })} />
          )}
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}

function Foot({ pending, label, onCancel, onOk }: { pending: boolean; label: string; onCancel: () => void; onOk: () => void }) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" className="!h-11 px-5" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
      <Button type="button" className="!h-11 px-5" loading={pending} onClick={onOk}>{label}</Button>
    </DialogFooter>
  );
}

function RejectForm({ stepLabel, pending, onSubmit, onCancel }: { stepLabel: string; pending: boolean; onSubmit: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  return (
    <>
      <DialogHeader>
        <DialogTitle>ไม่อนุมัติคำขอนี้?</DialogTitle>
        <DialogDescription>ในนามของ {stepLabel} ใบนี้จะจบทันที ถ้าจะยื่นใหม่ต้องสร้างเป็นใบใหม่ เหตุผลจะถูกบันทึกลงใบและประวัติ</DialogDescription>
      </DialogHeader>
      <Field label="เหตุผลที่ไม่อนุมัติ" required error={error} hint="บอกให้ชัดว่าต้องแก้อะไรก่อนยื่นใหม่">
        <Textarea value={note} onChange={(e) => { setNote(e.target.value); setError(undefined); }} rows={3} autoFocus maxLength={500} />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" className="!h-11 px-5" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
        <Button type="button" variant="destructive" className="!h-11 px-5" loading={pending}
          onClick={() => { if (!note.trim()) { setError("กรอกเหตุผลที่ไม่อนุมัติ"); return; } onSubmit(note.trim()); }}>บันทึกไม่อนุมัติ</Button>
      </DialogFooter>
    </>
  );
}

/**
 * หน้าต่างยืนยันการย้ายใบที่ยื่นผิดช่องไปเป็นคำร้อง IT — เติมรายละเอียดจากเหตุผลในใบเดิม (แก้ได้)
 * ต้องเลือกผลกระทบ เพราะคำร้องทุกใบใช้คิดความสำคัญและเส้นตาย SLA (ADR 0018)
 */
function MoveForm({ req, deptName, pending, onSubmit, onCancel }: {
  req: Req; deptName: string | null; pending: boolean; onCancel: () => void;
  onSubmit: (v: { description: string; impact: "low" | "medium" | "high"; location: string | null }) => void;
}) {
  const fromSystems = req.systems.map((s) => (s.option.isOther && req.otherSystemText ? req.otherSystemText : s.labelSnapshot)).join(", ");
  const [description, setDescription] = useState(req.reason?.trim() || (fromSystems ? `ยื่นมาทางฟอร์มขอสิทธิ์ ระบบ: ${fromSystems}` : ""));
  const [impact, setImpact] = useState<"low" | "medium" | "high" | null>(null);
  const [location, setLocation] = useState("");
  const [err, setErr] = useState<{ description?: string; impact?: string }>({});
  const IMPACTS = [["low", "ต่ำ"], ["medium", "กลาง"], ["high", "สูง"]] as const;
  return (
    <>
      <DialogHeader>
        <DialogTitle>ย้ายไปเป็นคำร้อง IT</DialogTitle>
        <DialogDescription>{[req.requestNo, `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim(), deptName].filter(Boolean).join(" · ")}</DialogDescription>
      </DialogHeader>
      <Field label="รายละเอียดปัญหา" required error={err.description} hint="คัดมาจากเหตุผลในใบขอสิทธิ์ · ผู้แจ้งเห็นข้อความนี้ในหน้าติดตาม">
        <Textarea value={description} rows={3} onChange={(e) => { setDescription(e.target.value); setErr((x) => ({ ...x, description: undefined })); }} />
      </Field>
      <Field label="ผลกระทบ" required error={err.impact} group>
        <div className="nxp-move-seg" role="group" aria-label="ผลกระทบ">
          {IMPACTS.map(([v, t]) => (
            <button key={v} type="button" aria-pressed={impact === v} onClick={() => { setImpact(v); setErr((x) => ({ ...x, impact: undefined })); }}>{t}</button>
          ))}
        </div>
      </Field>
      <Field label="สถานที่" hint="ไม่บังคับ">
        <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="เช่น ห้องการเงิน ชั้น 2" />
      </Field>
      <ul className="nxp-move-list">
        <li>สร้างคำร้องในช่อง IT support — นาฬิกา SLA เริ่มนับตอนกดยืนยัน</li>
        <li>ปิดใบขอสิทธิ์นี้เป็น &quot;ย้ายไปคำร้อง IT&quot; — ลิงก์อนุมัติที่ส่งใน LINE ใช้ไม่ได้อีก</li>
        <li>ผู้ขอใช้รหัสติดตามเดิมได้ หน้าติดตามจะพาไปคำร้องใบใหม่</li>
      </ul>
      <Foot pending={pending} label="ย้ายไปเป็นคำร้อง IT" onCancel={onCancel} onOk={() => {
        const e = { description: description.trim() ? undefined : "กรอกรายละเอียดปัญหา", impact: impact ? undefined : "เลือกผลกระทบ" };
        if (e.description || e.impact || !impact) { setErr(e); return; }
        onSubmit({ description, impact, location: location.trim() || null });
      }} />
    </>
  );
}

function NameForm({ req, pending, onSubmit, onCancel }: {
  req: Req; pending: boolean; onCancel: () => void;
  onSubmit: (v: { titlePrefix: string; firstName: string; lastName: string }) => void;
}) {
  const [prefix, setPrefix] = useState(req.titlePrefix ?? "นาย");
  const [first, setFirst] = useState(req.firstName);
  const [last, setLast] = useState(req.lastName);
  const [err, setErr] = useState<{ first?: string; last?: string }>({});
  return (
    <>
      <DialogHeader>
        <DialogTitle>แก้ชื่อผู้ขอ</DialogTitle>
        <DialogDescription>ชื่อนี้จะพิมพ์ลงฟอร์ม การแก้ไขถูกบันทึกในประวัติ</DialogDescription>
      </DialogHeader>
      <Field label="คำนำหน้า">
        <Select value={prefix} onChange={(e) => setPrefix(e.target.value)}>
          {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
      </Field>
      <Field label="ชื่อ" required error={err.first}>
        <Input value={first} onChange={(e) => { setFirst(e.target.value); setErr((x) => ({ ...x, first: undefined })); }} />
      </Field>
      <Field label="นามสกุล" required error={err.last}>
        <Input value={last} onChange={(e) => { setLast(e.target.value); setErr((x) => ({ ...x, last: undefined })); }} />
      </Field>
      <Foot pending={pending} label="บันทึก" onCancel={onCancel} onOk={() => {
        const e = { first: first.trim() ? undefined : "กรอกชื่อ", last: last.trim() ? undefined : "กรอกนามสกุล" };
        if (e.first || e.last) { setErr(e); return; }
        onSubmit({ titlePrefix: prefix, firstName: first, lastName: last });
      }} />
    </>
  );
}

type LinkHit = Awaited<ReturnType<typeof searchEmployees>>[number];

/**
 * หน้าต่างผูกคำขอกับพนักงานในทะเบียน — แบบ A "เทียบกับใบคำขอ" (docs/mockups/access-employee-link-nx-minimal.html)
 * โชว์ข้อมูลผู้ขอจากใบไว้เทียบ ค้นด้วยชื่อในใบให้ตั้งแต่เปิด รายการอยู่ในหน้าต่าง (ไม่ใช่เมนูลอย) และแต่ละแถวบอก
 * รหัสพนักงาน + แผนก เพราะทะเบียนจริงมีโปรไฟล์ชื่อซ้ำ (เช่นรายการที่ไม่มีรหัสและไม่มีแผนก) ที่เลือกผิดได้ง่าย
 */
function EmployeeForm({ req, deptName, current, pending, onSubmit, onCancel }: {
  req: Req; deptName: string | null; current: Pick<Employee, "id" | "fullName"> | null; pending: boolean; onCancel: () => void; onSubmit: (employeeId: number) => void;
}) {
  const reqName = `${req.firstName} ${req.lastName}`.trim();
  const [query, setQuery] = useState(reqName);
  const [hits, setHits] = useState<LinkHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<LinkHit | null>(null);
  const [error, setError] = useState<string>();
  const first = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFailed(false);
    const isFirst = first.current;
    first.current = false;
    const t = setTimeout(async () => {
      try {
        let r = await searchEmployees(query.trim());
        // เปิดครั้งแรกด้วยชื่อเต็มในใบแล้วไม่เจอ (นามสกุลสะกดต่าง) — ลองชื่อต้นอย่างเดียวให้
        if (isFirst && r.length === 0 && req.firstName.trim()) r = await searchEmployees(req.firstName.trim());
        if (active) setHits(r);
      } catch {
        if (active) { setHits([]); setFailed(true); }
      } finally {
        if (active) setLoading(false);
      }
    }, isFirst ? 0 : 200);
    return () => { active = false; clearTimeout(t); };
  }, [query, req.firstName]);

  const fullReqName = `${req.titlePrefix ?? ""} ${reqName}`.trim();
  const showError = !!error && !pick;
  const changing = current && pick && pick.id !== current.id;

  return (
    <>
      <div className="nxpe-hd">
        <DialogTitle>{current ? "เปลี่ยนพนักงานที่ผูก" : "ผูกกับพนักงานในทะเบียน"}</DialogTitle>
        <DialogDescription>ผูกแล้วระบบจะรู้ว่าคนนี้มีสิทธิ์อะไรบ้าง ใช้ปิดสิทธิ์ให้ครบตอนพนักงานลาออก</DialogDescription>
      </div>

      <div className="nxpe-src">
        <span className="lbl">ผู้ขอตามใบ {req.requestNo}</span>
        <span className="av" aria-hidden="true">{req.firstName.trim().charAt(0)}</span>
        <span className="n">{fullReqName}</span>
        <span className="m">
          {req.jobTitle && <span>{req.jobTitle}</span>}
          {deptName && <span>{deptName}</span>}
          <span>{req.employeeCode ? `รหัส ${req.employeeCode}` : "ไม่ได้กรอกรหัสพนักงาน"}</span>
        </span>
      </div>

      <section className="nxpw-sec">
        <div className="nxpw-sh">
          <h3 id="nxpe-pick-h">เลือกพนักงาน</h3>
          <span aria-live="polite">{loading ? "กำลังค้นหา…" : failed ? "" : <>พบ <b>{hits.length}</b> คน</>}</span>
        </div>
        <div className="nxpe-q">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <Input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="พิมพ์ชื่อ ชื่อเล่น หรือรหัสพนักงาน" aria-label="ค้นหาพนักงาน" autoComplete="off" />
          {query && <button type="button" className="clr" onClick={() => { setQuery(""); inputRef.current?.focus(); }}>ล้าง</button>}
        </div>
        {loading ? (
          <div className="nxpe-list nxpe-skel" aria-hidden="true"><i /><i /><i /></div>
        ) : failed ? (
          <div className="nxpe-list"><div className="nxpe-empty"><b>ค้นหาไม่สำเร็จ</b><span>ลองพิมพ์ใหม่อีกครั้ง หรือรีเฟรชหน้า</span></div></div>
        ) : hits.length === 0 ? (
          <div className="nxpe-list">
            <div className="nxpe-empty">
              <b>{query.trim() ? <>ไม่พบ &ldquo;{query.trim()}&rdquo; ในทะเบียนพนักงาน</> : "พิมพ์ชื่อเพื่อค้นหา"}</b>
              {query.trim() && <><span>ลองพิมพ์ชื่อเล่นหรือรหัสพนักงาน หรือเพิ่มพนักงานใหม่ก่อน</span><Link href="/settings?tab=emp">ไปที่ทะเบียนพนักงาน</Link></>}
            </div>
          </div>
        ) : (
          <div className={cn("nxpe-list", showError && "bad")} role="radiogroup" aria-labelledby="nxpe-pick-h">
            {hits.map((e) => {
              const thin = !e.employeeCode && !e.department;
              const tag = current?.id === e.id ? <span className="nxpe-tag now">ผูกอยู่ตอนนี้</span>
                : thin ? <span className="nxpe-tag warn">โปรไฟล์ไม่ครบ อาจซ้ำ</span>
                : e.fullName.trim() === reqName ? <span className="nxpe-tag">ชื่อตรงกับใบ</span> : null;
              return (
                <button key={e.id} type="button" role="radio" aria-checked={pick?.id === e.id} className="nxpe-row" onClick={() => { setPick(e); setError(undefined); }}>
                  <span className="rd" aria-hidden="true" />
                  <span className="t">
                    <b>{e.fullName}{e.nickname && <> <i>({e.nickname})</i></>}</b>
                    <small>
                      {e.employeeCode ? <code>{e.employeeCode}</code> : <span className="miss">ไม่มีรหัสพนักงาน</span>}
                      {e.department ? <span>{e.department}</span> : <span className="miss">ไม่มีแผนก</span>}
                    </small>
                  </span>
                  {tag}
                </button>
              );
            })}
          </div>
        )}
        {showError ? <small className="nxpw-err" role="alert">{error}</small> : <small className="nxpe-hint">ค้นจากชื่อในใบให้แล้ว ถ้าเจอชื่อซ้ำ ดูรหัสพนักงานและแผนกก่อนเลือก</small>}
      </section>

      <div className="nxpw-foot">
        <div className="nxpw-out">
          {pick ? <>
            <span>จะผูกกับ <b>{pick.fullName}</b>{pick.employeeCode && <> · <b>{pick.employeeCode}</b></>}</span>
            {changing && <span>แทน {current.fullName}</span>}
          </> : <span className={showError ? "no" : undefined}>ยังไม่ได้เลือกพนักงาน</span>}
        </div>
        <div className="nxpw-acts">
          <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
          <Button type="button" variant="primary" loading={pending} onClick={() => { if (!pick) { setError("เลือกพนักงานจากรายการ 1 คน"); return; } onSubmit(pick.id); }}>
            {current ? "เปลี่ยนคนที่ผูก" : "ผูกพนักงาน"}
          </Button>
        </div>
      </div>
    </>
  );
}

function SystemsForm({ req, systemOptions, pending, onSubmit, onCancel }: {
  req: Req; systemOptions: SystemOptionWithVariants[]; pending: boolean; onCancel: () => void;
  onSubmit: (v: { systemOptionIds: number[]; systemVariants: Record<number, string>; otherSystemText: string }) => void;
}) {
  const relevant = systemOptions.filter((s) => (req.kind === "grant" ? s.forGrant : req.kind === "modify" ? s.forModify : s.forRevoke));
  const other = relevant.find((s) => s.isOther);
  const [ids, setIds] = useState<Set<number>>(new Set(req.systems.map((s) => s.systemOptionId)));
  const [variants, setVariants] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {};
    for (const s of req.systems) {
      if (!s.variantLabel) continue;
      const code = systemOptions.find((o) => o.id === s.systemOptionId)?.variants.find((v) => v.label === s.variantLabel)?.code;
      if (code) out[s.systemOptionId] = code;
    }
    return out;
  });
  const [otherText, setOtherText] = useState(req.otherSystemText ?? "");
  const [error, setError] = useState<string>();

  function toggle(id: number) {
    setIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
    setError(undefined);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>แก้รายการระบบที่ขอ</DialogTitle>
        <DialogDescription>แก้ได้จนกว่าสายอนุมัติจะจบ การแก้ไขถูกบันทึกในประวัติ</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-1 gap-2">
        {relevant.map((s) => {
          const checked = ids.has(s.id);
          return (
            <div key={s.id} className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-1">
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" checked={checked} onChange={() => toggle(s.id)} className="h-5 w-5 shrink-0 rounded border-border accent-primary" />
                <span className="min-w-0 break-words">{s.nameTh}</span>
              </label>
              {checked && s.variants.length > 0 && (
                <Select aria-label={`ตัวเลือกย่อยของ ${s.nameTh}`} value={variants[s.id] ?? ""} onChange={(e) => setVariants((p) => ({ ...p, [s.id]: e.target.value }))} className="mb-2">
                  <option value="">เลือกตัวเลือกย่อย</option>
                  {s.variants.map((v) => <option key={v.id} value={v.code}>{v.label}</option>)}
                </Select>
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {other && ids.has(other.id) && (
        <Field label="ระบุระบบอื่น">
          <Input value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="เช่น ระบบบัญชี, กล้องวงจรปิด" />
        </Field>
      )}
      <Foot pending={pending} label="บันทึก" onCancel={onCancel} onOk={() => {
        if (ids.size === 0) { setError("เลือกอย่างน้อย 1 ระบบ"); return; }
        onSubmit({ systemOptionIds: [...ids], systemVariants: variants, otherSystemText: otherText });
      }} />
    </>
  );
}
