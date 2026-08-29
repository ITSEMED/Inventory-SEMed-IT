"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarRange } from "lucide-react";
import { setAssetsLoanable, setAssetLoanAccessories } from "@/lib/actions/loans";
import { LoanAccessoriesEditor } from "@/components/loans/loan-accessories-editor";

/**
 * ตั้งค่าว่าเครื่องนี้เปิดให้ยืมชั่วคราวได้ไหม — โผล่ในหน้ายืม (/loans) และฟอร์มสาธารณะ /loan-request ทันทีที่เปิด
 * ไม่มี <Card> ห่อของตัวเอง — เรียกใช้คู่กับ <RoomSelector> ในการ์ด "ห้อง & ยืม-คืน" เดียวกัน (2569-08-28)
 */
export function LoanableToggle({ assetId, isLoanable, loanAccessories }: { assetId: number; isLoanable: boolean; loanAccessories: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [accessories, setAccessories] = useState(loanAccessories);

  function toggle() {
    start(async () => {
      const r = await setAssetsLoanable([assetId], !isLoanable);
      if (r.success) { toast.success(!isLoanable ? "เปิดให้ยืมได้แล้ว" : "ปิดไม่ให้ยืมแล้ว"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  function saveAccessories(next: string[]) {
    setAccessories(next); // อัปเดต UI ทันที ไม่รอ server
    start(async () => {
      const r = await setAssetLoanAccessories(assetId, next);
      if (!r.success) toast.error(r.error ?? "บันทึกไม่สำเร็จ");
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-foreground/[0.03]">
            <CalendarRange className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs font-semibold text-foreground">ยืมชั่วคราวได้</p>
            <p className="text-2xs text-muted-foreground">เปิดแล้วจะโผล่ในตัวเลือกที่ /loans และฟอร์มขอยืมสาธารณะ</p>
          </div>
        </div>
        <button
          type="button" role="switch" aria-checked={isLoanable} disabled={pending} onClick={toggle}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${isLoanable ? "bg-primary" : "bg-muted"} disabled:opacity-50`}
        >
          {/* ต้องระบุ left- เสมอ ห้ามใช้ translate-x- ลอย ๆ: ปุ่มมี text-align:center จาก UA stylesheet
              (Tailwind preflight ไม่ override) ลูกบิดที่ position:absolute แต่ไม่มี left จึงอ้างอิงจาก
              static position กลางราง แล้ว translate ต่อจากตรงนั้น → ล้นออกนอกรางไป ~19px ตอนเปิด
              รางกว้าง 2.75rem − ลูกบิด 1.25rem − ขอบซ้าย 0.125rem = 1.375rem คือระยะที่สมมาตรพอดี */}
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${isLoanable ? "left-[1.375rem]" : "left-0.5"}`} />
        </button>
      </div>
      {isLoanable && (
        <div className="border-t border-border pt-3">
          <p className="mb-1.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            ของที่ต้องส่งไปพร้อมเครื่อง (ค่าตั้งต้นตอนส่งมอบ — แก้ต่อใบได้อิสระ)
          </p>
          <LoanAccessoriesEditor items={accessories} onChange={saveAccessories} />
        </div>
      )}
    </div>
  );
}
