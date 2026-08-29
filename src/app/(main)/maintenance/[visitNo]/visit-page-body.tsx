"use client";

import { useRouter } from "next/navigation";
import { VisitDetailBody, type VisitDetailFull } from "@/components/maintenance/visit-detail-body";
import type { ExpenseCreateContext } from "@/components/maintenance/create-expense-from-visit-button";

/** wrapper client บาง ๆ — ลบใบงานจากหน้าเต็มแล้วต้องพากลับ /maintenance (คนละพฤติกรรมจาก dialog ที่แค่ปิดตัวเอง) */
export function VisitPageBody({ visit, vendorNames = [], assetDbId, expenseContext }: {
  visit: VisitDetailFull; vendorNames?: string[]; assetDbId?: number; expenseContext?: ExpenseCreateContext;
}) {
  const router = useRouter();
  return (
    <VisitDetailBody
      visit={visit} vendorNames={vendorNames} assetDbId={assetDbId} expenseContext={expenseContext}
      onDeleted={() => router.push("/maintenance")}
    />
  );
}
