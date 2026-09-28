"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { UserPlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { issueAsset } from "@/lib/actions/assets";
import { sessionErrorToast } from "@/lib/session-error";
import { useConfirm } from "@/components/ui/use-confirm";
import type { NoOwnerAlertItem } from "@/lib/alerts";

/** แถวมอบหมายเจ้าของด่วนจากหน้า /today — เลือกพนักงานแล้วกดปุ่มเดียว ไม่ต้องออกจากหน้านี้ */
export function AssignOwnerRow({ item }: { item: NoOwnerAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [emp, setEmp] = useState<Emp | null>(null);
  // มือถือ: พับช่องเลือกพนักงานไว้หลังปุ่มเดียว — เดิมแถวละช่องเลือก+ปุ่ม 32 ชุดติดกัน กดผิดแถวง่ายบนจอเล็ก
  // (audit มือถือ 2569-09-28) sm ขึ้นไปกางตลอดเหมือนเดิม
  const [open, setOpen] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirm();

  /**
   * ยืนยันก่อนมอบหมายเสมอ — เขียน assetMovement ซึ่งลบไม่ได้ ทำได้แค่ void (กฎ ISO ของระบบ)
   * จากปุ่มเดียวบนมือถือ ความผิดพลาดที่เกิดจริงไม่ใช่ "กดพลาด" แต่คือ "เลือกคนผิด" ในรายการที่พิมพ์ค้นหา
   * กล่องยืนยันแบบทั่วไป ("ยืนยันหรือไม่?") ตรวจจับสิ่งนี้ไม่ได้เพราะผู้ใช้จะกดยืนยันชื่อผิดคนเดิมซ้ำ —
   * จึงต้องทวนชื่อเครื่อง+ชื่อคนที่กำลังจะผูกกันให้เห็นชัดในกล่อง เป็นจุดตรวจทานสุดท้ายก่อนบันทึกจริง
   *
   * ⚠️ await confirm() ต้องอยู่ "ก่อน" startTransition เสมอ ห้ามอยู่ข้างในเด็ดขาด — React 19 ถือ async
   * callback ที่ส่งให้ startTransition เป็น Action แล้วหน่วง commit ของ setState ทุกตัวข้างในไว้จนกว่า
   * action จะจบ ถ้า setOpts() (เปิดกล่อง) อยู่ข้างในจะไม่ถูก commit กล่องไม่โผล่ ผลคือ deadlock เงียบ
   * (ดูคำเตือนเดียวกันที่หัวไฟล์ use-confirm.tsx — เคยเป็นบั๊กจริงมาแล้วที่หน้าตั้งค่า 2569-08-28)
   */
  async function assign() {
    if (!emp?.id) { toast.error("กรุณาเลือกพนักงาน"); return; }
    const toEmployeeId = emp.id;
    const ok = await confirm({
      title: "ยืนยันมอบหมายเจ้าของ",
      description: `มอบหมาย "${item.name}" ให้ ${emp.fullName} ใช่หรือไม่?`,
      confirmLabel: "มอบหมาย",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;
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
      <Link href={item.href} className="min-w-0 flex-1 truncate text-sm text-foreground hover:underline sm:text-xs">{item.name}</Link>
      {!open && (
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}
          className="shrink-0 border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 sm:hidden">
          <UserPlus2 className="h-3.5 w-3.5" aria-hidden="true" /> มอบหมาย
        </Button>
      )}
      <div className={open ? "flex w-full items-center gap-1.5 sm:w-auto sm:shrink-0" : "hidden shrink-0 items-center gap-1.5 sm:flex"}>
        <div className="min-w-0 flex-1 sm:w-40 sm:flex-none">
          <EmployeeCombobox value={emp} onChange={setEmp} placeholder="เลือกพนักงาน..." allowCustom={false} />
        </div>
        {/* <Button size="sm"> = h-11 บนมือถือ / h-8 ที่ sm: (เท่าของเดิมบนเดสก์ท็อป) — เดิมเป็น h-8 ตายตัว
            ทุกจอ ต่ำกว่าเกณฑ์เป้ากด 44px · loading ให้ spinner + aria-busy + กันกดซ้ำระหว่างรอ server action
            (เดิม disabled เฉยๆ ไม่มีสัญญาณว่ากำลังทำงาน คนกดซ้ำบนเน็ตช้า) */}
        <Button
          type="button" variant="outline" size="sm" onClick={assign}
          disabled={!emp?.id} loading={pending}
          aria-label={`มอบหมายเจ้าของ ${item.name}`}
          className="shrink-0 border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
        >
          {!pending && <UserPlus2 className="h-3.5 w-3.5" aria-hidden="true" />} มอบหมาย
        </Button>
      </div>
      {confirmDialog}
    </div>
  );
}
