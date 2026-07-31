"use client";

import { useEffect } from "react";

// เตือนก่อนออกจากหน้าเมื่อมีข้อมูลที่ยังไม่ได้บันทึก (dirty) — ครอบคลุม 3 ทาง:
// ปิดแท็บ/รีเฟรช (beforeunload), คลิกลิงก์ในแอป (capture click บน <a>), และปุ่มย้อนกลับของเบราว์เซอร์ (popstate)
// หมายเหตุ: Next.js App Router ไม่มี API บล็อกการนำทางในตัว — popstate เป็น best-effort เพราะ URL
// อาจเปลี่ยนไปแล้วก่อน event นี้ทำงานในบางเบราว์เซอร์ ไม่รับประกันว่ายกเลิกได้เสมอ
export function useUnsavedChangesGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;

    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }

    function onClickCapture(e: MouseEvent) {
      const anchor = (e.target as HTMLElement)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href") ?? "";
      if (href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      if (!confirm("มีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกใช่ไหม?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    }

    function onPopState() {
      confirm("มีข้อมูลที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้โดยไม่บันทึกใช่ไหม?");
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClickCapture, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("popstate", onPopState);
    };
  }, [dirty]);
}
