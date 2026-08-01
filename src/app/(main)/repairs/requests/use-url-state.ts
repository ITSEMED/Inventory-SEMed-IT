"use client";

import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * เก็บสถานะหน้าคำร้อง (แท็บ/หน้า/คำร้องที่เปิด/มุมมอง/คำค้น) ไว้ใน URL แทน React state ล้วน
 * เพื่อให้ refresh แล้วอยู่ที่เดิม, ส่งลิงก์ให้คนอื่นเห็นหน้าเดียวกัน และปุ่ม Back ของเบราว์เซอร์ทำงาน
 *
 * ค่า default ไม่เขียนลง URL (ส่ง null) — URL จะได้ไม่รก และลิงก์เปล่า = สถานะตั้งต้นเสมอ
 */
export function useUrlState() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const set = useCallback(
    (patch: Record<string, string | number | null>, mode: "push" | "replace" = "push") => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      const qs = next.toString();
      router[mode](qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router]
  );

  return { params, set };
}
