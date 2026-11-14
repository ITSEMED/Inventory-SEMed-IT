"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, FolderKanban, MoreHorizontal } from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/budget/nx-budget.css";
import "@/components/budget/nx-budget-money.css";
import { NxFx } from "@/components/nx/nx-fx";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { focusFirstError } from "@/lib/focus-first-error";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { createExpense, updateExpense, deleteExpense } from "@/lib/actions/budget";
import { setExpenseProject } from "@/lib/actions/budget-projects";
import type { ExpenseDocType, ExpenseStatus, PaymentChannel } from "@prisma/client";
import { NX_DLG } from "@/styles/nx-fonts";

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
const STATUS_META: Record<ExpenseStatus, { label: string; tone: string }> = {
  committed: { label: "จองงบ", tone: "warn" },
  paid: { label: "จ่ายแล้ว", tone: "ok" },
};

type StatusFilter = "all" | ExpenseStatus;
type SortKey = "date" | "docNo" | "title" | "net";
const PAGE_SIZE = 20;
/** ค่าเริ่มต้นของทิศเรียงต่อคอลัมน์: วันที่และยอด = มากก่อน · เลขที่และชื่อ = ก→ฮ */
const DEFAULT_DIR: Record<SortKey, 1 | -1> = { date: -1, net: -1, docNo: 1, title: 1 };

export function ExpensesClient({ year, categories, vendors, projects, rows: initial, initialStatus = "all" }: {
  year: number; categories: Cat[]; vendors: Vendor[]; projects: Project[]; rows: Row[];
  /** ตัวกรองสถานะตั้งต้นจากลิงก์ (?status=) — ช่อง "จ่ายจริง"/"จองแล้ว" บนแดชบอร์ดงบส่งมา */
  initialStatus?: StatusFilter;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(initial);
  useEffect(() => setRows(initial), [initial]); // sync เมื่อ server ส่งข้อมูลใหม่ (หลัง router.refresh)
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [confirmDel, setConfirmDel] = useState<Row | null>(null);
  const [linkProject, setLinkProject] = useState<Row | null>(null);
  const [pending, setPending] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus);
  const [catFilter, setCatFilter] = useState<number | "all">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "date", dir: -1 });
  const [page, setPage] = useState(0);

  // ยอดของทั้งปี (ไม่ขึ้นกับตัวกรอง) — "จองงบ" = เฉพาะใบที่ยังไม่จ่าย นิยามเดียวกับ budget-expense-totals.ts
  // เดิมการ์ดแรกเขียนว่า "จองแล้ว (รวม net)" แต่รวมใบที่จ่ายแล้วด้วย ตัวเลขจึงไม่ตรงกับแดชบอร์ด
  const byStatus = useMemo(() => {
    const sumNet = (list: Row[]) => list.reduce((s, r) => s + net(r), 0);
    const committed = rows.filter((r) => r.status === "committed"), paid = rows.filter((r) => r.status === "paid");
    return { all: { n: rows.length, net: sumNet(rows) }, committed: { n: committed.length, net: sumNet(committed) }, paid: { n: paid.length, net: sumNet(paid) } };
  }, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) =>
      (statusFilter === "all" || r.status === statusFilter) &&
      (catFilter === "all" || r.categoryId === catFilter) &&
      (!q || `${r.docNo} ${r.title} ${r.vendorName ?? ""}`.toLowerCase().includes(q)));
    const value = (r: Row): string | number => (sort.key === "date" ? r.date : sort.key === "net" ? net(r) : sort.key === "docNo" ? r.docNo : r.title);
    return list.sort((a, b) => {
      const x = value(a), y = value(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th", { numeric: true });
      return c * sort.dir;
    });
  }, [rows, statusFilter, catFilter, query, sort]);
  const totals = useMemo(() => {
    let vat = 0, wht = 0, base = 0, sumNet = 0;
    for (const r of shown) { vat += r.vatAmount; wht += r.whtAmount; base += r.baseAmount; sumNet += net(r); }
    return { vat, wht, base, net: sumNet };
  }, [shown]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const pageIdx = Math.min(page, pages - 1);
  const pageRows = shown.slice(pageIdx * PAGE_SIZE, pageIdx * PAGE_SIZE + PAGE_SIZE);

  function doDelete(r: Row) {
    setConfirmDel(null); setPending(true);
    deleteExpense(r.id).then((res) => {
      setPending(false);
      if (res.ok) { setRows((prev) => prev.filter((x) => x.id !== r.id)); toast.success("ลบแล้ว"); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }
  const pickStatus = (s: StatusFilter) => { setStatusFilter(s); setPage(0); };
  const pickSort = (key: SortKey) => { setSort((prev) => (prev.key === key ? { key, dir: prev.dir === 1 ? -1 : 1 } : { key, dir: DEFAULT_DIR[key] })); setPage(0); };

  const filterCard = (key: StatusFilter, label: string, swatch: string | null, sub: string) => (
    <button type="button" className="nxbe-f" aria-pressed={statusFilter === key} onClick={() => pickStatus(key)}>
      <span>{swatch && <i className={swatch} />}{label}</span>
      <b>{formatCurrency(byStatus[key].net)}</b>
      <small>{byStatus[key].n} ใบ{sub}</small>
    </button>
  );
  const sortHead = (key: SortKey, label: string, right?: boolean) => (
    <button type="button" className={right ? "r" : undefined} onClick={() => pickSort(key)} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
      {label}{sort.key === key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
    </button>
  );

  return (
    <div className="nasx">
      <NxFx />
      <div className="nxbg">
        <div className="nxbg-wrap nx-enter">
          <div className="nxbe-strip">
            {filterCard("all", "ทุกใบ (ยอดสุทธิ)", null, "")}
            {filterCard("committed", "จองงบ ยังไม่จ่าย", "nxbg-hold", " · PO ที่รอใบแจ้งหนี้")}
            {filterCard("paid", "จ่ายแล้ว", "nxbg-paid", "")}
          </div>
          <p className="nxbe-nums">
            <span>ของ {shown.length} ใบที่แสดง:</span>
            <span>ฐานภาษีรวม <b>{formatCurrency(totals.base)}</b></span>
            <span>VAT รวม <b>{formatCurrency(totals.vat)}</b></span>
            <span>หัก ณ ที่จ่ายรวม <b>{formatCurrency(totals.wht)}</b></span>
            <span>สุทธิ <b>{formatCurrency(totals.net)}</b></span>
          </p>
          <div className="nxbg-tools">
            <div className="nxbe-find">
              <input className="nxbg-in" type="search" placeholder="ค้นหาเลขที่ รายการ หรือผู้ขาย" aria-label="ค้นหาใบเบิกจ่าย" value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} />
              <Select className="nxbg-in" aria-label="กรองตามหมวด" value={catFilter} onChange={(e) => { setCatFilter(e.target.value === "all" ? "all" : Number(e.target.value)); setPage(0); }}>
                <option value="all">ทุกหมวด</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
              </Select>
            </div>
            <button type="button" className="nxbg-btn solid" onClick={() => setEdit("new")}><Plus aria-hidden /> บันทึกเบิกจ่าย</button>
          </div>

          <section className="nx-card nxbe-list nx-still" role="table" aria-label="รายการเบิกจ่าย">
            <div className="nxbe-row hd" role="row">
              {sortHead("docNo", "เลขที่")}{sortHead("date", "วันที่")}{sortHead("title", "รายการ")}
              <span>ผู้ขาย</span><span className="n x">ฐาน</span><span className="n x">VAT</span><span className="n x">หัก ณ ที่จ่าย</span>
              {sortHead("net", "สุทธิ", true)}<span className="x">ช่องทาง</span><span>สถานะ</span><span />
            </div>
            {/* จอแคบหัวตารางถูกซ่อน (แถวเป็นบัตร) — เรียงผ่านตัวเลือกนี้แทน */}
            <Select className="nxbg-in nxbe-sortsel" aria-label="เรียงตาม" value={sort.key} onChange={(e) => { const key = e.target.value as SortKey; setSort({ key, dir: DEFAULT_DIR[key] }); setPage(0); }}>
              <option value="date">เรียง: วันที่ล่าสุดก่อน</option>
              <option value="net">เรียง: ยอดสุทธิมากก่อน</option>
              <option value="docNo">เรียง: เลขที่เอกสาร</option>
              <option value="title">เรียง: ชื่อรายการ</option>
            </Select>
            {pageRows.length === 0 ? (
              <p className="nxbg-empty">{rows.length ? "ไม่มีใบที่ตรงกับตัวกรอง" : "ยังไม่มีรายการเบิกจ่าย — กด “บันทึกเบิกจ่าย”"}</p>
            ) : pageRows.map((r) => (
              <div
                key={r.id}
                className="nxbe-row"
                tabIndex={0}
                role="button"
                aria-label={`แก้ไขรายการเบิกจ่าย ${r.docNo}`}
                onClick={(e) => {
                  // แถวไม่มีหน้ารายละเอียดแยก — คลิกทั้งแถวเปิดฟอร์มแก้ไข (critique 2569-08-22)
                  if (!e.currentTarget.contains(e.target as Node) || (e.target as HTMLElement).closest("button,a")) return;
                  setEdit(r);
                }}
                onKeyDown={(e) => {
                  // role="button" ต้องรับทั้ง Enter และ Space ตาม ARIA APG
                  if (e.key !== "Enter" && e.key !== " ") return;
                  if (!e.currentTarget.contains(e.target as Node) || (e.target as HTMLElement).closest("button,a")) return;
                  if (e.key === " ") e.preventDefault(); // กัน Space เลื่อนหน้าจอ
                  setEdit(r);
                }}
              >
                <span className="nxbe-no">{r.docNo}</span>
                <span className="d dim">{formatDate(r.date)}</span>
                <span className="nxbe-t">
                  <b>{r.title}</b>
                  <small>
                    {r.categoryName}
                    {r.projectId && r.projectName && <> · <Link href={`/budget/projects/${r.projectId}`}>โครงการ {r.projectName}</Link></>}
                    {r.vendorName && <span className="nxbe-vm"> · {r.vendorName}</span>}
                  </small>
                </span>
                <span className="v dim">{r.vendorName ?? "—"}</span>
                <span className="n x">{r.baseAmount.toLocaleString()}</span>
                <span className="n x dim">{r.vatAmount ? r.vatAmount.toLocaleString() : "–"}</span>
                <span className="n x dim">{r.whtAmount ? r.whtAmount.toLocaleString() : "–"}</span>
                <span className="n nxbe-net">{formatCurrency(net(r))}</span>
                <span className="x dim">{CHANNEL_LABEL[r.paymentChannel]}</span>
                <span className={cn("st nxbg-tone", STATUS_META[r.status].tone)}>{STATUS_META[r.status].label}</span>
                {/* หน้าต่างที่เปิดจากเมนูนี้ (แก้ไข/เปลี่ยนโครงการ/ลบ) วาดอยู่ท้ายคอมโพเนนต์ นอกเมนู — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น */}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="nxbg-ib" aria-label={`การกระทำของ ${r.docNo}`}><MoreHorizontal aria-hidden /></button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEdit(r)}><Pencil className="h-4 w-4" aria-hidden /> แก้ไข</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setLinkProject(r)}><FolderKanban className="h-4 w-4" aria-hidden /> เปลี่ยนโครงการที่ผูก</DropdownMenuItem>
                    <DropdownMenuItem className="text-destructive" onSelect={() => setConfirmDel(r)}><Trash2 className="h-4 w-4" aria-hidden /> ลบ</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
            {shown.length > PAGE_SIZE && (
              <div className="nxbg-pager">
                <span>แสดง {pageIdx * PAGE_SIZE + 1}–{Math.min(shown.length, pageIdx * PAGE_SIZE + PAGE_SIZE)} จาก {shown.length} ใบ</span>
                <span>
                  <button type="button" className="nxbg-btn" disabled={pageIdx === 0} onClick={() => setPage(pageIdx - 1)}>ก่อนหน้า</button>
                  <button type="button" className="nxbg-btn" disabled={pageIdx >= pages - 1} onClick={() => setPage(pageIdx + 1)}>ถัดไป</button>
                </span>
              </div>
            )}
          </section>
          <p className="nx-note">กดที่แถวเพื่อแก้ไขใบนั้น · สุทธิ = ฐาน + VAT − หัก ณ ที่จ่าย · “จองงบ” นับเฉพาะใบที่ยังไม่จ่าย (นิยามเดียวกับแดชบอร์ด)</p>
        </div>
      </div>

      {edit && <ExpenseDialog year={year} categories={categories} vendors={vendors} projects={projects} row={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); router.refresh(); }} />}

      {linkProject && (
        <ProjectLinkDialog
          row={linkProject}
          projects={projects}
          onClose={() => setLinkProject(null)}
          onSaved={() => { setLinkProject(null); router.refresh(); }}
        />
      )}

      <Dialog open={!!confirmDel} onOpenChange={(v) => !v && setConfirmDel(null)}>
        <DialogContent className={`${NX_DLG} max-w-sm`}>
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

function ProjectLinkDialog({ row, projects, onClose, onSaved }: { row: Row; projects: Project[]; onClose: () => void; onSaved: () => void }) {
  const initialProjectId = row.projectId ? String(row.projectId) : "";
  const [projectId, setProjectId] = useState<string>(initialProjectId);
  const [pending, startTransition] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const isDirty = projectId !== initialProjectId;
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await setExpenseProject(row.id, projectId ? Number(projectId) : null);
      if (res.ok) { toast.success("ผูกโครงการแล้ว"); onSaved(); }
      else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <>
    <Dialog open onOpenChange={(v) => { if (!pending) guardClose(v, applyOpen); }}>
      <DialogContent className={`${NX_DLG} max-w-sm`}>
        <DialogHeader>
          <DialogTitle>เปลี่ยนโครงการ</DialogTitle>
          <DialogDescription>{row.docNo} — {row.title}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
          <Field label="โครงการ" hint="ผูกแล้วจะไปโผล่ในกล่อง “งบเทียบใช้จริง” ของโครงการนั้น">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">— ไม่ผูกโครงการ —</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

function defaultExpenseDate() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function ExpenseDialog({ year, categories, vendors, projects, row, onClose, onSaved }: { year: number; categories: Cat[]; vendors: Vendor[]; projects: Project[]; row: Row | null; onClose: () => void; onSaved: () => void }) {
  const initial = {
    docType: row?.docType ?? "invoice" as ExpenseDocType,
    docNo: row?.docNo ?? "",
    date: row?.date ? row.date.slice(0, 10) : defaultExpenseDate(),
    title: row?.title ?? "",
    categoryId: row?.categoryId ?? categories[0]?.id ?? 0,
    vendorName: row?.vendorName ?? "",
    base: String(row?.baseAmount ?? ""),
    vat: String(row?.vatAmount ?? ""),
    wht: String(row?.whtAmount ?? ""),
    channel: row?.paymentChannel ?? "transfer" as PaymentChannel,
    status: row?.status ?? "committed" as ExpenseStatus,
    projectId: row?.projectId ? String(row.projectId) : "",
    note: row?.note ?? "",
  };
  const [docType, setDocType] = useState<ExpenseDocType>(initial.docType);
  const [docNo, setDocNo] = useState(initial.docNo);
  const [date, setDate] = useState(initial.date);
  const [title, setTitle] = useState(initial.title);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [vendorName, setVendorName] = useState(initial.vendorName);
  const [base, setBase] = useState(initial.base);
  const [vat, setVat] = useState(initial.vat);
  const [wht, setWht] = useState(initial.wht);
  const [channel, setChannel] = useState<PaymentChannel>(initial.channel);
  const [status, setStatus] = useState<ExpenseStatus>(initial.status);
  const [projectId, setProjectId] = useState<string>(initial.projectId);
  const [note, setNote] = useState(initial.note);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const num = (s: string) => { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const netVal = num(base) + num(vat) - num(wht);

  const isDirty = (
    docType !== initial.docType || docNo !== initial.docNo || date !== initial.date ||
    title !== initial.title || categoryId !== initial.categoryId || vendorName !== initial.vendorName ||
    base !== initial.base || vat !== initial.vat || wht !== initial.wht ||
    channel !== initial.channel || status !== initial.status || projectId !== initial.projectId || note !== initial.note
  );
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "กรุณาระบุรายการ";
    if (num(base) <= 0) errs.base = "กรุณาระบุยอดฐานมากกว่า 0";
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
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
    <>
    <Dialog open onOpenChange={(v) => { if (!saving) guardClose(v, applyOpen); }}>
      <DialogContent className={`${NX_DLG} max-w-lg`}>
        <DialogHeader>
          <DialogTitle>{row ? "แก้ไขรายการเบิกจ่าย" : "บันทึกเบิกจ่าย"}</DialogTitle>
          <DialogDescription>สุทธิ = ฐาน + VAT − หัก ณ ที่จ่าย · ปีงบ {year}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="contents">
        <div className="grid gap-3">
          <FormErrorSummary ref={summaryRef} errors={errors} />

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
          <Field label="รายการ" required error={errors.title} id="f-title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น โปรแกรม SAP Client" />
          </Field>
          <Field label="ผู้ขาย">
            <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="พิมพ์ชื่อ หรือเลือกจากรายการ" list="budget-vendors" />
          </Field>
          <datalist id="budget-vendors">{vendors.map((v) => <option key={v.id} value={v.name} />)}</datalist>
          <div className="grid grid-cols-3 gap-3">
            <Field label="ฐาน (บาท)" required error={errors.base} id="f-base">
              <Input inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} />
            </Field>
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
          <Button type="button" variant="ghost" onClick={() => guardClose(false, applyOpen)} disabled={saving}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={saving}>บันทึก</Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
