"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toggleProvisionTask, issueOutcomeNotice } from "@/lib/actions/access-requests";
import { assignM365License, issueM365Password } from "@/lib/actions/m365";
import { Select } from "@/components/ui/select";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessProvisionTask, AccessRequestAccount, AccessRequestSystem, AccessSystemOption } from "@prisma/client";

function fmt(d: Date | null): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

/** งานเช็คลิสต์ที่เขียนกลับทะเบียนพนักงานบางงาน มีค่าตั้งต้นมาจากสิ่งที่ผู้ขอเลือกไว้ตอนยื่นคำขออยู่แล้ว
 *  (เหมือน employee.email ที่มาจาก requestedUsername) — งานอื่นนอกเหนือจากนี้ยังคงให้ IT พิมพ์เองอิสระ */
const WRITEBACK_SYSTEM_CODE: Record<string, string> = { "employee.m365Plan": "m365" };

function TaskRow({ task, canProvision, onToggled, requestedUsername, systems }: {
  task: AccessProvisionTask; canProvision: boolean; onToggled: () => void; requestedUsername: string | null;
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
}) {
  const [pending, start] = useTransition();
  const [showInput, setShowInput] = useState(false);
  const [inputError, setInputError] = useState("");
  // อีเมลที่จะสร้างใน M365 ก็คือ username ที่ขอไว้ตอนยื่นคำขอนั่นเอง (กฎ ชื่อจริง.นามสกุล@semed.co.th)
  // แพ็กเกจ M365 (Basic/Standard) ก็คือตัวเลือกย่อยที่ผู้ขอเลือกไว้ตอนติ๊กระบบ — เติมให้ล่วงหน้าทั้งคู่
  // ไม่ต้องพิมพ์ซ้ำ แก้ทับได้ถ้าของจริงต่างไป (เช่นชื่อซ้ำต้องเติมเลข หรือ IT ตั้งแพ็กเกจจริงไม่ตรงที่ขอ)
  const [value, setValue] = useState(() => {
    if (task.writesBackTo === "employee.email") return requestedUsername ?? "";
    const systemCode = task.writesBackTo ? WRITEBACK_SYSTEM_CODE[task.writesBackTo] : undefined;
    if (systemCode) return systems.find((s) => s.option.code === systemCode)?.variantLabel?.toLowerCase() ?? "";
    return "";
  });

  function toggle(done: boolean) {
    if (done && task.writesBackTo && !showInput) {
      setShowInput(true);
      return;
    }
    if (done && task.writesBackTo && !value.trim()) { setInputError("กรุณากรอกค่านี้ก่อนติ๊กเสร็จ"); return; }
    setInputError("");
    start(async () => {
      const r = await toggleProvisionTask({ taskId: task.id, done, writeBackValue: value.trim() || undefined });
      if (r.ok) { setShowInput(false); onToggled(); } else { setInputError(r.error ?? "ผิดพลาด"); toast.error(r.error ?? "ผิดพลาด"); }
    });
  }

  const fieldLabel = task.writesBackTo === "employee.email" ? "อีเมลที่สร้าง" : task.writesBackTo === "employee.m365Plan" ? "แพ็กเกจ M365" : "ค่าที่บันทึก";

  return (
    <li className="space-y-2">
      <label className="flex items-center gap-2">
        <input
          type="checkbox" checked={!!task.doneAt} disabled={!canProvision || pending}
          onChange={(e) => toggle(e.target.checked)}
          className="h-4 w-4 rounded border-border accent-primary"
        />
        <span className={task.doneAt ? "text-muted-foreground line-through" : "text-foreground"}>{task.label}</span>
        {task.doneAt && <span className="text-2xs text-muted-foreground">· {fmt(task.doneAt)}{task.doneByEmail ? ` · ${task.doneByEmail}` : ""}</span>}
      </label>
      {showInput && (
        <div className="ml-6 space-y-1">
          <div className="flex items-center gap-2">
            <input
              value={value} onChange={(e) => { setValue(e.target.value); if (inputError) setInputError(""); }} placeholder={fieldLabel} autoFocus
              spellCheck={false} autoComplete="off"
              aria-invalid={inputError ? true : undefined}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); toggle(true); }
                else if (e.key === "Escape") setShowInput(false);
              }}
              className="flex-1 rounded-lg border border-border bg-background/60 px-3 py-1.5 text-sm"
            />
            <Button size="sm" onClick={() => toggle(true)} loading={pending}>บันทึก</Button>
            <Button size="sm" variant="outline" onClick={() => setShowInput(false)} disabled={pending}>ยกเลิก</Button>
          </div>
          {inputError && <p role="alert" className="text-xs text-destructive">{inputError}</p>}
        </div>
      )}
    </li>
  );
}

/** 2569-08-23: เลิกเก็บรหัสผ่าน (ตกลงกับผู้ใช้) — แถวนี้เหลือแค่โชว์ username ที่ขอ/ออกให้จริง */
function AccountRow({ account }: { account: AccessRequestAccount }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-sm">
      <div>
        <p className="font-mono text-foreground">{account.username}</p>
        <p className="text-2xs text-muted-foreground">{account.systemLabel ?? "-"} · {account.phase === "issued" ? "ออกให้จริง" : "ที่ขอมา"}</p>
      </div>
    </div>
  );
}

/** แผงจัดการบัญชี M365 ที่ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ — ผูก license + ออกรหัสผ่าน */
function M365AccountCard({ requestId, upn, canProvision }: { requestId: number; upn: string; canProvision: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [plan, setPlan] = useState<"basic" | "standard">("basic");
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function doAssign() {
    start(async () => {
      const r = await assignM365License({ requestId, plan });
      if (r.ok) { toast.success(`ผูก Microsoft 365 ${plan} แล้ว`); router.refresh(); }
      else toast.error(r.error ?? "ผูก license ไม่สำเร็จ");
    });
  }

  function doIssuePassword() {
    start(async () => {
      const r = await issueM365Password({ requestId });
      if (r.ok && r.password) { setPassword(r.password); setCopied(false); }
      else toast.error(r.error ?? "ออกรหัสผ่านไม่สำเร็จ");
    });
  }

  return (
    <Card className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold">
        <ShieldCheck className="h-4 w-4" /> บัญชี Microsoft 365
      </h2>
      <p className="m-0 font-mono text-sm text-foreground">{upn}</p>
      <p className="m-0 text-2xs text-muted-foreground">ระบบสร้างให้อัตโนมัติตอนอนุมัติครบ — เลือกแพ็กเกจแล้วออกรหัสผ่านให้พนักงาน</p>

      {canProvision && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="แพ็กเกจ Microsoft 365" value={plan} onChange={(e) => setPlan(e.target.value as "basic" | "standard")} className="w-40">
              <option value="basic">Microsoft 365 Basic</option>
              <option value="standard">Microsoft 365 Standard</option>
            </Select>
            <Button size="sm" onClick={doAssign} loading={pending}>ผูก license</Button>
            <Button size="sm" variant="outline" onClick={doIssuePassword} disabled={pending}>ออกรหัสผ่านใหม่</Button>
          </div>

          {password && (
            <div className="space-y-2 rounded-xl border border-warm/30 bg-warm/10 p-3">
              <p className="m-0 text-2xs font-semibold text-warm">
                รหัสผ่านนี้แสดงครั้งเดียว — ปิดหน้านี้แล้วดูซ้ำไม่ได้ คัดลอกส่งพนักงานทาง LINE ตอนนี้เลย
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="select-all rounded-lg border border-border bg-background/60 px-3 py-1.5 font-mono text-sm text-foreground">{password}</code>
                <Button
                  size="sm" variant="outline"
                  onClick={() => { navigator.clipboard.writeText(password); setCopied(true); }}
                >
                  {copied ? "คัดลอกแล้ว" : "คัดลอก"}
                </Button>
              </div>
              <p className="m-0 text-2xs text-muted-foreground">พนักงานจะถูกบังคับเปลี่ยนรหัสผ่านตอนล็อกอินครั้งแรก</p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

export function ProvisioningPanel({
  requestId, status, tasks, accounts, systems, canProvision,
}: {
  requestId: number; status: string; tasks: AccessProvisionTask[]; accounts: AccessRequestAccount[];
  systems: (AccessRequestSystem & { option: AccessSystemOption })[];
  canProvision: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const allDone = tasks.length > 0 && tasks.every((t) => t.doneAt);
  const canClose = canProvision && (status === "provisioning" || status === "approved") && (tasks.length === 0 || allDone);
  const requestedUsername = accounts.find((a) => a.phase === "requested")?.username ?? null;
  const issuedUpn = accounts.find((a) => a.phase === "issued")?.username ?? null;

  function handleClose() {
    start(async () => {
      const r = await issueOutcomeNotice({ requestId });
      if (r.ok) { toast.success("แจ้งผลและปิดใบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  if (tasks.length === 0 && accounts.length === 0 && !canClose) return null;

  return (
    <>
      {issuedUpn && <M365AccountCard requestId={requestId} upn={issuedUpn} canProvision={canProvision} />}

      {tasks.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><KeyRound className="h-4 w-4" /> เช็คลิสต์งาน IT</h2>
          <ul className="space-y-2.5 text-sm">
            {tasks.map((t) => <TaskRow key={t.id} task={t} canProvision={canProvision} onToggled={() => router.refresh()} requestedUsername={requestedUsername} systems={systems} />)}
          </ul>
        </Card>
      )}

      {accounts.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">บัญชีที่ออกให้</h2>
          <div className="space-y-2">
            {accounts.map((a) => <AccountRow key={a.id} account={a} />)}
          </div>
        </Card>
      )}

      {canClose && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> แจ้งผล + ปิดใบ (หน้า 2/2)</h2>
          <p className="text-xs text-muted-foreground">ยืนยันว่าเปิด/ปิดสิทธิ์ตามเช็คลิสต์ครบแล้ว — ปิดใบนี้จะแจ้งผลว่าอนุมัติสำเร็จ</p>
          <Button onClick={handleClose} loading={pending}>ยืนยันว่าดำเนินการครบแล้ว → ปิดใบ</Button>
        </Card>
      )}
    </>
  );
}
