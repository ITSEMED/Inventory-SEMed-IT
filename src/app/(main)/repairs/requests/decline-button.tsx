"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { usePrompt } from "@/components/ui/use-confirm";
import { declineRequest } from "@/lib/actions/repair-requests";
import type { Row } from "./shared";
import { useRequestWorkflow } from "./workflow";

/**
 * ปุ่ม "ไม่รับ" (R3) — ปิดคำร้องพร้อมเหตุผลบังคับ ผู้แจ้งเห็นเหตุผลในหน้าติดตาม
 * แสดงเฉพาะใบที่ยังเปิดอยู่และยังไม่แปลงเป็นใบซ่อม · iconOnly = ปุ่มไอคอนในแถวตาราง (ที่แคบ)
 */
export function DeclineButton({ row, className, iconOnly = false }: { row: Row; className?: string; iconOnly?: boolean }) {
  const wf = useRequestWorkflow();
  const router = useRouter();
  const { prompt, dialog } = usePrompt();
  const [busy, setBusy] = useState(false);
  if (row.convertedTicket || !wf.isOpenish(row.status)) return null;

  async function onClick(e: React.MouseEvent) {
    e.stopPropagation();
    const reason = await prompt({
      title: `ไม่รับดำเนินการ ${row.requestNo}`,
      label: "เหตุผลที่ไม่รับ",
      description: "ปิดคำร้องนี้ และผู้แจ้งจะเห็นเหตุผลในหน้าติดตาม (เปิดเคสใหม่ภายหลังได้)",
      placeholder: "เช่น ซ้ำกับคำร้องอื่น / ไม่ใช่ปัญหาของระบบ / นอกขอบเขตงาน IT",
      confirmLabel: "ไม่รับและปิดคำร้อง",
    });
    if (reason == null) return;
    setBusy(true);
    const r = await declineRequest(row.id, reason);
    setBusy(false);
    if (r.success) { toast.success(`ปิดคำร้อง ${row.requestNo} (ไม่รับดำเนินการ)`); router.refresh(); }
    else toast.error(r.error);
  }

  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        aria-label={`ไม่รับคำร้อง ${row.requestNo}`}
        title="ไม่รับดำเนินการ (ระบุเหตุผล)"
        className={cn(
          "inline-flex min-h-11 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/45 disabled:opacity-60 sm:min-h-8",
          className,
        )}
      >
        <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {!iconOnly && "ไม่รับ"}
      </button>
      {dialog}
    </>
  );
}
