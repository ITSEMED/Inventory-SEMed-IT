"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormErrorSummary } from "@/components/ui/form-error-summary";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { focusFirstError } from "@/lib/focus-first-error";
import { setPriceWeights } from "@/lib/actions/price-compare";
import { assessWeights, type Weights } from "@/lib/price-compare/price-compare.pure";
import { parseIntInput } from "@/lib/price-compare/parse-input";

const CRITERIA: { key: keyof Weights; label: string; hint: string }[] = [
  { key: "price", label: "ราคา", hint: "ยอดสุทธิรวม VAT ต่ำสุด = เต็ม 100" },
  { key: "delivery", label: "ระยะส่งมอบ", hint: "ส่งเร็วสุด = เต็ม 100" },
  { key: "warranty", label: "รับประกัน", hint: "รับประกันนานสุด = เต็ม 100" },
  { key: "quality", label: "คุณภาพ", hint: "คะแนนที่กรอกเอง 0–100 ในใบเสนอราคาแต่ละร้าน" },
];

/** ปรับน้ำหนักคะแนนของใบนี้ (จำนวนเต็ม 0–100 รวม 100) — ผู้เรียก mount เฉพาะตอนเปิด */
export function WeightsDialog({ comparisonId, weights, defaults, isAdmin, onClose }: {
  comparisonId: number;
  weights: Weights;
  defaults: Weights;
  isAdmin: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toText = (w: Weights): Record<keyof Weights, string> => ({ price: String(w.price), delivery: String(w.delivery), warranty: String(w.warranty), quality: String(w.quality) });
  const [baseline] = useState(() => JSON.stringify(toText(weights)));
  const [text, setText] = useState(() => toText(weights));
  const [asDefault, setAsDefault] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const summaryRef = useRef<HTMLDivElement>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(JSON.stringify(text) !== baseline || asDefault, confirm);

  const parsed = CRITERIA.map((c) => parseIntInput(text[c.key]));
  const sum = parsed.reduce((a, p) => a + (p.value ?? 0), 0);

  function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    CRITERIA.forEach((c, i) => {
      if (parsed[i].invalid || parsed[i].value == null) errs[`w-${c.key}`] = `น้ำหนัก${c.label}ต้องเป็นจำนวนเต็ม 0–100`;
    });
    if (Object.keys(errs).length === 0) {
      const w: Weights = { price: parsed[0].value!, delivery: parsed[1].value!, warranty: parsed[2].value!, quality: parsed[3].value! };
      const err = assessWeights(w);
      if (err) errs["w-price"] = err; // ผูกกับช่องแรกให้โฟกัส/ขึ้นใต้ช่อง (ผลรวมเป็นของทั้งชุด)
      else {
        setErrors({});
        start(async () => {
          const r = await setPriceWeights(comparisonId, w, asDefault);
          if (!r.ok) { toast.error(r.error); return; }
          toast.success(asDefault ? "ปรับน้ำหนักคะแนนแล้ว และใช้เป็นค่าเริ่มต้นของใบใหม่" : "ปรับน้ำหนักคะแนนแล้ว");
          onClose();
          router.refresh();
        });
        return;
      }
    }
    setErrors(errs);
    focusFirstError(errs, { summaryRef });
  }

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, (x) => { if (!x) onClose(); }); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader>
            <DialogTitle>น้ำหนักคะแนน</DialogTitle>
            <DialogDescription>กำหนดว่าแต่ละเกณฑ์มีผลต่อคะแนนรวมเท่าไร — รวมกันต้องเป็น 100 พอดี (ค่าเริ่มต้น {defaults.price}/{defaults.delivery}/{defaults.warranty}/{defaults.quality})</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-3">
            <FormErrorSummary ref={summaryRef} errors={errors} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CRITERIA.map((c) => (
                <Field key={c.key} id={`f-w-${c.key}`} label={`${c.label} (%)`} required hint={c.hint} error={errors[`w-${c.key}`]}>
                  <Input
                    value={text[c.key]} inputMode="numeric" className="text-right tabular-nums"
                    onChange={(e) => { setText((t) => ({ ...t, [c.key]: e.target.value })); setErrors({}); }}
                  />
                </Field>
              ))}
            </div>
            <p className={`text-sm tabular-nums ${sum === 100 ? "text-foreground" : "text-warm"}`} aria-live="polite">
              รวม {sum} / 100{sum === 100 ? "" : sum > 100 ? ` — เกิน ${sum - 100}` : ` — ขาดอีก ${100 - sum}`}
            </p>
            {/* เฉพาะผู้ดูแลระบบ — server ตรวจซ้ำด้วย requireAdmin เมื่อส่ง asDefault */}
            {isAdmin && (
              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
                <input type="checkbox" checked={asDefault} className="mt-0.5 h-4 w-4 shrink-0 accent-primary" onChange={(e) => setAsDefault(e.target.checked)} />
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">ใช้เป็นค่าเริ่มต้นของใบที่สร้างใหม่</span>
                  <span className="block text-xs text-muted-foreground">ใบที่มีอยู่แล้วไม่เปลี่ยน</span>
                </span>
              </label>
            )}
            <DialogFooter className="mt-1">
              <Button type="button" variant="ghost" onClick={() => { setText(toText(defaults)); setErrors({}); }} disabled={pending} className="sm:mr-auto">ใช้ค่าเริ่มต้น</Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => guardClose(false, (x) => { if (!x) onClose(); })}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );
}
