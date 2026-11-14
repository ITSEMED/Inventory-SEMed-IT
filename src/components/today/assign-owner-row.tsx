"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "@/components/ui/link";
import { EmployeeCombobox, type Emp } from "@/components/assets/employee-combobox";
import { issueAsset } from "@/lib/actions/assets";
import { sessionErrorToast } from "@/lib/session-error";
import { useConfirm } from "@/components/ui/use-confirm";
import type { NoOwnerAlertItem } from "@/lib/alerts";

/** หน่วงให้ภาพแถวจางหายเล่นจบก่อนโหลดข้อมูลใหม่ (ดู .nxt-rows li.leaving ใน nx-today.css) */
const LEAVE_MS = 1200;

/** แถวมอบหมายเจ้าของด่วนจากหน้า /today — เลือกพนักงานแล้วกดปุ่มเดียว ไม่ต้องออกจากหน้านี้ (ธีม nx — ต้องอยู่ใน <ul class="nxt-rows">) */
export function AssignOwnerRow({ item }: { item: NoOwnerAlertItem }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [emp, setEmp] = useState<Emp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  /**
   * ยืนยันก่อนมอบหมายเสมอ — เขียน assetMovement ซึ่งลบไม่ได้ ทำได้แค่ void (กฎ ISO ของระบบ)
   * ความผิดพลาดที่เกิดจริงไม่ใช่ "กดพลาด" แต่คือ "เลือกคนผิด" ในรายการที่พิมพ์ค้นหา จึงต้องทวนชื่อเครื่อง+ชื่อคน
   * ที่กำลังจะผูกกันให้เห็นชัดในกล่อง เป็นจุดตรวจทานสุดท้ายก่อนบันทึกจริง
   *
   * ⚠️ await confirm() ต้องอยู่ "ก่อน" startTransition เสมอ ห้ามอยู่ข้างในเด็ดขาด — React 19 ถือ async
   * callback ที่ส่งให้ startTransition เป็น Action แล้วหน่วง commit ของ setState ทุกตัวข้างในไว้จนกว่า
   * action จะจบ ถ้า setOpts() (เปิดกล่อง) อยู่ข้างในจะไม่ถูก commit กล่องไม่โผล่ ผลคือ deadlock เงียบ
   * (ดูคำเตือนเดียวกันที่หัวไฟล์ use-confirm.tsx — เคยเป็นบั๊กจริงมาแล้วที่หน้าตั้งค่า 2569-08-28)
   */
  async function assign() {
    // ปุ่มเปิดไว้เสมอ (DESIGN.md §7) — ยังไม่เลือกก็บอกเหตุใต้แถว ไม่ใช่ปิดปุ่มเงียบ ๆ
    if (!emp?.id) { setError("เลือกพนักงานก่อนกดมอบหมาย"); return; }
    setError(null);
    const toEmployeeId = emp.id;
    const who = emp.fullName;
    const ok = await confirm({
      title: "ยืนยันมอบหมายเจ้าของ",
      description: `มอบหมาย "${item.name}" ให้ ${who} ใช่หรือไม่?`,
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
        if (res.ok) {
          setDoneFor(who);
          setTimeout(() => router.refresh(), LEAVE_MS);
        } else toast.error(res.error ?? "มอบหมายไม่สำเร็จ");
      } catch {
        sessionErrorToast();
      }
    });
  }

  return (
    <li className={doneFor ? "leaving" : "has-act"}>
      <span className="nxt-m">
        <Link href={item.href}><span>{item.name}</span></Link>
      </span>
      {doneFor ? (
        <span className="nxt-done" role="status">มอบหมายให้ {doneFor} แล้ว</span>
      ) : (
        <span className="nxt-act">
          <span className="nxt-emp">
            <EmployeeCombobox value={emp} onChange={(e) => { setEmp(e); setError(null); }} placeholder="เลือกพนักงาน…" allowCustom={false} />
          </span>
          <button type="button" className="nx-chip" onClick={assign} disabled={pending} aria-busy={pending} aria-label={`มอบหมายเจ้าของ ${item.name}`}>
            {pending ? "กำลังบันทึก…" : "มอบหมาย"}
          </button>
        </span>
      )}
      {error && <span className="nxt-err" role="alert">{error}</span>}
      {confirmDialog}
    </li>
  );
}
