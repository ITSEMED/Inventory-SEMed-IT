"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Check, X, AlertTriangle, KeyRound, Link2, Copy, Check as CheckIcon, Printer, UserPlus, UserMinus, Pencil, Building2, IdCard, MessageSquareText, Eye, Loader2, Trash2, UserCog, ShieldOff, RefreshCw, ShieldCheck, MoreHorizontal, Ban } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { useConfirm } from "@/components/ui/use-confirm";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TITLE_PREFIXES } from "@/lib/public-form-options";
import { buildAccessSteps, accessRequestKindLabel } from "@/lib/access-request-flow";
import {
  decideAccessStep, cancelAccessRequest, createRevokeFromGrant, revealAccessNationalId,
  linkAccessRequestEmployee, softDeleteAccessRequest, getAccessRequestPulse, updateAccessRequestName,
  updateAccessRequestSystems,
} from "@/lib/actions/access-requests";
import type { AccessRequestKind } from "@prisma/client";
import { issueApprovalLink, revokeApprovalLink, type ApprovalTokenSummary } from "@/lib/actions/access-approval-links";
import { CopyTrackLinkButton } from "@/components/loans/copy-track-link-button";
import { ProvisioningPanel } from "./provisioning-panel";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessRequest, AccessRequestStep, AccessRequestSystem, AccessSystemOption, AccessSystemOptionVariant, AccessProvisionTask, AccessRequestAccount, Employee, Department } from "@prisma/client";

type Req = AccessRequest & {
  employee: Pick<Employee, "id" | "fullName"> | null;
  supervisor: Pick<Employee, "id" | "fullName"> | null;
  department: Pick<Department, "id" | "name"> | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  steps: AccessRequestStep[];
  tasks: AccessProvisionTask[];
  accounts: AccessRequestAccount[];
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

// nowMs รับจาก state ที่เซ็ตหลัง mount เท่านั้น (ห้ามเรียก Date.now() ตอน render — กัน hydration mismatch)
// nowMs == null (ก่อน mount) ถือว่ายังไม่หมดอายุไปก่อน เดี๋ยว re-render อีกทีหลัง mount ค่อยแม่นยำ
function linkStatus(l: ApprovalTokenSummary, nowMs: number | null): { label: string; cls: string; canRevoke: boolean } {
  if (l.revokedAt) return { label: "เพิกถอนแล้ว", cls: "bg-muted text-muted-foreground", canRevoke: false };
  if (l.usedAt) return { label: "ใช้แล้ว", cls: "bg-primary/15 text-primary", canRevoke: false };
  if (nowMs != null && new Date(l.expiresAt).getTime() < nowMs) return { label: "หมดอายุแล้ว", cls: "bg-muted text-muted-foreground", canRevoke: false };
  return { label: "ยังใช้ได้", cls: "bg-sky/15 text-sky", canRevoke: true };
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

/** ป้าย KPI M1 — คำนวณไว้แล้วฝั่ง server (page.tsx) ส่งลงมาเป็นข้อมูลสำเร็จรูป */
export type M1Badge = { approvedAt: string | null; completedAt: string | null; dueAt: string | null; ontime: boolean | null } | null;

export function AccessRequestDetailView({ req, stepViews, canIssueLink, canProvision, canRevealSecret, approvalLinks, systemOptions, m1, requesterSignatureUrl }: {
  req: Req; stepViews: StepView[]; canIssueLink: boolean; canProvision: boolean; canRevealSecret: boolean;
  approvalLinks: ApprovalTokenSummary[]; systemOptions: SystemOptionWithVariants[]; m1?: M1Badge;
  /** อัปโหลดจริงตอนส่งฟอร์มสาธารณะ แต่ไม่เคยมีหน้าไหนแสดงมาก่อน (ดู B2 ใน vectorized-marinating-thimble.md) */
  requesterSignatureUrl?: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<"revoke" | "cancel" | "delete" | null>(null);
  const [issuedUrl, setIssuedUrl] = useState<string | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nationalId, setNationalId] = useState<string | null>(null);
  const [revealingId, setRevealingId] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(false);
  const [empPick, setEmpPick] = useState<Emp | null>(req.employee ? { id: req.employee.id, fullName: req.employee.fullName, department: null } : null);
  const [linkingEmployee, setLinkingEmployee] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [namePrefix, setNamePrefix] = useState(req.titlePrefix ?? "นาย");
  const [nameFirst, setNameFirst] = useState(req.firstName);
  const [nameLast, setNameLast] = useState(req.lastName);
  const [savingName, setSavingName] = useState(false);
  const [editingSystems, setEditingSystems] = useState(false);
  const [systemIds, setSystemIds] = useState<Set<number>>(new Set(req.systems.map((s) => s.systemOptionId)));
  const [systemVariants, setSystemVariants] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {};
    for (const s of req.systems) {
      if (!s.variantLabel) continue;
      const opt = systemOptions.find((o) => o.id === s.systemOptionId);
      const code = opt?.variants.find((v) => v.label === s.variantLabel)?.code;
      if (code) out[s.systemOptionId] = code;
    }
    return out;
  });
  const [otherSystemText, setOtherSystemText] = useState(req.otherSystemText ?? "");
  const [savingSystems, setSavingSystems] = useState(false);
  const [revokingLinkId, setRevokingLinkId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);
  const { confirm, dialog } = useConfirm();

  useEffect(() => { setNowMs(Date.now()); }, []);

  // ตัวมันเองแก้ไม่ได้ว่ามีคนอนุมัติผ่านช่องทางอื่น (เช่นกดปุ่มใน LINE จากอีกเครื่อง) ระหว่างที่หน้านี้เปิดค้าง
  // ไว้ — poll เบา ๆ (แค่ status + fingerprint ของ step ผ่าน getAccessRequestPulse ไม่ใช่ query เต็มหน้า)
  // ทุก 10 วิ (เร็วกว่า AlertBell ที่ 60 วิ เพราะ query เบากว่ามาก แค่ PK lookup — ผู้ใช้ขอให้เร็วขึ้น
  // 2569-08-26) หยุด poll ตอนแท็บไม่ได้โฟกัส กันย้อนไปเป็นบั๊ก request loop เดิม
  // เจอความเปลี่ยนแปลง → ไม่ auto-refresh ให้เงียบ ๆ (อาจมีฟอร์มที่ผู้ใช้กำลังกรอกอยู่) แค่ขึ้นแบนเนอร์ให้กดเอง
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

  function revealNationalId() {
    setRevealingId(true);
    start(async () => {
      const r = await revealAccessNationalId(req.id);
      if (r.ok) setNationalId(r.value ?? "-"); else toast.error(r.error ?? "เปิดดูไม่สำเร็จ");
      setRevealingId(false);
    });
  }

  const stepStates = buildAccessSteps(req.steps);
  // ขั้นที่ตัดสินใจไปแล้วโชว์ชื่อคนจริงที่กด (decidedByName) — ขั้นที่ยังไม่ถึง/กำลังรออยู่โชว์ชื่อคนที่
  // "ควรจะ" กด (stepViews[i].approverName ที่ resolve มาจากฝั่ง server แล้ว) ให้เห็นล่วงหน้าว่าใครต้อง
  // กดต่อโดยไม่ต้องรอเขากดก่อน — ไม่มีชื่อ (เช่นขั้น "ใครก็ได้ที่มีสิทธิ์นี้") ก็ไม่ต้องโชว่บรรทัดนี้
  const trackerSteps: StepItem[] = stepStates.map((s, i) => {
    const row = req.steps[i];
    const approverName = stepViews[i]?.approverName;
    if (s.state === "rejected") {
      return { key: s.key, label: s.label, state: "todo", icon: <X className="h-4 w-4" />, hint: row?.decidedByName ? `${row.decidedByName} · ไม่อนุมัติ` : "ไม่อนุมัติ" };
    }
    const hint = row?.decidedAt
      ? (row.decidedByName ? `${row.decidedByName} · ${fmt(row.decidedAt)}` : fmt(row.decidedAt))
      : (approverName ?? undefined);
    return { key: s.key, label: s.label, state: s.state, hint };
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

  async function handleDelete() {
    const ok = await confirm({
      title: "ลบคำขอนี้?",
      description: "ย้ายคำขอนี้ไปถังขยะ — กู้คืนได้ภายหลังจากหน้าถังขยะ",
      confirmLabel: "ลบคำขอ",
      tone: "destructive",
    });
    if (!ok) return;
    setBusyAction("delete");
    start(async () => {
      const r = await softDeleteAccessRequest(req.id);
      if (r.ok) { toast.success("ลบคำขอแล้ว"); router.push("/access-requests"); }
      else { toast.error(r.error ?? "ผิดพลาด"); setBusyAction(null); }
    });
  }

  function handleLinkEmployee() {
    if (!empPick?.id) { toast.error("กรุณาเลือกพนักงาน"); return; }
    const employeeId = empPick.id;
    setLinkingEmployee(true);
    start(async () => {
      const r = await linkAccessRequestEmployee(req.id, employeeId);
      if (r.ok) { toast.success("ผูกคำขอกับพนักงานแล้ว"); setEditingEmployee(false); router.refresh(); }
      else toast.error(r.error ?? "ผูกไม่สำเร็จ");
      setLinkingEmployee(false);
    });
  }

  function handleSaveName() {
    if (!nameFirst.trim() || !nameLast.trim()) { toast.error("กรอกชื่อและนามสกุล"); return; }
    setSavingName(true);
    start(async () => {
      const r = await updateAccessRequestName({ requestId: req.id, titlePrefix: namePrefix, firstName: nameFirst, lastName: nameLast });
      if (r.ok) { toast.success("แก้ไขชื่อผู้ขอแล้ว"); setEditingName(false); router.refresh(); }
      else toast.error(r.error ?? "แก้ไขไม่สำเร็จ");
      setSavingName(false);
    });
  }

  function toggleEditSystem(id: number) {
    setSystemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function handleCancelEditSystems() {
    setSystemIds(new Set(req.systems.map((s) => s.systemOptionId)));
    setOtherSystemText(req.otherSystemText ?? "");
    setEditingSystems(false);
  }

  function handleSaveSystems() {
    if (systemIds.size === 0) { toast.error("กรุณาเลือกระบบอย่างน้อย 1 รายการ"); return; }
    setSavingSystems(true);
    start(async () => {
      const r = await updateAccessRequestSystems({
        requestId: req.id,
        systemOptionIds: [...systemIds],
        systemVariants,
        otherSystemText,
      });
      if (r.ok) { toast.success("แก้ไขรายการระบบที่ขอแล้ว"); setEditingSystems(false); router.refresh(); }
      else toast.error(r.error ?? "แก้ไขไม่สำเร็จ");
      setSavingSystems(false);
    });
  }

  function handleRevokeLink(tokenId: number) {
    setRevokingLinkId(tokenId);
    start(async () => {
      const r = await revokeApprovalLink(tokenId);
      if (r.ok) { toast.success("เพิกถอนลิงก์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      setRevokingLinkId(null);
    });
  }

  const accent = KIND_ACCENT[req.kind];
  const KindIcon = accent.icon;
  const fullName = `${req.titlePrefix ?? ""} ${req.firstName} ${req.lastName}`.trim();
  const metaLine = [req.jobTitle, req.department?.name ?? req.departmentName].filter(Boolean).join(" · ");

  // แก้รายการระบบได้เฉพาะก่อนสายอนุมัติจบ (ดูเหตุผลใน updateAccessRequestSystems) และต้องมีสิทธิ์ access:write
  const canEditSystems = canIssueLink && (req.status === "draft" || req.status === "pending");
  const printAllHref = req.employeeId != null
    ? `/api/access-request/print-all?employeeId=${req.employeeId}`
    : `/api/access-request/print-all?firstName=${encodeURIComponent(req.firstName)}&lastName=${encodeURIComponent(req.lastName)}`;
  const relevantSystems = systemOptions.filter((s) => (req.kind === "grant" ? s.forGrant : req.kind === "modify" ? s.forModify : s.forRevoke));
  const otherEditOption = relevantSystems.find((s) => s.isOther);

  return (
    <div className="space-y-4">
      {hasLiveUpdate && (
        <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-2.5 text-sm text-primary">
          <span>มีความเคลื่อนไหวใหม่ในคำขอนี้ (เช่น มีคนอนุมัติผ่านช่องทางอื่นอย่าง LINE) — ข้อมูลบนหน้านี้อาจไม่ทันสมัย</span>
          <Button size="sm" variant="outline" onClick={() => router.refresh()}><RefreshCw className="h-3.5 w-3.5" /> โหลดข้อมูลใหม่</Button>
        </div>
      )}
      {/* แถบสีบนสุดบอกประเภทเอกสารตั้งแต่แวบแรก — จับคู่กับสีประจำฟอร์ม PDF (access-request-form-specs.ts)
          ให้หน้าจอกับกระดาษที่พิมพ์ออกมาสื่อความหมายเดียวกัน (คนละเฉด แต่คนละ kind เท่ากันเสมอ) */}
      <Card className={`relative space-y-5 overflow-hidden p-5 before:absolute before:inset-x-0 before:top-0 before:h-1 before:content-[''] ${accent.bar}`}>
        {/* มือถือไม่ wrap แถวนี้ — ให้ปุ่ม ⋯ อยู่มุมขวาบนคู่กับป้ายประเภทคำขอ (wrap แล้วปุ่มตกไปอยู่บรรทัดใหม่ซ้ายสุด) */}
        <div className="flex items-start justify-between gap-3 sm:flex-wrap">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-initial">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-2xs font-semibold ${accent.badge}`}>
              <KindIcon className="h-3 w-3" />
              {accessRequestKindLabel(req.kind)}
            </span>
            <span className="font-mono text-xs text-muted-foreground">{req.requestNo}</span>
            {/* รหัส/ลิงก์ติดตามสาธารณะ — มีอยู่แล้วทุกใบ (ไม่ว่าจะยื่นเองหรือ IT คีย์แทน) แต่เดิมหน้านี้ไม่เคย
                โชว์เลย ทั้งที่โมดูลน้องพี่กัน (ยืม/จัดซื้อ/แจ้งซ่อม) โชว์ให้เจ้าหน้าที่เห็น+คัดลอกได้อยู่แล้ว
                ทุกโมดูล (ผู้ใช้แจ้ง 2569-08-26) — เผื่อผู้ขอทำรหัสหาย หรือ IT อยากส่งลิงก์ให้เอง */}
            {req.trackToken && <CopyTrackLinkButton token={req.trackToken} basePath="/track-access" />}
          </div>
          {/* flex-wrap — กลุ่มนี้มีปุ่มได้ถึง 5 ตัว ทุกตัว whitespace-nowrap หดไม่ได้ ถ้าไม่ให้ขึ้นบรรทัด
              ใหม่จะล้นออกนอกการ์ดแล้วโดน overflow-hidden ตัดหาย (แถวพี่น้องข้างบนมี flex-wrap อยู่แล้ว
              ตกหล่นเฉพาะแถวนี้ — ผู้ใช้แจ้ง 2569-08-30) */}
          {/* มือถือ: ปุ่มชุดนี้ (พิมพ์ 2 แบบ + ยกเลิก/ลบ) กองอยู่ก่อนชื่อผู้ขอ และปุ่ม "ลบคำขอ" สีแดงอยู่ตรงที่นิ้วกดบ่อย
              → รวมเข้าเมนู ⋯ (ไล่ดูหน้างานบริการบนมือถือ 2569-09-29) · จอ sm ขึ้นไปยังเป็นปุ่มเรียงเหมือนเดิม
              เมนูเรียกฟังก์ชันเดียวกับปุ่ม (handleCancel/handleDelete เปิด ConfirmDialog ต่อเองตามเดิม) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" aria-label="ตัวเลือกคำขอนี้" disabled={pending} className="shrink-0 sm:hidden">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem asChild className="min-h-11 text-sm">
                <Link href={`/access-requests/print/${req.id}`}><Printer className="h-4 w-4 text-muted-foreground" /> พิมพ์ฟอร์ม</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="min-h-11 text-sm">
                <a href={printAllHref} target="_blank" rel="noopener noreferrer"><Printer className="h-4 w-4 text-muted-foreground" /> ปริ้นทุกใบของคนนี้</a>
              </DropdownMenuItem>
              {req.kind === "grant" && ["approved", "provisioning", "completed"].includes(req.status) && (
                <DropdownMenuItem className="min-h-11 text-sm" onSelect={handleCreateRevoke}>
                  <UserMinus className="h-4 w-4 text-muted-foreground" /> ยื่นขอยกเลิกสิทธิ์
                </DropdownMenuItem>
              )}
              {req.status === "pending" && (
                <DropdownMenuItem className="min-h-11 text-sm" onSelect={handleCancel}>
                  <Ban className="h-4 w-4 text-muted-foreground" /> ยกเลิกคำขอ
                </DropdownMenuItem>
              )}
              {canIssueLink && (
                <DropdownMenuItem className="min-h-11 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive" onSelect={handleDelete}>
                  <Trash2 className="h-4 w-4" /> ลบคำขอ
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="hidden flex-wrap gap-2 sm:flex">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/access-requests/print/${req.id}`}><Printer className="h-3.5 w-3.5" /> พิมพ์ฟอร์ม</Link>
            </Button>
            {/* รวมทุกใบขอ/แก้ไข/ยกเลิกสิทธิ์ของคนนี้เป็น PDF เดียว — ใช้ตอน audit ที่ต้องปริ้นย้อนหลัง
                ทั้งหมดของคนคนเดียว (ดู access-form-merge.ts) */}
            <Button variant="outline" size="sm" asChild>
              <a href={printAllHref} target="_blank" rel="noopener noreferrer">
                <Printer className="h-3.5 w-3.5" /> ปริ้นทุกใบของคนนี้
              </a>
            </Button>
            {req.kind === "grant" && ["approved", "provisioning", "completed"].includes(req.status) && (
              <Button variant="outline" size="sm" onClick={handleCreateRevoke} loading={busyAction === "revoke"} disabled={pending && busyAction !== "revoke"}>ยื่นขอยกเลิกสิทธิ์</Button>
            )}
            {req.status === "pending" && (
              <Button variant="outline" size="sm" onClick={handleCancel} loading={busyAction === "cancel"} disabled={pending && busyAction !== "cancel"}>ยกเลิกคำขอ</Button>
            )}
            {canIssueLink && (
              <Button
                variant="outline" size="sm" onClick={handleDelete}
                loading={busyAction === "delete"} disabled={pending && busyAction !== "delete"}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" /> ลบคำขอ
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={fullName} size={56} className={accent.avatar} />
          <div className="min-w-0 flex-1">
            {editingName ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
                  <Field label="คำนำหน้า">
                    <Select id="editNamePrefix" aria-label="คำนำหน้า" value={namePrefix} onChange={(e) => setNamePrefix(e.target.value)}>
                      {TITLE_PREFIXES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </Select>
                  </Field>
                  <Field label="ชื่อ">
                    <Input id="editNameFirst" value={nameFirst} onChange={(e) => setNameFirst(e.target.value)} />
                  </Field>
                  <Field label="นามสกุล">
                    <Input id="editNameLast" value={nameLast} onChange={(e) => setNameLast(e.target.value)} />
                  </Field>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={handleSaveName} loading={savingName} disabled={pending && !savingName}>บันทึก</Button>
                  <Button
                    size="sm" variant="outline" disabled={savingName}
                    onClick={() => { setEditingName(false); setNamePrefix(req.titlePrefix ?? "นาย"); setNameFirst(req.firstName); setNameLast(req.lastName); }}
                  >
                    ยกเลิก
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-semibold text-foreground">{fullName || "-"}</p>
                  <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-medium ${STATUS_CLASS[req.status]}`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />{STATUS_TH[req.status]}
                  </span>
                  {canIssueLink && (
                    <button
                      type="button" onClick={() => setEditingName(true)}
                      aria-label="แก้ไขชื่อ-นามสกุลผู้ขอ"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {metaLine && <p className="mt-0.5 text-sm text-muted-foreground">{metaLine}</p>}
              </>
            )}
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

        {/* ป้าย KPI M1 — เฉพาะใบขอสิทธิ์ (grant) ที่อนุมัติครบทุกขั้นแล้ว */}
        {m1?.approvedAt && (
          <div className={`rounded-lg border px-3 py-2 text-2xs ${
            m1.ontime === true ? "border-primary/30 bg-primary/10 text-primary"
              : m1.ontime === false ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-warm/30 bg-warm/10 text-warm"
          }`}>
            {m1.ontime === true && `เปิดสิทธิ์ทันเวลา ✓ (นับใน KPI M1) — เสร็จ ${fmtIso(m1.completedAt)}`}
            {m1.ontime === false && (m1.completedAt
              ? `เปิดสิทธิ์เกินเกณฑ์ (นับใน KPI M1) — เสร็จ ${fmtIso(m1.completedAt)} กำหนด ${fmtIso(m1.dueAt)}`
              : `เกินเกณฑ์แล้วและยังไม่เปิดสิทธิ์ครบ (นับใน KPI M1) — กำหนด ${fmtIso(m1.dueAt)}`)}
            {m1.ontime === null && `อยู่ในกรอบเวลาที่กำหนด — กำหนด ${fmtIso(m1.dueAt)}`}
          </div>
        )}

        {/* ผูกคำขอกับพนักงานจริงในทะเบียน — พนักงานใหม่มักยังไม่มีแถวในทะเบียนตอนยื่นคำขอ ต้องมาผูกทีหลัง
            (ดูคอมเมนต์ linkAccessRequestEmployee) ไม่ผูกแล้วรายงาน "คนออกแล้วสิทธิ์ยังไม่ปิด" ใช้ไม่ได้ */}
        {canIssueLink && (
          <div className="flex items-center gap-2.5 rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground">
              <UserCog className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-2xs text-muted-foreground">ผูกกับพนักงานในทะเบียน</p>
              {editingEmployee ? (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <div className="w-56 max-w-full">
                    <EmployeeCombobox value={empPick} onChange={setEmpPick} placeholder="เลือกพนักงาน..." allowCustom={false} />
                  </div>
                  <Button size="sm" onClick={handleLinkEmployee} loading={linkingEmployee} disabled={!empPick?.id}>บันทึก</Button>
                  <Button size="sm" variant="outline" onClick={() => { setEditingEmployee(false); setEmpPick(req.employee ? { id: req.employee.id, fullName: req.employee.fullName, department: null } : null); }} disabled={linkingEmployee}>ยกเลิก</Button>
                </div>
              ) : (
                <p className="truncate text-sm font-medium text-foreground">{req.employee?.fullName ?? "ยังไม่ได้ผูก"}</p>
              )}
            </div>
            {!editingEmployee && (
              <Button variant="outline" size="sm" onClick={() => setEditingEmployee(true)}>
                {req.employee ? "เปลี่ยน" : "ผูกพนักงาน"}
              </Button>
            )}
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">ระบบที่ขอ</p>
            {canEditSystems && !editingSystems && (
              <button
                type="button" onClick={() => setEditingSystems(true)}
                className="flex items-center gap-1 text-2xs font-medium text-primary hover:underline"
              >
                <Pencil className="h-3 w-3" /> แก้ไข
              </button>
            )}
          </div>
          {editingSystems ? (
            <div className="space-y-3 rounded-xl border border-border bg-muted/10 p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {relevantSystems.map((s) => {
                  const checked = systemIds.has(s.id);
                  return (
                    <div
                      key={s.id}
                      className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                        checked ? "border-primary/40 bg-primary/[0.06] text-foreground" : "border-border bg-background/40 text-muted-foreground hover:bg-muted/30"
                      }`}
                    >
                      <label className="flex cursor-pointer items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEditSystem(s.id)}
                          className="h-4 w-4 shrink-0 rounded border-border accent-primary"
                        />
                        <span className="min-w-0 truncate">{s.nameTh}</span>
                      </label>
                      {checked && s.variants.length > 0 && (
                        <Select
                          aria-label={`ตัวเลือกย่อยของ ${s.nameTh}`}
                          value={systemVariants[s.id] ?? ""}
                          onChange={(e) => setSystemVariants((prev) => ({ ...prev, [s.id]: e.target.value }))}
                          className="ml-6"
                        >
                          <option value="">— เลือกตัวเลือกย่อย —</option>
                          {s.variants.map((v) => <option key={v.id} value={v.code}>{v.label}</option>)}
                        </Select>
                      )}
                    </div>
                  );
                })}
              </div>
              {otherEditOption && systemIds.has(otherEditOption.id) && (
                <Field label="ระบุระบบอื่น ๆ">
                  <Input value={otherSystemText} onChange={(e) => setOtherSystemText(e.target.value)} placeholder="เช่น ระบบบัญชี, กล้องวงจรปิด" />
                </Field>
              )}
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveSystems} loading={savingSystems} disabled={pending && !savingSystems}>บันทึก</Button>
                <Button size="sm" variant="outline" onClick={handleCancelEditSystems} disabled={savingSystems}>ยกเลิก</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {req.systems.length > 0 ? req.systems.map((s) => (
                <span key={s.id} className="rounded-lg border border-border bg-muted/30 px-2.5 py-1 text-xs text-foreground">
                  {s.labelSnapshot}{s.variantLabel ? ` · ${s.variantLabel}` : ""}
                </span>
              )) : <span className="text-xs text-muted-foreground">-</span>}
            </div>
          )}
        </div>

        {req.reason && (
          <div className="flex items-start gap-2 rounded-xl border border-border bg-muted/10 px-3.5 py-2.5 text-sm text-muted-foreground">
            <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{req.reason}</span>
          </div>
        )}

        {requesterSignatureUrl && (
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">ลายเซ็นผู้ขอ (ตอนส่งฟอร์ม)</p>
            <img src={requesterSignatureUrl} alt="ลายเซ็นผู้ขอ" className="signature-surface h-16 rounded-lg border border-border p-1" />
          </div>
        )}

        <p className="text-xs text-muted-foreground">ยื่นเมื่อ {fmt(req.submittedAt)}</p>

        <StepTracker steps={trackerSteps} />

        {/* หลักฐาน e-approval (ISO) — decidedVia/decidedIp/decidedUserAgent ถูกเขียนทุกครั้งที่มีการ
            อนุมัติมาตั้งแต่แรก (ดู access-request-flow.ts) แต่ไม่เคยมีหน้าไหนอ่านเลย ปิดไว้ใน <details>
            เพราะเป็นข้อมูลสำหรับผู้ตรวจ ISO เท่านั้น ไม่ใช่สิ่งที่ผู้อนุมัติทั่วไปต้องเห็นทุกครั้ง —
            เพิ่ม templateVersion (เวอร์ชันสายอนุมัติที่ snapshot ไว้ตอนสร้างคำขอ) เข้ามาด้วย เพราะเป็น
            หลักฐานประเภทเดียวกัน: กันสับสนถ้าองค์กรแก้ขั้นตอนอนุมัติทีหลัง คำขอเก่ายังอ้างอิงเวอร์ชันเดิม */}
        {(req.steps.some((s) => s.decidedAt) || req.templateVersion != null) && (
          <details className="rounded-xl border border-border p-3">
            <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> หลักฐานการอนุมัติ (สำหรับผู้ตรวจ ISO)
            </summary>
            {req.templateVersion != null && (
              <p className="mt-2 text-xs text-muted-foreground">สายอนุมัติที่ใช้: เวอร์ชัน {req.templateVersion}</p>
            )}
            <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
              {req.steps.filter((s) => s.decidedAt).map((s) => (
                <li key={s.id}>
                  ขั้นที่ {s.stepNo} — {s.decidedByName ?? "—"} · {fmt(s.decidedAt)} ·{" "}
                  {s.decidedVia === "link" ? "ผ่านลิงก์เฉพาะกิจ" : s.decidedVia === "app" ? "ผ่านการเข้าสู่ระบบ" : "ไม่ระบุช่องทาง"}
                  {s.decidedIp && <> · IP: <span className="font-mono">{s.decidedIp}</span></>}
                </li>
              ))}
            </ul>
          </details>
        )}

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

      {canIssueLink && approvalLinks.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><ShieldOff className="h-4 w-4" /> ลิงก์อนุมัติที่ส่งไปแล้ว</h2>
          <ul className="space-y-2">
            {approvalLinks.map((l) => {
              const st = linkStatus(l, nowMs);
              const step = req.steps.find((s) => s.id === l.stepId);
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-foreground">{step ? `ขั้นที่ ${step.stepNo} · ${step.label}` : `ขั้นที่ไม่ทราบ`}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-2xs font-medium ${st.cls}`}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />{st.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-2xs text-muted-foreground">
                      {l.issuedToName ? `ส่งให้ ${l.issuedToName} · ` : ""}ออกโดย {l.issuedByEmail ?? "-"} เมื่อ {fmtIso(l.createdAt)} · หมดอายุ {fmtIso(l.expiresAt)}
                    </p>
                  </div>
                  {st.canRevoke && (
                    <Button
                      variant="outline" size="sm" onClick={() => handleRevokeLink(l.id)}
                      loading={revokingLinkId === l.id} disabled={pending && revokingLinkId !== l.id}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      เพิกถอน
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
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
