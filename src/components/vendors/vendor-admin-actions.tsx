"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Merge, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Field } from "@/components/ui/field";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/use-confirm";
import { useUnsavedChangesGuard } from "@/components/ui/use-unsaved-changes-guard";
import { mergeVendors, deleteVendor, vendorUsage } from "@/lib/actions/vendor";

export type MergeCandidate = { id: number; name: string; usage: number };

// ป้ายไทยของแต่ละความสัมพันธ์ — คู่กับ VENDOR_RELATIONS ใน actions/vendor.ts (แหล่งความจริงของตัวนับ)
// เก็บซ้ำที่นี่เพราะไฟล์นั้นมี "use server" ทุก export ต้องเป็น async action เอาป้ายธรรมดาออกมาไม่ได้
const RELATION_LABEL: Record<string, string> = {
  assets: "อุปกรณ์", repairTickets: "ใบซ่อม", assetComponents: "ชิ้นส่วน",
  upsBatteryReplacements: "แบต UPS", printerTonerReplacements: "หมึกพิมพ์", budgetExpenses: "รายจ่าย",
  stockTransactions: "รายการคลัง", contracts: "สัญญา", maintenanceVisits: "งาน PM", procurementRequests: "คำขอจัดซื้อ",
  systemIncidents: "เหตุขัดข้อง",
};

/**
 * ปุ่มรวม/ลบผู้จำหน่าย — ย้ายมาจากแท็บ settings เดิม (ตอนนี้ settings ไม่มีแท็บผู้จำหน่ายแล้ว)
 * อยู่ที่หน้ารายชื่อเพราะเป็นการกระทำ "ข้ามร้าน" ต้องเห็นร้านอื่นเป็นตัวเลือกปลายทาง
 */
export function VendorAdminActions({ vendor, allVendors }: { vendor: MergeCandidate; allVendors: MergeCandidate[] }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [toId, setToId] = useState("");
  const [toError, setToError] = useState("");

  const isDirty = mergeOpen && toId !== "";
  const guardClose = useUnsavedChangesGuard(isDirty, confirm);

  function doMerge(e: React.FormEvent) {
    e.preventDefault();
    // ปุ่มเปิดเสมอ (§7) แต่ยังไม่เลือกปลายทาง = error ใต้ช่อง ไม่ส่งไป server ให้เด้ง toast
    // (mergeVendors ฝั่ง server ก็ยังเช็คซ้ำอยู่ — "ไม่พบผู้จำหน่ายปลายทาง")
    if (!toId) { setToError("กรุณาเลือกผู้จำหน่ายปลายทาง"); document.getElementById("merge-to")?.focus(); return; }
    setToError("");
    const target = allVendors.find((v) => v.id === Number(toId));
    start(async () => {
      const r = await mergeVendors({ fromId: vendor.id, toId: Number(toId) });
      if (!r.ok) { toast.error(r.error ?? "รวมไม่สำเร็จ"); return; }
      toast.success(`รวม “${vendor.name}” เข้ากับ “${target?.name ?? "ปลายทาง"}” แล้ว`);
      setMergeOpen(false);
      router.refresh();
    });
  }

  async function doDelete() {
    // เดิมบอกแค่ "ผูกอยู่กับ N รายการ" — ผู้ใช้กดลบแล้วงงว่า N รายการนั้นคืออะไร หาที่ไหนไม่เจอ
    // (เจอจริง 2569-08-25) ดึงรายละเอียดแยกตามประเภทมาบอกให้ชัดก่อนที่จะกันไม่ให้ลบ
    const breakdown = vendor.usage > 0
      ? await vendorUsage(vendor.id).then((u) =>
          Object.entries(u.counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${RELATION_LABEL[k] ?? k}`).join(" · ")
        ).catch(() => `${vendor.usage} รายการ`)
      : "";
    const ok = await confirm({
      title: `ลบ “${vendor.name}”?`,
      description: vendor.usage > 0
        ? `ผู้จำหน่ายรายนี้ผูกอยู่กับ ${breakdown} — ลบไม่ได้ ให้ใช้ “รวม” เพื่อย้ายไปรายอื่นแทน หรือเปิดหน้ารายละเอียดร้านนี้เพื่อดูรายการ`
        : "การลบนี้ย้อนกลับไม่ได้",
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

  return (
    <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
      {/* h-11 w-11 ต่ำกว่า md (เป้ากด ≥44px, DESIGN.md §6) — เดิม 32px ทุกขนาดจอ ทั้งที่มุมมองการ์ด
          ของตารางนี้มีไว้สำหรับจอแคบโดยเฉพาะ ย่อกลับเป็น 32px ที่ md ขึ้นไปเหมือนเดิม (จอกว้างมีเนื้อที่พอ
          ให้ปุ่มเล็กลงได้โดยไม่กระทบการกดพลาด) */}
      <button
        type="button"
        onClick={() => { setToId(""); setToError(""); setMergeOpen(true); }}
        disabled={pending}
        aria-label={`รวมผู้จำหน่าย ${vendor.name} เข้ากับรายอื่น`}
        title="รวมกับรายอื่น"
        className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-40 md:h-8 md:w-8"
      >
        <Merge className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={doDelete}
        disabled={pending}
        aria-label={`ลบผู้จำหน่าย ${vendor.name}`}
        title="ลบ"
        className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/50 disabled:opacity-40 md:h-8 md:w-8"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>

      <Dialog open={mergeOpen} onOpenChange={(v) => { if (!pending) guardClose(v, setMergeOpen); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>รวม “{vendor.name}” เข้ากับ</DialogTitle></DialogHeader>
          <form onSubmit={doMerge} className="contents">
            <Field id="merge-to" label="ผู้จำหน่ายปลายทาง" required error={toError || undefined} hint="ของที่ผูกกับร้านนี้จะย้ายไปรวมกับร้านที่เลือก">
              <Select value={toId} onChange={(e) => { setToId(e.target.value); if (e.target.value) setToError(""); }}>
                <option value="">— เลือกปลายทาง —</option>
                {allVendors.filter((v) => v.id !== vendor.id).map((v) => (
                  <option key={v.id} value={v.id}>{v.name}{v.usage > 0 ? ` (${v.usage})` : ""}</option>
                ))}
              </Select>
            </Field>
            <p className="text-xs text-muted-foreground">
              “{vendor.name}” จะถูกลบ และของที่ผูกอยู่ {vendor.usage} รายการ (อุปกรณ์ · ใบซ่อม · สัญญา · งาน PM ·
              รายการคลัง · รายจ่าย · คำขอจัดซื้อ · เหตุขัดข้อง · ผู้ติดต่อ) จะย้ายไปปลายทางทั้งหมด
            </p>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => guardClose(false, setMergeOpen)} disabled={pending}>ยกเลิก</Button>
              <Button type="submit" variant="destructive" loading={pending}>ยืนยันรวม</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}
