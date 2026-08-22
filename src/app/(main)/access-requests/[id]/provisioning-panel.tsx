"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, Eye, EyeOff, Plus, Trash2, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toggleProvisionTask, issueOutcomeNotice, revealAccessPassword, revealAccessNationalId } from "@/lib/actions/access-requests";
import { TH_TIME_ZONE } from "@/lib/utils";
import type { AccessProvisionTask, AccessRequestAccount } from "@prisma/client";

function fmt(d: Date | null): string {
  if (!d) return "-";
  return new Date(d).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: TH_TIME_ZONE });
}

function TaskRow({ task, canProvision, onToggled }: { task: AccessProvisionTask; canProvision: boolean; onToggled: () => void }) {
  const [pending, start] = useTransition();
  const [showInput, setShowInput] = useState(false);
  const [value, setValue] = useState("");

  function toggle(done: boolean) {
    if (done && task.writesBackTo && !showInput) {
      setShowInput(true);
      return;
    }
    start(async () => {
      const r = await toggleProvisionTask({ taskId: task.id, done, writeBackValue: value.trim() || undefined });
      if (r.ok) { setShowInput(false); onToggled(); } else toast.error(r.error ?? "ผิดพลาด");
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
        <div className="ml-6 flex items-center gap-2">
          <input
            value={value} onChange={(e) => setValue(e.target.value)} placeholder={fieldLabel} autoFocus
            className="flex-1 rounded-lg border border-border bg-background/60 px-3 py-1.5 text-sm"
          />
          <Button size="sm" onClick={() => toggle(true)} disabled={pending || !value.trim()}>บันทึก</Button>
          <Button size="sm" variant="outline" onClick={() => setShowInput(false)} disabled={pending}>ยกเลิก</Button>
        </div>
      )}
    </li>
  );
}

function AccountRow({ account, canReveal }: { account: AccessRequestAccount; canReveal: boolean }) {
  const [pending, start] = useTransition();
  const [value, setValue] = useState<string | null>(null);

  function reveal() {
    start(async () => {
      const r = await revealAccessPassword(account.id);
      if (r.ok) setValue(r.value ?? "-"); else toast.error(r.error ?? "เปิดดูไม่สำเร็จ");
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/10 px-3 py-2 text-sm">
      <div>
        <p className="font-mono text-foreground">{account.username}</p>
        <p className="text-2xs text-muted-foreground">{account.systemLabel ?? "-"} · {account.phase === "issued" ? "ออกให้จริง" : "ที่ขอมา"}</p>
      </div>
      {account.passwordEnc && (
        canReveal ? (
          value ? (
            <span className="font-mono text-xs text-primary">{value}</span>
          ) : (
            <Button size="sm" variant="outline" onClick={reveal} disabled={pending}>
              <Eye className="h-3.5 w-3.5" /> เปิดดูรหัสผ่าน
            </Button>
          )
        ) : (
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><EyeOff className="h-3 w-3" /> ต้องมีสิทธิ์เปิดดู</span>
        )
      )}
    </div>
  );
}

export function ProvisioningPanel({
  requestId, status, tasks, accounts, canProvision, canRevealSecret, nationalIdLast4,
}: {
  requestId: number; status: string; tasks: AccessProvisionTask[]; accounts: AccessRequestAccount[];
  canProvision: boolean; canRevealSecret: boolean; nationalIdLast4: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rows, setRows] = useState<{ systemLabel: string; username: string; password: string }[]>([{ systemLabel: "", username: "", password: "" }]);
  const [natId, setNatId] = useState<string | null>(null);

  const allDone = tasks.length > 0 && tasks.every((t) => t.doneAt);
  const canClose = canProvision && (status === "provisioning" || status === "approved") && (tasks.length === 0 || allDone);

  function addRow() { setRows((r) => [...r, { systemLabel: "", username: "", password: "" }]); }
  function removeRow(i: number) { setRows((r) => r.filter((_, idx) => idx !== i)); }
  function updateRow(i: number, field: "systemLabel" | "username" | "password", v: string) {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, [field]: v } : row)));
  }

  function handleClose() {
    const accountsToSend = rows.filter((r) => r.username.trim()).map((r) => ({
      systemLabel: r.systemLabel.trim() || undefined,
      username: r.username.trim(),
      password: r.password.trim() || undefined,
    }));
    start(async () => {
      const r = await issueOutcomeNotice({ requestId, accounts: accountsToSend });
      if (r.ok) { toast.success("แจ้งผลและปิดใบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function revealNatId() {
    start(async () => {
      const r = await revealAccessNationalId(requestId);
      if (r.ok) setNatId(r.value ?? "-"); else toast.error(r.error ?? "เปิดดูไม่สำเร็จ");
    });
  }

  if (tasks.length === 0 && accounts.length === 0 && !canRevealSecret) return null;

  return (
    <>
      {tasks.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><KeyRound className="h-4 w-4" /> เช็คลิสต์งาน IT</h2>
          <ul className="space-y-2.5 text-sm">
            {tasks.map((t) => <TaskRow key={t.id} task={t} canProvision={canProvision} onToggled={() => router.refresh()} />)}
          </ul>
        </Card>
      )}

      {canRevealSecret && nationalIdLast4 && (
        <Card className="space-y-2 p-5">
          <h2 className="text-sm font-semibold text-foreground">เลขบัตรประชาชนเต็ม</h2>
          {natId ? (
            <p className="font-mono text-sm text-primary">{natId}</p>
          ) : (
            <Button size="sm" variant="outline" onClick={revealNatId} disabled={pending}><Eye className="h-3.5 w-3.5" /> เปิดดูเลขเต็ม</Button>
          )}
        </Card>
      )}

      {accounts.length > 0 && (
        <Card className="space-y-3 p-5">
          <h2 className="text-sm font-semibold text-foreground">บัญชีที่ออกให้</h2>
          <div className="space-y-2">
            {accounts.map((a) => <AccountRow key={a.id} account={a} canReveal={canRevealSecret} />)}
          </div>
        </Card>
      )}

      {canClose && (
        <Card className="space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-manrope text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> แจ้งผล + ปิดใบ (หน้า 2/2)</h2>
          <p className="text-xs text-muted-foreground">บันทึก username / รหัสผ่านชั่วคราวที่ออกให้จริง (ไม่บังคับ) แล้วปิดใบ</p>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <input value={r.systemLabel} onChange={(e) => updateRow(i, "systemLabel", e.target.value)} placeholder="ระบบ" className="w-32 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-sm" />
                <input value={r.username} onChange={(e) => updateRow(i, "username", e.target.value)} placeholder="ชื่อผู้ใช้งาน" className="flex-1 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-sm" />
                <input value={r.password} onChange={(e) => updateRow(i, "password", e.target.value)} placeholder="รหัสผ่านชั่วคราว" className="flex-1 rounded-lg border border-border bg-background/60 px-2.5 py-1.5 text-sm" />
                {rows.length > 1 && (
                  <button type="button" onClick={() => removeRow(i)} aria-label="ลบแถวนี้" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addRow}><Plus className="h-3.5 w-3.5" /> เพิ่มบัญชี</Button>
          </div>
          <Button onClick={handleClose} disabled={pending}>{pending ? "กำลังบันทึก…" : "แจ้งผลและปิดใบ"}</Button>
        </Card>
      )}
    </>
  );
}
