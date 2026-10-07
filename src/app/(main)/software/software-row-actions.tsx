"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2, Ban, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/use-confirm";
import { deleteSoftware, setSoftwareCancelled } from "@/lib/actions/software";

/**
 * ลบ/ยกเลิกใช้งานลิขสิทธิ์ — ตรรกะอยู่ใน hook ให้ทั้งปุ่มไอคอน (การ์ดแยกแผนที่หน้า /software/[id])
 * และเมนู "…" ของใบสิทธิ์ที่หน้า /software เรียกชุดเดียวกัน ไม่ copy-paste ซ้ำ
 */
export function useDeleteSoftware(onDone?: () => void) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  // ถามก่อน แล้วค่อยเริ่ม transition (ถามใน transition แล้วหน้าต่างยืนยันไม่ขึ้น — React 19)
  const remove = async (id: number, name: string | null) => {
    if (!(await confirm({ title: `ลบซอฟต์แวร์ "${name ?? ""}"?`, description: "กู้คืนได้จากถังขยะ", tone: "destructive" }))) return;
    start(async () => {
      const r = await deleteSoftware(id);
      // onDone: หน้ารายละเอียดของใบที่เพิ่งลบต้องพาออกไปหน้าทะเบียน (refresh อยู่ที่เดิมจะเจอ 404)
      if (r.ok) { toast.success("ลบแล้ว"); if (onDone) onDone(); else router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  };
  return { remove, pending, dialog };
}

export function useCancelSoftware() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const toggle = (id: number, cancelled: boolean) => start(async () => {
    const r = await setSoftwareCancelled(id, !cancelled);
    if (r.ok) { toast.success(cancelled ? "เปิดใช้งานแล้ว" : "ยกเลิกการใช้งานแล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
  });
  return { toggle, pending };
}

export function DeleteSoftwareButton({ id, name }: { id: number; name: string | null }) {
  const { remove, pending, dialog } = useDeleteSoftware();
  return (
    <>
      {dialog}
      <Button
        variant="ghost" size="sm" className="gap-1 text-xs text-destructive" disabled={pending} title="ลบ (ถังขยะ)"
        aria-label={`ลบซอฟต์แวร์ ${name ?? ""}`}
        onClick={() => remove(id, name)}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );
}

export function CancelSoftwareButton({ id, cancelled }: { id: number; cancelled: boolean }) {
  const { toggle, pending } = useCancelSoftware();
  return (
    <Button
      variant="ghost" size="sm" className={cn("gap-1 text-xs", cancelled ? "text-primary" : "text-muted-foreground hover:text-warm")}
      disabled={pending} title={cancelled ? "เปิดใช้งานอีกครั้ง" : "ยกเลิกการใช้งาน"}
      onClick={() => toggle(id, cancelled)}
    >
      {cancelled ? <RotateCcw className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
    </Button>
  );
}
