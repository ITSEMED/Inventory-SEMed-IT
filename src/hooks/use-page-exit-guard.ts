"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ui/use-confirm";

// usePageExitGuard — เตือนก่อน "ออกจากหน้า" (ฟอร์มเต็มหน้า เช่นฟอร์มสาธารณะ)
//
// ⚠️ คนละตัวกับ useUnsavedChangesGuard ใน components/ui/use-unsaved-changes-guard.tsx ซึ่งเตือนก่อน
// "ปิดไดอะล็อก" — เดิมสองตัวนี้ชื่อเหมือนกันเป๊ะทั้งที่รับพารามิเตอร์คนละชุดและแก้ปัญหาคนละอย่าง
// จนหยิบผิดตัวได้ง่ายมาก (เปลี่ยนชื่อตัวนี้ 2569-09-16)
//
// เตือนก่อนออกจากหน้าเมื่อมีข้อมูลที่ยังไม่ได้บันทึก (dirty) — ครอบคลุม 2 ทาง:
// ปิดแท็บ/รีเฟรช (beforeunload) และคลิกลิงก์ในแอป (capture click บน <a>)
// หมายเหตุ: Next.js App Router ไม่มี API บล็อกการนำทางในตัว
//
// ⚠️ เดิมมีทางที่ 3 คือปุ่มย้อนกลับเบราว์เซอร์ (popstate) ใช้ window.confirm() แล้ว "ทิ้งคำตอบไปเฉยๆ"
// — เรียก confirm() แต่ไม่เคยอ่านค่าที่ผู้ใช้กด นำทางออกไปเสมอไม่ว่าตอบอะไร ผู้ใช้กด "ยกเลิก" แล้ว
// หน้ายังหลุดออกไปอยู่ดี บนมือถือปุ่มย้อนกลับ (gesture) เป็นการนำทางหลักด้วยซ้ำ ทำให้เจอบั๊กนี้บ่อย
// การจะ "บล็อกปุ่มย้อนกลับจริง" ต้อง pushState ดักไว้ล่วงหน้าซึ่งเปลี่ยนพฤติกรรม history ทั้งหน้า
// เสี่ยงเกินไปสำหรับ fix รอบนี้ — ตัดออกไปเลยดีกว่าปล่อยกล่องโกหกไว้ (เตือนแล้วไม่เตือนจริง แย่กว่าไม่เตือน)
//
// ⚠️ เดิมอีกจุดใช้ window.confirm() ตอนคลิกลิงก์ในแอปด้วย (ไม่ใช่แค่ beforeunload ที่จำเป็นต้อง sync)
// Chrome/Android เสนอ "ป้องกันไม่ให้หน้านี้สร้างกล่องโต้ตอบเพิ่ม" หลังกล่องที่ 2 ขึ้นไป — กดติ๊กแล้ว
// confirm() คืน false ตลอดกาล ผลคือ e.preventDefault() ทำงานทุกลิงก์เงียบๆ ทั้งหน้า (แม้แต่ "กลับหน้า
// บริการ") จนกว่าจะรีโหลดหน้า ผู้ใช้ไม่รู้ว่าทำไมลิงก์กดไม่ติด — เปลี่ยนมาใช้ useConfirm() (DESIGN.md
// §11) ซึ่งเป็น dialog ของแอปเองที่ไม่ผูกกับ mechanism บล็อกซ้ำของเบราว์เซอร์
export function usePageExitGuard(dirty: boolean) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    if (!dirty) return;

    function onBeforeUnload(e: BeforeUnloadEvent) {
      // ต้อง sync จริงเท่านั้น — beforeunload ไม่รอ promise ใดๆ ทั้งสิ้น ใช้ raw confirm ของ
      // เบราว์เซอร์เอง (ข้อความที่ตั้งเองก็ถูกเบราว์เซอร์สมัยใหม่ทับด้วยข้อความมาตรฐานอยู่ดี)
      e.preventDefault();
      e.returnValue = "";
    }

    function onClickCapture(e: MouseEvent) {
      const anchor = (e.target as HTMLElement)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href") ?? "";
      if (href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) return;
      // กันคลิกซ้ำระหว่างรอผู้ใช้ตอบกล่องเดิม
      e.preventDefault();
      e.stopPropagation();
      confirm({
        title: "ออกจากหน้านี้โดยไม่บันทึก?",
        description: "มีข้อมูลที่ยังไม่ได้บันทึก ถ้าออกตอนนี้ข้อมูลที่กรอกไว้จะหายไป",
        tone: "destructive",
        confirmLabel: "ออกจากหน้านี้",
        cancelLabel: "กรอกต่อ",
      }).then((ok) => { if (ok) router.push(href); });
    }

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClickCapture, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClickCapture, true);
    };
  }, [dirty, confirm, router]);

  // ผู้เรียกต้อง render {dialog} ไว้ในต้นไม้ของ component ไม่งั้นกล่องยืนยันจะไม่โผล่เลย
  // (confirm() จะ resolve ก็ต่อเมื่อ ConfirmDialog จริงถูก mount อยู่)
  return dialog;
}
