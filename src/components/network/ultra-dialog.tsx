"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DIALOG } from "@/components/design/design-actions";

/**
 * ป๊อปอัปก่อนเปิดโหมด Ultra ของผังอาคาร 3 มิติ (แบบที่ผู้ใช้อนุมัติ docs/mockups/floorplan-ultra-nx.src.html)
 * ติ๊ก "ไม่ต้องถามอีกในเครื่องนี้" = จำใน localStorage (nxfp-ultra-noask) ครั้งต่อไปเปิดได้เลย
 * กล่องเตือนสีส้มขึ้นเฉพาะการ์ดจอที่อ่อนกว่าที่ทดสอบไว้ (GTX 1650 SUPER / GTX 1060) — เปิดได้เหมือนเดิม
 * mode "extreme" (ปุ่ม Extreme — ผู้ใช้สั่งเปิด 2569-10-16): ข้อความเดียวกัน ขนาดไฟล์และการ์ดจอที่แนะนำต่างกัน · จำ "ไม่ต้องถามอีก" แยกกัน (nxfp-extreme-noask)
 */
/** การ์ดจอรุ่นที่ Extreme วัดได้ต่ำกว่า 60 fps (GTX 1650 SUPER 1080p ได้ ~37) หรือรุ่นที่อ่อนกว่า */
const WEAK_EXTREME = /gtx|mx\s?\d|rtx 20[56]0\b|rx [45]\d0\b/i;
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

export function UltraDialog({ mode = "ultra", open, onClose, onConfirm }: { mode?: "ultra" | "extreme"; open: boolean; onClose: () => void; onConfirm: () => void }) {
  const ext = mode === "extreme", name = ext ? "Extreme" : "Ultra";
  const [noAsk, setNoAsk] = useState(false);
  const [gpu, setGpu] = useState<string | null>(null);
  useEffect(() => { if (open) setGpu(gpuName()); }, [open]);
  const weak = !!gpu && (WEAK_GPU.test(gpu) || (ext && WEAK_EXTREME.test(gpu)));
  const confirm = () => {
    if (noAsk) { try { localStorage.setItem(`nxfp-${mode}-noask`, "1"); } catch { /* ไม่มีที่เก็บ = ถามใหม่ครั้งหน้า */ } }
    onConfirm();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DIALOG} nxfp-udlg sm:max-w-[460px]`}>
        <DialogHeader>
          <DialogTitle>เปิดโหมด {name}</DialogTitle>
          <DialogDescription className="sr-only">สิ่งที่ควรรู้ก่อนเปิดภาพคุณภาพสูงสุดของผังอาคาร 3 มิติ</DialogDescription>
        </DialogHeader>
        <ul>
          {ext
            ? <li><i>1</i><span><b>หนักกว่า Ultra ราวสองเท่า</b> — สำหรับการ์ดจอระดับ RTX 4060 / 5060 ขึ้นไป (RTX 5060 Ti ที่ 1080p ได้ 100 fps ขึ้นไป) เครื่องอาจร้อนและพัดลมดังขึ้น</span></li>
            : <li><i>1</i><span><b>ใช้การ์ดจอหนัก</b> — เหมาะกับการโชว์หรือนำเสนอ เครื่องอาจร้อนและพัดลมดังขึ้น</span></li>}
          <li><i>2</i><span><b>โหลดไฟล์เพิ่มประมาณ {ext ? "18" : "5"} MB</b> ({ext ? "ลายผิว 2K " : ""}ลายผิวและท้องฟ้า) ครั้งแรกครั้งเดียว เบราว์เซอร์เก็บไว้ใช้ครั้งต่อไป</span></li>
          <li><i>3</i><span><b>ลดระดับเองถ้าช้า</b> — ต่ำกว่า 45 fps ต่อเนื่อง จะลดลงทีละขั้นจนลื่น แล้วแจ้งให้ทราบ</span></li>
          <li><i>4</i><span>กดโหมดแก้ไข = กลับเป็นภาพปกติชั่วคราว ออกจากโหมดแก้ไขแล้วกลับเป็น {name}</span></li>
        </ul>
        {weak && <p className="warn">การ์ดจอของเครื่องนี้ ({gpu}) ต่ำกว่าที่ทดสอบไว้ — เปิดได้ แต่อาจกระตุกและถูกลดระดับเอง</p>}
        <label className="chk"><input type="checkbox" checked={noAsk} onChange={(e) => setNoAsk(e.target.checked)} /> ไม่ต้องถามอีกในเครื่องนี้</label>
        <div className="act">
          <button type="button" className="nx-chip" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="nx-chip solid" onClick={confirm}>เปิด {name}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
