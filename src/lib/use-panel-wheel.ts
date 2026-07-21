"use client";

import * as React from "react";

/**
 * ทำให้แผงที่ portal ไป document.body เลื่อนด้วยลูกกลิ้งเมาส์ได้ เมื่ออยู่ใน Radix Dialog
 *
 * ⚠️ ตอนนี้เหลือผู้ใช้รายเดียวคือ DatePicker ซึ่งยัง portal เอง
 * Combobox ย้ายไปใช้ Radix Popover แล้วจึงไม่ต้องพึ่ง hook นี้ (Popover จัดการให้เอง)
 * ถ้าวันหนึ่งย้าย DatePicker ไป Popover ด้วย ลบไฟล์นี้ได้เลย
 *
 * ปัญหา: Radix Dialog ใช้ react-remove-scroll ล็อกการเลื่อนหน้า โดยดัก `wheel` ที่ `document`
 * แล้วสั่ง preventDefault ถ้า target ไม่ได้อยู่ใน DialogContent (ตัวเดียวที่ Radix ส่งเป็น shard)
 * แผง Combobox / DatePicker ของเรา portal ไป document.body เพื่อไม่ให้โดน overflow ของ dialog ตัด
 * ผลข้างเคียงคือมันอยู่ "นอก" พื้นที่ที่อนุญาต ลูกกลิ้งเมาส์เลยถูกบล็อกทั้งที่แผงมี scrollbar ของตัวเอง
 *
 * วิธีแก้: listener ของไลบรารีเป็น bubble phase (`{ passive: false }` ไม่มี capture)
 * จึงหยุด event ที่ตัวแผงก่อนถึง document ได้ — ไลบรารีไม่เห็น event ก็ไม่ preventDefault
 * ใช้ native listener ไม่ใช้ onWheel ของ React เพราะ event ที่มาจาก portal ไป body
 * ไม่ได้ไหลผ่าน root container ของ React ตามลำดับ DOM จึงไม่รับประกันว่าจะหยุดทัน
 *
 * NB: ต้องคู่กับ `overscroll-contain` ที่กล่องที่เลื่อนได้ ไม่งั้นพอเลื่อนสุดแล้วจะไปเลื่อนหน้าหลังต่อ
 */
export function usePanelWheel(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  React.useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const stop = (e: WheelEvent) => e.stopPropagation();
    el.addEventListener("wheel", stop, { passive: false });
    return () => el.removeEventListener("wheel", stop);
  }, [ref, active]);
}
