"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Cable, Mouse, Package, Usb, Wrench, type LucideIcon } from "lucide-react";
import { ImagePopupLink } from "@/components/ui/image-popup-link";
import type { ViewerImage } from "@/lib/image-viewer.pure";

/** ไอคอนแทนรูปตามหมวด (ยังไม่มีรูป) — หมวดอื่นใช้กล่องพัสดุ */
const CATEGORY_ICON: Record<string, LucideIcon> = {
  "วัสดุสิ้นเปลือง": Cable,
  "คีย์บอร์ด / เมาส์": Mouse,
  "อุปกรณ์เสริม": Usb,
  "อะไหล่": Wrench,
};

const PREVIEW = 216; // ขนาดรูปลอย (px) รวมขอบ

/** ภาพย่อหน้าแถวของคลัง (docs/mockups/stock-thumbs.html แบบ A, ผู้ใช้เลือก 2569-11-12)
 *  มีรูป: ชี้ = รูปลอยขึ้น (เฉพาะอุปกรณ์ที่ชี้ได้) · กด = เปิดหน้าต่างดูรูปตัวกลาง เลื่อนดูรูปอื่นในหน้าได้
 *  ไม่มีรูป: ไอคอนหมวดในกรอบเส้นประ กดเปิดหน้าต่างใส่รูป (onAdd — docs/mockups/stock-complete.html ข้อ 2)
 *  รูปลอยวาดผ่าน portal แบบ fixed เพราะกล่องกลุ่มตัดส่วนเกิน (overflow: hidden) */
export function StockThumb({ label, src, images, categoryName, onAdd }: {
  label: string; src: string | null; images: ViewerImage[]; categoryName: string | null; onAdd: () => void;
}) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLSpanElement>(null);

  if (!src) {
    const Icon = (categoryName && CATEGORY_ICON[categoryName]) || Package;
    return (
      <button type="button" className="nxsk-th none" onClick={onAdd} aria-label={`ยังไม่มีรูปของ ${label} — กดเพื่อใส่รูป`} title="ยังไม่มีรูป — กดเพื่อใส่รูป">
        <Icon aria-hidden="true" />
      </button>
    );
  }

  const show = () => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - PREVIEW - 8));
    const top = r.top > PREVIEW + 16 ? r.top - PREVIEW - 8 : r.bottom + 8;
    setPos({ left, top });
  };
  const hide = () => setPos(null);

  return (
    <span ref={ref} className="nxsk-thw" onMouseEnter={show} onMouseLeave={hide}>
      <ImagePopupLink href={src} images={images} className="nxsk-th" aria-label={`ดูรูป ${label}`} onClick={hide} onFocus={show} onBlur={hide}>
        {/* eslint-disable-next-line @next/next/no-img-element -- signed URL ของ Supabase ไม่ผ่าน next/image */}
        <img src={src} alt="" loading="lazy" decoding="async" width={52} height={52} />
      </ImagePopupLink>
      {pos && createPortal(
        <span className="nxsk-thpop" aria-hidden="true" style={{ left: pos.left, top: pos.top, width: PREVIEW, height: PREVIEW }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" />
        </span>,
        document.body,
      )}
    </span>
  );
}
