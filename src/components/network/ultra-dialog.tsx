"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DIALOG } from "@/components/design/design-actions";

/**
 * ป๊อปอัปก่อนเปิดโหมด Ultra ของผังอาคาร 3 มิติ (แบบที่ผู้ใช้อนุมัติ docs/mockups/floorplan-ultra-nx.src.html)
 * ติ๊ก "ไม่ต้องถามอีกในเครื่องนี้" = จำใน localStorage (nxfp-ultra-noask) ครั้งต่อไปเปิดได้เลย
 * กล่องเตือนสีส้มขึ้นเฉพาะการ์ดจอที่อ่อนกว่าที่ทดสอบไว้ (GTX 1650 SUPER / GTX 1060) — เปิดได้เหมือนเดิม
 */
const WEAK_GPU = /intel|uhd|hd graphics|iris|mali|adreno|powervr|swiftshader|llvmpipe|basic render|microsoft basic|vega [36]\b|radeon\(tm\) graphics/i;

function gpuName(): string | null {
  try {
    const gl = document.createElement("canvas").getContext("webgl2"), ext = gl?.getExtension("WEBGL_debug_renderer_info");
    const name = gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    // ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 SUPER (0x...) Direct3D11 ...) → NVIDIA GeForce GTX 1650 SUPER
    return name ? (name.match(/ANGLE \([^,]+, ([^(]+?)\s*(\(|Direct3D|OpenGL|Vulkan|Metal|,)/)?.[1] ?? name).trim() : null;
  } catch { return null; }
}

export function UltraDialog({ open, onClose, onConfirm }: { open: boolean; onClose: () => void; onConfirm: () => void }) {
  const [noAsk, setNoAsk] = useState(false);
  const [gpu, setGpu] = useState<string | null>(null);
  useEffect(() => { if (open) setGpu(gpuName()); }, [open]);
  const weak = !!gpu && WEAK_GPU.test(gpu);
  const confirm = () => {
    if (noAsk) { try { localStorage.setItem("nxfp-ultra-noask", "1"); } catch { /* ไม่มีที่เก็บ = ถามใหม่ครั้งหน้า */ } }
    onConfirm();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DIALOG} nxfp-udlg sm:max-w-[460px]`}>
        <DialogHeader>
          <DialogTitle>เปิดโหมด Ultra</DialogTitle>
          <DialogDescription className="sr-only">สิ่งที่ควรรู้ก่อนเปิดภาพคุณภาพสูงสุดของผังอาคาร 3 มิติ</DialogDescription>
        </DialogHeader>
        <ul>
          <li><i>1</i><span><b>ใช้การ์ดจอหนัก</b> — เหมาะกับการโชว์หรือนำเสนอ เครื่องอาจร้อนและพัดลมดังขึ้น</span></li>
          <li><i>2</i><span><b>โหลดไฟล์เพิ่มประมาณ 5 MB</b> (ลายผิวและท้องฟ้า) ครั้งแรกครั้งเดียว เบราว์เซอร์เก็บไว้ใช้ครั้งต่อไป</span></li>
          <li><i>3</i><span><b>ลดระดับเองถ้าช้า</b> — ต่ำกว่า 45 fps ต่อเนื่อง จะลดลงทีละขั้นจนลื่น แล้วแจ้งให้ทราบ</span></li>
          <li><i>4</i><span>กดโหมดแก้ไข = กลับเป็นภาพปกติชั่วคราว ออกจากโหมดแก้ไขแล้วกลับเป็น Ultra</span></li>
        </ul>
        {weak && <p className="warn">การ์ดจอของเครื่องนี้ ({gpu}) ต่ำกว่าที่ทดสอบไว้ — เปิดได้ แต่อาจกระตุกและถูกลดระดับเอง</p>}
        <label className="chk"><input type="checkbox" checked={noAsk} onChange={(e) => setNoAsk(e.target.checked)} /> ไม่ต้องถามอีกในเครื่องนี้</label>
        <div className="act">
          <button type="button" className="nx-chip" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="nx-chip solid" onClick={confirm}>เปิด Ultra</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
