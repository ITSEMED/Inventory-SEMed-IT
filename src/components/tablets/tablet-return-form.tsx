"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { SectionCard } from "@/components/ui/section-card";
import Link from "@/components/ui/link";
import { returnTablets } from "@/lib/actions/tablets";
import type { TabletCheckoutRow } from "@/lib/tablet/view-types";

type ItemState = { hasProblem: boolean; problem: string; solution: string };

export function TabletReturnForm({ checkouts, canWrite }: { checkouts: TabletCheckoutRow[]; canWrite: boolean }) {
  const router = useRouter();
  const pending = checkouts.filter((c) => c.rollup === "PENDING");
  const [key, setKey] = useState("");
  const [items, setItems] = useState<Record<number, ItemState>>({});
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  const current = pending.find((c) => c.key === key) ?? null;
  const openTablets = current?.tablets.filter((t) => t.status === "picked_up") ?? [];
  const get = (id: number): ItemState => items[id] ?? { hasProblem: false, problem: "", solution: "" };
  const patch = (id: number, p: Partial<ItemState>) => setItems((prev) => ({ ...prev, [id]: { ...get(id), ...p } }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!current?.groupToken) return;
    const errs: Record<number, string> = {};
    for (const t of openTablets) if (get(t.loanId).hasProblem && !get(t.loanId).problem.trim()) errs[t.loanId] = "กรุณากรอกปัญหา";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { toast.error("กรุณากรอกปัญหาของเครื่องที่ติดสวิตช์ “มีปัญหา”"); return; }
    setBusy(true);
    const r = await returnTablets({
      groupToken: current.groupToken, note,
      items: openTablets.map((t) => ({ loanId: t.loanId, hasProblem: get(t.loanId).hasProblem, problem: get(t.loanId).problem, solution: get(t.loanId).solution })),
    });
    setBusy(false);
    if (!r.success) { toast.error(r.error ?? "บันทึกการคืนไม่สำเร็จ"); return; }
    const withProblem = openTablets.filter((t) => get(t.loanId).hasProblem).length;
    toast.success(withProblem ? `คืนแล้ว — ${withProblem} เครื่องรอตรวจสอบ` : "คืน Tablet เรียบร้อย");
    setKey(""); setItems({}); setNote(""); setErrors({}); router.refresh();
  }

  if (!canWrite) return <EmptyState title="ไม่มีสิทธิ์คืน Tablet" description="ต้องมีสิทธิ์แก้ไขทรัพย์สิน (asset:update) — ติดต่อผู้ดูแลระบบ" />;
  if (pending.length === 0) return <EmptyState title="ไม่มีรายการที่รอคืน" description="ทุกรายการเบิกคืนครบแล้ว" />;

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <SectionCard title={`รายการเบิกที่รอคืน (${pending.length})`}>
        <Field label="เลือกรายการเบิก" required>
          <Select value={key} onChange={(e) => { setKey(e.target.value); setItems({}); setErrors({}); }}>
            <option value="">เลือกรายการเบิก…</option>
            {pending.map((c) => (
              <option key={c.key} value={c.key}>{`${c.company} · ${c.tablets.map((t) => t.assetCode).join(", ")} · ที่ชาร์จ ${c.chargers} · ${c.startDate}`}</option>
            ))}
          </Select>
        </Field>
      </SectionCard>

      {current && !current.groupToken && (
        <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">รายการนี้สร้างจากหน้ายืม-คืนอุปกรณ์ — รับคืนที่ <Link href={`/loans/${current.tablets[0]?.loanNo}`} className="text-primary underline-offset-2 hover:underline">ใบยืม {current.tablets[0]?.loanNo}</Link></p>
      )}

      {current?.groupToken && (
        <>
          <SectionCard title={`เครื่องในรายการ (${openTablets.length})`}>
            <ul className="grid gap-3">
              {openTablets.map((t) => {
                const s = get(t.loanId);
                return (
                  <li key={t.loanId} className="min-w-0 rounded-xl border border-border-strong p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{t.assetCode}<span className="ml-2 text-xs text-muted-foreground">{t.label !== t.assetCode ? t.label : ""}</span></span>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:min-h-0">
                        <input type="checkbox" role="switch" checked={s.hasProblem} onChange={(e) => patch(t.loanId, { hasProblem: e.target.checked })} className="h-5 w-5 accent-[hsl(var(--destructive))]" />
                        มีปัญหา
                      </label>
                    </div>
                    {s.hasProblem && (
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="ปัญหา" required error={errors[t.loanId]}><Textarea rows={2} value={s.problem} onChange={(e) => patch(t.loanId, { problem: e.target.value })} /></Field>
                        <Field label="วิธีแก้ไข" hint="ไม่บังคับ"><Textarea rows={2} value={s.solution} onChange={(e) => patch(t.loanId, { solution: e.target.value })} /></Field>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
          <SectionCard title="หมายเหตุการคืน">
            <div className="space-y-3">
              <Field label="หมายเหตุ" hint="ไม่บังคับ"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
              <p className="text-xs text-muted-foreground">เครื่องที่ไม่มีปัญหากลับเป็น “ว่าง” · เครื่องที่มีปัญหาเป็น “รอตรวจสอบ” · ผู้รับคืนและเวลาบันทึกจากบัญชีที่ล็อกอิน</p>
              <Button type="submit" variant="primary" loading={busy}>บันทึกการคืน</Button>
            </div>
          </SectionCard>
        </>
      )}
    </form>
  );
}
