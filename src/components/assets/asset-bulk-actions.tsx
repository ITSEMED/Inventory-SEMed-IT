"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { bulkChangeStatus, bulkInspect } from "@/lib/actions/assets";
import { currentFiscalYearBE } from "@/lib/utils";

export function AssetBulkActions({
  ids, clear, revalidatePath,
}: { ids: number[]; clear: () => void; revalidatePath: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const be = currentFiscalYearBE();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select defaultValue="" disabled={pending} className="h-8 w-36 text-xs"
        onChange={(e) => {
          const v = e.target.value; e.target.value = "";
          if (!v) return;
          start(async () => {
            const r = await bulkChangeStatus({ assetIds: ids, status: v as "active" | "spare" | "repair" | "retired" | "lost", revalidatePaths: [revalidatePath] });
            if (r.ok) { toast.success("เปลี่ยนสถานะแล้ว"); clear(); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
          });
        }}>
        <option value="">เปลี่ยนสถานะ...</option>
        <option value="active">ใช้งาน</option>
        <option value="spare">สำรอง</option>
        <option value="repair">ส่งซ่อม</option>
        <option value="retired">ยกเลิก</option>
      </Select>
      <Button variant="outline" size="sm" className="text-xs" disabled={pending}
        onClick={() => start(async () => {
          const r = await bulkInspect({ assetIds: ids, fiscalYear: be, revalidatePaths: [revalidatePath] });
          if (r.ok) { toast.success(`บันทึกตรวจ PM ปี ${be} แล้ว`); clear(); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
        })}>
        บันทึกตรวจ PM {be}
      </Button>
    </div>
  );
}
