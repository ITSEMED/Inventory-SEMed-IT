"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShieldCheck, Check, Search, Save, AlertCircle } from "lucide-react";
import { CAPABILITIES, CAPABILITY_CATEGORY_ORDER, CAPABILITY_CATEGORY_LABEL, type CapabilityCategory } from "@/lib/permissions";
import { setRolePermissions } from "@/lib/actions/permissions";
import { roleLabel } from "@/lib/user-display";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import type { UserRole } from "@prisma/client";

const EDITABLE: UserRole[] = ["staff", "viewer"];

function sameSet(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

export function PermissionMatrix({ initial }: { initial: Record<UserRole, string[]> }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [savingRole, setSavingRole] = useState<UserRole | null>(null);
  const [q, setQ] = useState("");
  // savedState = "ค่าล่าสุดที่บันทึกจริง" ไม่ใช่ initial prop เฉยๆ — เพราะ router.refresh() ไม่รับประกัน
  // re-render ทันจังหวะเดียวกับที่ toast ขึ้น การเทียบกับ savedState เองทำให้ dirty-state แม่นยำเสมอ
  // ไม่ว่า server component จะ refresh มาช้าแค่ไหน
  const [savedState, setSavedState] = useState<Record<UserRole, Set<string>>>({
    admin: new Set(initial.admin),
    staff: new Set(initial.staff),
    viewer: new Set(initial.viewer),
  });
  const [state, setState] = useState<Record<UserRole, Set<string>>>({
    admin: new Set(initial.admin),
    staff: new Set(initial.staff),
    viewer: new Set(initial.viewer),
  });

  const dirty: Record<UserRole, boolean> = {
    admin: false,
    staff: !sameSet(state.staff, savedState.staff),
    viewer: !sameSet(state.viewer, savedState.viewer),
  };
  const anyDirty = dirty.staff || dirty.viewer;

  // กันปิดแท็บ/รีเฟรชทั้งที่ติ๊กค้างไว้ยังไม่ได้บันทึก — เดิมหน้านี้ไม่มีการเตือนเลย แก้ไข 31 จุดแล้ว
  // เผลอปิดแท็บก่อนเลื่อนลงไปกดบันทึกที่ล่างสุด ข้อมูลหายเงียบๆ ไม่มีทางรู้ตัว
  useUnsavedChangesGuard(anyDirty, async () => true);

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
      if (r.ok) {
        toast.success(`บันทึกสิทธิ์ ${roleLabel(role)} แล้ว`);
        setSavedState((s) => ({ ...s, [role]: new Set(state[role]) }));
        router.refresh();
      } else toast.error(r.error ?? "ผิดพลาด");
      setSavingRole(null);
    });
  }

  const needle = q.trim().toLowerCase();
  const grouped = useMemo(() => {
    const filtered = needle
      ? CAPABILITIES.filter((c) => c.label.toLowerCase().includes(needle) || c.key.toLowerCase().includes(needle))
      : CAPABILITIES;
    const byCat = new Map<CapabilityCategory, typeof CAPABILITIES>();
    for (const cat of CAPABILITY_CATEGORY_ORDER) byCat.set(cat, []);
    for (const c of filtered) byCat.get(c.category)!.push(c);
    return CAPABILITY_CATEGORY_ORDER.map((cat) => ({ cat, items: byCat.get(cat) ?? [] })).filter((g) => g.items.length > 0);
  }, [needle]);

  return (
    <div className="space-y-4 pb-4">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาความสามารถ…" className="pl-9" aria-label="ค้นหาความสามารถ" />
      </div>

      {grouped.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          ไม่พบความสามารถที่ตรงกับ &ldquo;{q}&rdquo;
        </p>
      ) : (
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
            {grouped.map(({ cat, items }) => (
              <tbody key={cat} className="divide-y divide-border">
                {/* เดิม text-2xs + text-muted-foreground จางเกินไป กลืนกับแถวข้อมูลปกติจนแยกหมวดไม่ออก
                    (ผู้ใช้แจ้ง 2569-08-28) — เข้มขึ้นตามธรรมเนียม .section-title ที่ใช้ทั้งระบบ
                    (ดู reports/executive/page.tsx) พร้อมเส้นคั่นบนกันหมวดก่อนหน้าไหลต่อกันโดยไม่รู้ตัว */}
                <tr className="border-t-2 border-t-border bg-primary/[0.06]">
                  <th colSpan={4} scope="colgroup" className="px-4 py-2 text-left text-xs font-bold uppercase tracking-wider text-foreground/90">
                    {CAPABILITY_CATEGORY_LABEL[cat]}
                  </th>
                </tr>
                {items.map((c) => (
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
            ))}
          </table>
          <div className="flex items-center gap-1.5 border-t border-border p-3 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5" /> ผู้ดูแลระบบมีทุกสิทธิ์เสมอ · บันทึกแยกตามบทบาท
          </div>
        </Card>

        {/* การ์ด (<md) — หนึ่งการ์ดต่อหนึ่งความสามารถ แถวสิทธิ์แทนคอลัมน์ */}
        <div className="space-y-4 md:hidden">
          {grouped.map(({ cat, items }) => (
            <div key={cat} className="space-y-2">
              <h3 className="section-title font-manrope text-sm font-semibold uppercase tracking-wider text-foreground/90">{CAPABILITY_CATEGORY_LABEL[cat]}</h3>
              {items.map((c) => (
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
            </div>
          ))}
        </div>
        </>
      )}

      {/* action bar — sticky ไว้ที่ก้นจอเสมอ ไม่ต้องเลื่อนกลับขึ้น/ลงหาปุ่มบันทึกหลังแก้ไข 30 แถว */}
      <div className="sticky bottom-4 flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-border bg-card/80 p-3 backdrop-blur-md">
        {anyDirty && (
          <span className="mr-auto flex items-center gap-1.5 text-xs font-medium text-warm">
            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> มีการแก้ไขที่ยังไม่ได้บันทึก
          </span>
        )}
        {EDITABLE.map((role) => (
          <Button
            key={role}
            size="sm"
            variant={dirty[role] ? "default" : "outline"}
            className="gap-1.5"
            disabled={pending || !dirty[role]}
            loading={pending && savingRole === role}
            onClick={() => save(role)}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" /> บันทึก{roleLabel(role)}
          </Button>
        ))}
      </div>
    </div>
  );
}
