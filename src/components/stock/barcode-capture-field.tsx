"use client";

import { useRef, useState } from "react";
import { Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, RotateCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CameraPreviewFrame, ScannerControls } from "@/components/scan/barcode-scanner";
import { useBarcodeScanner } from "@/hooks/use-barcode-scanner";
import { NX_DLG } from "@/styles/nx-fonts";

const FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
];

/**
 * ช่องกรอกบาร์โค้ด + ปุ่มสแกนด้วยกล้อง — ต่างจาก BarcodeScanner (components/scan) ตรงที่ตัวนี้
 * แค่ "อ่านรหัสใส่ช่อง" ไม่ค้นหา/นำทางไปที่ไหน ใช้ตอนเพิ่ม/แก้ไขรายการสต๊อก (สแกนกล่องตอนรับของเข้า
 * แทนการพิมพ์เลขยาว ๆ เอง)
 */
export function BarcodeCaptureField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex gap-1.5">
      {/* min-w-0 — <input> เป็น flex item ที่มี min-width:auto ตามค่าเริ่มต้น จึงไม่ยอมหดต่ำกว่าความ
          กว้างธรรมชาติของตัวเอง พอวางในคอลัมน์แคบ (กริด 2 คอลัมน์บนมือถือ) ช่องจะดันปุ่มสแกนล้นออก
          นอกคอลัมน์ และ placeholder ถูกตัดเหลือ "เลขบาร์" (ผู้ใช้แจ้ง 2569-08-30) */}
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="เลขบาร์โค้ดบนกล่อง" className="min-w-0 font-mono" />
      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 sm:h-9 sm:w-9" title="สแกนด้วยกล้อง" aria-label="สแกนบาร์โค้ดด้วยกล้อง" onClick={() => setOpen(true)}>
        <ScanLine className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${NX_DLG} max-w-md`}>
          <DialogHeader>
            <DialogTitle>สแกนบาร์โค้ด</DialogTitle>
            <DialogDescription>เล็งกล้องไปที่บาร์โค้ดบนกล่องสินค้า</DialogDescription>
          </DialogHeader>
          {open && <ScannerBody onCapture={(text) => { onChange(text); setOpen(false); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ScannerBody({ onCapture }: { onCapture: (text: string) => void }) {
  const capturedRef = useRef(false);

  function handleDecoded(decoded: string) {
    if (capturedRef.current) return;
    capturedRef.current = true;
    onCapture(decoded);
  }

  const { status, retry, cameras, cameraId, setCameraId, torchSupported, torchOn, toggleTorch, zoom, setZoom } =
    useBarcodeScanner({ elementId: "barcode-capture-reader", formats: FORMATS, onDecode: handleDecoded });

  return (
    <div className="space-y-3">
      <CameraPreviewFrame elementId="barcode-capture-reader" />
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        {status === "starting" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังเปิดกล้อง...</>}
        {status === "scanning" && <><ScanLine className="h-3.5 w-3.5 text-primary" /> เล็งบาร์โค้ด</>}
        {status === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — ตรวจสอบสิทธิ์กล้อง หรือพิมพ์รหัสเอง</span>}
      </p>
      {status === "scanning" && (
        <ScannerControls
          cameras={cameras} cameraId={cameraId} onCameraChange={setCameraId}
          torchSupported={torchSupported} torchOn={torchOn} onToggleTorch={toggleTorch}
          zoom={zoom} onZoomChange={setZoom}
        />
      )}
      {status === "error" && (
        <Button type="button" variant="outline" size="sm" className="mx-auto flex gap-1.5 text-xs" onClick={retry}>
          <RotateCw className="h-3.5 w-3.5" /> ลองใหม่
        </Button>
      )}
    </div>
  );
}
