"use client";

import { Select } from "@/components/ui/select";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Html5QrcodeSupportedFormats, type CameraDevice } from "html5-qrcode";
import { Loader2, ScanLine, Search, Flashlight, ZoomIn } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { resolveScan } from "@/lib/actions/lookups";
import { useBarcodeScanner, type ZoomRange } from "@/hooks/use-barcode-scanner";

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

/**
 * กรอบพรีวิววิดีโอกล้อง — พื้นหลังดำทึบคงที่ (scrim กันจอกะพริบขาวก่อนกล้องขึ้นภาพ ไม่ใช่สีความหมาย
 * ตามธีม) แยกออกมาให้ที่อื่นที่ต้องมีกล่องแบบเดียวกัน (เช่น barcode-capture-field ใน stock) เรียกใช้แทน
 * การเขียน bg-black/40 ซ้ำเอง — ไฟล์นี้อยู่ใน PALETTE_PENDING แล้ว (ui-conventions.test.ts) ไฟล์ใหม่จึงไม่ต้องเพิ่มเข้าไปเอง
 */
export function CameraPreviewFrame({ elementId, className = "aspect-[4/3]" }: { elementId: string; className?: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-black/40">
      <div id={elementId} className={`w-full ${className} [&_video]:h-full [&_video]:w-full [&_video]:object-cover`} />
    </div>
  );
}

/**
 * แถบควบคุมกล้อง — เลือกเลนส์ (มือถือหลายตัวมีเลนส์หลังมากกว่า 1 ตัว บาง lens โฟกัสระยะใกล้ไม่ได้),
 * ไฟฉาย, ซูม โชว์เฉพาะปุ่มที่อุปกรณ์รองรับจริง (เช็คจาก useBarcodeScanner) ไม่ใช่โชว์ทุกปุ่มแล้วกดไม่ติด
 */
export function ScannerControls({
  cameras, cameraId, onCameraChange, torchSupported, torchOn, onToggleTorch, zoom, onZoomChange,
}: {
  cameras: CameraDevice[];
  cameraId: string | null;
  onCameraChange: (id: string | null) => void;
  torchSupported: boolean;
  torchOn: boolean;
  onToggleTorch: () => void;
  zoom: ZoomRange | null;
  onZoomChange: (value: number) => void;
}) {
  if (cameras.length <= 1 && !torchSupported && !zoom) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {cameras.length > 1 && (
        <Select
          value={cameraId ?? ""}
          onChange={(e) => onCameraChange(e.target.value || null)}
          aria-label="เลือกกล้อง/เลนส์"
          // h-11 บนมือถือ (44px) — เดิม h-8 ตายตัวทั้งจอ เป็น native <Select> ที่ไม่ได้ผ่าน Input/Button
          // กลาง จึงหลุดกฎเป้ากด ≥44px ไป ทั้งที่เป็นตัวเลือกเลนส์ที่สำคัญที่สุดบนหน้าจอที่ใช้มือถือ
          // ล้วน ๆ (มือถือกล้องหลังหลายตัวต้องสลับ ultra-wide/normal เพื่อโฟกัสบาร์โค้ดใกล้ ๆ ได้)
          className="h-11 rounded-lg border border-border bg-card px-2 text-sm sm:h-8 sm:text-xs"
        >
          <option value="">กล้องอัตโนมัติ</option>
          {cameras.map((c, i) => (
            <option key={c.id} value={c.id}>{c.label || `กล้อง ${i + 1}`}</option>
          ))}
        </Select>
      )}
      {torchSupported && (
        <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={onToggleTorch}>
          <Flashlight className="h-3.5 w-3.5" /> {torchOn ? "ปิดไฟฉาย" : "เปิดไฟฉาย"}
        </Button>
      )}
      {zoom && (
        <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ZoomIn className="h-3.5 w-3.5" />
          <input
            type="range"
            min={zoom.min}
            max={zoom.max}
            step={zoom.step}
            value={zoom.value}
            onChange={(e) => onZoomChange(Number(e.target.value))}
            aria-label="ซูมกล้อง"
            // w-32 บนมือถือ — เดิม w-20 (80px) ให้พื้นที่ปรับละเอียดต่อขั้นซูมแค่ ~8px ต่อนิ้ว
            // [&::-webkit-slider-thumb] ขยายปุ่มเลื่อนเองด้วย เพราะ range ไม่มี track/thumb แยกให้ปรับ
            // ผ่าน h-*/w-* ตรง ๆ (ต้องอาศัย vendor pseudo-element)
            className="w-32 accent-primary [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 sm:w-20 sm:[&::-webkit-slider-thumb]:h-4 sm:[&::-webkit-slider-thumb]:w-4"
          />
        </label>
      )}
    </div>
  );
}

export function BarcodeScanner() {
  const router = useRouter();
  const busyRef = useRef(false);
  const [manual, setManual] = useState("");
  const [checking, setChecking] = useState(false);

  async function handleCode(text: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setChecking(true);
    const res = await resolveScan(text);
    if (res.assetId) {
      toast.success(`พบอุปกรณ์ ${res.assetId}`);
      router.push(`/assets/item/${res.assetId}`);
    } else if (res.stockItemId) {
      toast.success("พบรายการในคลัง");
      router.push(`/stock/${res.stockItemId}`);
    } else {
      toast.error(`ไม่พบอุปกรณ์/รายการในคลังสำหรับ "${text}"`);
      setChecking(false);
      setTimeout(() => { busyRef.current = false; }, 1200);
    }
  }

  const { status, retry, cameras, cameraId, setCameraId, torchSupported, torchOn, toggleTorch, zoom, setZoom } =
    useBarcodeScanner({ elementId: "barcode-reader", formats: FORMATS, onDecode: handleCode });

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="overflow-hidden rounded-2xl border border-border bg-black/40">
        <div id="barcode-reader" className="aspect-[4/3] w-full [&_video]:h-full [&_video]:w-full [&_video]:object-cover" />
      </div>

      <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        {status === "starting" && <><Loader2 className="h-4 w-4 animate-spin" /> กำลังเปิดกล้อง...</>}
        {status === "scanning" && <><ScanLine className="h-4 w-4 text-primary" /> เล็งบาร์โค้ดบนสติ๊กเกอร์อุปกรณ์</>}
        {checking && <><Loader2 className="h-4 w-4 animate-spin" /> กำลังค้นหา...</>}
        {status === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — ตรวจสอบสิทธิ์กล้อง หรือค้นด้วยรหัสด้านล่าง</span>}
      </div>

      {status === "scanning" && (
        <ScannerControls
          cameras={cameras} cameraId={cameraId} onCameraChange={setCameraId}
          torchSupported={torchSupported} torchOn={torchOn} onToggleTorch={toggleTorch}
          zoom={zoom} onZoomChange={setZoom}
        />
      )}
      {status === "error" && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={retry}>ลองเปิดกล้องใหม่</Button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-card/50 p-4">
        <p className="mb-2 text-xs text-muted-foreground">หรือพิมพ์รหัส / Asset ID เอง</p>
        <div className="flex gap-2">
          <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="เช่น 11001002"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; } busyRef.current = false; handleCode(manual.trim()); } }} />
          <Button variant="primary" className="gap-1.5"
            onClick={() => { if (!manual.trim()) { toast.error("กรุณาพิมพ์รหัสก่อนค้นหา"); return; } busyRef.current = false; handleCode(manual.trim()); }}>
            <Search className="h-4 w-4" /> ค้นหา
          </Button>
        </div>
      </div>
    </div>
  );
}
