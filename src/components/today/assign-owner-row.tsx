"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { UserPlus2 } from "lucide-react";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { issueAsset } from "@/lib/actions/assets";
import { sessionErrorToast } from "@/lib/session-error";
import type { NoOwnerAlertItem } from "@/lib/alerts";

/** แถวมอบหมายเจ้าของด่วนจากหน้า /today — เลือกพนักงานแล้วกดปุ่มเดียว ไม่ต้องออกจากหน้านี้ */
export function AssignOwnerRow({ item }: { item: NoOwnerAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [emp, setEmp] = useState<Emp | null>(null);

  function assign() {
    if (!emp?.id) { toast.error("กรุณาเลือกพนักงาน"); return; }
    const toEmployeeId = emp.id;
    startTransition(async () => {
      try {
        const res = await issueAsset({
          assetId: item.id,
          toEmployeeId,
          requireUnassigned: true,
          // ทางอื่นที่เรียก issueAsset ส่ง path นี้ทุกที่ — ไม่ส่งแล้วหน้ารายละเอียดเครื่องยังโชว์ว่าไม่มีเจ้าของ
          revalidatePaths: ["/assets/item/[assetId]"],
          note: "มอบหมายเจ้าของจากหน้า วันนี้ (อุปกรณ์ที่ยังไม่มีผู้ถือครอง)",
        });
        if (res.ok) { toast.success("มอบหมายเจ้าของแล้ว"); router.refresh(); }
        else toast.error(res.error ?? "มอบหมายไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-2">
      <Link href={item.href} className="min-w-0 flex-1 truncate text-xs text-foreground hover:underline">{item.name}</Link>
      <div className="flex shrink-0 items-center gap-1.5">
        <div className="w-40">
          <EmployeeCombobox value={emp} onChange={setEmp} placeholder="เลือกพนักงาน..." allowCustom={false} />
        </div>
        <button
          type="button" onClick={assign} disabled={pending || !emp?.id}
          aria-label={`มอบหมายเจ้าของ ${item.name}`}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
        >
          <UserPlus2 className="h-3.5 w-3.5" aria-hidden="true" /> มอบหมาย
        </button>
      </div>
    </div>
  );
}
