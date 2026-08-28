"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/use-confirm";
import { bulkChangeStatus, bulkInspect } from "@/lib/actions/assets";
import { currentFiscalYearBE } from "@/lib/utils";

const STATUS_LABEL: Record<string, string> = { spare: "สำรอง", repair: "ส่งซ่อม", retired: "ยกเลิก" };

export function AssetBulkActions({
  ids, clear, revalidatePath,
}: { ids: number[]; clear: () => void; revalidatePath: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const be = currentFiscalYearBE();

  return (
    <div className="flex flex-wrap items-center gap-2">
      {confirmDialog}
      <Select defaultValue="" disabled={pending} className="h-8 w-36 text-xs"
        onChange={async (e) => {
          const v = e.target.value; e.target.value = "";
          if (!v) return;
          // ⚠️ ต้อง await confirm() *นอก* startTransition — React 19 ถือ async callback ใน transition
          // เป็น "Action" แล้วหน่วง commit state update ไว้จนกว่า action จะจบ กล่องยืนยันจึงไม่มีวันโผล่
          // (มันรอผู้ใช้กดในกล่องที่ยังไม่ถูก render) = ค้างถาวร ดู people-directory.tsx ที่เจอบั๊กเดียวกัน
          if (!(await confirm({
            title: `เปลี่ยนสถานะ ${ids.length} เครื่องเป็น "${STATUS_LABEL[v] ?? v}"?`,
            description: "กระทบทุกเครื่องที่เลือกพร้อมกัน ย้อนกลับต้องแก้ทีละเครื่อง",
          }))) return;
          start(async () => {
            const r = await bulkChangeStatus({ assetIds: ids, status: v as "spare" | "repair" | "retired" | "lost", revalidatePaths: [revalidatePath] });
            if (r.ok) { toast.success("เปลี่ยนสถานะแล้ว"); clear(); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
          });
        }}>
        <option value="">เปลี่ยนสถานะ...</option>
        {/* "ใช้งาน" (active) ตัดออก — server ปฏิเสธเสมอเพราะ bulk ไม่มีผู้เบิกให้ผูกเป็นรายเครื่อง ใช้ปุ่ม "เบิก" แทน */}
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
