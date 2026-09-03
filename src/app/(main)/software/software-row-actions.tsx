"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { deleteSoftware, setSoftwareCancelled } from "@/lib/actions/software";

/** ลบ/ยกเลิกใช้งานลิขสิทธิ์ — แยกออกมาจาก sam-table.tsx เดิมเพื่อใช้ร่วมกับการ์ดแยกแผน
 * (Basic/Standard) ที่หน้า /software/[id] ได้ด้วย ไม่ต้อง copy-paste ซ้ำ */
export function DeleteSoftwareButton({ id, name }: { id: number; name: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  return (
    <>
      {dialog}
      <Button
        variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending} title="ลบ (ถังขยะ)"
        onClick={async () => {
          if (!(await confirm({ title: `ลบซอฟต์แวร์ "${name ?? ""}"?`, description: "กู้คืนได้จากถังขยะ", tone: "destructive" }))) return;
          start(async () => {
            const r = await deleteSoftware(id);
            if (r.ok) { toast.success("ลบแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
          });
        }}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}

export function CancelSoftwareButton({ id, cancelled }: { id: number; cancelled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost" size="sm" className={cn("gap-1 text-xs", cancelled ? "text-primary" : "text-muted-foreground hover:text-warm")}
      disabled={pending} title={cancelled ? "เปิดใช้งานอีกครั้ง" : "ยกเลิกการใช้งาน"}
      onClick={() => start(async () => {
        const r = await setSoftwareCancelled(id, !cancelled);
        if (r.ok) { toast.success(cancelled ? "เปิดใช้งานแล้ว" : "ยกเลิกการใช้งานแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      })}
    >
      {cancelled ? <RotateCcw className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
    </Button>
  );
}
