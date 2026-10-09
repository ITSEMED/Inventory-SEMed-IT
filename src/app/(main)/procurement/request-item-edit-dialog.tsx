"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { cn } from "@/lib/utils";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { OldAssetPicker } from "@/components/procurement/old-asset-picker";
import { NX_DIALOG } from "@/components/design/design-actions";
import { REQUEST_KINDS, StockPickField, type ProcItemDraft } from "./item-rows-editor";
import { validateItems } from "@/lib/procurement";
import { updateRequestItem, addRequestItem } from "@/lib/actions/procurement-requests";
import { sessionErrorToast } from "@/lib/session-error";

type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

/** รายการที่แก้ได้ — ตรงกับ row.items ตัวเต็มของ ProcurementTicketNx */
export type EditableItem = {
  /** null = เพิ่มรายการใหม่เข้าใบเดิม (เรียก addRequestItem แทน updateRequestItem) */
  id: number | null; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null;
  requestKind: string; oldAssetId: number | null; oldAssetLabel: string | null;
  /** จ่ายไปแล้วกี่ชิ้น — แถบล่างเทียบของในคลังกับส่วนที่ยังค้าง */
  issuedQty?: number;
};

const toDraft = (item: EditableItem): ProcItemDraft => ({
  key: `edit-${item.id ?? "new"}`,
  pick: { stockItemId: item.stockItemId, itemDescription: item.itemDescription },
  quantity: String(item.quantity),
  requestKind: (item.requestKind as ProcItemDraft["requestKind"]) ?? "new",
  categoryId: item.categoryId != null ? String(item.categoryId) : "",
  oldAsset: item.oldAssetId != null
    ? { id: item.oldAssetId, assetId: item.oldAssetLabel ?? "", label: item.oldAssetLabel ?? "", category: "", status: "", user: null, place: null, department: null, serialNo: null, needsDisposal: false }
    : null,
});

/**
 * แก้รายการที่มีอยู่แล้วในคำขอ หรือเพิ่มรายการใหม่เข้าใบเดิม (item.id = null) — แบบ docs/mockups/procurement-forms-nx-minimal.html
 * ช่องอุปกรณ์ใช้ StockPickField ตัวเดียวกับแถวของหน้าต่างสร้างคำขอ
 */
export function RequestItemEditDialog({ item, requestId, stockPick, categories, onClose, onDone }: {
  item: EditableItem;
  requestId: number;
  stockPick: StockPick[];
  categories: Cat[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [initialDraft] = useState(() => toDraft(item));
  const [draft, setDraft] = useState<ProcItemDraft>(initialDraft);
  const isNew = item.id == null;
  const [err, setErr] = useState<string | undefined>();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const patch = (p: Partial<ProcItemDraft>) => { setDraft((d) => ({ ...d, ...p })); if (err) setErr(undefined); };

  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  const picked = draft.pick.stockItemId != null ? stockPick.find((s) => s.id === draft.pick.stockItemId) : undefined;
  const qtyNum = Number(draft.quantity) || 0;
  const onHand = picked?.onHand ?? 0;
  const issued = item.issuedQty ?? 0;
  const stillNeed = Math.max(0, qtyNum - issued);
  const enough = onHand >= stillNeed;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = validateItems([{ itemDescription: draft.pick.itemDescription, quantity: qtyNum }]);
    if (bad) { setErr(bad); return; }
    setErr(undefined);
    start(async () => {
      try {
        const payload = {
          itemDescription: draft.pick.itemDescription,
          stockItemId: draft.pick.stockItemId,
          quantity: qtyNum || 1,
          categoryId: draft.categoryId ? Number(draft.categoryId) : null,
          requestKind: draft.requestKind,
          oldAssetId: draft.requestKind !== "new" ? (draft.oldAsset?.id ?? null) : null,
        };
        const r = isNew ? await addRequestItem(requestId, payload) : await updateRequestItem(item.id!, payload);
        if (!r.success) { toast.error(r.error ?? (isNew ? "เพิ่มรายการไม่สำเร็จ" : "แก้รายการไม่สำเร็จ")); return; }
        toast.success(isNew ? "เพิ่มรายการแล้ว" : "แก้รายการแล้ว");
        onDone();
      } catch { sessionErrorToast(); }
    });
  };

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
      <DialogContent className={cn(NX_DIALOG, "nxpw nxqd max-w-[560px]")}>
        <DialogHeader>
          <DialogTitle>{isNew ? "เพิ่มรายการในคำขอ" : `แก้รายการ #${item.lineNo}`}</DialogTitle>
          <DialogDescription>
            {isNew ? "เช่น ผู้ขอแจ้งเพิ่มภายหลัง" : "แก้ได้จนกว่าจะจ่ายรายการนี้"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
          <section className="nxpw-sec">
            <Field label="อุปกรณ์" required error={err} hint="เลือกจากคลังเพื่อให้ระบบรู้ยอดและคำนวณของที่ต้องสั่งได้ · ไม่มีในคลังให้พิมพ์ชื่อแล้วกดยืนยัน">
              <StockPickField value={draft.pick} stockItems={stockPick} showOnHand label="รายการนี้"
                onChange={(v) => {
                  const p = v.stockItemId != null ? stockPick.find((s) => s.id === v.stockItemId) : null;
                  patch({ pick: v, categoryId: p?.categoryId != null ? String(p.categoryId) : draft.categoryId });
                }} />
            </Field>
            <div className="nxpw-g2">
              <Field label="จำนวน" required>
                <Input value={draft.quantity} onChange={(e) => patch({ quantity: e.target.value })} inputMode="numeric" />
              </Field>
              <Field label="หมวดอุปกรณ์">
                <Select value={draft.categoryId} onChange={(e) => patch({ categoryId: e.target.value })}>
                  <option value="">— ไม่ระบุ —</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.nameTh}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="รูปแบบการเบิก">
              <div className="nxqd-seg" role="group" aria-label="รูปแบบการเบิก">
                {REQUEST_KINDS.map((k) => (
                  <button key={k.value} type="button" aria-pressed={draft.requestKind === k.value} onClick={() => patch({ requestKind: k.value })}>{k.label}</button>
                ))}
              </div>
            </Field>
            {draft.requestKind !== "new" && (
              <Field label="อุปกรณ์เดิมที่จะถูกแทน" hint="เว้นว่างได้ — เลือกตอนจ่ายได้">
                <OldAssetPicker value={draft.oldAsset} onChange={(v) => patch({ oldAsset: v })}
                  dispositionLabel={draft.requestKind === "replace_lost" ? "สูญหาย" : "ชำรุด"} />
              </Field>
            )}
          </section>

          <div className="nxpw-foot">
            <div className="nxpw-out">
              {picked ? (
                <>
                  <span>ผูกกับของในคลัง</span>
                  <span>ขอ <b>{qtyNum.toLocaleString()}</b>{issued > 0 ? <> · จ่ายแล้ว <b>{issued.toLocaleString()}</b></> : null} · มี <b className={enough ? undefined : "no"}>{onHand.toLocaleString()}</b>{stillNeed === 0 ? " จ่ายครบแล้ว" : enough ? " พอจ่าย" : " ไม่พอ"}</span>
                </>
              ) : (
                <span>{draft.pick.itemDescription.trim() ? "ไม่ผูกคลัง — ระบบไม่รู้ยอดของชิ้นนี้" : "ยังไม่ได้เลือกอุปกรณ์"}</span>
              )}
            </div>
            <div className="nxpw-acts">
              <Button type="button" variant="outline" onClick={() => guardClose(false, applyOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="primary" loading={pending}>{isNew ? "เพิ่มรายการ" : "บันทึก"}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    {confirmDialog}
    </>
  );
}
