"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Loader2 } from "lucide-react";
import { SUBMIT_SLOT_ID } from "./service-panel";

/** id ของ <form> ที่ปุ่มส่งในการ์ดข้างฟอร์ม (อยู่นอก <form> ใน DOM) อ้างผ่าน attribute form= */
export const SERVICE_FORM_ID = "svc-form";

const noop = () => () => {};

/**
 * ปุ่มส่งของฟอร์มสาธารณะ + ความคืบหน้า "เหลือที่ต้องกรอกอีกกี่ช่อง" (1 ขีด = 1 ช่องบังคับ)
 * แบบ: docs/mockups/service-form-nx-minimal.html
 *
 * วางเป็นลูกตัวสุดท้ายของ <form id={SERVICE_FORM_ID}>:
 *  - จอแคบ: แถบ .nxsf-bar เกาะขอบล่างของจอระหว่างเลื่อน (sticky) ไม่ต้องเลื่อนลงไปหาปุ่ม
 *  - จอกว้าง ≥900px: ส่งชุดเดียวกันไปที่การ์ดข้างฟอร์ม (ServicePanel ที่มี aside) แล้วซ่อนแถบด้วย CSS
 *
 * ผู้เรียกต้องคำนวณ `missing` จาก validate() ตัวเดียวกับตอนกดส่งเสมอ — ห้ามเขียนเงื่อนไขซ้ำ
 * ไม่งั้นแถบบอกว่าครบแต่กดส่งแล้วยังโดนเตือน · ฟอร์มที่ไม่มีตัวนับไม่ต้องส่ง total/missing
 * ปุ่มกดได้เสมอ (ยกเว้นระหว่างส่ง/อัปโหลด) ช่องที่ขาดบอกใต้ช่องหลังกด (DESIGN.md §7)
 */
export function FormSubmitBar({
  label,
  busyLabel = "กำลังส่ง…",
  loading = false,
  disabled = false,
  total,
  missing,
}: {
  label: string;
  busyLabel?: string;
  loading?: boolean;
  disabled?: boolean;
  total?: number;
  missing?: number;
}) {
  // ช่องในการ์ดข้างฟอร์มมีเฉพาะหน้าที่ ServicePanel ได้ aside — หาได้หลัง hydrate เท่านั้น
  const slot = useSyncExternalStore(noop, () => document.getElementById(SUBMIT_SLOT_ID), () => null);

  const hasProgress = typeof total === "number" && total > 0 && typeof missing === "number";
  const left = hasProgress ? Math.min(total, Math.max(0, missing)) : 0;
  const progress = hasProgress ? (
    <div className="nxsf-prog" aria-live="polite">
      <div className="nxsf-segs" aria-hidden="true">
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < total - left ? "on" : undefined} />
        ))}
      </div>
      <span>
        {left > 0 ? (
          <>
            เหลือที่ต้องกรอกอีก <b>{left} ช่อง</b>
          </>
        ) : (
          <>
            <b>กรอกครบแล้ว</b> พร้อมส่ง
          </>
        )}
      </span>
    </div>
  ) : null;

  const button = (inForm: boolean) => (
    <button type="submit" form={inForm ? undefined : SERVICE_FORM_ID} className="nxsf-send" disabled={loading || disabled} aria-busy={loading || undefined}>
      {loading ? (
        <>
          <Loader2 className="spin" aria-hidden /> {busyLabel}
        </>
      ) : (
        <>
          {label} <ArrowRight aria-hidden />
        </>
      )}
    </button>
  );

  return (
    <>
      <div className={hasProgress ? "nxsf-bar" : "nxsf-bar solo"}>
        {progress}
        {button(true)}
      </div>
      {slot &&
        createPortal(
          <>
            {progress}
            {button(false)}
          </>,
          slot,
        )}
    </>
  );
}
