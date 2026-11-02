"use client";

import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { wrapIndex, type ViewerImage } from "@/lib/image-viewer.pure";

const ICON_BTN =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-foreground/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";

/** ลิงก์ไฟล์แนบที่กดแล้วเปิดรูปเป็น popup ในหน้าเดิม — ยังเป็น <a> ตัวเดิม สไตล์ของแต่ละหน้าจึงไม่เปลี่ยน
 *  `images` คือรูปทั้งชุด (จาก `viewerImages()`) ไว้เลื่อนดูต่อกัน · href ที่ไม่อยู่ในชุด (PDF, ไฟล์อื่น) เปิดแท็บใหม่ตามเดิม
 *  กด Ctrl/Shift หรือคลิกปุ่มกลางก็ยังเปิดแท็บใหม่ได้ตามปกติของลิงก์ */
export function ImagePopupLink({ href, images, children, onClick, ...rest }: Omit<ComponentProps<"a">, "href" | "target" | "rel"> & { href: string | null | undefined; images: ViewerImage[] }) {
  const [openAt, setOpenAt] = useState<number | null>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const index = href ? images.findIndex((i) => i.src === href) : -1;

  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    onClick?.(e);
    if (index < 0 || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setOpenAt(index);
  }

  return (
    <>
      <a ref={linkRef} {...rest} href={href ?? undefined} target="_blank" rel="noopener noreferrer" onClick={handleClick}>{children}</a>
      {openAt !== null && (
        <ImageViewer images={images} startAt={openAt} onClose={() => { setOpenAt(null); linkRef.current?.focus(); }} />
      )}
    </>
  );
}

function ImageViewer({ images, startAt, onClose }: { images: ViewerImage[]; startAt: number; onClose: () => void }) {
  const [at, setAt] = useState(startAt);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  const many = images.length > 1;
  const current = images[wrapIndex(at, images.length)];
  const label = current.name ?? `รูปที่ ${wrapIndex(at, images.length) + 1}`;

  useEffect(() => {
    closeRef.current?.focus();
    // ดักที่ window ขาจับ (capture): Radix Dialog ฟัง Esc ที่ document ขาจับเหมือนกัน ถ้าปล่อยผ่านหน้าต่างข้างหลังจะปิดตาม
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" && e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.stopPropagation();
      if (e.key === "Escape") onCloseRef.current();
      else setAt((i) => i + (e.key === "ArrowLeft" ? -1 : 1));
    }
    // แตะใน popup ไม่นับเป็นการกดนอกหน้าต่าง Radix — ต้องหยุดที่ body ไม่ใช่ที่ตัว overlay ไม่งั้น handler ของ React ใน portal ไม่ทำงาน
    function onPointerDown(e: PointerEvent) {
      if (rootRef.current?.contains(e.target as Node)) e.stopPropagation();
    }
    window.addEventListener("keydown", onKey, true);
    document.body.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  function step(e: MouseEvent, delta: number) {
    e.stopPropagation();
    setAt((i) => i + delta);
  }

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      data-state="open"
      className="pointer-events-auto fixed inset-0 z-[100] flex flex-col bg-background/90 backdrop-blur-md data-[state=open]:animate-in data-[state=open]:fade-in-0"
      onClick={(e) => { e.stopPropagation(); onClose(); }}
    >
      <div className="flex items-center gap-1 p-2" onClick={(e) => e.stopPropagation()}>
        <p className="min-w-0 flex-1 truncate px-2 text-sm text-foreground/80">
          {many && <span className="tabular-nums">{wrapIndex(at, images.length) + 1} / {images.length} · </span>}
          {label}
        </p>
        <a href={current.src} target="_blank" rel="noopener noreferrer" aria-label={`เปิด ${label} ในแท็บใหม่`} title="เปิดในแท็บใหม่" className={ICON_BTN}>
          <ExternalLink className="h-5 w-5" aria-hidden="true" />
        </a>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="ปิด" title="ปิด" className={ICON_BTN}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center gap-1 px-1 pb-4 sm:gap-2 sm:px-2">
        {many && <button type="button" onClick={(e) => step(e, -1)} aria-label="รูปก่อนหน้า" title="รูปก่อนหน้า" className={ICON_BTN}><ChevronLeft className="h-6 w-6" aria-hidden="true" /></button>}
        <div className="flex h-full min-w-0 flex-1 items-center justify-center">
          {failedSrc === current.src ? (
            <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground" onClick={(e) => e.stopPropagation()}>
              แสดงรูปนี้ไม่ได้ ลิงก์อาจหมดอายุ ลองโหลดหน้าใหม่
            </p>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL อายุสั้นจาก Storage ไม่ผ่าน next/image
            <img
              key={current.src}
              src={current.src}
              alt={label}
              onError={() => setFailedSrc(current.src)}
              onClick={(e) => e.stopPropagation()}
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
              style={{ background: "#fff" }}
            />
          )}
        </div>
        {many && <button type="button" onClick={(e) => step(e, 1)} aria-label="รูปถัดไป" title="รูปถัดไป" className={ICON_BTN}><ChevronRight className="h-6 w-6" aria-hidden="true" /></button>}
      </div>
    </div>,
    document.body
  );
}
