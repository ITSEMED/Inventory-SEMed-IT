"use client";

import { useState, useCallback } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Check, X, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const MAX_OUTPUT_PX = 2048;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function cropToFile(src: string, area: Area, name: string): Promise<File> {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  // รูปมือถือความละเอียดสูงครอปแล้วอาจเกิน 4.5MB ที่ Vercel ตัดทิ้งก่อนถึง server action — server ย่อเหลือ 1024px อยู่ดี
  const scale = Math.min(1, MAX_OUTPUT_PX / Math.max(area.width, area.height));
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas ไม่พร้อม");
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("ครอปไม่สำเร็จ"));
      resolve(new File([blob], name, { type: "image/jpeg" }));
    }, "image/jpeg", 0.92);
  });
}

/**
 * โมดัลครอปรูป — คืนไฟล์ที่ครอปแล้ว (JPEG) ผ่าน onDone
 *
 * เดิมทั้งไฟล์เป็น inline style สี hex ตายตัว (พื้น #101a13 เขียวดำ ตัวหนังสือ #f4faf6)
 * จึงมืดค้างในโหมดสว่าง และยังไม่เข้ากับ #101a2e น้ำเงินดำของ people-directory ที่เรียกใช้ด้วย
 * ตอนนี้ใช้ token ของธีมทั้งหมด — ใช้ร่วมกัน 3 ที่: รูปอุปกรณ์, รูปพนักงาน, ไฟล์แนบคลังความรู้
 */
export function CropDialog({ file, aspect = 1, onCancel, onDone }: {
  file: File; aspect?: number; onCancel: () => void; onDone: (f: File) => void;
}) {
  const [src] = useState(() => URL.createObjectURL(file));
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  const onComplete = useCallback((_: Area, px: Area) => setArea(px), []);
  const confirm = async () => {
    if (!area) return;
    setBusy(true);
    try {
      const outName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
      const f = await cropToFile(src, area, outName);
      URL.revokeObjectURL(src);
      onDone(f);
    } catch {
      setBusy(false);
    }
  };
  const cancel = () => { URL.revokeObjectURL(src); onCancel(); };

  // ใช้ Dialog กลาง (Radix) — เดิมเป็น div fixed ทำเอง ซึ่งพอถูกเปิดจากในหน้าต่าง Radix อื่น
  // (ลิ้นชักโปรไฟล์/เพิ่มพนักงาน) div fixed จะถูกตรึงกับกรอบหน้าต่างแม่ที่มี transform แทนจอ และ
  // focus trap ของหน้าต่างแม่กันไม่ให้กดปุ่มในกล่องครอปด้วยคีย์บอร์ด · Radix ซ้อนหน้าต่างกันได้ถูกต้อง
  return (
    <Dialog open onOpenChange={(v) => { if (!v && !busy) cancel(); }}>
      <DialogContent hideClose className="max-w-[460px] gap-0 p-5" aria-describedby={undefined}>
        <DialogTitle className="mb-3.5 text-base font-bold">ครอปรูป</DialogTitle>
        <div className="relative h-80 w-full overflow-hidden rounded-xl bg-muted">
          <Cropper image={src} crop={crop} zoom={zoom} aspect={aspect} showGrid
            onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={onComplete} />
        </div>
        <div className="mt-3.5 flex items-center gap-2.5">
          <ZoomIn className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="range" aria-label="ซูมรูปภาพ" min={1} max={3} step={0.01}
            value={zoom} onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-[hsl(var(--primary))]"
          />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={cancel} disabled={busy} className="gap-1.5">
            <X className="h-4 w-4" aria-hidden="true" /> ยกเลิก
          </Button>
          <Button type="button" variant="primary" onClick={confirm} disabled={busy || !area} loading={busy} className="gap-1.5">
            <Check className="h-4 w-4" aria-hidden="true" /> {busy ? "กำลังครอป…" : "ใช้รูปนี้"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
