"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, RotateCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { CameraPreviewFrame } from "@/components/scan/barcode-scanner";
import { safeStopScanner } from "@/lib/utils/scanner";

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
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="เลขบาร์โค้ดบนกล่อง" className="font-mono" />
      <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 sm:h-9 sm:w-9" title="สแกนด้วยกล้อง" aria-label="สแกนบาร์โค้ดด้วยกล้อง" onClick={() => setOpen(true)}>
        <ScanLine className="h-4 w-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>สแกนบาร์โค้ด</DialogTitle>
            <DialogDescription>เล็งกล้องไปที่บาร์โค้ดบนกล่องสินค้า</DialogDescription>
          </DialogHeader>
          {open && <ScannerBodyWithRetry onCapture={(text) => { onChange(text); setOpen(false); }} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * เดิม status === "error" ไม่มีปุ่มลองใหม่ในไดอะล็อก — ต้องปิด+เปิดไดอะล็อกใหม่ทั้งหมด (ไม่มีใครบอก
 * ว่าต้องทำแบบนั้น) ใช้ key remount ScannerBody แทนโดยไม่ต้องปิดไดอะล็อก
 */
function ScannerBodyWithRetry({ onCapture }: { onCapture: (text: string) => void }) {
  const [attempt, setAttempt] = useState(0);
  return <ScannerBody key={attempt} onCapture={onCapture} onRetry={() => setAttempt((n) => n + 1)} />;
}

function ScannerBody({ onCapture, onRetry }: { onCapture: (text: string) => void; onRetry: () => void }) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const capturedRef = useRef(false);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");

  useEffect(() => {
    let cancelled = false;
    const scanner = new Html5Qrcode("barcode-capture-reader", { formatsToSupport: FORMATS, verbose: false });
    scannerRef.current = scanner;
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => {
          if (cancelled || capturedRef.current) return;
          capturedRef.current = true;
          onCapture(decoded);
        },
        () => {}
      )
      .then(() => { if (!cancelled) setStatus("scanning"); })
      .catch(() => { if (!cancelled) setStatus("error"); });

    return () => {
      cancelled = true;
      safeStopScanner(scanner);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3">
      <CameraPreviewFrame elementId="barcode-capture-reader" />
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        {status === "starting" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังเปิดกล้อง...</>}
        {status === "scanning" && <><ScanLine className="h-3.5 w-3.5 text-primary" /> เล็งบาร์โค้ด</>}
        {status === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — ตรวจสอบสิทธิ์กล้อง หรือพิมพ์รหัสเอง</span>}
      </p>
      {status === "error" && (
        <Button type="button" variant="outline" size="sm" className="mx-auto flex gap-1.5 text-xs" onClick={onRetry}>
          <RotateCw className="h-3.5 w-3.5" /> ลองใหม่
        </Button>
      )}
    </div>
  );
}
