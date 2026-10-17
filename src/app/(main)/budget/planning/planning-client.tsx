"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Copy, Check, FilePenLine, Lock, ArrowRight } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import { NxFx } from "@/components/nx/nx-fx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatCurrency, formatDate, formatTime } from "@/lib/utils";
import { upsertBudgetLine, deleteBudgetLine, setBudgetPlanStatus, requestPlanChange } from "@/lib/actions/budget";
import type { BudgetCapex, BudgetDocStatus } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

const MK = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;
type MonthKey = (typeof MK)[number];
const MONTH_LABELS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

const STATUS_STEPS: { key: BudgetDocStatus; label: string }[] = [
  { key: "draft", label: "ร่าง" },
  { key: "submitted", label: "จัดทำ" },
  { key: "reviewing", label: "ตรวจสอบ" },
  { key: "approved", label: "อนุมัติ" },
];

/** สิ่งที่จะเกิดเมื่อส่งต่อจากขั้นนี้ — แสดงข้างปุ่ม "ส่งต่อขั้น…" */
const STEP_NOTE: Record<BudgetDocStatus, string> = {
  draft: "กด “จัดทำ” แล้วระบบจะจดยอดของทุกรายการไว้เป็น “ยอดที่ขอ”",
  submitted: "ส่งให้ผู้ตรวจสอบดูตัวเลขก่อนอนุมัติ",
  reviewing: "อนุมัติแล้วแผนจะถูกล็อก แก้ได้เฉพาะผู้มีสิทธิ์อนุมัติงบ",
  approved: "แผนถูกล็อกแล้ว ถ้าต้องแก้ให้ยื่นคำขอแก้ไข",
};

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
  // เวลาที่บันทึกสำเร็จล่าสุด — เดิมบันทึกตอนออกจากช่องโดยไม่บอกอะไรเลย คนกรอกไม่รู้ว่าเข้าหรือยัง
  const [savedAt, setSavedAt] = useState<string | null>(null);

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
      if (res.ok) setSavedAt(formatTime(new Date()));
      else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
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
      if (res.ok) setSavedAt(formatTime(new Date()));
      else { toast.error(res.error ?? "บันทึกไม่สำเร็จ"); router.refresh(); }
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
  const readOnly = locked && !canApprove;
  const nextStep = STATUS_STEPS[statusIdx + 1];
  const capexTotal = rows.filter((r) => r.capex === "capex").reduce((s, r) => s + rowTotal(r), 0);
  const monthMax = Math.max(...monthTotals, 1);

  // ช่องกรอกของรายการ — ใช้ทั้งในตาราง (จอกว้าง) และบัตร (จอแคบ) ข้อมูลและการบันทึกชุดเดียวกัน
  const nameInput = (r: Row) => (
    <input
      value={r.name}
      onChange={(e) => editName(r.id, e.target.value)}
      onBlur={() => saveRow(r)}
      disabled={readOnly}
      aria-label="ชื่อรายการ"
      className="nxbp-cell nm"
    />
  );
  const monthInput = (r: Row, k: MonthKey) => (
    <input
      inputMode="numeric"
      value={r.months[k] ? r.months[k].toLocaleString() : ""}
      onChange={(e) => editCell(r.id, k, e.target.value)}
      onBlur={() => saveRow(r)}
      disabled={readOnly}
      placeholder="–"
      aria-label={`${r.name} เดือน ${MONTH_LABELS[MK.indexOf(k)]}`}
      className="nxbp-cell"
    />
  );
  const rowActions = (r: Row) => (
    <>
      <button type="button" className="nxbg-ib" disabled={readOnly} aria-label={`เติมยอดของ ม.ค. ลงทุกเดือนของ ${r.name}`} title="เติมยอดของ ม.ค. ลงทุกเดือน" onClick={() => setConfirmFill(r)}><Copy aria-hidden /></button>
      <button type="button" className="nxbg-ib del" disabled={readOnly} aria-label={`ลบรายการ ${r.name}`} title="ลบรายการ" onClick={() => setConfirmDel(r)}><Trash2 aria-hidden /></button>
    </>
  );
  const capexTag = (r: Row) => <span className="nxbg-tag">{r.capex === "capex" ? "CAPEX" : "OPEX"}</span>;

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          {readOnly && (
            <div className="nxbg-banner">
              <span className="nxbg-tone warn">แผนงบปี {year} อนุมัติแล้ว</span>
              <span>แก้ไขรายการได้เฉพาะผู้มีสิทธิ์อนุมัติงบ ถ้าต้องแก้ให้ยื่นคำขอแก้ไข</span>
            </div>
          )}
          {pendingChange && (
            <div className="nxbg-banner">
              <span className="nxbg-tone warn">คำขอแก้ไขที่รอพิจารณา</span>
              <span>{pendingChange.reason}</span>
              <small>โดย {pendingChange.requestedByEmail} · {formatDate(pendingChange.requestedAt)}</small>
            </div>
          )}

          <div className="nxbp-top">
            <section className="nx-card">
              <div className="nxbg-head">
                <h2>ขั้นของเอกสารแผนงบ</h2>
                {locked && <span className="nxbg-tone ok"><Lock width={14} height={14} aria-hidden /> ล็อกแล้ว</span>}
              </div>
              <ol className="nxbp-steps">
                {STATUS_STEPS.map((s, i) => (
                  <li key={s.key} className={cn(i <= statusIdx && "done", i === statusIdx && "cur")}>
                    {/* ล็อกแล้วและไม่มีสิทธิ์อนุมัติ — กดขั้นเดิมก็โดน server ปฏิเสธอยู่ดี จึงปิดปุ่มไว้ให้เห็นแค่สถานะ (wayfinder ticket #13) */}
                    <button type="button" className="nxbp-step" disabled={pending || readOnly} onClick={() => changeStatus(s.key)} aria-current={s.key === status ? "step" : undefined}>
                      <i>{i < statusIdx ? <Check width={14} height={14} aria-hidden /> : i + 1}</i>{s.label}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="nxbp-next">
                <p>{STEP_NOTE[status]}</p>
                {readOnly ? (
                  pendingChange
                    ? <span className="nxbg-tone warn">มีคำขอแก้ไขรอพิจารณา</span>
                    : <button type="button" className="nxbg-btn" onClick={() => setChangeOpen(true)} disabled={pending}><FilePenLine aria-hidden /> ขอแก้ไขแผนงบ</button>
                ) : nextStep ? (
                  <button type="button" className="nxbg-btn" onClick={() => changeStatus(nextStep.key)} disabled={pending}>ส่งต่อขั้น “{nextStep.label}” <ArrowRight aria-hidden /></button>
                ) : null}
              </div>
            </section>
            <section className="nx-card">
              <div className="nxbp-sum">
                <div>
                  <h2>รวมงบทั้งปี {year}</h2>
                  <p className="nx-big">{formatCurrency(grand)}</p>
                </div>
                <div className="nxbp-bars" role="img" aria-label={`ยอดแผนรายเดือน ${MONTH_LABELS.map((m, i) => `${m} ${formatCurrency(monthTotals[i])}`).join(" ")}`}>
                  {monthTotals.map((v, i) => <i key={i} className={v ? undefined : "z"} style={{ height: `${v ? Math.max(8, (v / monthMax) * 100) : 4}%` }} />)}
                </div>
                <p className="nxbp-kv">
                  <span><b>{rows.length}</b> รายการ</span>
                  <span>CAPEX <b>{formatCurrency(capexTotal)}</b></span>
                  <span>OPEX <b>{formatCurrency(grand - capexTotal)}</b></span>
                  {hasAnyRequested && <span>ขอไว้ <b>{formatCurrency(grandRequested)}</b></span>}
                </p>
              </div>
            </section>
          </div>

          <div className="nxbg-tools">
            <div className="nxbg-chips" role="group" aria-label="กรองตามหมวด">
              <button type="button" className="nxbg-chip" aria-pressed={catFilter === "all"} onClick={() => setCatFilter("all")}>ทั้งหมด <b>{rows.length}</b></button>
              {categories.map((c) => (
                <button key={c.id} type="button" className="nxbg-chip" aria-pressed={catFilter === c.id} onClick={() => setCatFilter(c.id)}>
                  {c.nameTh} <b>{rows.filter((r) => r.categoryId === c.id).length}</b>
                </button>
              ))}
            </div>
            <span className="flex flex-wrap items-center gap-3">
              <span className="nxbp-saved" aria-live="polite">{pending ? "กำลังบันทึก…" : savedAt ? `บันทึกแล้ว ${savedAt} น.` : "แก้ตัวเลขแล้วออกจากช่อง = บันทึกเอง"}</span>
              <button type="button" className="nxbg-btn solid" onClick={() => setAddOpen(true)} disabled={readOnly} title={readOnly ? "แผนอนุมัติแล้ว — ต้องยื่นคำขอแก้ไขก่อนถึงจะเพิ่มรายการได้" : undefined}><Plus aria-hidden /> เพิ่มรายการ</button>
            </span>
          </div>

          <section className="nx-card nxbp-grid nx-still">
            {/* จอกว้าง: ตาราง รายการ × 12 เดือน (เลื่อนแนวนอนในกรอบ คอลัมน์ชื่อเกาะซ้าย) */}
            <div className="nxbp-scroll" tabIndex={0} role="group" aria-label="ตารางแผนงบ เลื่อนแนวนอนได้">
              <table className="nxbp-tbl">
                <thead>
                  <tr>
                    <th scope="col">รายการ</th>
                    <th scope="col" style={{ textAlign: "center" }}>ประเภท</th>
                    {MONTH_LABELS.map((m) => <th key={m} scope="col">{m}</th>)}
                    {hasAnyRequested && <th scope="col" title="ยอดที่เคยส่งขออนุมัติ — จดไว้ตอนกดจัดทำ ไม่ทับเองแม้แก้ตัวเลขต่อ">ขอไว้</th>}
                    <th scope="col">{hasAnyRequested ? "อนุมัติ/ปัจจุบัน" : "รวมทั้งปี"}</th>
                    <th scope="col"><span className="nx-sr">จัดการ</span></th>
                  </tr>
                </thead>
                {groups.map(({ cat, items }) => {
                  const catMonthTotals = MK.map((k) => items.reduce((s, r) => s + (r.months[k] || 0), 0));
                  const catYear = items.reduce((s, r) => s + rowTotal(r), 0);
                  const catRequested = items.reduce((s, r) => s + (r.requestedTotal ?? 0), 0);
                  return (
                    <tbody key={cat.id}>
                      <tr className="cat">
                        <td>{cat.nameTh}</td>
                        <td />
                        {catMonthTotals.map((v, i) => <td key={i} className={v ? undefined : "dim"}>{v ? v.toLocaleString() : "–"}</td>)}
                        {hasAnyRequested && <td className="dim">{catRequested ? formatCurrency(catRequested) : "–"}</td>}
                        <td>{catYear ? formatCurrency(catYear) : "–"}</td>
                        <td />
                      </tr>
                      {items.map((r) => (
                        <tr key={r.id}>
                          <td>{nameInput(r)}</td>
                          <td style={{ textAlign: "center" }}>{capexTag(r)}</td>
                          {MK.map((k) => <td key={k}>{monthInput(r, k)}</td>)}
                          {hasAnyRequested && <td className="tot req">{r.requestedTotal !== null ? formatCurrency(r.requestedTotal) : "–"}</td>}
                          <td className="tot">{formatCurrency(rowTotal(r))}</td>
                          <td className="act">{rowActions(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  );
                })}
                <tfoot>
                  <tr>
                    <td>รวมทั้งสิ้น</td>
                    <td />
                    {monthTotals.map((v, i) => <td key={i}>{v ? v.toLocaleString() : "–"}</td>)}
                    {hasAnyRequested && <td className="req">{grandRequested ? formatCurrency(grandRequested) : "–"}</td>}
                    <td>{formatCurrency(grand)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            {/* จอแคบ: รายการละบัตร ช่อง 12 เดือนกรอกได้โดยไม่ต้องเลื่อนแนวนอน */}
            <div className="nxbp-cards">
              {groups.map(({ cat, items }) => (
                <div key={cat.id}>
                  <div className="nxbp-cardhd">{cat.nameTh}<span>{items.length} รายการ · {formatCurrency(items.reduce((s, r) => s + rowTotal(r), 0))}</span></div>
                  {items.map((r) => (
                    <div key={r.id} className="nxbp-line">
                      <div className="nxbp-lh">{nameInput(r)}{capexTag(r)}</div>
                      <div className="nxbp-lm">{MK.map((k, i) => <label key={k}>{MONTH_LABELS[i]}{monthInput(r, k)}</label>)}</div>
                      <div className="nxbp-lf">
                        <span>รวมทั้งปี <b>{formatCurrency(rowTotal(r))}</b>{r.requestedTotal !== null ? ` · ขอไว้ ${formatCurrency(r.requestedTotal)}` : ""}</span>
                        <span>{rowActions(r)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
              <div className="nxbp-cardhd sum">รวมทั้งสิ้น<span>{formatCurrency(grand)}</span></div>
            </div>
            {rows.length === 0 && <p className="nxbg-empty">ยังไม่มีรายการงบ — กด “เพิ่มรายการ”</p>}
          </section>
          <p className="nx-note">
            CAPEX = รายจ่ายลงทุน · OPEX = รายจ่ายดำเนินงาน
            {hasAnyRequested && " · “ขอไว้” = ยอดที่ส่งขออนุมัติครั้งล่าสุด จดไว้ตอนกดจัดทำ ไม่ขยับตามที่แก้ต่อ"}
          </p>
        </div>
      </div>

      {addOpen && <AddLineDialog year={year} categories={categories} onClose={() => setAddOpen(false)} onAdded={(row) => { setRows((prev) => [...prev, row]); setAddOpen(false); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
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
        <DialogContent className={`${NX_DLG} max-w-sm`}>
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
      <DialogContent className={`${NX_DLG} max-w-md`}>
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
      <DialogContent className={`${NX_DLG} max-w-md`}>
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
