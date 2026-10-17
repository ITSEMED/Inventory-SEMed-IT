"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { ALERT_CATEGORY_BY_KEY, type AlertCategoryKey } from "@/lib/alerts/registry";
import { MAX_STATE_SNOOZE_DAYS } from "@/lib/alerts/ack-key";
import { ackAlert } from "@/lib/actions/alert-acks";
import { NX_DLG } from "@/styles/nx-fonts";

export type AckTarget = { alertKey: string; condHash: string; category: AlertCategoryKey; name: string };

/** ตัวเลือกความยาวการพัก — เลือกจากปุ่มแทนปฏิทิน เพราะคำถามจริงคือ "อีกกี่วันค่อยเตือน" ไม่ใช่ "วันที่เท่าไหร่" */
const SNOOZE_DAYS = [3, 7, 14, 30] as const;

export function AckDialog({
  target, onOpenChange, onDone,
}: {
  target: AckTarget | null;
  onOpenChange: (v: boolean) => void;
  onDone?: () => void;
}) {
  const meta = target ? ALERT_CATEGORY_BY_KEY[target.category] : null;
  const isState = meta?.kind === "state";
  // state ปิดถาวรไม่ได้ (กติกาบังคับที่ server action) จึงตั้งค่าเริ่มต้นเป็นพัก 7 วัน
  const [days, setDays] = useState<number | null>(7);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const initialDays = isState ? 7 : null;

  useEffect(() => {
    if (!target) return;
    setDays(ALERT_CATEGORY_BY_KEY[target.category].kind === "state" ? 7 : null);
    setReason("");
  }, [target]);

  const isDirty = target != null && (days !== initialDays || reason !== "");
  const { confirm, dialog: confirmDialog } = useConfirm();
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    if (isState && !reason.trim()) { setReasonError("กรุณาระบุเหตุผล — จะถูกบันทึกในประวัติการใช้งาน"); return; }
    setReasonError(undefined);
    start(async () => {
      const snoozeUntil = days == null ? null : new Date(Date.now() + days * 86400000).toISOString();
      const res = await ackAlert({
        alertKey: target.alertKey, category: target.category, conditionHash: target.condHash,
        snoozeUntil, reason,
      });
      if (!res.success) { toast.error(res.error ?? "พักการแจ้งเตือนไม่สำเร็จ"); return; }
      toast.success(days == null ? "รับทราบแล้ว" : `พักการแจ้งเตือนไว้ ${days} วัน`);
      onOpenChange(false);
      onDone?.();
    });
  }

  return (
    <>
    <Dialog open={target != null} onOpenChange={(v) => { if (!pending) guardClose(v, onOpenChange); }}>
      <DialogContent className={`${NX_DLG} max-w-md`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
              <BellOff className="h-4 w-4" aria-hidden="true" />
            </span>
            พักการแจ้งเตือน
          </DialogTitle>
          <DialogDescription asChild>
            <div className="pt-1 text-sm leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">{target?.name}</span>
              <br />
              {isState
                ? "รายการที่ค้างอยู่ปิดถาวรไม่ได้ — เลือกได้แค่ว่าจะให้กลับมาเตือนเมื่อไหร่ และต้องบอกเหตุผลไว้ในประวัติ"
                : "รับทราบแล้วจะหายจากทุกหน้าและจาก Discord — แต่จะกลับมาเตือนเองเมื่อเหลือเวลาน้อยกว่านี้ หรือถ้าวันหมดอายุถูกแก้"}
            </div>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
        <div className="grid gap-4">
          <Field label="กลับมาเตือนอีกครั้งใน">
            <div className="flex flex-wrap gap-2">
              {SNOOZE_DAYS.filter((d) => !isState || d <= MAX_STATE_SNOOZE_DAYS).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  aria-pressed={days === d}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                    days === d
                      ? "border-primary/40 bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {d} วัน
                </button>
              ))}
              {!isState && (
                <button
                  type="button"
                  onClick={() => setDays(null)}
                  aria-pressed={days === null}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                    days === null
                      ? "border-primary/40 bg-primary/15 text-primary"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  รับทราบแล้ว ไม่ต้องเตือนอีก
                </button>
              )}
            </div>
          </Field>

          <Field
            label={isState ? "เหตุผล" : "เหตุผล (ไม่บังคับ)"}
            required={isState}
            error={reasonError}
            hint={reasonError ? undefined : (isState ? "จะถูกบันทึกในประวัติการใช้งานพร้อมชื่อคุณ" : undefined)}
          >
            <Textarea
              value={reason}
              onChange={(e) => { setReason(e.target.value); if (reasonError) setReasonError(undefined); }}
              rows={2}
              maxLength={300}
              placeholder={isState ? "เช่น รอผู้จัดการยืนยันว่าเครื่องอยู่ที่ไหน" : ""}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => guardClose(false, onOpenChange)} disabled={pending}>ยกเลิก</Button>
          <Button type="submit" variant="primary" loading={pending}>
            {days == null ? "รับทราบ" : `พักไว้ ${days} วัน`}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
