"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { ScrollText, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VisitDetailHeader, VisitDetailBody, type VisitDetailFull } from "./visit-detail-body";
import type { ExpenseCreateContext } from "./create-expense-from-visit-button";
import { NX_DLG } from "@/styles/nx-fonts";

export type { VisitDetailFull };

/** trigger + dialog บาง ๆ — เนื้อหาจริงอยู่ที่ visit-detail-body.tsx ใช้ร่วมกับหน้าเต็ม /maintenance/[visitNo] */
export function VisitDetailDialog({ visit, vendorNames = [], assetDbId, expenseContext, triggerLabel }: {
  visit: VisitDetailFull; vendorNames?: string[]; assetDbId?: number; expenseContext?: ExpenseCreateContext; triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => setOpen(true)}>
        <ScrollText className="h-3.5 w-3.5" /> {triggerLabel ?? "รายละเอียด"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* dvh ไม่ใช่ vh — บนมือถือ vh ไม่หักแถบเครื่องมือของเบราว์เซอร์ ปุ่มท้ายฟอร์มจะหลุดจอ */}
        <DialogContent className={`${NX_DLG} max-h-[88dvh] max-w-xl overflow-y-auto p-0`}>
          <DialogHeader className="sr-only"><DialogTitle>ใบงาน {visit.visitNo}</DialogTitle></DialogHeader>
          <VisitDetailHeader visit={visit} />
          <div className="px-6 pb-6 pt-4">
            <Link href={`/maintenance/${visit.visitNo}`} className="mb-4 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              เปิดเต็มหน้า <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
            <VisitDetailBody visit={visit} vendorNames={vendorNames} assetDbId={assetDbId} expenseContext={expenseContext} onDeleted={() => setOpen(false)} />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
