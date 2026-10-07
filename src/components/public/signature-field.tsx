"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eraser, Maximize2, Undo2, X } from "lucide-react";
import { SignatureCanvas, strokesToDataUrl, type Stroke } from "@/components/repairs/signature-pad";

/**
 * แผ่นเซ็นชื่อของฟอร์มสาธารณะ (ขอสิทธิ์ ยืม) — ธีม nx · .nxsf-sig ใน nx-public.css
 * แบบ: docs/mockups/service-parts-nx-minimal.html แบบ A (ผู้ใช้เลือก 2569-10-07)
 *
 * ต่างจาก SignaturePad ของหน้าต่างฝั่งเจ้าหน้าที่: **เซ็นแล้วใช้ได้เลย ไม่มีปุ่ม "บันทึกลายเซ็น"** (ผู้ใช้อนุมัติให้ตัดออก —
 * เดิมไม่กดบันทึกเท่ากับยังไม่ได้เซ็น) ทุกครั้งที่เส้นเปลี่ยน onChange ได้ภาพ PNG ใหม่ หรือ null เมื่อล้างจนว่าง
 * พื้นที่วาดและตัวแปลงเป็นภาพใช้ของ SignaturePad ตัวเดียวกัน ภาพที่ได้จึงเหมือนกันทุกประการ
 * กระดาษขาวเสมอ ไม่ตามโหมดสี เพราะภาพถูกพิมพ์ลงเอกสารจริง
 */
export function SignatureField({ onChange, invalid = false }: { onChange: (dataUrl: string | null) => void; invalid?: boolean }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const has = strokes.length > 0;

  function update(next: Stroke[]) {
    setStrokes(next);
    onChange(strokesToDataUrl(next));
  }

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFullscreen(false); };
    window.addEventListener("keydown", onKey);
    // กันหน้าเบื้องหลังเลื่อนขณะเซ็น
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [fullscreen]);

  return (
    <div className="nxsf-sig">
      <div className="nxsf-sig-paper" data-invalid={invalid || undefined}>
        <SignatureCanvas strokes={strokes} onStrokesChange={update} />
        {!has && <p>เซ็นชื่อบนเส้นนี้ ด้วยนิ้วหรือเมาส์</p>}
      </div>
      <div className="nxsf-sig-tools">
        <button type="button" onClick={() => setFullscreen(true)}>
          <Maximize2 aria-hidden="true" />เซ็นเต็มจอ
        </button>
        <button type="button" disabled={!has} onClick={() => update(strokes.slice(0, -1))}>
          <Undo2 aria-hidden="true" />เลิกทำ
        </button>
        <button type="button" disabled={!has} onClick={() => update([])}>
          <Eraser aria-hidden="true" />ล้าง
        </button>
        {has && <span className="ok" role="status">เซ็นแล้ว</span>}
      </div>

      {fullscreen && createPortal(
        <div className="nxsf-sig-full" role="dialog" aria-modal="true" aria-label="เซ็นชื่อเต็มจอ">
          <header>
            <span>
              <b>เซ็นชื่อ</b>
              <small>หมุนโทรศัพท์เป็นแนวนอนจะเซ็นได้ถนัดกว่า</small>
            </span>
            <button type="button" onClick={() => setFullscreen(false)} aria-label="ปิดหน้าเซ็นชื่อ">
              <X aria-hidden="true" />
            </button>
          </header>
          <div className="area">
            <SignatureCanvas strokes={strokes} onStrokesChange={update} />
          </div>
          <footer>
            <span className="grp">
              <button type="button" disabled={!has} onClick={() => update(strokes.slice(0, -1))}>
                <Undo2 aria-hidden="true" />เลิกทำ
              </button>
              <button type="button" disabled={!has} onClick={() => update([])}>
                <Eraser aria-hidden="true" />ล้าง
              </button>
            </span>
            <button type="button" className="go" onClick={() => setFullscreen(false)}>เสร็จ</button>
          </footer>
        </div>,
        document.body,
      )}
    </div>
  );
}
