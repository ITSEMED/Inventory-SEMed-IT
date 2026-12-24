"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Clock, Pencil, TriangleAlert, XCircle } from "lucide-react";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cancelTabletCheckout, updateTabletCheckout } from "@/lib/actions/tablets";
import { NX_DLG } from "@/styles/nx-fonts";
import { formatDate } from "@/lib/utils";
import { CHECKOUT_ROLLUP_LABEL, type CheckoutRollup } from "@/lib/tablet/status.pure";
import type { TabletCheckoutRow } from "@/lib/tablet/view-types";

const ROLLUP_ICON: Record<CheckoutRollup, { icon: typeof Clock; cls: string }> = {
  PENDING: { icon: Clock, cls: "text-warm" },
  DONE: { icon: CheckCircle2, cls: "text-primary" },
  ALERT: { icon: TriangleAlert, cls: "text-destructive" },
  CANCELLED: { icon: XCircle, cls: "text-muted-foreground" },
};

function EditCheckoutDialog({ row, onClose }: { row: TabletCheckoutRow | null; onClose: () => void }) {
  const router = useRouter();
  const [company, setCompany] = useState(row?.company ?? "");
  const [chargers, setChargers] = useState(String(row?.chargers ?? 0));
  const [startDate, setStartDate] = useState(row?.startDate ?? "");
  const [endDate, setEndDate] = useState(row?.endDate ?? "");
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isDirty = !!row && (company !== row.company || chargers !== String(row.chargers) || startDate !== row.startDate || endDate !== row.endDate || notes !== (row.notes ?? ""));
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!row?.groupToken) return;
    const n = Number(chargers);
    const errs: Record<string, string> = {};
    if (!company.trim()) errs.company = "กรุณากรอกบริษัท";
    if (chargers.trim() === "" || !Number.isInteger(n) || n < 0) errs.chargers = "จำนวนที่ชาร์จต้องเป็นตัวเลข 0 ขึ้นไป";
    if (!startDate) errs.startDate = "กรุณาเลือกวันที่เริ่ม";
    if (!endDate) errs.endDate = "กรุณาเลือกวันที่สิ้นสุด";
    else if (startDate && endDate < startDate) errs.endDate = "วันสิ้นสุดต้องไม่ก่อนวันเริ่ม";
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    const r = await updateTabletCheckout({ groupToken: row.groupToken, company, chargers: n, startDate, endDate, notes });
    setBusy(false);
    if (!r.success) { toast.error(r.error ?? "แก้ไขไม่สำเร็จ"); return; }
    toast.success("แก้ไขรายการเบิกแล้ว"); onClose(); router.refresh();
  }

  return (
    <>
    <Dialog open={row != null} onOpenChange={(o) => { if (!busy) guardClose(o, (v) => { if (!v) onClose(); }); }}>
      <DialogContent className={NX_DLG}>
        <DialogHeader><DialogTitle>แก้ไขรายการเบิก ({row?.tablets.map((t) => t.label).join(", ")})</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="contents" noValidate>
          <div className="grid gap-3">
            <Field label="บริษัท" required error={errors.company}><Input value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
            <Field label="จำนวนที่ชาร์จ" required error={errors.chargers}><Input value={chargers} onChange={(e) => setChargers(e.target.value)} inputMode="numeric" /></Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="วันที่เริ่ม" required error={errors.startDate}><DatePicker value={startDate} onChange={setStartDate} clearable={false} /></Field>
              <Field label="วันที่สิ้นสุด" required error={errors.endDate}><DatePicker value={endDate} onChange={setEndDate} min={startDate || undefined} clearable={false} /></Field>
            </div>
            <Field label="หมายเหตุการใช้งาน" hint="ไม่บังคับ"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            <p className="text-xs text-muted-foreground">เปลี่ยนชุดเครื่องไม่ได้ในหน้านี้ — ถ้าต้องเปลี่ยน ให้ยกเลิกรายการแล้วเบิกใหม่</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => guardClose(false, () => onClose())} disabled={busy}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={busy}>บันทึก</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}

export function TabletHistory({ checkouts, isAdmin }: { checkouts: TabletCheckoutRow[]; isAdmin: boolean }) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [editing, setEditing] = useState<TabletCheckoutRow | null>(null);

  async function cancel(row: TabletCheckoutRow) {
    if (!row.groupToken) return;
    const ok = await confirm({
      title: `ยกเลิกรายการเบิก ${row.tablets.map((t) => t.label).join(", ")}?`,
      description: "ใบยืมจะถูกตั้งเป็น “ยกเลิก” (ไม่ลบหลักฐาน) และเครื่องที่ยังไม่คืนจะกลับเป็น “ว่าง” ทันที",
      confirmLabel: "ยกเลิกรายการเบิก", tone: "destructive",
    });
    if (!ok) return;
    const r = await cancelTabletCheckout(row.groupToken);
    if (!r.success) { toast.error(r.error ?? "ยกเลิกไม่สำเร็จ"); return; }
    toast.success("ยกเลิกรายการเบิกแล้ว"); router.refresh();
  }

  const columns: Column<TabletCheckoutRow>[] = [
    { key: "tablets", label: "เครื่อง", sortable: true, sortValue: (r) => r.tablets[0]?.label ?? "", filterText: (r) => r.tablets.map((t) => `${t.label} ${t.assetCode}`).join(" "),
      render: (r) => <span className="break-words">{r.tablets.map((t) => t.label).join(", ")}</span> },
    { key: "company", label: "บริษัท", sortable: true, sortValue: (r) => r.company, filterText: (r) => r.company, render: (r) => <span className="break-words">{r.company}</span> },
    { key: "by", label: "ผู้เบิก", sortValue: (r) => r.createdBy ?? "", filterText: (r) => r.createdBy ?? "", render: (r) => <span className="break-all text-xs">{r.createdBy ?? "-"}</span> },
    { key: "period", label: "วันที่", sortable: true, sortValue: (r) => r.startDate, filterText: (r) => `${r.startDate} ${r.endDate}`,
      render: (r) => <span className="whitespace-nowrap text-xs">{formatDate(r.startDate)} – {formatDate(r.endDate)}</span> },
    { key: "status", label: "สถานะ", sortable: true, sortValue: (r) => r.rollup, filterText: (r) => CHECKOUT_ROLLUP_LABEL[r.rollup],
      render: (r) => {
        const { icon: Icon, cls } = ROLLUP_ICON[r.rollup];
        return <span className={`inline-flex items-center gap-1.5 ${cls}`}><Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span>{CHECKOUT_ROLLUP_LABEL[r.rollup]}{r.overdue ? " · เลยกำหนด" : ""}</span></span>;
      } },
    ...(isAdmin ? [{
      key: "actions", label: "จัดการ", fixed: true,
      render: (r: TabletCheckoutRow) => r.groupToken && r.rollup === "PENDING" ? (
        <div className="flex gap-1">
          <Button type="button" size="sm" variant="outline" className="gap-1" onClick={(e) => { e.stopPropagation(); setEditing(r); }} aria-label={`แก้ไขรายการเบิก ${r.tablets.map((t) => t.label).join(", ")}`}><Pencil className="h-3.5 w-3.5" aria-hidden="true" />แก้ไข</Button>
          <Button type="button" size="sm" variant="destructive" onClick={(e) => { e.stopPropagation(); void cancel(r); }} aria-label={`ยกเลิกรายการเบิก ${r.tablets.map((t) => t.label).join(", ")}`}>ยกเลิก</Button>
        </div>
      ) : <span className="text-xs text-muted-foreground">-</span>,
    } satisfies Column<TabletCheckoutRow>] : []),
  ];

  const count = (k: CheckoutRollup) => checkouts.filter((c) => c.rollup === k).length;

  return (
    <>
      <DataTable
        data={checkouts} columns={columns} getRowKey={(r) => r.key}
        searchPlaceholder="ค้นหา Tablet Name บริษัท ผู้เบิก" searchText={(r) => `${r.tablets.map((t) => `${t.label} ${t.assetCode} ${t.loanNo}`).join(" ")} ${r.company} ${r.createdBy ?? ""} ${r.notes ?? ""}`}
        statusOf={(r) => r.rollup}
        statusFilters={[
          { key: "all", label: "ทั้งหมด", count: checkouts.length },
          { key: "DONE", label: "คืนแล้ว", count: count("DONE") },
          { key: "PENDING", label: "รอคืน", count: count("PENDING") },
          { key: "ALERT", label: "มีปัญหา", count: count("ALERT") },
        ]}
        tableId="tablet-history"
      />
      {editing && <EditCheckoutDialog key={editing.key} row={editing} onClose={() => setEditing(null)} />}
      {dialog}
    </>
  );
}
