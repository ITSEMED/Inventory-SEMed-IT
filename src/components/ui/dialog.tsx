"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;
const DialogPortal = DialogPrimitive.Portal;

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
      "fixed inset-0 z-[90] bg-background/75 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        // w-full เดิม = เต็มวิวพอร์ตพอดี (fixed ไม่มี container คุมความกว้าง) ชนขอบจอทั้งสองข้าง
        // บนมือถือ ไม่มีระยะหายใจก่อนถึง p-6 ข้างใน — คงระยะขอบ 1rem ไว้เสมอไม่ว่าจอขนาดไหน
        "surface fixed left-1/2 top-1/2 z-[90] grid max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto overscroll-contain rounded-2xl p-6 shadow-[0_40px_110px_-24px_rgba(0,0,0,0.7),0_0_80px_-20px_hsl(var(--primary)/0.3)] duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95",
        className
      )}
      {...props}
    >
      {children}
      {/* พื้นที่กด 44px บนมือถือ (p-3 + ไอคอน 16px = 40 ยังไม่พอ จึงใส่ min-h/min-w ตรง ๆ)
          เดิม p-1 = 24×24px ทั้งที่เป็นปุ่มที่มีอยู่ในทุก dialog ของแอป — จอใหญ่คงเดิมที่ p-1
          วางเป็น inline-flex + items-center เพื่อให้ไอคอนอยู่กลางกรอบที่ใหญ่ขึ้น ไม่เลื่อนตำแหน่ง */}
      <DialogPrimitive.Close className="absolute right-4 top-4 -mr-2.5 -mt-2.5 inline-flex min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-lg p-1 text-muted-foreground opacity-70 sm:mr-0 sm:mt-0 transition-opacity hover:bg-foreground/[0.06] hover:opacity-100 focus-visible:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary/40 sm:min-h-0 sm:min-w-0">
        <X className="h-4 w-4" />
        <span className="sr-only">ปิด</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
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
