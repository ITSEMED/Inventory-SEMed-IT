"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Copy, Check, FilePenLine, Lock } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { upsertBudgetLine, deleteBudgetLine, setBudgetPlanStatus, requestPlanChange } from "@/lib/actions/budget";
import type { BudgetCapex, BudgetDocStatus } from "@prisma/client";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
type MonthKey = (typeof MK)[number];
const MONTH_LABELS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

const STATUS_STEPS: { key: BudgetDocStatus; label: string }[] = [
  { key: "draft", label: "ร่าง" },
  { key: "submitted", label: "จัดทำ" },
  { key: "reviewing", label: "ตรวจสอบ" },
  { key: "approved", label: "อนุมัติ" },
];

type Cat = { id: number; code: string; nameTh: string; color: string; sortOrder: number };
type Row = { id: number; categoryId: number; name: string; capex: BudgetCapex; months: Record<MonthKey, number>; requestedTotal: number | null };
type PendingChange = { reason: string; requestedByEmail: string; requestedAt: string };

export function PlanningClient({ year, status, canApprove, pendingChange, categories, lines }: {
  year: number; status: BudgetDocStatus; canApprove: boolean; pendingChange: PendingChange | null; categories: Cat[]; lines: Row[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(lines);
  useEffect(() => setRows(lines), [lines]); // sync หลัง router.refresh
  const [pending, startTx] = useTransition();
  const [catFilter, setCatFilter] = useState<number | "all">("all");
  const [addOpen, setAddOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [confirmFill, setConfirmFill] = useState<Row | null>(null);
  const [changeOpen, setChangeOpen] = useState(false);

  const catById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const rowTotal = (r: Row) => MK.reduce((s, k) => s + (r.months[k] || 0), 0);
  const grand = useMemo(() => rows.reduce((s, r) => s + rowTotal(r), 0), [rows]);
  const monthTotals = useMemo(() => MK.map((k) => rows.reduce((s, r) => s + (r.months[k] || 0), 0)), [rows]);
  // "ยอดที่ขอ" (requestedTotal) มีค่าเฉพาะรายการที่เคยผ่านการ submit อย่างน้อยหนึ่งครั้ง — โผล่คอลัมน์
  // นี้เฉพาะแผนที่มีอย่างน้อย 1 รายการแบบนี้เท่านั้น (แผนที่ยังไม่เคยส่งขอเลยไม่ต้องโชว์คอลัมน์เปล่า)
  // ดู wayfinder ticket #45 / docs/adr/0015-budget-line-requested-vs-approved.md
  const hasAnyRequested = useMemo(() => rows.some((r) => r.requestedTotal !== null), [rows]);
  const grandRequested = useMemo(() => rows.reduce((s, r) => s + (r.requestedTotal ?? 0), 0), [rows]);

  const groups = useMemo(() => {
    const shown = catFilter === "all" ? categories : categories.filter((c) => c.id === catFilter);
    return shown.map((c) => ({ cat: c, items: rows.filter((r) => r.categoryId === c.id) })).filter((g) => catFilter !== "all" || g.items.length > 0);
  }, [categories, rows, catFilter]);

  function saveRow(r: Row) {
    startTx(async () => {
      const res = await upsertBudgetLine({ id: r.id > 0 ? r.id : undefined, fiscalYearBE: year, categoryId: r.categoryId, name: r.name, capex: r.capex, months: r.months });
      if (!res.ok) toast.error(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  function editCell(id: number, key: MonthKey, val: string) {
    const n = val === "" ? 0 : Number(val.replace(/,/g, ""));
    if (!Number.isFinite(n)) return;
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, months: { ...r.months, [key]: n } } : r)));
  }
  function editName(id: number, name: string) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, name } : r)));
  }
  function fillAll(r: Row, val: number) {
    setConfirmFill(null);
    const months = Object.fromEntries(MK.map((k) => [k, val])) as Record<MonthKey, number>;
    setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, months } : x)));
    startTx(async () => {
      const res = await upsertBudgetLine({ id: r.id, fiscalYearBE: year, categoryId: r.categoryId, name: r.name, capex: r.capex, months });
      if (!res.ok) { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); router.refresh(); }
    });
  }

  function doDelete(r: Row) {
    setConfirmDel(null);
    setRows((prev) => prev.filter((x) => x.id !== r.id));
    startTx(async () => { const res = await deleteBudgetLine(r.id); if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); router.refresh(); } });
  }

  function changeStatus(s: BudgetDocStatus) {
    startTx(async () => {
      const res = await setBudgetPlanStatus(year, s);
      if (res.ok) { toast.success(`เปลี่ยนสถานะเป็น ${STATUS_STEPS.find((x) => x.key === s)?.label}`); router.refresh(); }
      else toast.error(res.error ?? "เปลี่ยนสถานะไม่สำเร็จ");
    });
  }

  const statusIdx = STATUS_STEPS.findIndex((s) => s.key === status);
  // แผนที่อนุมัติแล้วแก้ตัวเลขได้เฉพาะคนมีสิทธิ์ budget:approve (เซิร์ฟเวอร์บล็อกจริงใน upsertBudgetLine/deleteBudgetLine
  // อยู่แล้ว — ล็อกฝั่ง UI ด้วยเพื่อไม่ให้พนักงานทั่วไปเสียเวลากรอกแล้วเจอ error ตอนเซฟ)
  const locked = status === "approved";

  return (
    <div className="space-y-4">
      {locked && !canApprove && (
        <div className="rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-warm">
          แผนงบปีนี้อนุมัติแล้ว — แก้ไขรายการได้เฉพาะผู้มีสิทธิ์อนุมัติงบ ถ้าต้องแก้ ให้ยื่นคำขอแก้ไขด้านล่าง
        </div>
      )}
      {/* header: status + totals */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <Card className="flex flex-wrap items-center gap-2 p-4">
          {locked && !canApprove ? (
            // ล็อกแล้วและไม่มีสิทธิ์อนุมัติ — ปุ่มขั้นเดิมกดแล้วก็โดน server ปฏิเสธอยู่ดี ซ่อนไปเลย
            // ให้เห็นแค่สถานะ + ทางออกจริง (ยื่นคำขอแก้ไข) แทน (wayfinder ticket #13)
            <>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                <Lock className="h-3.5 w-3.5" aria-hidden /> อนุมัติแล้ว — แผนถูกล็อก
              </span>
              {pendingChange ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-warm/30 bg-warm/10 px-2.5 py-1 text-xs text-warm">
                  <FilePenLine className="h-3.5 w-3.5" aria-hidden /> มีคำขอแก้ไขรอพิจารณา
                </span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setChangeOpen(true)} disabled={pending}>
                  <FilePenLine className="h-3.5 w-3.5" aria-hidden /> ขอแก้ไขแผนงบ
                </Button>
              )}
            </>
          ) : (
            <>
              <span className="text-xs text-muted-foreground">สถานะเอกสาร:</span>
              {STATUS_STEPS.map((s, i) => (
                <button
                  key={s.key}
                  type="button"
                  disabled={pending}
                  onClick={() => changeStatus(s.key)}
                  aria-current={s.key === status ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                    i <= statusIdx ? "border-primary/30 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"
                  )}
                >
                  {i <= statusIdx && <Check className="h-3 w-3" aria-hidden />} {s.label}
                </button>
              ))}
            </>
          )}
        </Card>
        <Card className="flex items-center gap-4 p-4">
          <div>
            <p className="text-xs text-muted-foreground">รวมงบทั้งปี {year}</p>
            <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{formatCurrency(grand)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted-foreground">รายการ</p>
            <p className="font-manrope text-xl font-bold tabular-nums text-foreground">{rows.length}</p>
          </div>
        </Card>
      </div>

      {pendingChange && (
        <div className="rounded-lg border border-warm/30 bg-warm/[0.06] px-3 py-2 text-xs">
          <p className="font-medium text-warm">คำขอแก้ไขที่รอพิจารณา</p>
          <p className="mt-0.5 text-muted-foreground">{pendingChange.reason}</p>
          <p className="mt-0.5 text-2xs text-muted-foreground">โดย {pendingChange.requestedByEmail} · {formatDate(pendingChange.requestedAt)}</p>
        </div>
      )}

      {/* filter + add */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setCatFilter("all")} className={cn("rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", catFilter === "all" ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>ทั้งหมด</button>
          {categories.map((c) => (
            <button key={c.id} type="button" onClick={() => setCatFilter(c.id)} className={cn("flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", catFilter === c.id ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              <span className="h-2 w-2 rounded-full" style={{ background: c.color }} /> {c.nameTh}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => setAddOpen(true)} disabled={locked && !canApprove} title={locked && !canApprove ? "แผนอนุมัติแล้ว — ต้องยื่นคำขอแก้ไขก่อนถึงจะเพิ่มรายการได้" : undefined}><Plus className="h-4 w-4" /> เพิ่มรายการ</Button>
      </div>

      {/* grid */}
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[1100px] text-right text-xs">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="sticky left-0 z-10 bg-card px-3 py-2.5 text-left font-medium">รายการ</th>
              <th className="px-2 py-2.5 text-center font-medium">ประเภท</th>
              {MONTH_LABELS.map((m) => <th key={m} className="px-1.5 py-2.5 font-medium">{m}</th>)}
              {hasAnyRequested && <th className="px-3 py-2.5 font-medium text-muted-foreground" title="ยอดที่เคยส่งขออนุมัติ — แช่แข็งตอนกดจัดทำ ไม่ทับเองแม้แก้ตัวเลขต่อ">ขอไว้</th>}
              <th className="px-3 py-2.5 font-medium">{hasAnyRequested ? "อนุมัติ/ปัจจุบัน" : "รวมทั้งปี"}</th>
              <th className="px-2 py-2.5 text-center font-medium">จัดการ</th>
            </tr>
          </thead>
            {groups.map(({ cat, items }) => {
              const catMonthTotals = MK.map((k) => items.reduce((s, r) => s + (r.months[k] || 0), 0));
              const catYear = items.reduce((s, r) => s + rowTotal(r), 0);
              const catRequested = items.reduce((s, r) => s + (r.requestedTotal ?? 0), 0);
              return (
                <tbody key={cat.id} className="border-b border-border/60">
                  <tr className="bg-muted/30 font-semibold text-foreground">
                    <td className="sticky left-0 z-10 bg-muted/30 px-3 py-2 text-left">
                      <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: cat.color }} /> {cat.nameTh}</span>
                    </td>
                    <td />
                    {catMonthTotals.map((v, i) => <td key={i} className="px-1.5 py-2 tabular-nums">{v ? v.toLocaleString() : "–"}</td>)}
                    {hasAnyRequested && <td className="px-3 py-2 tabular-nums text-muted-foreground">{catRequested ? formatCurrency(catRequested) : "–"}</td>}
                    <td className="px-3 py-2 tabular-nums text-primary">{catYear ? formatCurrency(catYear) : "–"}</td>
                    <td />
                  </tr>
                  {items.map((r) => (
                    <tr key={r.id} className="border-t border-border/40 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)]">
                      <td className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left">
                        <input
                          value={r.name}
                          onChange={(e) => editName(r.id, e.target.value)}
                          onBlur={() => saveRow(r)}
                          disabled={locked && !canApprove}
                          aria-label="ชื่อรายการ"
                          className="w-full min-w-[180px] rounded bg-transparent px-1 py-0.5 text-left text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <span className={cn("rounded px-1.5 py-0.5 text-2xs font-medium", r.capex === "capex" ? "bg-violet/10 text-violet" : "bg-warm/10 text-warm")}>{r.capex === "capex" ? "CAPEX" : "OPEX"}</span>
                      </td>
                      {MK.map((k) => (
                        <td key={k} className="px-0.5 py-1">
                          <input
                            inputMode="numeric"
                            value={r.months[k] ? r.months[k].toLocaleString() : ""}
                            onChange={(e) => editCell(r.id, k, e.target.value)}
                            onBlur={() => saveRow(r)}
                            disabled={locked && !canApprove}
                            placeholder="–"
                            aria-label={`${r.name} เดือน ${MONTH_LABELS[MK.indexOf(k)]}`}
                            className="w-16 rounded bg-transparent px-1 py-0.5 text-right tabular-nums text-foreground placeholder:text-muted-foreground/40 hover:bg-foreground/[0.04] focus:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-60"
                          />
                        </td>
                      ))}
                      {hasAnyRequested && <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{r.requestedTotal !== null ? formatCurrency(r.requestedTotal) : "–"}</td>}
                      <td className="px-3 py-1.5 font-semibold tabular-nums text-foreground">{formatCurrency(rowTotal(r))}</td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center justify-center gap-0.5">
                          <button type="button" disabled={locked && !canApprove} aria-label="เติมค่าเท่ากันทุกเดือน" title="เติมค่าแรกลงทุกเดือน" onClick={() => setConfirmFill(r)} className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-40"><Copy className="h-3.5 w-3.5" /></button>
                          <button type="button" disabled={locked && !canApprove} aria-label={`ลบรายการ ${r.name}`} title="ลบ" onClick={() => setConfirmDel(r)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 disabled:pointer-events-none disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
            {rows.length === 0 && (
              <tbody><tr><td colSpan={16} className="px-4 py-10 text-center text-muted-foreground">ยังไม่มีรายการงบ — กด “เพิ่มรายการ”</td></tr></tbody>
            )}
          <tfoot>
            <tr className="border-t-2 border-primary/30 bg-primary/[0.06] font-bold text-foreground">
              <td className="sticky left-0 z-10 bg-primary/[0.06] px-3 py-2.5 text-left">รวมทั้งสิ้น</td>
              <td />
              {monthTotals.map((v, i) => <td key={i} className="px-1.5 py-2.5 tabular-nums">{v ? v.toLocaleString() : "–"}</td>)}
              {hasAnyRequested && <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{grandRequested ? formatCurrency(grandRequested) : "–"}</td>}
              <td className="px-3 py-2.5 tabular-nums text-primary">{formatCurrency(grand)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </Card>
      <p className="text-xs text-muted-foreground">
        CAPEX = รายจ่ายลงทุน · OPEX = รายจ่ายดำเนินงาน · แก้ค่าในช่องแล้วคลิกที่อื่นเพื่อบันทึกอัตโนมัติ
        {hasAnyRequested && " · “ขอไว้” = ยอดที่ส่งขออนุมัติครั้งล่าสุด แช่แข็งไว้ตอนกดจัดทำ ไม่ขยับตามที่แก้ต่อ"}
      </p>

      {addOpen && <AddLineDialog year={year} categories={categories} onClose={() => setAddOpen(false)} onAdded={(row) => { setRows((prev) => [...prev, row]); setAddOpen(false); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ลบรายการงบ</DialogTitle>
            <DialogDescription>ลบ “{confirmDel?.name}” ออกจากแผนงบ {year}? กู้คืนไม่ได้</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmFill} onOpenChange={(v) => !v && setConfirmFill(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Copy className="h-4 w-4" /> เติมค่าเท่ากันทุกเดือน</DialogTitle>
            <DialogDescription>
              เอายอด {confirmFill ? formatCurrency(confirmFill.months.m01 || 0) : ""} (ม.ค.) ไปแทนที่ทั้ง 12 เดือนของ “{confirmFill?.name}” — ทับค่าที่กรอกไว้เดิมทั้งหมด กู้คืนไม่ได้
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmFill(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} onClick={() => confirmFill && fillAll(confirmFill, confirmFill.months.m01 || 0)}>เติมทุกเดือน</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {changeOpen && (
        <RequestChangeDialog year={year} onClose={() => setChangeOpen(false)} onSaved={() => { setChangeOpen(false); router.refresh(); }} />
      )}
    </div>
  );
}

function RequestChangeDialog({ year, onClose, onSaved }: { year: number; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, startSaving] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(reason !== "", confirm);
  const applyClose = (o: boolean) => { if (!o) onClose(); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) { setError("กรุณาระบุเหตุผลที่ต้องแก้ไข"); return; }
    setError(undefined);
    startSaving(async () => {
      const res = await requestPlanChange(year, reason.trim());
      if (res.ok) { toast.success("ส่งคำขอแก้ไขแล้ว"); onSaved(); }
      else toast.error(res.error ?? "ส่งคำขอไม่สำเร็จ");
    });
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, applyClose); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>ขอแก้ไขแผนงบปีงบ {year}</DialogTitle>
          <DialogDescription>ผู้มีสิทธิ์อนุมัติงบจะเห็นคำขอนี้ที่หน้า “คำขอแก้ไข”</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <Field label="เหตุผลที่ต้องแก้ไข" required error={error} id="f-reason">
            <Textarea value={reason} onChange={(e) => { setReason(e.target.value); if (error) setError(undefined); }} rows={3} placeholder="เช่น ต้องเพิ่มงบหมวดเครือข่ายอีก 50,000 บาท" autoFocus />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyClose)} disabled={saving}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={saving}>ส่งคำขอ</Button>
          </DialogFooter>
        </form>
      </DialogContent>
      {confirmDialog}
    </Dialog>
  );
}

function AddLineDialog({ year, categories, onClose, onAdded }: { year: number; categories: Cat[]; onClose: () => void; onAdded: (r: Row) => void }) {
  const initialCategoryId = categories[0]?.id ?? 0;
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [name, setName] = useState("");
  const [capex, setCapex] = useState<BudgetCapex>("capex");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const isDirty = categoryId !== initialCategoryId || name !== "" || capex !== "capex";
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError("กรุณาระบุชื่อรายการ"); return; }
    setError(undefined);
    setSaving(true);
    const res = await upsertBudgetLine({ fiscalYearBE: year, categoryId, name: name.trim(), capex, months: {} });
    setSaving(false);
    if (res.ok && res.id) onAdded({ id: res.id, categoryId, name: name.trim(), capex, months: Object.fromEntries(MK.map((k) => [k, 0])) as Record<MonthKey, number>, requestedTotal: null });
    else toast.error(res.error ?? "เพิ่มไม่สำเร็จ");
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => { if (saving) return; guardClose(v, (ok) => { if (!ok) onClose(); }); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>เพิ่มรายการงบ</DialogTitle>
          <DialogDescription>เพิ่มแถวใหม่ในแผนงบปี {year} แล้วกรอกยอดรายเดือนในตาราง</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <Field label="หมวด">
            <Select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
            </Select>
          </Field>
          <Field label="ชื่อรายการ" required error={error} id="f-name">
            <Input value={name} onChange={(e) => { setName(e.target.value); if (error) setError(undefined); }} placeholder="เช่น เครื่องคอมพิวเตอร์ SERVER" />
          </Field>
          <Field label="ประเภท">
            <Select value={capex} onChange={(e) => setCapex(e.target.value as BudgetCapex)}>
              <option value="capex">CAPEX — รายจ่ายลงทุน</option>
              <option value="opex">OPEX — รายจ่ายดำเนินงาน</option>
            </Select>
          </Field>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, (ok) => { if (!ok) onClose(); })} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={saving}>เพิ่ม</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
