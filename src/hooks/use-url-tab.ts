"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * แท็บที่เปิดอยู่เก็บใน URL (`?tab=`) — deep-link ไปแท็บเฉพาะได้ และกด Back ย้อนแท็บได้
 *
 * ไม่ใช้ router.push: หน้ารายละเอียดส่วนใหญ่เป็น force-dynamic ทุก navigation ของ router (แม้แค่เปลี่ยน query)
 * จะสั่ง Server Component ทั้งหน้ารันใหม่ ทั้งที่ข้อมูลทุกแท็บโหลดมาครบแล้ว → เขียน history ตรง ๆ แทน
 *  - ออกจากแท็บเริ่มต้นครั้งแรก = pushState (Back กลับแท็บเริ่มต้นได้ 1 ครั้ง ไม่เด้งออกจากหน้า)
 *  - สลับครั้งต่อ ๆ ไป = replaceState (ไม่สะสม history ทีละแท็บ)
 *  - popstate อ่าน ?tab กลับมาตั้ง state ให้ Back/Forward ตรงกับแท็บที่เห็น
 * แท็บเริ่มต้นไม่เขียน ?tab ลง URL (URL สะอาด)
 */
export function useUrlTab<T extends string>(keys: readonly T[], defaultKey: T): [T, (next: string) => void] {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const as = useCallback((v: string | null): T => ((keys as readonly string[]).includes(v ?? "") ? (v as T) : defaultKey), [keys, defaultKey]);
  const [active, setActive] = useState<T>(() => as(searchParams.get("tab")));
  const pushedRef = useRef(false);

  useEffect(() => {
    function onPop() { setActive(as(new URLSearchParams(window.location.search).get("tab"))); }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [as]);

  const select = useCallback((raw: string) => {
    const tab = as(raw);
    if (tab === active) return;
    setActive(tab);
    const next = new URLSearchParams(window.location.search);
    if (tab === defaultKey) next.delete("tab"); else next.set("tab", tab);
    const qs = next.toString();
    const url = qs ? `${pathname}?${qs}` : pathname;
    if (active === defaultKey && !pushedRef.current) {
      pushedRef.current = true;
      window.history.pushState(null, "", url);
    } else {
      window.history.replaceState(null, "", url);
    }
  }, [as, active, defaultKey, pathname]);

  return [active, select];
}
