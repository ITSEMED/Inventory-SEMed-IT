"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { FormPanel } from "@/components/ui/form-panel";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { selectPriceWinner } from "@/lib/actions/price-compare";
import { assessSelection, formatMoney2, formatScore } from "@/lib/price-compare/price-compare.pure";
import type { PriceComparisonDetail } from "@/lib/price-compare-query";

/**
 * เลือกร้านที่ชนะ = ล็อกใบ (แก้ราคา/น้ำหนัก/ไฟล์แนบไม่ได้จนกว่าจะยกเลิกการเลือก)
 * บังคับกรอกเหตุผลเมื่อ: ไม่ใช่อันดับ 1 · ร้านเสนอไม่ครบ/ยอดไม่ถูกต้อง · ร้านบัญชีดำ · ยืนราคาหมดอายุ
 * เงื่อนไขเดียวกับที่ server ตัดสินใน selectPriceWinner (assessSelection ตัวเดียวกัน) — ที่นี่แค่แสดงล่วงหน้า
 */
export function SelectWinnerDialog({ data, onClose }: { data: PriceComparisonDetail; onClose: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [quoteId, setQuoteId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(quoteId != null || reason !== "", confirm);

  // เรียงอันดับ 1 ขึ้นก่อน แล้วร้านที่ไม่มีอันดับตามลำดับที่กรอก
  const ordered = useMemo(() => {
    const rank = new Map(data.result.quotes.map((r) => [r.quoteId, r.rank]));
    return [...data.quotes].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999) || a.sortOrder - b.sortOrder);
  }, [data]);

  const current = quoteId != null ? data.quotes.find((q) => q.id === quoteId) : undefined;
  const result = quoteId != null ? data.result.quotes.find((r) => r.quoteId === quoteId) : undefined;
  const assessed = result && current
    ? assessSelection({ result, reason: "x", blacklisted: current.blacklisted, expired: current.expired })
    : null;

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (quoteId == null || !current || !result) errs.quote = "เลือกร้านที่ชนะ";
    else {
      const a = assessSelection({ result, reason, blacklisted: current.blacklisted, expired: current.expired });
      if (a.error) errs.reason = a.error;
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) { focusFirstError(errs, { summaryRef }); return; }
    start(async () => {
      const r = await selectPriceWinner(data.id, quoteId as number, reason);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`เลือก ${current!.vendorName} แล้ว — ใบถูกล็อก`);
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={`${NX_DIALOG} sm:max-w-xl`}>
          <DialogHeader>
            <DialogTitle>เลือกร้านที่ชนะ</DialogTitle>
            <DialogDescription>เลือกแล้วใบนี้จะถูกล็อก — ต้องยกเลิกการเลือกก่อนจึงแก้ราคา น้ำหนัก หรือไฟล์แนบได้ คะแนนและอันดับ ณ ตอนนี้จะถูกบันทึกไว้กับใบพิมพ์</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <Field id="f-quote" group label="ร้าน" required error={errors.quote}>
              <div className="grid gap-2">
                {ordered.map((q) => {
                  const r = data.result.quotes.find((x) => x.quoteId === q.id);
                  const checked = quoteId === q.id;
                  return (
                    <label
                      key={q.id}
                      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${checked ? "border-primary/50 bg-primary/[0.06]" : "border-border hover:bg-muted/40"}`}
                    >
                      <input
                        type="radio" name="winner" checked={checked} className="mt-1 h-4 w-4 shrink-0 accent-primary"
                        onChange={() => { setQuoteId(q.id); setErrors({}); }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span className="min-w-0 break-words font-medium text-foreground">{q.vendorName}</span>
                          <Badge variant={r?.rank === 1 ? "active" : "secondary"}>{r?.rank != null ? `อันดับ ${r.rank}` : "ไม่มีอันดับ"}</Badge>
                          {q.blacklisted && <Badge variant="destructive">บัญชีดำ</Badge>}
                          {q.expired && <Badge variant="expired">ยืนราคาหมดอายุ</Badge>}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                          {r?.rankable ? `ยอดสุทธิ ${formatMoney2(r.money.net)} · คะแนนรวม ${formatScore(r.total)}` : r?.invalidReason ?? (r && r.missingCount > 0 ? `ยังกรอกไม่ครบ ${r.missingCount} รายการ` : r && r.notOfferedCount > 0 ? `ร้านไม่เสนอ ${r.notOfferedCount} รายการ` : "ไม่มีข้อมูล")}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </Field>
            {assessed && assessed.reasonRequired && (
              <FormPanel tone="warm">
                <p className="text-xs text-foreground">ต้องระบุเหตุผลที่เลือกร้านนี้: {assessed.reasons.join(" · ")}</p>
                <Field id="f-reason" label="เหตุผลที่เลือก" required error={errors.reason}>
                  <Textarea value={reason} rows={3} onChange={(e) => { setReason(e.target.value); setErrors((er) => ({ ...er, reason: "" })); }} />
                </Field>
              </FormPanel>
            )}
            {assessed && !assessed.reasonRequired && (
              <Field id="f-reason" label="หมายเหตุประกอบการเลือก" hint="ไม่บังคับ — ขึ้นบนใบพิมพ์">
                <Textarea value={reason} rows={2} onChange={(e) => setReason(e.target.value)} />
              </Field>
            )}
            <DialogFooter className="mt-1">
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>เลือกร้านนี้และล็อกใบ</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
