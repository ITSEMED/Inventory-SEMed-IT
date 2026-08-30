"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Receipt, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { formatCurrency } from "@/lib/utils";
import { createExpense } from "@/lib/actions/budget";
import type { ExpenseDocType, PaymentChannel } from "@prisma/client";

export type ExpenseCreateContext = {
  categories: { id: number; nameTh: string }[];
  vendors: { id: number; name: string }[];
  projects: { id: number; name: string }[];
  fiscalYearBE: number;
  /** ใบเบิกจ่ายล่าสุดที่เคยสร้างจาก visit นี้แล้ว (ถ้ามี) — ไว้เตือนก่อนสร้างซ้ำ */
  existingExpense: { docNo: string } | null;
};

export type ExpensePrefill = {
  visitId: number;
  assetId: number;
  title: string;
  date: string; // ISO
  vendorName: string | null;
  baseAmount: number;
};

/**
 * ปุ่ม "สร้างใบเบิกจ่ายจาก visit นี้" — เปิดฟอร์มสร้าง Expense (ตารางเบิกจ่ายจริงของโมดูลงบประมาณ)
 * โดยเติมชื่อรายการ/วันที่/ร้าน/ยอดจาก visit มาให้ล่วงหน้า แก้ได้ก่อนบันทึก
 *
 * เดิม IT กรอกค่าซ่อม on-site ซ้ำสองที่ (MaintenanceVisit + Expense) เพราะไม่มีทางเชื่อมสองโมดูลนี้เลย
 * ไม่ auto-create เงียบๆ — หมวดงบ (BudgetCategory) ไม่มี default ตายตัว ต้องให้ IT เลือกเองทุกครั้ง
 * (ยืนยันกับผู้ใช้แล้วว่าไม่มีหมวดที่ใช้ประจำ)
 */
export function CreateExpenseFromVisitButton({ ctx, prefill }: { ctx: ExpenseCreateContext; prefill: ExpensePrefill }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const [docType, setDocType] = useState<ExpenseDocType>("invoice");
  const [date, setDate] = useState(prefill.date.slice(0, 10));
  const [title, setTitle] = useState(prefill.title);
  const [categoryId, setCategoryId] = useState<string>("");
  const [vendorName, setVendorName] = useState(prefill.vendorName ?? "");
  const [base, setBase] = useState(String(prefill.baseAmount || ""));
  const [channel, setChannel] = useState<PaymentChannel>("transfer");
  const [projectId, setProjectId] = useState("");

  const num = (s: string) => { const n = Number(s.replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };

  function reset() {
    setDocType("invoice"); setDate(prefill.date.slice(0, 10)); setTitle(prefill.title);
    setCategoryId(""); setVendorName(prefill.vendorName ?? ""); setBase(String(prefill.baseAmount || ""));
    setChannel("transfer"); setProjectId("");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { toast.error("กรุณาระบุรายการ"); return; }
    if (!categoryId) { toast.error("กรุณาเลือกหมวดงบ"); return; }
    if (num(base) <= 0) { toast.error("กรุณาระบุยอดฐาน"); return; }
    start(async () => {
      const res = await createExpense({
        docType, date, title: title.trim(), categoryId: Number(categoryId),
        vendorName: vendorName.trim() || null,
        vendorId: ctx.vendors.find((v) => v.name === vendorName.trim())?.id ?? null,
        baseAmount: num(base), paymentChannel: channel, status: "committed",
        fiscalYearBE: ctx.fiscalYearBE, assetId: prefill.assetId,
        projectId: projectId ? Number(projectId) : null,
        visitId: prefill.visitId,
      });
      if (res.ok) { toast.success("สร้างใบเบิกจ่ายแล้ว"); setOpen(false); reset(); router.refresh(); }
      else toast.error(res.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <Receipt className="h-3.5 w-3.5" aria-hidden="true" /> สร้างใบเบิกจ่ายจาก visit นี้
      </Button>
      <Dialog open={open} onOpenChange={(o) => { if (!pending) { setOpen(o); if (!o) reset(); } }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>สร้างใบเบิกจ่ายจาก visit นี้</DialogTitle>
            <DialogDescription>เติมข้อมูลจาก visit มาให้แล้ว — ตรวจทาน/เลือกหมวดงบก่อนบันทึก</DialogDescription>
          </DialogHeader>

          {ctx.existingExpense && (
            <div className="flex items-start gap-2 rounded-xl border border-warm/30 bg-warm/[0.08] px-3 py-2 text-xs text-warm">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <p>Visit นี้เคยสร้างใบเบิกจ่ายเลขที่ <span className="font-mono font-semibold">{ctx.existingExpense.docNo}</span> ไปแล้ว — สร้างเพิ่มอีกใบ (เช่น แยกค่าอะไหล่/ค่าแรงคนละใบ) หรือปิดหน้าต่างนี้แล้วไปแก้ใบเดิมแทน</p>
            </div>
          )}

          <form onSubmit={submit} className="contents">
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="ประเภทเอกสาร">
                  <Select value={docType} onChange={(e) => setDocType(e.target.value as ExpenseDocType)}>
                    <option value="invoice">ใบแจ้งหนี้ (จ่ายจริง)</option>
                    <option value="po">ใบสั่งซื้อ PO (จองงบ)</option>
                  </Select>
                </Field>
                <Field label="วันที่"><DatePicker value={date} onChange={setDate} /></Field>
              </div>
              <Field label="หมวดงบ" hint="ไม่มีหมวดตายตัวสำหรับค่าซ่อม on-site — เลือกเอง">
                <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">— เลือกหมวด —</option>
                  {ctx.categories.map((c) => <option key={c.id} value={c.id}>{c.nameTh}</option>)}
                </Select>
              </Field>
              <Field label="รายการ"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
              <Field label="ผู้ขาย/ร้าน">
                <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} list="expense-from-visit-vendors" />
              </Field>
              <datalist id="expense-from-visit-vendors">{ctx.vendors.map((v) => <option key={v.id} value={v.name} />)}</datalist>
              <div className="grid grid-cols-2 gap-3">
                <Field label="ยอดฐาน (บาท)"><Input inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} /></Field>
                <Field label="ช่องทางจ่าย">
                  <Select value={channel} onChange={(e) => setChannel(e.target.value as PaymentChannel)}>
                    <option value="transfer">เงินโอน</option><option value="cash">เงินสด</option><option value="cheque">เช็ค</option><option value="credit">บัตรเครดิต</option>
                  </Select>
                </Field>
              </div>
              {ctx.projects.length > 0 && (
                <Field label="โครงการ" hint="ไม่บังคับ">
                  <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                    <option value="">— ไม่ผูกโครงการ —</option>
                    {ctx.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </Select>
                </Field>
              )}
              <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-right text-sm">
                ยอด <span className="font-manrope text-lg font-bold tabular-nums text-primary">{formatCurrency(num(base))}</span>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{ctx.existingExpense ? "สร้างอีกใบ" : "สร้างใบเบิกจ่าย"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
