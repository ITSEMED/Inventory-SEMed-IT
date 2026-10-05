"use client";

import { useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { toggleProvisionTask, issueOutcomeNotice } from "@/lib/actions/access-requests";
import { assignM365License, issueM365Password } from "@/lib/actions/m365";
import type { ApprovalTokenSummary } from "@/lib/actions/access-approval-links";
import { NX_DIALOG } from "@/components/design/design-actions";
import { cn, TH_TIME_ZONE } from "@/lib/utils";
import type { AccessProvisionTask, AccessRequestAccount, AccessRequestStatus, AccessRequestStep, AccessRequestSystem, AccessSystemOption } from "@prisma/client";

function fmt(d: Date | string | null): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

/** งานเช็คลิสต์ที่เขียนกลับทะเบียนพนักงานบางงาน มีค่าตั้งต้นมาจากสิ่งที่ผู้ขอเลือกไว้ตอนยื่นคำขออยู่แล้ว
 *  (เหมือน employee.email ที่มาจาก requestedUsername) — งานอื่นนอกเหนือจากนี้ยังคงให้ IT พิมพ์เองอิสระ */
const WRITEBACK_SYSTEM_CODE: Record<string, string> = { "employee.m365Plan": "m365" };

const writeBackLabel = (to: string | null) => (to === "employee.email" ? "อีเมลที่สร้าง" : to === "employee.m365Plan" ? "แพ็กเกจ M365" : "ค่าที่บันทึก");

type Systems = (AccessRequestSystem & { option: AccessSystemOption })[];

const canCloseRequest = (status: AccessRequestStatus, tasks: AccessProvisionTask[], canProvision: boolean) =>
  canProvision && (status === "provisioning" || status === "approved") && (tasks.length === 0 || tasks.every((t) => t.doneAt));

/** มีการ์ด "งานของ IT" ไหม: มีเช็คลิสต์ หรือถึงขั้นที่ปิดใบได้ */
export function hasItCard({ status, tasks, canProvision }: { status: AccessRequestStatus; tasks: AccessProvisionTask[]; canProvision: boolean }): boolean {
  return tasks.length > 0 || canCloseRequest(status, tasks, canProvision);
}

export function hasAccountsCard({ accounts, links }: { accounts: AccessRequestAccount[]; links: ApprovalTokenSummary[] }): boolean {
  return accounts.length > 0 || links.length > 0;
}

/** เช็คลิสต์เปิด/ปิดสิทธิ์ + ปุ่มแจ้งผลและปิดใบ (หน้า 2/2 ของฟอร์มกระดาษ) */
export function ItTasksCard({ requestId, status, tasks, accounts, systems, canProvision }: {
  requestId: number; status: AccessRequestStatus; tasks: AccessProvisionTask[]; accounts: AccessRequestAccount[]; systems: Systems; canProvision: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [ask, setAsk] = useState<AccessProvisionTask | null>(null);

  const left = tasks.filter((t) => !t.doneAt).length;
  const canClose = canCloseRequest(status, tasks, canProvision);
  const showClose = canProvision && (status === "provisioning" || status === "approved");
  const requestedUsername = accounts.find((a) => a.phase === "requested")?.username ?? null;

  // อีเมลที่จะสร้างใน M365 คือ username ที่ขอไว้ตอนยื่นคำขอ · แพ็กเกจ M365 คือตัวเลือกย่อยที่ผู้ขอเลือกไว้ตอนติ๊กระบบ
  // เติมให้ล่วงหน้าทั้งคู่ แก้ทับได้ถ้าของจริงต่างไป (เช่นชื่อซ้ำต้องเติมเลข)
  function defaultValue(task: AccessProvisionTask): string {
    if (task.writesBackTo === "employee.email") return requestedUsername ?? "";
    const code = task.writesBackTo ? WRITEBACK_SYSTEM_CODE[task.writesBackTo] : undefined;
    return code ? (systems.find((s) => s.option.code === code)?.variantLabel?.toLowerCase() ?? "") : "";
  }

  function toggle(task: AccessProvisionTask, done: boolean, writeBackValue?: string, after?: () => void) {
    setBusyId(task.id);
    start(async () => {
      const r = await toggleProvisionTask({ taskId: task.id, done, writeBackValue });
      if (r.ok) { after?.(); router.refresh(); } else toast.error(r.error ?? "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
      setBusyId(null);
    });
  }

  function close() {
    setClosing(true);
    start(async () => {
      const r = await issueOutcomeNotice({ requestId });
      if (r.ok) { toast.success("แจ้งผลและปิดใบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ปิดใบไม่สำเร็จ ลองใหม่อีกครั้ง");
      setClosing(false);
    });
  }

  return (
    <section className="nx-card">
      <h2>งานของ IT</h2>
      {tasks.length > 0 ? (
        <ul className="nxp-tasks">
          {tasks.map((t) => (
            <li key={t.id} className={t.doneAt ? "done" : undefined}>
              <label>
                <input
                  type="checkbox" checked={!!t.doneAt} disabled={!canProvision || pending}
                  onChange={(e) => { if (e.target.checked && t.writesBackTo) setAsk(t); else toggle(t, e.target.checked); }}
                />
                <b>{t.label}</b>
                <small>
                  {busyId === t.id ? "กำลังบันทึก…"
                    : t.doneAt ? `${fmt(t.doneAt)}${t.doneByEmail ? ` · ${t.doneByEmail}` : ""}`
                    : t.writesBackTo ? `ต้องกรอก${writeBackLabel(t.writesBackTo)}ตอนติ๊กเสร็จ` : "ยังไม่ได้ทำ"}
                </small>
              </label>
            </li>
          ))}
        </ul>
      ) : <p className="nx-note">ใบนี้ไม่มีเช็คลิสต์ ปิดใบได้เลยเมื่อดำเนินการครบ</p>}

      {showClose && (
        <div className="nxr-acts">
          <button type="button" className={cn("nxr-do", canClose && "pri")} disabled={!canClose || pending} onClick={close}>
            <span className="ic"><ShieldCheck aria-hidden="true" /></span>
            <span>
              <b>{closing ? "กำลังปิดใบ…" : "แจ้งผลและปิดใบ"}</b>
              <span className="d">{canClose ? "ยืนยันว่าดำเนินการครบตามเช็คลิสต์ ผู้ขอจะเห็นผลในหน้าติดตาม" : `ทำเช็คลิสต์ให้ครบก่อน เหลืออีก ${left} งาน`}</span>
            </span>
            <span className="go" aria-hidden="true" />
          </button>
        </div>
      )}

      <Dialog open={!!ask} onOpenChange={(v) => { if (!v) setAsk(null); }}>
        <DialogContent className={NX_DIALOG}>
          {ask && <WriteBackForm key={ask.id} task={ask} initial={defaultValue(ask)} pending={pending} onCancel={() => setAsk(null)} onSubmit={(v) => toggle(ask, true, v, () => setAsk(null))} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function WriteBackForm({ task, initial, pending, onSubmit, onCancel }: {
  task: AccessProvisionTask; initial: string; pending: boolean; onSubmit: (value: string) => void; onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string>();
  const submit = () => { if (!value.trim()) { setError(`กรอก${writeBackLabel(task.writesBackTo)}ก่อนติ๊กเสร็จ`); return; } onSubmit(value.trim()); };
  return (
    <>
      <DialogHeader>
        <DialogTitle>{task.label}</DialogTitle>
        <DialogDescription>ค่านี้จะถูกบันทึกลงทะเบียนพนักงานของผู้ขอ</DialogDescription>
      </DialogHeader>
      <Field label={writeBackLabel(task.writesBackTo)} required error={error}>
        <Input
          value={value} onChange={(e) => { setValue(e.target.value); setError(undefined); }} autoFocus spellCheck={false} autoComplete="off"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }}
        />
      </Field>
      <DialogFooter>
        <Button type="button" variant="outline" className="!h-11 px-5" onClick={onCancel} disabled={pending}>ยกเลิก</Button>
        <Button type="button" className="!h-11 px-5" loading={pending} onClick={submit}>บันทึกและติ๊กเสร็จ</Button>
      </DialogFooter>
    </>
  );
}

function linkStatus(l: ApprovalTokenSummary, nowMs: number | null): { label: string; live: boolean } {
  if (l.revokedAt) return { label: "เพิกถอนแล้ว", live: false };
  if (l.usedAt) return { label: "ใช้แล้ว", live: false };
  // nowMs == null (ก่อน mount) ถือว่ายังไม่หมดอายุไปก่อน เดี๋ยว re-render หลัง mount ค่อยแม่นยำ
  if (nowMs != null && new Date(l.expiresAt).getTime() < nowMs) return { label: "หมดอายุแล้ว", live: false };
  return { label: "ยังใช้ได้", live: true };
}

/** บัญชีที่ขอ/ออกให้ + บัญชี M365 ที่ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ + ลิงก์อนุมัติที่ส่งไปแล้ว */
export function AccountsCard({ requestId, accounts, steps, links, canProvision, nowMs, revokingId, locked, onRevokeLink }: {
  requestId: number; status: AccessRequestStatus; accounts: AccessRequestAccount[]; steps: AccessRequestStep[]; links: ApprovalTokenSummary[];
  canProvision: boolean; nowMs: number | null; revokingId: number | null; locked: boolean; onRevokeLink: (tokenId: number) => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<"assign" | "password" | null>(null);
  const [plan, setPlan] = useState<"basic" | "standard">("basic");
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const issuedUpn = accounts.find((a) => a.phase === "issued")?.username ?? null;

  function doAssign() {
    setBusy("assign");
    start(async () => {
      const r = await assignM365License({ requestId, plan });
      if (r.ok) { toast.success(`ผูก Microsoft 365 ${plan} แล้ว`); router.refresh(); } else toast.error(r.error ?? "ผูก license ไม่สำเร็จ");
      setBusy(null);
    });
  }

  function doIssuePassword() {
    setBusy("password");
    start(async () => {
      const r = await issueM365Password({ requestId });
      if (r.ok && r.password) { setPassword(r.password); setCopied(false); } else toast.error(r.error ?? "ออกรหัสผ่านไม่สำเร็จ");
      setBusy(null);
    });
  }

  return (
    <section className="nx-card">
      <h2>บัญชีและลิงก์อนุมัติ</h2>
      <ul className="nxp-acc">
        {accounts.map((a) => (
          <li key={a.id}>
            <b className="mono" translate="no">{a.username}</b>
            <span className={cn("nxr-tag", a.phase === "issued" && "sig")} style={a.phase === "issued" ? ({ "--c": "var(--nx-ok)" } as CSSProperties) : undefined}>{a.phase === "issued" ? "ออกให้จริง" : "ที่ขอมา"}</span>
            <p>{a.systemLabel ?? (a.phase === "issued" ? "บัญชีที่ออกให้" : "ชื่อผู้ใช้งานที่ผู้ขอต้องการ")}</p>
          </li>
        ))}
        {links.map((l) => {
          const st = linkStatus(l, nowMs);
          const step = steps.find((s) => s.id === l.stepId);
          return (
            <li key={`l${l.id}`}>
              <b>{step ? `ลิงก์อนุมัติขั้นที่ ${step.stepNo}` : "ลิงก์อนุมัติ"}</b>
              <span className={cn("nxr-tag", st.live && "sig")} style={st.live ? ({ "--c": "var(--nx-info)" } as CSSProperties) : undefined}>{st.label}</span>
              <p>
                {step ? `${step.label} · ` : ""}{l.issuedToName ? `ส่งให้ ${l.issuedToName} · ` : ""}ออกโดย {l.issuedByEmail ?? "-"} {fmt(l.createdAt)} · หมดอายุ {fmt(l.expiresAt)}
              </p>
              {st.live && (
                <button type="button" className="nxr-btn nxr-danger nxp-btn44" disabled={locked} onClick={() => onRevokeLink(l.id)}>
                  {revokingId === l.id ? "กำลังเพิกถอน…" : "เพิกถอน"}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {issuedUpn && canProvision && (
        <>
          <p className="nx-note">บัญชี Microsoft 365 ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ เลือกแพ็กเกจแล้วออกรหัสผ่านให้พนักงาน</p>
          <div className="nxp-ctl2">
            <label>
              แพ็กเกจ Microsoft 365
              <Select aria-label="แพ็กเกจ Microsoft 365" value={plan} onChange={(e) => setPlan(e.target.value as "basic" | "standard")}>
                <option value="basic">Microsoft 365 Basic</option>
                <option value="standard">Microsoft 365 Standard</option>
              </Select>
            </label>
            <button type="button" className="nxr-btn nxp-btn44" disabled={pending} onClick={doAssign}>{busy === "assign" ? "กำลังผูก…" : "ผูก license"}</button>
            <button type="button" className="nxr-btn nxp-btn44" disabled={pending} onClick={doIssuePassword}>{busy === "password" ? "กำลังออก…" : "ออกรหัสผ่านใหม่"}</button>
          </div>
          {password && (
            <div className="nxp-url">
              <code translate="no" className="select-all">{password}</code>
              <button type="button" className="nxr-btn pri nxp-btn44" onClick={async () => { try { await navigator.clipboard.writeText(password); setCopied(true); } catch { /* เลือกข้อความคัดลอกเองได้ (select-all) */ } }}>{copied ? "คัดลอกแล้ว" : "คัดลอก"}</button>
              <small>รหัสผ่านนี้แสดงครั้งเดียว ปิดหน้านี้แล้วดูซ้ำไม่ได้ คัดลอกส่งพนักงานทาง LINE ตอนนี้ · พนักงานจะถูกบังคับเปลี่ยนรหัสผ่านตอนเข้าสู่ระบบครั้งแรก</small>
            </div>
          )}
        </>
      )}
    </section>
  );
}
