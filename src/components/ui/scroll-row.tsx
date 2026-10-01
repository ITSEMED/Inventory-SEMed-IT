"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * แถวเลื่อนแนวนอน + ปุ่มลูกศรที่ขอบ — โผล่เฉพาะเมื่อมีของซ่อนอยู่ฝั่งนั้นจริง
 *
 * ทำไมไม่พอแค่ .scroll-fade-x: ขอบจาง 14px อ่านเป็น "ตัวหนังสือถูกตัด" ไม่ใช่ "ปัดดูต่อได้"
 * (audit มือถือ 2569-09-26 ที่จอ 360px: แท็บขึ้นเป็น "Acces…", "เบิก…", "แผนที่…" ผู้ใช้ไม่รู้ว่ามีแท็บเพิ่ม)
 * ลูกศรบอกทิศชัดกว่า และกดเลื่อนได้จริงสำหรับคนที่ไม่ถนัดปัด
 *
 * เลื่อนแท็บที่ active (`[aria-current="page"]`) เข้ามาในจอให้เองตอนเปิดหน้า — อยู่หน้าแท็บท้าย ๆ
 * แล้วแท็บนั้นถูกตัดพ้นขอบ ผู้ใช้จะไม่รู้ว่ากำลังอยู่หน้าไหน · ใช้ scrollLeft ตรง ๆ ไม่ใช่ scrollIntoView
 * เพราะ scrollIntoView ขยับ scroll แนวตั้งของทั้งหน้าไปด้วย
 */
export function ScrollRow({ children, className, innerClassName, label, as: Tag = "div", activeKey, edge = "card" }: {
  children: ReactNode;
  /** คลาสของกรอบนอก (เส้นขอบ/พื้นหลัง/ความกว้าง) */
  className?: string;
  /** คลาสของแถวที่เลื่อนได้ (gap/padding) */
  innerClassName?: string;
  label: string;
  as?: "div" | "nav";
  /** ค่าที่เปลี่ยนเมื่อตัวที่เลือกเปลี่ยน (เช่นคีย์แท็บ) — ส่งมาเพื่อให้เลื่อนตัวที่เลือกเข้าจอทุกครั้งที่เปลี่ยน
   *  ไม่ส่ง = เลื่อนครั้งเดียวตอนเปิดหน้า (พฤติกรรมเดิมของเมนูย่อย) */
  activeKey?: string | number;
  /** หน้าตาปุ่มลูกศรที่ขอบ: "card" (ค่าเดิม — ขอบจางกลืนสีการ์ด สำหรับแถวที่อยู่ในกรอบการ์ด เช่นเมนูย่อย)
   *  หรือ "page" (แถวที่วางบนพื้นหลังหน้าโดยตรง เช่นแท็บคอลัมน์ของกระดาน) — พื้นหลังหน้ามีไล่เฉด/แสงเรือง
   *  ขอบจางสีเดียวกลืนไม่ได้ กลายเป็นก้อนสีเข้มโดดออกมา จึงใช้ปุ่มกลมมีขอบแบบ carousel แทน */
  edge?: "card" | "page";
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  // ก่อน paint — กันแท็บ active กระโดดให้เห็นหลังหน้าโผล่
  useLayoutEffect(() => {
    const el = ref.current;
    // aria-pressed="true" = แท็บ/ชิปแบบกดเลือก (เช่นแท็บคอลัมน์ของกระดานบนมือถือ) — 2569-09-29
    const active = el?.querySelector<HTMLElement>('[aria-current="page"], [aria-pressed="true"], [role="tab"][aria-selected="true"]');
    if (el && active) {
      const over = active.offsetLeft + active.offsetWidth - (el.scrollLeft + el.clientWidth);
      if (over > 0 || active.offsetLeft < el.scrollLeft) {
        el.scrollLeft = Math.max(0, active.offsetLeft - el.clientWidth / 2 + active.offsetWidth / 2);
      }
    }
  }, [activeKey]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", measure); ro.disconnect(); };
  }, [measure]);

  const nudge = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  return (
    <div className={cn("relative min-w-0", className)}>
      <Tag
        ref={ref as never}
        tabIndex={0}
        aria-label={label}
        className={cn("flex items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", innerClassName)}
      >
        {children}
      </Tag>
      {/* ปุ่มลูกศรเป็นตัวช่วยเสริมสำหรับเมาส์/นิ้ว — คีย์บอร์ดเลื่อนแถวเองได้อยู่แล้ว (tabIndex) จึงไม่ต้องอยู่ใน tab order */}
      {edges.left && (
        <button type="button" tabIndex={-1} aria-label="เลื่อนดูทางซ้าย" onClick={() => nudge(-1)}
          className={cn("absolute inset-y-0 left-0 flex w-11 items-center justify-start text-muted-foreground sm:w-9",
            edge === "page" ? "pl-0.5" : "rounded-l-xl bg-gradient-to-r from-card via-card/90 to-transparent pl-1")}>
          <EdgeIcon edge={edge}><ChevronLeft className="h-4 w-4" /></EdgeIcon>
        </button>
      )}
      {edges.right && (
        <button type="button" tabIndex={-1} aria-label="เลื่อนดูเพิ่มทางขวา" onClick={() => nudge(1)}
          className={cn("absolute inset-y-0 right-0 flex w-11 items-center justify-end text-muted-foreground sm:w-9",
            edge === "page" ? "pr-0.5" : "rounded-r-xl bg-gradient-to-l from-card via-card/90 to-transparent pr-1")}>
          <EdgeIcon edge={edge}><ChevronRight className="h-4 w-4" /></EdgeIcon>
        </button>
      )}
    </div>
  );
}

/** ลูกศรที่ขอบ — แบบ "page" ห่อด้วยปุ่มกลมทึบมีขอบ อ่านออกบนพื้นหลังทุกเฉด */
function EdgeIcon({ edge, children }: { edge: "card" | "page"; children: ReactNode }) {
  if (edge === "card") return <>{children}</>;
  return (
    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border-strong bg-card text-foreground shadow-[0_4px_14px_-4px_rgba(0,0,0,0.55)]">
      {children}
    </span>
  );
}
