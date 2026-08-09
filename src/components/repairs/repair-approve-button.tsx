"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { approveRepair, revokeRepairApproval } from "@/lib/actions/repairs";

export function RepairApproveButton({ id, approved }: { id: number; approved: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  function approve() {
    start(async () => {
      const r = await approveRepair({ id });
      if (r.ok) { toast.success("อนุมัติค่าซ่อมแล้ว — ปิดงานได้แล้ว"); router.refresh(); }
      else toast.error(r.error ?? "อนุมัติไม่สำเร็จ");
    });
  }
  async function revoke() {
    if (!(await confirm({ title: "ถอนการอนุมัตินี้?", description: "ใบงานจะกลับไปสถานะรออนุมัติค่าซ่อม" }))) return;
    start(async () => {
      const r = await revokeRepairApproval({ id });
      if (r.ok) { toast.info("ถอนการอนุมัติแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  if (approved) {
    return (
      <>
        {dialog}
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={pending} onClick={revoke}>
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" /> ถอนอนุมัติ
        </Button>
      </>
    );
  }
  return (
    <Button size="sm" className="gap-1.5 bg-amber-500 text-xs text-white hover:bg-amber-600" disabled={pending} onClick={approve}>
      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> อนุมัติค่าซ่อม
    </Button>
  );
}
