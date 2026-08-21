"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/use-confirm";
import { setVendorStatus } from "@/lib/actions/vendor";
import { VENDOR_STATUSES, VENDOR_STATUS_LABEL, VENDOR_STATUS_BADGE_VARIANT, isVendorStatus, type VendorStatus } from "@/lib/vendor-status";

/** ป้ายสถานะอย่างเดียว (อ่านอย่างเดียว) — ใช้ในตารางรายชื่อ */
export function VendorStatusBadge({ status, className }: { status: string; className?: string }) {
  const s: VendorStatus = isVendorStatus(status) ? status : "active";
  return <Badge variant={VENDOR_STATUS_BADGE_VARIANT[s]} className={className}>{VENDOR_STATUS_LABEL[s]}</Badge>;
}

/** ป้าย + dropdown เปลี่ยนสถานะ — ใช้ในหน้ารายละเอียดร้าน */
export function VendorStatusControl({ vendorId, status }: { vendorId: number; status: string }) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [pending, start] = useTransition();
  const current: VendorStatus = isVendorStatus(status) ? status : "active";

  async function change(next: string) {
    if (!isVendorStatus(next) || next === current) return;
    // ตั้ง "บัญชีดำ" กระทบการตัดสินใจจัดซื้อ/ส่งซ่อมทั้งระบบต่อไป — ความเสี่ยงสูงกว่าลบผู้ติดต่อคนหนึ่ง
    // ที่มี useConfirm() กั้นอยู่แล้ว จึงต้องยืนยันด้วยเช่นกัน (สถานะอื่นเปลี่ยนกลับได้เอง ไม่ต้องกั้น)
    if (next === "blacklist") {
      const ok = await confirm({
        title: "ตั้งเป็นบัญชีดำ?",
        description: "ผู้จำหน่ายรายนี้จะถูกทำเครื่องหมายว่าไม่ควรใช้งานต่อ — มีผลกับการตัดสินใจจัดซื้อ/ส่งซ่อมในอนาคต เปลี่ยนสถานะกลับได้ภายหลังถ้าจำเป็น",
        confirmLabel: "ตั้งเป็นบัญชีดำ",
        tone: "destructive",
      });
      if (!ok) return;
    }
    start(async () => {
      const r = await setVendorStatus({ id: vendorId, status: next });
      if (!r.ok) { toast.error(r.error ?? "เปลี่ยนสถานะไม่สำเร็จ"); return; }
      toast.success(`เปลี่ยนสถานะเป็น “${VENDOR_STATUS_LABEL[next]}” แล้ว`);
      router.refresh();
    });
  }

  return (
    <>
      <Select
        value={current}
        onChange={(e) => change(e.target.value)}
        disabled={pending}
        aria-label="สถานะผู้จำหน่าย"
        className="h-9 w-auto min-w-[9rem]"
      >
        {VENDOR_STATUSES.map((s) => <option key={s} value={s}>{VENDOR_STATUS_LABEL[s]}</option>)}
      </Select>
      {confirmDialog}
    </>
  );
}
