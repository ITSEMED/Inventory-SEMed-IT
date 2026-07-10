"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { deleteAssetRepairHistory } from "@/lib/actions/repairs";

export function DeleteRepairHistoryButton({ assetId, label }: { assetId: number; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      disabled={pending}
      onClick={() => {
        if (!confirm(`ลบประวัติซ่อมทั้งหมดของ ${label} ถาวร?\nจะหายจากระบบและกู้คืนไม่ได้`)) return;
        start(async () => {
          const r = await deleteAssetRepairHistory(assetId);
          if (r.ok) { toast.success(`ลบประวัติซ่อมแล้ว (${r.deleted ?? 0} ใบ)`); router.refresh(); }
          else toast.error(r.error ?? "ลบไม่สำเร็จ");
        });
      }}
      className="inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/5 px-2 py-1 text-[10px] font-medium text-destructive transition-colors hover:bg-destructive/15 disabled:opacity-50"
      title="ลบประวัติซ่อมทั้งหมดของเครื่องนี้"
    >
      <Trash2 className="h-3 w-3" /> ลบประวัติทั้งหมด
    </button>
  );
}
