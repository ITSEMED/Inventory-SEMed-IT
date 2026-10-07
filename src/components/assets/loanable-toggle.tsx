"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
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

  // ธีม nx — สวิตช์ของการ์ด "ที่ตั้งและการยืม" (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้)
  return (
    <>
      <div className="nxai-sw">
        <span>ให้ยืมได้<small>{isLoanable ? "เปิดอยู่ เครื่องนี้ขึ้นในรายการขอยืมและฟอร์มขอยืมสาธารณะ" : "ปิดอยู่ เครื่องนี้ไม่ขึ้นในรายการขอยืม"}</small></span>
        <button type="button" aria-pressed={isLoanable} aria-label="ให้ยืมได้" disabled={pending} onClick={toggle} />
      </div>
      {isLoanable && (
        <div className="nxai-acc">
          <p className="nxai-dim">ของที่ต้องส่งไปพร้อมเครื่อง (ค่าตั้งต้นตอนส่งมอบ แก้ต่อใบได้)</p>
          <LoanAccessoriesEditor items={accessories} onChange={saveAccessories} />
        </div>
      )}
    </>
  );
}
