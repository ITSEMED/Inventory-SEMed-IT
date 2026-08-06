"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Loader2, Check } from "lucide-react";
import { CAPABILITIES } from "@/lib/permissions";
import { setRolePermissions } from "@/lib/actions/permissions";
import { roleLabel } from "@/lib/user-display";
import type { UserRole } from "@prisma/client";

const EDITABLE: UserRole[] = ["staff", "viewer"];

export function PermissionMatrix({ initial }: { initial: Record<UserRole, string[]> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [savingRole, setSavingRole] = useState<UserRole | null>(null);
  const [state, setState] = useState<Record<UserRole, Set<string>>>({
    admin: new Set(initial.admin),
    staff: new Set(initial.staff),
    viewer: new Set(initial.viewer),
  });

  function toggle(role: UserRole, cap: string) {
    setState((s) => {
      const next = new Set(s[role]);
      if (next.has(cap)) next.delete(cap); else next.add(cap);
      return { ...s, [role]: next };
    });
  }

  function save(role: UserRole) {
    setSavingRole(role);
    start(async () => {
      const r = await setRolePermissions(role, Array.from(state[role]));
      if (r.ok) { toast.success(`บันทึกสิทธิ์ ${roleLabel(role)} แล้ว`); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      setSavingRole(null);
    });
  }

  return (
    <>
    {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
    <Card className="hidden overflow-x-auto p-0 md:block">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-primary/15 bg-gradient-to-b from-primary/[0.07] to-transparent text-xs uppercase tracking-wider text-muted-foreground">
            <th className="px-4 py-3 text-left font-medium">ความสามารถ (Capability)</th>
            <th className="px-3 py-3 text-center font-medium">ผู้ดูแล</th>
            <th className="px-3 py-3 text-center font-medium">เจ้าหน้าที่</th>
            <th className="px-3 py-3 text-center font-medium">ผู้ดูอย่างเดียว</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {CAPABILITIES.map((c) => (
            <tr key={c.key} className="transition-colors hover:bg-primary/[0.05]">
              <td className="px-4 py-2.5">
                {/* ป้ายสิทธิ์บางอันยาวและไม่มีช่องว่าง (ไทยติดกัน) ถ้าไม่ยอมตัดคำ
                    ช่องจะดันกว้างจนตัวอักษรท้ายหลุดขอบการ์ด — ให้ตัดขึ้นบรรทัดใหม่ได้ */}
                <p className="break-words text-sm text-foreground">{c.label}</p>
                <p className="font-mono text-2xs text-muted-foreground">{c.key}</p>
              </td>
              {/* admin — always on, read-only */}
              <td className="px-3 py-2.5 text-center">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-primary/15 text-primary" title="ผู้ดูแลได้ทุกสิทธิ์เสมอ"><Check className="h-3.5 w-3.5" /></span>
              </td>
              {EDITABLE.map((role) => (
                <td key={role} className="px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    checked={state[role].has(c.key)}
                    onChange={() => toggle(role, c.key)}
                    className="h-4 w-4 cursor-pointer accent-primary"
                    aria-label={`${c.label} — ${roleLabel(role)}`}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border p-3">
        <span className="mr-auto flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5" /> ผู้ดูแลระบบมีทุกสิทธิ์เสมอ · บันทึกแยกตามบทบาท
        </span>
        {EDITABLE.map((role) => (
          <Button key={role} size="sm" variant="outline" disabled={pending} onClick={() => save(role)}>
            {pending && savingRole === role ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            บันทึก{roleLabel(role)}
          </Button>
        ))}
      </div>
    </Card>

    {/* การ์ด (<md) — หนึ่งการ์ดต่อหนึ่งความสามารถ แถวสิทธิ์แทนคอลัมน์ */}
    <div className="space-y-2 md:hidden">
      {CAPABILITIES.map((c) => (
        <Card key={c.key} className="space-y-2.5 p-3.5">
          <div>
            <p className="break-words text-sm font-medium text-foreground">{c.label}</p>
            <p className="font-mono text-2xs text-muted-foreground">{c.key}</p>
          </div>
          <div className="space-y-1.5 border-t border-border/60 pt-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">ผู้ดูแล</span>
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-primary/15 text-primary" title="ผู้ดูแลได้ทุกสิทธิ์เสมอ"><Check className="h-3.5 w-3.5" /></span>
            </div>
            {EDITABLE.map((role) => (
              <label key={role} className="flex cursor-pointer items-center justify-between text-xs">
                <span className="text-muted-foreground">{roleLabel(role)}</span>
                <input
                  type="checkbox"
                  checked={state[role].has(c.key)}
                  onChange={() => toggle(role, c.key)}
                  className="h-4 w-4 cursor-pointer accent-primary"
                  aria-label={`${c.label} — ${roleLabel(role)}`}
                />
              </label>
            ))}
          </div>
        </Card>
      ))}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
        {EDITABLE.map((role) => (
          <Button key={role} size="sm" variant="outline" disabled={pending} onClick={() => save(role)}>
            {pending && savingRole === role ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            บันทึก{roleLabel(role)}
          </Button>
        ))}
      </div>
    </div>
    </>
  );
}
