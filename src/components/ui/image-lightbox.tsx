"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

/** ปุ่มรูปย่อที่กดแล้วขยายเต็มจอ — ใช้กับรูปที่ thumbnail เล็กเกินไปจนดูรายละเอียดไม่ได้ (เช่น ลายเซ็น)
 *  ภาพขยายวางบนพื้นขาวเสมอ: ลายเซ็นเป็น PNG พื้นใสหมึกเข้ม บนพื้นการ์ดของโหมดมืดจะมองไม่เห็นหมึก
 *  และยืดให้กว้างอย่างน้อยเท่ากล่อง (ไฟล์ลายเซ็นกว้างแค่ ~300px ถ้าคงขนาดจริงจะแทบไม่ใหญ่ขึ้น) */
export function ImageLightbox({ src, alt, className, caption }: { src: string; alt: string; className?: string; caption?: string }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      trigger?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`ขยายรูป: ${alt}`}
        title="กดเพื่อขยาย"
        className={className ? `nx-zoom ${className} cursor-zoom-in transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40` : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="h-full w-full object-contain" />
      </button>
      {open && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          className="pointer-events-auto fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-background/90 p-4 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0 sm:p-6"
          data-state="open"
          onClick={() => setOpen(false)}
        >
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="ปิด"
            className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-lg text-foreground/80 hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            className="max-h-[calc(100%-4rem)] w-[min(100%,720px)] rounded-xl border border-border object-contain p-3 shadow-2xl"
            style={{ background: "#fff" }}
            onClick={(e) => e.stopPropagation()}
          />
          {caption && <p className="max-w-[720px] text-center text-sm text-foreground/80" onClick={(e) => e.stopPropagation()}>{caption}</p>}
        </div>,
        document.body
      )}
    </>
  );
}
