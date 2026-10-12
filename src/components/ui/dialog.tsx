"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;
/**
 * เมื่อมีกล่องเปิดเต็มจอด้วย Fullscreen API อยู่ (มุมมองเต็มจอของผังอาคาร 3 มิติ) เบราว์เซอร์วาดเฉพาะกล่องนั้นกับลูกของมัน
 * หน้าต่างที่ portal ไป document.body จะถูกบังทั้งใบ — จึงย้ายไปอยู่ในกล่องที่เต็มจอแทน (วิดีโอ/ภาพที่เต็มจอไม่นับ)
 */
export function fullscreenContainer(): HTMLElement | undefined {
  if (typeof document === "undefined") return undefined; // เรนเดอร์ฝั่ง server ไม่มี DOM
  const el = document.fullscreenElement;
  return el instanceof HTMLDivElement ? el : undefined;
}
const DialogPortal = (props: React.ComponentProps<typeof DialogPrimitive.Portal>) => <DialogPrimitive.Portal container={fullscreenContainer()} {...props} />;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      // z-90: ต้องอยู่เหนือ drawer/overlay กำหนดเองในหน้าต่างๆ ที่ใช้ z-[60..80] เฉพาะกิจ (เช่น
      // ลิ้นชักโปรไฟล์พนักงานใน people-directory.tsx) ไม่งั้น Dialog ที่เปิดจากในลิ้นชักจะเรนเดอร์
      // อยู่หลังฉาก มองไม่เห็นแต่ Radix ยัง trap pointer/focus ทั้งหน้าไว้ กดอะไรไม่ได้จนกว่าจะ refresh
      // dialog-overlay: ให้ธีม nx (styles/nx-theme.css) จับฉากหลังได้เมื่อเปิดจากหน้าธีมใหม่
      "dialog-overlay fixed inset-0 z-[90] bg-background/75 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

/** แผงเลื่อนจากขวา (side="right") — ใช้กลไกเดียวกับ Dialog กลางทุกอย่าง (Esc/โฟกัส/ล็อกพื้นหลัง/
 *  ทับแถบเมนูล่าง) ต่างแค่ตำแหน่ง+แอนิเมชัน · เพิ่ม 2569-09-29 แทนลิ้นชักโปรไฟล์ที่ทำเองใน
 *  people-directory.tsx ซึ่งกด Esc ไม่ปิด Tab หลุดไปหน้าข้างหลัง และแตะแถบล่างทะลุได้ */
const SIDE_RIGHT =
  "dialog-content fixed inset-y-0 right-0 z-[90] h-dvh max-h-dvh w-[452px] max-w-[92vw] overflow-y-auto overflow-x-hidden overscroll-contain border-l border-primary/15 bg-card shadow-2xl duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right focus:outline-none";

/**
 * กัน "คลิกทะลุ" บนจอสัมผัส: Radix ปิดหน้าต่างตอน pointerdown ของนิ้ว แต่เบราว์เซอร์ยังส่ง click ตามมา
 * ทีหลัง — ตอนนั้นฉากทับหายไปแล้ว click เลยไปตกที่ของข้างใต้ (บั๊กจริง 2569-09-29: แตะนอกแผงโปรไฟล์
 * พนักงาน แผงปิดแล้วเปิดใหม่ทันที เพราะ click ไปโดนการ์ดพนักงานที่อยู่ใต้ฉาก) → กลืน click ถัดไปครั้งเดียว
 * (มีเพดานเวลา กันไปกลืน click อื่นที่ไม่เกี่ยวถ้านิ้วลากเลื่อนแทนการแตะ) · เมาส์ไม่มีปัญหานี้จึงไม่แตะ
 */
function swallowGhostClick(e: CustomEvent<{ originalEvent: PointerEvent }>) {
  if (e.defaultPrevented || e.detail.originalEvent.pointerType !== "touch") return;
  const doc = e.detail.originalEvent.target instanceof Node ? e.detail.originalEvent.target.ownerDocument ?? document : document;
  const swallow = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); cleanup(); };
  const cleanup = () => { doc.removeEventListener("click", swallow, true); clearTimeout(timer); };
  const timer = setTimeout(cleanup, 800);
  doc.addEventListener("click", swallow, true);
}

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    /** "right" = แผงเลื่อนจากขวาสูงเต็มจอ (ค่าเริ่มต้น "center" = กล่องกลางจอแบบเดิม) */
    side?: "center" | "right";
    /** ซ่อนปุ่ม ✕ มุมขวาบน — ใช้เฉพาะเมื่อเนื้อหามีปุ่มปิดของตัวเองแล้ว (กันมี ✕ สองอัน) */
    hideClose?: boolean;
  }
>(({ className, children, side = "center", hideClose = false, onPointerDownOutside, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  const handlePointerDownOutside: typeof onPointerDownOutside = (e) => { onPointerDownOutside?.(e); swallowGhostClick(e); };
  /**
   * คืนโฟกัสกลับปุ่มที่กดเปิด เมื่อหน้าต่างปิด (เพิ่ม 2569-09-29)
   * Radix คืนโฟกัสให้เฉพาะหน้าต่างที่เปิดผ่าน <DialogTrigger> — แต่หน้าต่างส่วนใหญ่ของแอปเปิดด้วย state
   * (useConfirm, open={!!x}) ไม่มี trigger โฟกัสเลยตกไปบนสุดของหน้า คนใช้คีย์บอร์ด/โปรแกรมอ่านหน้าจอ
   * ต้องกด Tab ไล่ลงมาใหม่ทุกครั้ง → จำ element ที่มีโฟกัสอยู่ตอนหน้าต่างกำลังจะเปิด แล้วคืนให้ตอนปิด
   * ข้ามถ้า element นั้นหายไปแล้ว (เช่นแถวที่เพิ่งลบ) — ปล่อยให้ Radix ทำตามปกติแทน
   */
  const returnFocusRef = React.useRef<HTMLElement | null>(null);
  const handleOpenAutoFocus: typeof onOpenAutoFocus = (e) => {
    const active = document.activeElement;
    returnFocusRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    onOpenAutoFocus?.(e);
  };
  const handleCloseAutoFocus: typeof onCloseAutoFocus = (e) => {
    onCloseAutoFocus?.(e);
    const el = returnFocusRef.current;
    returnFocusRef.current = null;
    if (e.defaultPrevented || !el || !el.isConnected) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
  };
  const focusProps = { onOpenAutoFocus: handleOpenAutoFocus, onCloseAutoFocus: handleCloseAutoFocus };
  return side === "right" ? (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content ref={ref} className={cn(SIDE_RIGHT, className)} onPointerDownOutside={handlePointerDownOutside} {...focusProps} {...props}>
      {children}
      {!hideClose && (
        <DialogPrimitive.Close className="absolute right-3 top-3 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-muted-foreground hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <X className="h-4 w-4" />
          <span className="sr-only">ปิด</span>
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
) : (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      onPointerDownOutside={handlePointerDownOutside}
      {...focusProps}
      className={cn(
        // w-full เดิม = เต็มวิวพอร์ตพอดี (fixed ไม่มี container คุมความกว้าง) ชนขอบจอทั้งสองข้าง
        // บนมือถือ ไม่มีระยะหายใจก่อนถึง p-6 ข้างใน — คงระยะขอบ 1rem ไว้เสมอไม่ว่าจอขนาดไหน
        // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): เดิม shadow-[...] ทับ box-shadow ของ
        // .surface (var(--shadow-pop) ที่ปรับให้แบน/นุ่มไปแล้ว) เพราะ Tailwind utility ชนะ @layer
        // components เสมอ ทำให้โหมดสว่างได้เงาลอยดำสนิท+เรืองเขียวหนักอยู่ดี ไม่ว่าจะปรับ token ยังไง
        // ย้ายเป็น dark: เท่านั้น โหมดสว่างจึงกลับไปใช้ var(--shadow-pop) ของ .surface ตามปกติ
        // overflow-x-hidden: บั๊กจริง (ผู้ใช้แจ้ง 2569-09-03) — dialog "แก้ไขข้อมูลผู้ให้บริการ" ยืดกว้าง
        // เกินจอเวลาช่อง Combobox (ประเภทบริการ) มีค่ายาวมาก แม้ span ค่าจะมี truncate+min-w-0 ครบแล้ว
        // (grid item ตาม chain: DialogContent(grid) → form(display:contents) → div.grid → Field(grid)
        // → Combobox wrapper ก็ยัง min-width:auto ได้เป็นทอด ๆ จนกว่าจะเจอ overflow ที่แท้จริง) กันเป็น
        // เกราะสุดท้ายที่นี่ที่เดียว — ไม่ว่าจุดไหนในเนื้อหา dialog ลืม min-w-0/truncate ก็ยังโดนตัด
        // ไม่ยืดจอแทนที่จะปล่อยให้ทั้งหน้าเลื่อนแนวนอน (ต่างจาก overflow-y ที่ยังต้องเลื่อนได้ตามปกติ)
        // แต่ยังไม่พอ (บั๊กจริง 2569-09-28 หน้าต่าง "สร้างคำขอ (IT คีย์เอง)"): กล่องเนื้อหาข้างในที่เป็น
        // div.grid + overflow-y-auto เอง กลายเป็นเลื่อนซ้ายขวาได้ในตัวมันเอง เพราะ grid ที่ไม่ได้กำหนดคอลัมน์
        // (คอลัมน์ auto) ขยายตามข้อความยาวที่ไม่ตัด — .dialog-content ใน globals.css บังคับ grid แบบนั้นทุกตัว
        // ในหน้าต่างให้เป็น minmax(0,1fr) (grid-cols-N ของ Tailwind เป็น minmax(0,1fr) อยู่แล้ว)
        "dialog-content surface fixed left-1/2 top-1/2 z-[90] grid grid-cols-[minmax(0,1fr)] max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl p-6 dark:shadow-[0_40px_110px_-24px_rgba(0,0,0,0.7),0_0_80px_-20px_hsl(var(--primary)/0.3)] duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
        className
      )}
      {...props}
    >
      {children}
      {!hideClose && (<>
      {/* พื้นที่กด 44px บนมือถือ (p-3 + ไอคอน 16px = 40 ยังไม่พอ จึงใส่ min-h/min-w ตรง ๆ)
          เดิม p-1 = 24×24px ทั้งที่เป็นปุ่มที่มีอยู่ในทุก dialog ของแอป — จอใหญ่คงเดิมที่ p-1
          วางเป็น inline-flex + items-center เพื่อให้ไอคอนอยู่กลางกรอบที่ใหญ่ขึ้น ไม่เลื่อนตำแหน่ง */}
      <DialogPrimitive.Close className="absolute right-4 top-4 -mr-2.5 -mt-2.5 inline-flex min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-lg p-1 text-muted-foreground opacity-70 sm:mr-0 sm:mt-0 transition-opacity hover:bg-foreground/[0.06] hover:opacity-100 focus-visible:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0 sm:min-w-0">
        <X className="h-4 w-4" />
        <span className="sr-only">ปิด</span>
      </DialogPrimitive.Close>
      </>)}
    </DialogPrimitive.Content>
  </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1", className)} {...props} />;
}

function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("font-manrope text-base font-semibold tracking-tight text-foreground", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-xs text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
