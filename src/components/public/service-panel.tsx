"use client";

import { useEffect } from "react";
import { cn } from "@/lib/utils";
import type { ServiceKey } from "@/lib/public-services";

/** id ของช่องในการ์ดข้างฟอร์มที่ FormSubmitBar ส่งความคืบหน้า+ปุ่มส่งเข้าไปบนจอกว้าง */
export const SUBMIT_SLOT_ID = "nxsf-submit-slot";

/**
 * การ์ดเนื้อหาหลักของหน้าในหมวดบริการ (ธีม nx · nxsf-) — ครอบฟอร์ม/ช่องค้นหา
 *
 * `aside` (ออปชัน): เนื้อหาของคอลัมน์ข้างฟอร์ม เช่น <AfterSubmit> — จอกว้าง ≥900px อยู่ทางขวาและเกาะจอ
 * พร้อมช่องว่าง (#nxsf-submit-slot) ให้ FormSubmitBar ของฟอร์มวางความคืบหน้ากับปุ่มส่ง จอแคบอยู่ใต้ฟอร์ม
 *
 * ⚠️ ตั้ง data-svc ที่ <html> ด้วย: รายการของ Combobox ถูก portal ไปที่ document.body (อยู่นอก .nxsf-root)
 * CSS custom property inherit ตาม DOM จริง จึงต้องมี --svc ที่ระดับ :root ให้ของที่ portal ออกไปได้สีบริการ
 * เดียวกัน (กฎ :root[data-svc] ใน nx-public.css) — ล้างตอน unmount กันสีค้างข้ามหน้า
 */
export function ServicePanel({
  service,
  className,
  aside,
  bare = false,
  children,
}: {
  service: ServiceKey;
  className?: string;
  aside?: React.ReactNode;
  /** ฟอร์มที่แบ่งการ์ดตามหัวข้อเอง (.nxsf-sec) ไม่ต้องมีการ์ดครอบอีกชั้น */
  bare?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.svc = service;
    return () => {
      delete root.dataset.svc;
    };
  }, [service]);

  const panel = <div className={cn(bare ? "nxsf-bare" : "nxsf-panel", className)}>{children}</div>;
  if (!aside) return panel;
  return (
    <div className="nxsf-main has-aside">
      {panel}
      <aside className="nxsf-aside">
        <div className="nxsf-aside-only">
          <div className="nxsf-todo" id={SUBMIT_SLOT_ID} />
        </div>
        {aside}
      </aside>
    </div>
  );
}
