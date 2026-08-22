"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { createExpense, updateExpense, deleteExpense } from "@/lib/actions/budget";
import type { ExpenseDocType, ExpenseStatus, PaymentChannel } from "@prisma/client";

type Cat = { id: number; nameTh: string; color: string };
type Vendor = { id: number; name: string };
type Project = { id: number; name: string };
type Row = {
  id: number; docNo: string; docType: ExpenseDocType; date: string; title: string;
  vendorId: number | null; vendorName: string | null; categoryId: number; categoryName: string; categoryColor: string;
  baseAmount: number; vatAmount: number; whtAmount: number; paymentChannel: PaymentChannel; status: ExpenseStatus;
  projectId: number | null; projectName: string | null; note: string | null;
};

const net = (r: { baseAmount: number; vatAmount: number; whtAmount: number }) => r.baseAmount + r.vatAmount - r.whtAmount;
const CHANNEL_LABEL: Record<PaymentChannel, string> = { transfer: "เงินโอน", cash: "เงินสด", cheque: "เช็ค", credit: "บัตรเครดิต" };
const STATUS_META: Record<ExpenseStatus, { label: string; cls: string }> = {
  committed: { label: "จองงบ", cls: "border-warm/25 bg-warm/10 text-warm" },
  paid: { label: "จ่ายแล้ว", cls: "border-primary/25 bg-primary/10 text-primary" },
};

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 font-manrope text-xl font-bold tabular-nums", tone ?? "text-foreground")}>{value}</p>
    </Card>
  );
}

export function ExpensesClient({ year, categories, vendors, projects, rows: initial }: { year: number; categories: Cat[]; vendors: Vendor[]; projects: Project[]; rows: Row[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  useEffect(() => setRows(initial), [initial]); // sync เมื่อ server ส่งข้อมูลใหม่ (หลัง router.refresh)
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);

  const totals = useMemo(() => {
    let reserved = 0, paid = 0, vat = 0, wht = 0, base = 0;
    for (const r of rows) { const n = net(r); reserved += n; if (r.status === "paid") paid += n; vat += r.vatAmount; wht += r.whtAmount; base += r.baseAmount; }
    return { reserved, paid, vat, wht, base };
  }, [rows]);

  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteExpense(r.id).then((res) => {
      setPending(false);
      if (res.ok) { setRows((prev) => prev.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="จองแล้ว (รวม net)" value={formatCurrency(totals.reserved)} tone="text-primary" />
        <Tile label="จ่ายจริง (net)" value={formatCurrency(totals.paid)} tone="text-primary" />
        <Tile label="VAT รวม" value={formatCurrency(totals.vat)} />
        <Tile label="หัก ณ ที่จ่ายรวม" value={formatCurrency(totals.wht)} tone="text-warm" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{rows.length} รายการ · ฐานภาษีรวม {formatCurrency(totals.base)}</p>
        <Button size="sm" onClick={() => setEdit("new")}><Plus className="h-4 w-4" /> บันทึกเบิกจ่าย</Button>
      </div>

      {/* ตาราง (≥md) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B) */}
      <Card className="hidden overflow-x-auto p-0 md:block">
        <table className="w-full min-w-[980px] text-left text-xs">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">เลขที่</th>
              <th className="px-4 py-3 font-medium">วันที่</th>
              <th className="px-4 py-3 font-medium">รายการ</th>
              <th className="px-4 py-3 font-medium">ผู้ขาย</th>
              <th className="px-4 py-3 text-right font-medium">ฐาน</th>
              <th className="px-4 py-3 text-right font-medium">VAT</th>
              <th className="px-4 py-3 text-right font-medium">หัก ณ ที่จ่าย</th>
              <th className="px-4 py-3 text-right font-medium">สุทธิ</th>
              <th className="px-4 py-3 font-medium">ช่องทาง</th>
              <th className="px-4 py-3 font-medium">สถานะ</th>
              <th className="px-4 py-3 text-right font-medium">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">ยังไม่มีรายการเบิกจ่าย</td></tr>
            ) : rows.map((r) => (
              <tr
                key={r.id}
                tabIndex={0}
                role="button"
                aria-label={`แก้ไขรายการเบิกจ่าย ${r.docNo}`}
                onClick={(e) => {
                  // แถวไม่มีหน้ารายละเอียดแยก — คลิกทั้งแถวเปิดฟอร์มแก้ไข (เดิมกดอะไรก็ไม่ขึ้นอะไร
                  // นอกจากไอคอนดินสอเล็ก ๆ, critique 2569-08-22)
                  if ((e.target as HTMLElement).closest("button,a")) return;
                  setEdit(r);
                }}
                onKeyDown={(e) => {
                  // role="button" ต้องรับทั้ง Enter และ Space ตาม ARIA APG — เดิมรับแค่ Enter
                  // (audit เชิง a11y 2569-08-22: คนใช้คีย์บอร์ดที่เคยกด Space กับปุ่มอื่นในแอปจะกดแถวนี้ไม่ติด)
                  if (e.key !== "Enter" && e.key !== " ") return;
                  if ((e.target as HTMLElement).closest("button,a")) return;
                  if (e.key === " ") e.preventDefault(); // กัน Space เลื่อนหน้าจอ
                  setEdit(r);
                }}
                className="cursor-pointer border-b border-border/60 last:border-0 transition-colors hover:bg-primary/[0.06] hover:shadow-[inset_2px_0_0_0_hsl(var(--primary)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset"
              >
                <td className="px-4 py-2.5 font-mono text-primary">{r.docNo}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{formatDate(r.date)}</td>
                <td className="px-4 py-2.5">
                  <span className="text-foreground">{r.title}</span>
                  <span className="ml-2 inline-flex items-center gap-1 text-2xs text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full" style={{ background: r.categoryColor }} />{r.categoryName}</span>
                  {r.projectId && r.projectName && (
                    <Link href={`/budget/projects/${r.projectId}`} className="ml-2 inline-flex items-center text-2xs text-primary hover:underline">
                      · {r.projectName}
                    </Link>
                  )}
                </td>
                <td className="px-4 py-2.5 text-muted-foreground">{r.vendorName ?? "—"}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{r.baseAmount.toLocaleString()}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{r.vatAmount ? r.vatAmount.toLocaleString() : "–"}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{r.whtAmount ? r.whtAmount.toLocaleString() : "–"}</td>
                <td className="px-4 py-2.5 text-right font-semibold tabular-nums text-foreground">{formatCurrency(net(r))}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{CHANNEL_LABEL[r.paymentChannel]}</td>
                <td className="px-4 py-2.5"><span className={cn("rounded-md border px-1.5 py-0.5 text-2xs font-medium", STATUS_META[r.status].cls)}>{STATUS_META[r.status].label}</span></td>
                <td className="px-4 py-2.5">
                  <div className="flex items-center justify-end gap-0.5">
                    <button type="button" aria-label={`แก้ ${r.docNo}`} title="แก้ไข" onClick={() => setEdit(r)} className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" aria-label={`ลบ ${r.docNo}`} title="ลบ" onClick={() => setConfirmDel(r)} className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* การ์ด (<md) — ข้อมูลชุดเดียวกับตาราง */}
      <div className="space-y-2 md:hidden">
        {rows.length === 0 ? (
          <Card className="px-4 py-10 text-center text-xs text-muted-foreground">ยังไม่มีรายการเบิกจ่าย</Card>
        ) : (
          rows.map((r) => (
            <Card
              key={r.id}
              tabIndex={0}
              role="button"
              aria-label={`แก้ไขรายการเบิกจ่าย ${r.docNo}`}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("button,a")) return;
                setEdit(r);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                if ((e.target as HTMLElement).closest("button,a")) return;
                if (e.key === " ") e.preventDefault();
                setEdit(r);
              }}
              className="cursor-pointer space-y-2 p-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-xs text-primary">{r.docNo}</span>
                  <span className="ml-2 text-2xs text-muted-foreground">{formatDate(r.date)}</span>
                </div>
                <span className={cn("shrink-0 rounded-md border px-1.5 py-0.5 text-2xs font-medium", STATUS_META[r.status].cls)}>{STATUS_META[r.status].label}</span>
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{r.title}</p>
                <span className="inline-flex items-center gap-1 text-2xs text-muted-foreground"><span className="h-1.5 w-1.5 rounded-full" style={{ background: r.categoryColor }} />{r.categoryName}</span>
                {r.vendorName && <span className="ml-2 text-2xs text-muted-foreground">· {r.vendorName}</span>}
                {r.projectId && r.projectName && (
                  <Link href={`/budget/projects/${r.projectId}`} className="ml-2 text-2xs text-primary hover:underline">· {r.projectName}</Link>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-2 text-2xs">
                <div><p className="text-muted-foreground">ฐาน</p><p className="tabular-nums text-foreground">{r.baseAmount.toLocaleString()}</p></div>
                <div><p className="text-muted-foreground">VAT</p><p className="tabular-nums text-foreground">{r.vatAmount ? r.vatAmount.toLocaleString() : "–"}</p></div>
                <div><p className="text-muted-foreground">หัก ณ ที่จ่าย</p><p className="tabular-nums text-foreground">{r.whtAmount ? r.whtAmount.toLocaleString() : "–"}</p></div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-muted-foreground">สุทธิ </span>
                  <span className="font-semibold tabular-nums text-foreground">{formatCurrency(net(r))}</span>
                  <span className="ml-2 text-2xs text-muted-foreground">{CHANNEL_LABEL[r.paymentChannel]}</span>
                </div>
                <div className="flex items-center gap-0.5">
                  <button type="button" aria-label={`แก้ ${r.docNo}`} title="แก้ไข" onClick={() => setEdit(r)} className="rounded p-1.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`ลบ ${r.docNo}`} title="ลบ" onClick={() => setConfirmDel(r)} className="rounded p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      {edit && <ExpenseDialog year={year} categories={categories} vendors={vendors} projects={projects} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive"><Trash2 className="h-4 w-4" /> ลบรายการเบิกจ่าย</DialogTitle>
            <DialogDescription>ลบ {confirmDel?.docNo} ({confirmDel?.title})? กู้คืนไม่ได้</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDel(null)} disabled={pending}>ยกเลิก</Button>
            <Button variant="destructive" loading={pending} onClick={() => confirmDel && doDelete(confirmDel)}>ลบ</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExpenseDialog({ year, categories, vendors, projects, row, onClose, onSaved }: { year: number; categories: Cat[]; vendors: Vendor[]; projects: Project[]; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const [docType, setDocType] = useState<ExpenseDocType>(row?.docType ?? "invoice");
  const [docNo, setDocNo] = useState(row?.docNo ?? "");
  const [date, setDate] = useState(row?.date ? row.date.slice(0, 10) : new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10));
  const [title, setTitle] = useState(row?.title ?? "");
  const [categoryId, setCategoryId] = useState(row?.categoryId ?? categories[0]?.id ?? 0);
  const [vendorName, setVendorName] = useState(row?.vendorName ?? "");
  const [base, setBase] = useState(String(row?.baseAmount ?? ""));
  const [vat, setVat] = useState(String(row?.vatAmount ?? ""));
  const [wht, setWht] = useState(String(row?.whtAmount ?? ""));
  const [channel, setChannel] = useState<PaymentChannel>(row?.paymentChannel ?? "transfer");
  const [status, setStatus] = useState<ExpenseStatus>(row?.status ?? "committed");
  const [projectId, setProjectId] = useState<string>(row?.projectId ? String(row.projectId) : "");
  const [note, setNote] = useState(row?.note ?? "");
  const [saving, setSaving] = useState(false);

  const num = (s: string) => { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const netVal = num(base) + num(vat) - num(wht);

  async function submit() {
    if (!title.trim()) { toast.error("กรุณาระบุรายการ"); return; }
    if (num(base) <= 0) { toast.error("กรุณาระบุยอดฐาน"); return; }
    setSaving(true);
    const payload = {
      docType, docNo: docNo.trim() || null, date, title: title.trim(), categoryId,
      vendorName: vendorName.trim() || null, vendorId: vendors.find((v) => v.name === vendorName.trim())?.id ?? null,
      baseAmount: num(base), vatAmount: num(vat), whtAmount: num(wht), paymentChannel: channel, status, fiscalYearBE: year,
      projectId: projectId ? Number(projectId) : null, note: note.trim() || null,
    };
    const res = row ? await updateExpense({ ...payload, id: row.id }) : await createExpense(payload);
    setSaving(false);
    if (res.ok) { toast.success(row ? "บันทึกแล้ว" : "เพิ่มรายการแล้ว"); onSaved(); }
    else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{row ? "แก้ไขรายการเบิกจ่าย" : "บันทึกเบิกจ่าย"}</DialogTitle>
          <DialogDescription>สุทธิ = ฐาน + VAT − หัก ณ ที่จ่าย · ปีงบ {year}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="ประเภทเอกสาร">
              <Select value={docType} onChange={(e) => setDocType(e.target.value as ExpenseDocType)}>
                <option value="invoice">ใบแจ้งหนี้ (จ่ายจริง)</option>
                <option value="po">ใบสั่งซื้อ PO (จองงบ)</option>
              </Select>
            </Field>
            <Field label="เลขที่เอกสาร" hint="เว้นว่าง = ออกอัตโนมัติ">
              <Input value={docNo} onChange={(e) => setDocNo(e.target.value)} placeholder="เช่น INV-6614" />
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="วันที่"><DatePicker value={date} onChange={setDate} /></Field>
            <Field label="หมวด">
              <Select value={categoryId} onChange={(e) => setCategoryId(Number(e.target.value))}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="รายการ"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น โปรแกรม SAP Client" /></Field>
          <Field label="ผู้ขาย">
            <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="พิมพ์ชื่อ หรือเลือกจากรายการ" list="budget-vendors" />
          </Field>
          <datalist id="budget-vendors">{vendors.map((v) => <option key={v.id} value={v.name} />)}</datalist>
          <div className="grid grid-cols-3 gap-3">
            <Field label="ฐาน (บาท)"><Input inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} /></Field>
            <Field label="VAT"><Input inputMode="numeric" value={vat} onChange={(e) => setVat(e.target.value)} /></Field>
            <Field label="หัก ณ ที่จ่าย"><Input inputMode="numeric" value={wht} onChange={(e) => setWht(e.target.value)} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ช่องทางจ่าย">
              <Select value={channel} onChange={(e) => setChannel(e.target.value as PaymentChannel)}>
                <option value="transfer">เงินโอน</option><option value="cash">เงินสด</option><option value="cheque">เช็ค</option><option value="credit">บัตรเครดิต</option>
              </Select>
            </Field>
            <Field label="สถานะ">
              <Select value={status} onChange={(e) => setStatus(e.target.value as ExpenseStatus)}>
                <option value="committed">จองงบ</option><option value="paid">จ่ายแล้ว</option>
              </Select>
            </Field>
          </div>
          <Field label="โครงการ" hint="ไม่บังคับ — ผูกแล้วจะไปโผล่ในกล่อง “งบเทียบใช้จริง” ของโครงการนั้น">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">— ไม่ผูกโครงการ —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="หมายเหตุ"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1} /></Field>
          <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-right text-sm">
            สุทธิ <span className="font-manrope text-lg font-bold tabular-nums text-primary">{formatCurrency(netVal)}</span>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>ยกเลิก</Button>
          <Button variant="primary" loading={saving} disabled={!title.trim()} onClick={submit}>บันทึก</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
