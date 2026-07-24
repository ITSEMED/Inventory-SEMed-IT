"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { buildIssuePayload } from "@/components/procurement/issue-asset-extras";
import { IssueStockForm, EMPTY_ISSUE_FORM, validateIssueForm, type IssueFormValue } from "@/components/stock/issue-stock-form";
import { issueRequestItem, receiveItemToStock } from "@/lib/actions/procurement-requests";
import { ISSUE_MODE_TH, suggestIssueMode, type IssueMode } from "@/lib/procurement";

type Dept = { id: number; name: string };
type SiteOpt = { id: number; code: string; name: string };

export type IssueItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null; categoryCode: string | null;
};

// จ่ายได้ 3 ทาง (ตัดของที่ซื้อตรง/ไม่ผ่านคลังออก — ทำหลังบ้านที่หน้าเพิ่มอุปกรณ์แยก)
const MODES: IssueMode[] = ["internal", "customer", "consumable"];

export function IssueItemDialog({ item, stock, departments, sites, vendorNames, onClose, onDone }: {
  item: IssueItem;
  stock: { canConvertToAsset: boolean; onHand: number } | null;
  departments: Dept[];
  sites: SiteOpt[];
  vendorNames: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const linked = item.stockItemId != null;
  // ตัด direct_asset ออก → ถ้า suggest ได้ direct_asset (ของนอกคลัง) ให้ตกมาที่ internal
  const suggestion = useMemo(() => {
    const s = suggestIssueMode({ stockItemId: item.stockItemId }, stock);
    return s === "direct_asset" ? "internal" : s;
  }, [item.stockItemId, stock]);
  const [mode, setMode] = useState<IssueMode>(suggestion);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, start] = useTransition();

  const [form, setForm] = useState<IssueFormValue>({ ...EMPTY_ISSUE_FORM, mode: mode === "customer" ? "customer" : "internal" });
  const setMode2 = (m: IssueMode) => { setMode(m); setForm((f) => ({ ...f, mode: m === "customer" ? "customer" : "internal" })); setPickerOpen(false); };

  const [conNote, setConNote] = useState("");
  const [conReceiveQty, setConReceiveQty] = useState("");

  const reasonNotSuggested = (m: IssueMode): string | null => {
    if (m === "internal" && stock && !stock.canConvertToAsset) return "ของนี้ไม่ได้ตั้งค่าให้ออก Asset ID";
    return null;
  };

  const done = (createdAssetId?: string) => {
    if (createdAssetId) {
      toast.success(`จ่ายแล้ว · สร้าง ${createdAssetId}`, {
        action: { label: "เปิดอุปกรณ์", onClick: () => window.open(`/assets/item/${createdAssetId}`, "_blank") },
      });
    } else {
      toast.success("จ่ายรายการแล้ว");
    }
    onDone();
  };

  const submit = () => {
    if (mode === "internal" || mode === "customer") {
      const bad = validateIssueForm(form);
      if (bad) { toast.error(bad); return; }
      const p = buildIssuePayload(form.extras);
      start(async () => {
        try {
          const r = await issueRequestItem(item.id, {
            mode,
            employeeId: form.emp?.id ?? null,
            departmentId: form.deptId ? Number(form.deptId) : null,
            siteId: form.siteId ? Number(form.siteId) : null,
            approverName: form.approverName || null,
            note: form.note || null,
            recipientOrg: form.recipientOrg || null,
            dataCategory: form.dataCategory || null,
            receiveQty: form.receiveQty ? Number(form.receiveQty) : null,
            vendorName: p.vendorName, warrantyEnd: p.warrantyEnd, pieces: p.pieces,
            oldAssetId: p.returnedOldAssetId,
            oldDisposition: p.returnedOldAssetId ? (p.returnedOldDisposition ?? "retired") : "none",
          });
          if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
          done(r.createdAssetId);
        } catch {
          toast.error("เชื่อมต่อไม่สำเร็จ — ลองรีเฟรชหน้าแล้วทำใหม่");
        }
      });
    } else {
      start(async () => {
        try {
          const r = await issueRequestItem(item.id, { mode: "consumable", note: conNote || null, receiveQty: conReceiveQty ? Number(conReceiveQty) : null });
          if (!r.success) { toast.error(r.error ?? "จ่ายไม่สำเร็จ"); return; }
          done();
        } catch {
          toast.error("เชื่อมต่อไม่สำเร็จ — ลองรีเฟรชหน้าแล้วทำใหม่");
        }
      });
    }
  };

  const receiveIntoStock = () => {
    start(async () => {
      try {
        const r = await receiveItemToStock(item.id, {});
        if (!r.success) { toast.error(r.error ?? "รับเข้าคลังไม่สำเร็จ"); return; }
        toast.success("รับเข้าคลังแล้ว — เลือกวิธีจ่ายได้เลย");
        onDone();
      } catch {
        toast.error("เชื่อมต่อไม่สำเร็จ — ลองรีเฟรชหน้าแล้วทำใหม่");
      }
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>จ่ายรายการ #{item.lineNo}</DialogTitle>
          <DialogDescription>{item.itemDescription} × {item.quantity}</DialogDescription>
        </DialogHeader>

        {/* ของนอกคลัง (ยังไม่ผูกรายการคลัง) → ต้องรับเข้าคลังก่อน */}
        {!linked ? (
          <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] p-4">
            <p className="text-sm text-amber-700 dark:text-amber-300">รายการนี้ยังไม่ได้อยู่ในคลัง (ผู้ขอพิมพ์ชื่อเอง) — รับเข้าคลังก่อนจึงจ่ายได้</p>
            <Button variant="primary" className="w-full" loading={pending} onClick={receiveIntoStock}>รับเข้าคลัง (สร้างรายการคลังใหม่)</Button>
          </div>
        ) : (
          <>
            {/* วิธีจ่าย + ปุ่มเปลี่ยน (ปุ่มมีขอบ+chevron ให้เห็นชัดว่ากดเปลี่ยนได้) */}
            <div className="flex items-center gap-2 rounded-xl border border-border bg-card/50 px-3 py-2">
              <span className="text-2xs text-muted-foreground">วิธีจ่าย</span>
              <span className="min-w-0 truncate text-xs font-medium text-foreground">{ISSUE_MODE_TH[mode].label}</span>
              <button type="button" onClick={() => setPickerOpen((v) => !v)} aria-expanded={pickerOpen}
                className="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1 text-2xs font-medium text-foreground transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                เปลี่ยนวิธี <ChevronDown className={cn("h-3 w-3 transition-transform", pickerOpen && "rotate-180")} />
              </button>
            </div>

            {pickerOpen && (
              <div className="space-y-1.5" role="radiogroup" aria-label="วิธีจ่าย">
                {MODES.map((m) => {
                  const suggested = m === suggestion;
                  const reason = reasonNotSuggested(m);
                  return (
                    <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode2(m)}
                      className={cn("w-full rounded-xl border p-2.5 text-left transition-colors",
                        mode === m ? "border-primary/45 bg-primary/10" : "border-border hover:border-primary/30",
                        !suggested && mode !== m && "opacity-70")}>
                      <p className="text-xs font-medium text-foreground">{ISSUE_MODE_TH[m].label}{suggested && <span className="ml-1.5 text-2xs text-primary">แนะนำ</span>}</p>
                      <p className="text-2xs text-muted-foreground">{ISSUE_MODE_TH[m].hint}</p>
                      {!suggested && reason && <p className="mt-0.5 text-2xs text-amber-600 dark:text-amber-400">{reason}</p>}
                    </button>
                  );
                })}
              </div>
            )}

            {(mode === "internal" || mode === "customer") && (
              <IssueStockForm value={form} onChange={setForm} departments={departments} sites={sites}
                vendorNames={vendorNames} onHand={stock?.onHand ?? 0} unit="ชิ้น" allowModeToggle={false} showQty={false} showReceiveQty />
            )}

            {mode === "consumable" && (
              <div className="grid gap-3">
                <p className="text-xs text-muted-foreground">คงเหลือ {stock?.onHand ?? 0} ชิ้น · จะตัดสต๊อก {item.quantity} ชิ้น</p>
                {(stock?.onHand ?? 0) <= 0 && (
                  <Field label="รับเข้าก่อนจ่าย (ชิ้น)">
                    <Input value={conReceiveQty} onChange={(e) => setConReceiveQty(e.target.value)} inputMode="numeric" />
                  </Field>
                )}
                <Field label="หมายเหตุ"><Textarea value={conNote} onChange={(e) => setConNote(e.target.value)} /></Field>
              </div>
            )}
          </>
        )}

        {linked && (
          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={pending}>ยกเลิก</Button>
            <Button variant="primary" loading={pending} onClick={submit}>ยืนยันจ่าย</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
