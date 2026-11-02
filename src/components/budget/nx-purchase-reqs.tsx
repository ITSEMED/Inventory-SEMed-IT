"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import "@/styles/nx-theme.css";
import "./nx-budget-spend.css";
import { NxFx } from "@/components/nx/nx-fx";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useConfirm, usePrompt } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { focusFirstError } from "@/lib/focus-first-error";
import { formatCurrency, formatDate } from "@/lib/utils";
import { lineAmount, lineStatus, minEditableQty, pendingQty, reqSummary, validateLineResult, type ReqLineStatus } from "@/lib/budget/purchase-req.pure";
import {
  clearPurchaseReqRejection, deletePurchaseReq, recordPurchaseReqLine, rejectOpenPurchaseReqLines, rejectPurchaseReqLine, savePurchaseReq,
} from "@/lib/actions/purchase-reqs";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * ทะเบียน PR ถึงฝ่ายจัดซื้อ — ธีม nx แบบ A "แฟ้มติดตาม PR" (docs/mockups/budget-purchase-req-nx-minimal.src.html · ADR 0027)
 * ตรงกับฟอร์ม FM-PC-01: ไม่มีราคาบนใบ (กรอกตอนได้ของ) · เลขใบเว้นว่างได้ · เลข PO อยู่รายรายการ
 * ลงผลในหน้าต่าง ไม่ใช่ในแถวแบบ mockup เพราะ DatePicker/Field เป็น Tailwind ซึ่งเสียหน้าตาใต้ .nasx
 */

export type ReqLine = {
  id: number; lineNo: number; itemName: string; quantity: number; unit: string | null; receivedQty: number; rejectedQty: number;
  unitPrice: number | null; receivedDate: string | null; poNo: string | null; rejectReason: string | null;
};
export type ReqRow = { id: number; prNo: string | null; requestDate: string; kind: "goods" | "service"; categoryId: number; categoryName: string; note: string | null; lines: ReqLine[] };
type Cat = { id: number; nameTh: string };

const PAGE = 20;
const TAG: Record<ReqLineStatus, string> = { waiting: "ยังไม่ได้", partial: "ได้บางส่วน", done: "ได้ของแล้ว", rejected: "ถูกปฏิเสธ" };
const titleOf = (r: ReqRow) => r.prNo || "ยังไม่มีเลขใบ";
const tagOf = (l: ReqLine) => {
  const st = lineStatus(l);
  if (st === "partial") return `ได้ ${l.receivedQty} / ${l.quantity}`;
  if (st === "done" && l.rejectedQty > 0) return `ได้ ${l.receivedQty} ปฏิเสธ ${l.rejectedQty}`;
  return TAG[st];
};

export function NxPurchaseReqs({ year, rows, categories, todayISO, canCreate, canUpdate, canDelete }: {
  year: number; rows: ReqRow[]; categories: Cat[]; todayISO: string; canCreate: boolean; canUpdate: boolean; canDelete: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const [shownCount, setShownCount] = useState(PAGE);
  const [edit, setEdit] = useState<ReqRow | "new" | null>(null);
  const [record, setRecord] = useState<ReqLine | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { prompt, dialog: promptDialog } = usePrompt();

  const sums = useMemo(() => new Map(rows.map((r) => [r.id, reqSummary(r.lines)])), [rows]);
  const opens = rows.filter((r) => sums.get(r.id)?.isOpen).length;
  const amount = rows.reduce((s, r) => s + (sums.get(r.id)?.amount ?? 0), 0);
  const unpriced = rows.reduce((s, r) => s + (sums.get(r.id)?.unpriced ?? 0), 0);

  const q = query.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    const open = sums.get(r.id)?.isOpen;
    if (filter === "open" && !open) return false;
    if (filter === "done" && open) return false;
    if (!q) return true;
    return (r.prNo ?? "").toLowerCase().includes(q) || r.lines.some((l) => l.itemName.toLowerCase().includes(q) || (l.poNo ?? "").toLowerCase().includes(q));
  });
  const current = filtered.find((r) => r.id === sel) ?? filtered[0] ?? null;

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (res.ok) { toast.success(success); router.refresh(); }
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  async function reject(l: ReqLine) {
    const reason = await prompt({ title: `ปฏิเสธ ${pendingQty(l)}${l.unit ? ` ${l.unit}` : ""}`, description: l.itemName, label: "เหตุผลที่ถูกปฏิเสธ", placeholder: "เช่น เกินงบ / ของเลิกผลิต / ให้ใช้รุ่นอื่นแทน", confirmLabel: "ยืนยันปฏิเสธ" });
    if (reason == null) return;
    await run(() => rejectPurchaseReqLine(l.id, reason), "บันทึกการปฏิเสธแล้ว");
  }

  async function rejectAll(r: ReqRow, count: number) {
    const reason = await prompt({ title: `ปฏิเสธ ${count} รายการที่ค้าง`, description: titleOf(r), label: "เหตุผล (ใช้กับทุกรายการที่ค้าง)", placeholder: "เช่น ผู้อนุมัติให้ชะลอไปไตรมาสหน้า", confirmLabel: "ยืนยันปฏิเสธ" });
    if (reason == null) return;
    await run(() => rejectOpenPurchaseReqLines(r.id, reason), "บันทึกการปฏิเสธแล้ว");
  }

  async function remove(r: ReqRow) {
    const ok = await confirm({ title: "ลบใบ PR", description: `ลบ ${titleOf(r)} (${r.lines.length} รายการ) ยอดของใบนี้จะหายจากสรุปรายเดือน กู้คืนได้จากถังขยะ`, confirmLabel: "ลบใบ", tone: "destructive" });
    if (!ok) return;
    setSel(null);
    await run(() => deletePurchaseReq(r.id), "ลบใบแล้ว");
  }

  const chip = (k: typeof filter, label: string, val: number) => (
    <button type="button" className="nxpr-chip" aria-pressed={filter === k} onClick={() => { setFilter(k); setShownCount(PAGE); }}>
      <span>{label}</span><b>{val.toLocaleString("th-TH")} ใบ</b>
    </button>
  );

  const sum = current ? sums.get(current.id) : undefined;
  return (
    <div className="nasx">
      <NxFx />
      <div className="nxpr">
        <div className="nxpr-head">
          <div className="nxpr-q"><input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setShownCount(PAGE); }} placeholder="ค้นหาเลขใบ ชื่อรายการ หรือเลข PO" aria-label="ค้นหาใบ PR" /></div>
          {canCreate && <button type="button" className="nxpr-add" onClick={() => setEdit("new")}>+ ลงใบ PR ใหม่</button>}
        </div>

        {rows.length === 0 ? (
          <div className="nxpr-card nxpr-empty">ยังไม่มีใบ PR ปีงบ {year} — กด &quot;ลงใบ PR ใหม่&quot; เมื่อส่งใบให้ฝ่ายจัดซื้อ แล้วกลับมาลงว่าได้ของอะไรบ้าง</div>
        ) : (
          <>
            <div className="nxpr-sum">
              {chip("all", "ใบ PR ทั้งหมด", rows.length)}
              {chip("open", "ยังมีของค้าง", opens)}
              {chip("done", "จบแล้ว", rows.length - opens)}
              <div className="nxpr-chip static">
                <span>ได้ของแล้วจากใบปีนี้</span><b>{formatCurrency(amount)}</b>
                {unpriced > 0 && <span className="warn">ยังไม่ใส่ราคา {unpriced} รายการ</span>}
              </div>
            </div>
            <div className="nxpr-body">
              <div className="nxpr-card nxpr-list">
                {filtered.length === 0 && <div className="nxpr-empty">ไม่มีใบตามตัวกรองนี้</div>}
                {filtered.slice(0, shownCount).map((r) => {
                  const s = sums.get(r.id)!;
                  return (
                    <button key={r.id} type="button" className="nxpr-it" aria-current={current?.id === r.id} onClick={() => setSel(r.id)}>
                      <span className="r"><span>{titleOf(r)}</span><i>{s.isOpen ? "มีของค้าง" : "จบแล้ว"}</i></span>
                      <small>{formatDate(r.requestDate)} · {r.categoryName}</small>
                      <small>{s.total} รายการ · ได้ของ {s.received} · ค้าง {s.open}{s.rejected ? ` · ปฏิเสธ ${s.rejected}` : ""}</small>
                      <span className="nxpr-track" aria-hidden><i className="g" style={{ width: `${(s.received / s.total) * 100}%` }} /><i className="x" style={{ width: `${(s.rejected / s.total) * 100}%` }} /></span>
                    </button>
                  );
                })}
                {filtered.length > shownCount && <button type="button" className="nxpr-more" onClick={() => setShownCount((n) => n + PAGE)}>แสดงเพิ่ม (เหลือ {filtered.length - shownCount} ใบ)</button>}
              </div>

              {current && sum && (
                <div className="nxpr-card nxpr-det">
                  <div className="nxpr-dh">
                    <div>
                      <h3>{titleOf(current)}</h3>
                      <small>ส่งจัดซื้อ {formatDate(current.requestDate)} · {current.kind === "service" ? "บริการ/ว่าจ้าง" : "สินค้า"} · หมวด {current.categoryName}</small>
                      {current.note && <small>{current.note}</small>}
                    </div>
                    <div className="t">ได้ของแล้ว<b>{formatCurrency(sum.amount)}</b></div>
                  </div>
                  {sum.unpriced > 0 && <div className="nxpr-why warn">ได้ของแล้ว {sum.unpriced} รายการแต่ยังไม่ใส่ราคา ยอดนี้จึงยังต่ำกว่าจริง</div>}
                  {current.lines.map((l) => {
                    const rest = pendingQty(l), st = lineStatus(l);
                    return (
                      <div key={l.id} className="nxpr-ln">
                        <div className="nxpr-l1">
                          <span>
                            {l.lineNo}. {l.itemName}
                            <small>
                              ขอ {l.quantity}{l.unit ? ` ${l.unit}` : ""}
                              {l.receivedQty > 0 && l.unitPrice != null ? ` · ได้ ${l.receivedQty} × ${formatCurrency(l.unitPrice)} = ${formatCurrency(lineAmount(l))}` : ""}
                              {l.receivedDate ? ` · ได้ของ ${formatDate(l.receivedDate)}` : ""}
                              {l.poNo ? ` · PO ${l.poNo}` : ""}
                            </small>
                          </span>
                          <span className={`nxpr-tag ${st}`}>{tagOf(l)}</span>
                        </div>
                        {l.rejectedQty > 0 && <div className="nxpr-why">เหตุผลที่ปฏิเสธ: {l.rejectReason}</div>}
                        {canUpdate && (
                          <div className="nxpr-act">
                            <button type="button" disabled={busy} aria-label={`ลงผล ${l.itemName}`} onClick={() => setRecord(l)}>{l.receivedQty || l.rejectedQty ? "แก้ผล" : "ลงผล"}</button>
                            {rest > 0 && (
                              <>
                                <button type="button" disabled={busy} aria-label={`ได้ครบ ${l.itemName}`} onClick={() => run(() => recordPurchaseReqLine({ id: l.id, receivedQty: l.quantity - l.rejectedQty, unitPrice: l.unitPrice, receivedDate: l.receivedDate, poNo: l.poNo }), "บันทึกแล้ว")}>ได้ครบ {l.quantity - l.rejectedQty}</button>
                                <button type="button" disabled={busy} aria-label={`ปฏิเสธ ${l.itemName}`} onClick={() => reject(l)}>ปฏิเสธ {rest}</button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div className="nxpr-foot">
                    <span>ทั้งหมด <b>{sum.total} รายการ</b></span><span>ได้ของ <b>{sum.received}</b></span><span>ยังค้าง <b>{sum.open}</b></span><span>ถูกปฏิเสธ <b>{sum.rejected}</b></span>
                  </div>
                  {(canUpdate || canDelete) && (
                    <div className="nxpr-act">
                      {canUpdate && <button type="button" disabled={busy} onClick={() => setEdit(current)}>แก้ใบ</button>}
                      {canUpdate && sum.open > 0 && <button type="button" disabled={busy} onClick={() => rejectAll(current, sum.open)}>ปฏิเสธทุกรายการที่ค้าง</button>}
                      {canDelete && <button type="button" disabled={busy} onClick={() => remove(current)}>ลบใบ</button>}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {edit && <ReqDialog row={edit === "new" ? null : edit} categories={categories} todayISO={todayISO} onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); if (id) setSel(id); router.refresh(); }} />}
      {record && <RecordDialog line={record} todayISO={todayISO} onClose={() => setRecord(null)} onSaved={() => { setRecord(null); router.refresh(); }} />}
      {confirmDialog}
      {promptDialog}
    </div>
  );
}

function RecordDialog({ line, todayISO, onClose, onSaved }: { line: ReqLine; todayISO: string; onClose: () => void; onSaved: () => void }) {
  const initial = { qty: String(line.receivedQty), price: line.unitPrice == null ? "" : String(line.unitPrice), date: line.receivedDate?.slice(0, 10) ?? "", po: line.poNo ?? "" };
  const [qty, setQty] = useState(initial.qty);
  const [price, setPrice] = useState(initial.price);
  const [date, setDate] = useState(initial.date);
  const [po, setPo] = useState(initial.po);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();
  const dirty = qty !== initial.qty || price !== initial.price || date !== initial.date || po !== initial.po;
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const max = line.quantity - line.rejectedQty;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const receivedQty = Number(qty);
    const unitPrice = price.trim() === "" ? null : Number(price.replace(/,/g, ""));
    const errs = validateLineResult({ quantity: line.quantity, rejectedQty: line.rejectedQty, receivedQty, unitPrice });
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setSaving(true);
    const res = await recordPurchaseReqLine({ id: line.id, receivedQty, unitPrice, receivedDate: date || null, poNo: po });
    setSaving(false);
    if (res.ok) { toast.success("บันทึกแล้ว"); onSaved(); return; }
    if (res.fieldErrors) setErrors(res.fieldErrors);
    toast.error(res.error);
  }

  async function clearRejection() {
    setSaving(true);
    const res = await clearPurchaseReqRejection(line.id);
    setSaving(false);
    if (res.ok) { toast.success("ล้างการปฏิเสธแล้ว"); onSaved(); } else toast.error(res.error);
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, (o) => { if (!o) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} max-w-lg`}>
          <DialogHeader>
            <DialogTitle>ลงผลรายการ</DialogTitle>
            <DialogDescription>{line.itemName} · ขอ {line.quantity}{line.unit ? ` ${line.unit}` : ""}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="จำนวนที่ได้" required error={errors.receivedQty} id="f-receivedQty" hint={`ได้สูงสุด ${max}`}>
                  <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
                </Field>
                <Field label="ราคาต่อหน่วย (รวม VAT)" error={errors.unitPrice} id="f-unitPrice" hint="เว้นว่างได้ ใส่ทีหลังได้">
                  <Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
                </Field>
                <Field label="วันที่ได้ของ" error={errors.receivedDate} id="f-receivedDate" hint="ยอดเข้าเดือนนี้ · เว้นว่าง = วันนี้">
                  <DatePicker value={date} onChange={setDate} max={todayISO} placeholder="วันนี้" />
                </Field>
                <Field label="เลขที่ PO" hint="เว้นว่างได้">
                  <Input value={po} onChange={(e) => setPo(e.target.value)} maxLength={60} />
                </Field>
              </div>
              {line.rejectedQty > 0 && (
                <div className="grid gap-2 text-sm">
                  <span>ถูกปฏิเสธ {line.rejectedQty}: {line.rejectReason}</span>
                  <Button type="button" variant="outline" onClick={clearRejection} disabled={saving}>ล้างการปฏิเสธ</Button>
                </div>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => guardClose(false, (o) => { if (!o) onClose(); })} disabled={saving}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={saving}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {dialog}
    </>
  );
}

type DraftLine = { key: number; id?: number; itemName: string; quantity: string; unit: string; min: number; locked: boolean };

function ReqDialog({ row, categories, todayISO, onClose, onSaved }: { row: ReqRow | null; categories: Cat[]; todayISO: string; onClose: () => void; onSaved: (id?: number) => void }) {
  const nextKey = useRef(1);
  const blank = (): DraftLine => ({ key: nextKey.current++, itemName: "", quantity: "1", unit: "", min: 1, locked: false });
  const [initial] = useState(() => ({
    prNo: row?.prNo ?? "", date: row?.requestDate.slice(0, 10) ?? todayISO, kind: row?.kind ?? "goods" as "goods" | "service",
    categoryId: row?.categoryId ?? categories[0]?.id ?? 0, note: row?.note ?? "",
    lines: row ? row.lines.map((l): DraftLine => ({ key: nextKey.current++, id: l.id, itemName: l.itemName, quantity: String(l.quantity), unit: l.unit ?? "", min: minEditableQty(l), locked: l.receivedQty > 0 || l.rejectedQty > 0 })) : [blank()],
  }));
  const [prNo, setPrNo] = useState(initial.prNo);
  const [date, setDate] = useState(initial.date);
  const [kind, setKind] = useState(initial.kind);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [note, setNote] = useState(initial.note);
  const [lines, setLines] = useState(initial.lines);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog } = useConfirm();
  const dirty = prNo !== initial.prNo || date !== initial.date || kind !== initial.kind || categoryId !== initial.categoryId || note !== initial.note || JSON.stringify(lines) !== JSON.stringify(initial.lines);
  const guardClose = useUnsavedChangesGuard(dirty, confirm);
  const setLine = (key: number, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!date) errs.date = "กรุณาระบุวันที่ส่งจัดซื้อ";
    lines.forEach((l, i) => {
      if (!l.itemName.trim()) errs[`line${i}`] = "กรุณาระบุรายการ";
      const q = Number(l.quantity);
      if (!Number.isInteger(q) || q < l.min) errs[`qty${i}`] = l.min > 1 ? `อย่างน้อย ${l.min} (ลงผลไปแล้ว)` : "จำนวนเต็มตั้งแต่ 1";
    });
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    setSaving(true);
    const res = await savePurchaseReq({
      id: row?.id, prNo, requestDate: date, kind, categoryId, note,
      lines: lines.map((l) => ({ id: l.id, itemName: l.itemName, quantity: Number(l.quantity), unit: l.unit })),
    });
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "ลงใบ PR แล้ว"); onSaved(res.id); } else toast.error(res.error);
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, (o) => { if (!o) onClose(); }); }}>
        <DialogContent className={`${NX_DLG} max-w-2xl`}>
          <DialogHeader>
            <DialogTitle>{row ? "แก้ใบ PR" : "ลงใบ PR ใหม่"}</DialogTitle>
            <DialogDescription>ใบเสนอซื้อ FM-PC-01 ที่ส่งฝ่ายจัดซื้อ · ราคาไม่ต้องใส่ตอนนี้ กรอกตอนได้ของ</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <FormErrorSummary ref={summaryRef} errors={errors} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="เลขที่ใบเสนอซื้อ" hint="ยังไม่มีเลขเว้นว่างได้"><Input value={prNo} onChange={(e) => setPrNo(e.target.value)} maxLength={60} /></Field>
                <Field label="วันที่ส่งจัดซื้อ" required error={errors.date} id="f-date"><DatePicker value={date} onChange={setDate} max={todayISO} clearable={false} /></Field>
                <Field label="ประเภท">
                  <Select value={kind} onChange={(e) => setKind(e.target.value as "goods" | "service")}>
                    <option value="goods">สินค้า</option>
                    <option value="service">บริการ/ว่าจ้าง</option>
                  </Select>
                </Field>
                <Field label="หมวดงบ">
                  <Select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
                  </Select>
                </Field>
              </div>
              <div className="grid gap-2">
                {lines.map((l, i) => (
                  <div key={l.key} className="grid grid-cols-[minmax(0,1fr)_72px_84px_44px] items-start gap-2 overflow-hidden">
                    <Field label={`รายการที่ ${i + 1}`} required error={errors[`line${i}`]} id={`f-line${i}`}><Input value={l.itemName} onChange={(e) => setLine(l.key, { itemName: e.target.value })} /></Field>
                    <Field label="จำนวน" required error={errors[`qty${i}`]} id={`f-qty${i}`}><Input inputMode="numeric" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} /></Field>
                    <Field label="หน่วย"><Input value={l.unit} onChange={(e) => setLine(l.key, { unit: e.target.value })} maxLength={30} /></Field>
                    <Button type="button" variant="ghost" size="icon" className="mt-6 h-11 w-11" disabled={l.locked || lines.length === 1} title={l.locked ? "ลงผลแล้ว ลบไม่ได้" : "ลบรายการ"} aria-label={`ลบรายการที่ ${i + 1}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}><Trash2 className="h-4 w-4" aria-hidden /></Button>
                  </div>
                ))}
                <Button type="button" variant="outline" className="gap-1 justify-self-start" onClick={() => setLines((ls) => [...ls, blank()])}><Plus className="h-4 w-4" aria-hidden /> เพิ่มรายการ</Button>
              </div>
              <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => guardClose(false, (o) => { if (!o) onClose(); })} disabled={saving}>ยกเลิก</Button>
              <Button type="submit" variant="primary" disabled={saving}>{row ? "บันทึก" : "ลงใบ PR"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {dialog}
    </>
  );
}
