"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { NX_DIALOG } from "@/components/design/design-actions";
import { mergeVendors, deleteVendor, vendorUsage } from "@/lib/actions/vendor";
import { VENDOR_RELATION_LABEL } from "@/lib/vendors/vendor-view.pure";

export type MergeCandidate = { id: number; name: string; usage: number };

/**
 * รวม/ลบผู้ให้บริการ — อยู่ที่หน้ารายชื่อเพราะเป็นการกระทำ "ข้ามร้าน" ต้องเห็นร้านอื่นเป็นตัวเลือกปลายทาง
 *
 * เป็น hook ที่คืน `dialogs` ให้หน้าวางครั้งเดียวนอกรายการ/เมนู — ปุ่มที่เรียก askMerge/askDelete อยู่ได้ทั้งในนามบัตร
 * และในเมนู "⋯" ของตาราง (หน้าต่างที่วาดใต้เมนูจะหายไปพร้อมเมนูตอนเมนูปิด)
 */
export function useVendorAdmin(allVendors: MergeCandidate[]) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [mergeFrom, setMergeFrom] = useState<MergeCandidate | null>(null);
  const [toId, setToId] = useState("");
  const [toError, setToError] = useState("");

  const isDirty = mergeFrom != null && toId !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);
  const setMergeOpen = (open: boolean) => { if (!open) setMergeFrom(null); };

  function askMerge(vendor: MergeCandidate) {
    setToId(""); setToError(""); setMergeFrom(vendor);
  }

  function doMerge(e: React.FormEvent) {
    e.preventDefault();
    if (!mergeFrom) return;
    // ปุ่มเปิดเสมอ (§7) แต่ยังไม่เลือกปลายทาง = error ใต้ช่อง ไม่ส่งไป server ให้เด้ง toast
    // (mergeVendors ฝั่ง server ก็ยังเช็คซ้ำอยู่ — "ไม่พบผู้จำหน่ายปลายทาง")
    if (!toId) { setToError("กรุณาเลือกผู้ให้บริการปลายทาง"); document.getElementById("merge-to")?.focus(); return; }
    setToError("");
    const from = mergeFrom;
    const target = allVendors.find((v) => v.id === Number(toId));
    start(async () => {
      const r = await mergeVendors({ fromId: from.id, toId: Number(toId) });
      if (!r.ok) { toast.error(r.error ?? "รวมไม่สำเร็จ"); return; }
      toast.success(`รวม “${from.name}” เข้ากับ “${target?.name ?? "ปลายทาง"}” แล้ว`);
      setMergeFrom(null);
      router.refresh();
    });
  }

  async function askDelete(vendor: MergeCandidate) {
    if (vendor.usage > 0) {
      // ร้านที่ยังมีของผูกอยู่ลบไม่ได้ — บอกว่าผูกกับอะไร แล้วพาไปทางที่ทำได้ (รวมร้าน) แทนปุ่ม "ยืนยันลบ" ที่กดแล้วโดนปฏิเสธ
      const breakdown = await vendorUsage(vendor.id).then((u) =>
        Object.entries(u.counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${VENDOR_RELATION_LABEL[k] ?? k}`).join(" · ")
      ).catch(() => `${vendor.usage} รายการ`);
      const goMerge = await confirm({
        title: `ลบ “${vendor.name}” ไม่ได้`,
        description: `ร้านนี้ผูกอยู่กับ ${breakdown} — ให้ใช้ “รวมกับร้านอื่น” เพื่อย้ายของไปร้านอื่นก่อน หรือเปิดหน้าร้านเพื่อดูรายการ`,
        confirmLabel: "รวมกับร้านอื่น",
        cancelLabel: "ปิด",
      });
      if (goMerge) askMerge(vendor);
      return;
    }
    const ok = await confirm({
      title: `ลบ “${vendor.name}”?`,
      description: "ร้านนี้ยังไม่ผูกกับรายการใด การลบนี้ย้อนกลับไม่ได้",
      confirmLabel: "ยืนยันลบ",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteVendor(vendor.id);
      if (!r.ok) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบแล้ว");
      router.refresh();
    });
  }

  const dialogs = (
    <>
      <Dialog open={mergeFrom != null} onOpenChange={(v) => { if (!pending) guardClose(v, setMergeOpen); }}>
        <DialogContent className={NX_DIALOG}>
          <DialogHeader><DialogTitle>รวม “{mergeFrom?.name}” เข้ากับร้านอื่น</DialogTitle></DialogHeader>
          <form onSubmit={doMerge} className="contents">
            <Field id="merge-to" label="ผู้ให้บริการปลายทาง" required error={toError || undefined} hint="ของที่ผูกกับร้านนี้จะย้ายไปรวมกับร้านที่เลือก">
              <Select value={toId} onChange={(e) => { setToId(e.target.value); if (e.target.value) setToError(""); }}>
                <option value="">— เลือกปลายทาง —</option>
                {allVendors.filter((v) => v.id !== mergeFrom?.id).map((v) => (
                  <option key={v.id} value={v.id}>{v.name}{v.usage > 0 ? ` (${v.usage})` : ""}</option>
                ))}
              </Select>
            </Field>
            <p className="text-xs text-muted-foreground">
              “{mergeFrom?.name}” จะถูกลบ และของที่ผูกอยู่ {mergeFrom?.usage ?? 0} รายการ (อุปกรณ์ · ใบซ่อม · สัญญา · งาน PM ·
              รายการคลัง · รายจ่าย · คำขอจัดซื้อ · เหตุขัดข้อง · ผู้ติดต่อ) จะย้ายไปปลายทางทั้งหมด ย้อนกลับไม่ได้
            </p>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setMergeOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="destructive" loading={pending}>ยืนยันรวม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </>
  );

  return { askMerge, askDelete, pending, dialogs };
}
