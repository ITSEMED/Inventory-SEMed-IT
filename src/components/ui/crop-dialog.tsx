"use client";

import { useState, useCallback } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Check, X, ZoomIn } from "lucide-react";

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
  canvas.width = Math.max(1, Math.round(area.width));
  canvas.height = Math.max(1, Math.round(area.height));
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

/** โมดัลครอปรูป — คืนไฟล์ที่ครอปแล้ว (JPEG) ผ่าน onDone */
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

  return (
    <div onClick={cancel} style={{ position: "fixed", inset: 0, zIndex: 120, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(3,7,5,.8)", backdropFilter: "blur(4px)", padding: 20 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: "100%", background: "#101a13", border: "1px solid rgba(60,120,255,.22)", borderRadius: 20, boxShadow: "0 30px 80px -20px rgba(0,0,0,.9)", padding: 20 }}>
        <h3 style={{ margin: "0 0 14px", fontSize: 16, fontWeight: 700, color: "#f4faf6" }}>ครอปรูป</h3>
        <div style={{ position: "relative", width: "100%", height: 320, borderRadius: 14, overflow: "hidden", background: "#0b130e" }}>
          <Cropper image={src} crop={crop} zoom={zoom} aspect={aspect} showGrid
            onCropChange={setCrop} onZoomChange={setZoom} onCropComplete={onComplete} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          <ZoomIn width={16} height={16} color="#7bb691" />
          <input type="range" aria-label="ซูมรูปภาพ" min={1} max={3} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ flex: 1, accentColor: "#3c78ff" }} />
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={cancel} disabled={busy} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 16px", background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 12, color: "#cbdcd1", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
            <X width={15} height={15} /> ยกเลิก
          </button>
          <button onClick={confirm} disabled={busy || !area} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "10px 18px", background: "#3c78ff", border: "none", borderRadius: 12, color: "#08122e", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1 }}>
            <Check width={15} height={15} /> {busy ? "กำลังครอป..." : "ใช้รูปนี้"}
          </button>
        </div>
      </div>
    </div>
  );
}
