"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { type PickItem } from "@/components/procurement/stock-item-picker";
import { ItemRowsEditor, type ProcItemDraft } from "./item-rows-editor";
import { validateItems } from "@/lib/procurement";
import { updateRequestItem } from "@/lib/actions/procurement-requests";
import { sessionErrorToast } from "@/lib/session-error";

type Cat = { id: number; code: string; nameTh: string };
type StockPick = PickItem & { canConvertToAsset: boolean };

/** รายการที่แก้ได้ — ตรงกับสิ่งที่ ProcurementTicketBody มีอยู่แล้ว (row.items ตัวเต็ม) */
export type EditableItem = {
  id: number; lineNo: number; itemDescription: string; quantity: number;
  stockItemId: number | null; categoryId: number | null;
  requestKind: string; oldAssetId: number | null; oldAssetLabel: string | null;
};

/**
 * แก้รายการที่มีอยู่แล้วในคำขอ — เรียก updateRequestItem() (เดิมไม่มี UI เรียกเลย)
 * ใช้ <ItemRowsEditor> ตัวเดียวกับฟอร์มสร้างคำขอ (maxRows=1 ซ่อนปุ่ม "เพิ่มรายการ" อัตโนมัติ)
 * เพื่อไม่ให้ต้องคง markup ของแต่ละช่อง (StockItemPicker/OldAssetPicker/…) ไว้สองที่
 */
export function RequestItemEditDialog({ item, stockPick, categories, onClose, onDone }: {
  item: EditableItem;
  stockPick: StockPick[];
  categories: Cat[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<ProcItemDraft>(() => ({
    key: `edit-${item.id}`,
    pick: { stockItemId: item.stockItemId, itemDescription: item.itemDescription },
    quantity: String(item.quantity),
    requestKind: (item.requestKind as ProcItemDraft["requestKind"]) ?? "new",
    categoryId: item.categoryId != null ? String(item.categoryId) : "",
    oldAsset: item.oldAssetId != null
      ? { id: item.oldAssetId, assetId: item.oldAssetLabel ?? "", label: item.oldAssetLabel ?? "", category: "", status: "", user: null, needsDisposal: false }
      : null,
  }));
  const [err, setErr] = useState<string | undefined>();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const initialDraft: ProcItemDraft = {
    key: `edit-${item.id}`,
    pick: { stockItemId: item.stockItemId, itemDescription: item.itemDescription },
    quantity: String(item.quantity),
    requestKind: (item.requestKind as ProcItemDraft["requestKind"]) ?? "new",
    categoryId: item.categoryId != null ? String(item.categoryId) : "",
    oldAsset: item.oldAssetId != null
      ? { id: item.oldAssetId, assetId: item.oldAssetLabel ?? "", label: item.oldAssetLabel ?? "", category: "", status: "", user: null, needsDisposal: false }
      : null,
  };
  const isDirty = JSON.stringify(draft) !== JSON.stringify(initialDraft);
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const applyOpen = (v: boolean) => { if (!v) onClose(); };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const bad = validateItems([{ itemDescription: draft.pick.itemDescription, quantity: Number(draft.quantity) || 0 }]);
    if (bad) { setErr(bad); return; }
    setErr(undefined);
    start(async () => {
      try {
        const r = await updateRequestItem(item.id, {
          itemDescription: draft.pick.itemDescription,
          stockItemId: draft.pick.stockItemId,
          quantity: Number(draft.quantity) || 1,
          categoryId: draft.categoryId ? Number(draft.categoryId) : null,
          requestKind: draft.requestKind,
          oldAssetId: draft.requestKind !== "new" ? (draft.oldAsset?.id ?? null) : null,
        });
        if (!r.success) { toast.error(r.error ?? "แก้รายการไม่สำเร็จ"); return; }
        toast.success("แก้รายการแล้ว");
        onDone();
      } catch { sessionErrorToast(); }
    });
  };

  return (
    <>
    <Dialog open onOpenChange={(o) => { if (!pending) guardClose(o, applyOpen); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>แก้รายการ #{item.lineNo}</DialogTitle>
          <DialogDescription>แก้ได้จนกว่าจะจ่ายรายการนี้ — จ่ายไปแล้วแก้ไม่ได้</DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="contents">
          <ItemRowsEditor
            value={[draft]}
            onChange={([v]) => { setDraft(v); if (err) setErr(undefined); }}
            stockItems={stockPick}
            categories={categories.map((c) => ({ id: c.id, label: `${c.code} · ${c.nameTh}` }))}
            showCategory
            showOnHand
            maxRows={1}
          />
          {err && <p className="text-xs text-destructive">{err}</p>}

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
