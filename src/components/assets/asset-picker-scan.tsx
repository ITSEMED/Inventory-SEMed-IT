"use client";

import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CameraPreviewFrame } from "@/components/scan/barcode-scanner";
import { safeStopScanner } from "@/lib/utils/scanner";

// แยกไฟล์นี้ออกจาก asset-picker.tsx เพื่อ dynamic import (ssr:false) html5-qrcode (~250KB) แยกก้อน —
// เดียวกับที่ทำไปแล้วกับ BarcodeCaptureField (src/components/stock/new-stock-item.tsx) เพราะ AssetPicker
// ถูกใช้ทั้งใน dialog เดี่ยวและ mount ซ้ำหลายแถวในหน้ารายการ (เช่น OpenRepairDialog ในหน้า /repairs)
// import ตรงๆ ที่ asset-picker.tsx จะดึง chunk นี้เข้าไปในทุกหน้าที่มี AssetPicker ทันทีแม้ไม่เคยกดสแกนเลย

const SCAN_FORMATS = [
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

/**
 * ต่างจาก ScannerBody ใน barcode-capture-field.tsx ตรงที่ตัวนั้น "จับครั้งเดียวแล้วปิด" เสมอ (แค่เติม
 * ข้อความลงช่อง ไม่มีแนวคิดถูก/ผิด) แต่ตัวนี้ onDecode อาจ resolve ไม่เจอ/ติดเงื่อนไข (คนละหมวด/ปลดระวาง)
 * ซึ่งไม่ควรปิดกล้อง — ต้องปล่อยให้สแกนต่อได้ทันทีจนกว่าจะเจอตัวที่เลือกได้จริง (onDecode คืน true แล้วค่อยหยุด)
 */
export function AssetScanBody({ onDecode }: { onDecode: (text: string) => Promise<boolean> }) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const busyRef = useRef(false);
  const stoppedRef = useRef(false);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const scanner = new Html5Qrcode("asset-picker-scan-reader", { formatsToSupport: SCAN_FORMATS, verbose: false });
    scannerRef.current = scanner;
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        async (decoded) => {
          if (cancelled || busyRef.current || stoppedRef.current) return;
          busyRef.current = true;
          const picked = await onDecode(decoded);
          if (picked) stoppedRef.current = true;
          if (!cancelled) busyRef.current = false;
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
  }, [attempt]);

  return (
    <div className="space-y-3">
      <CameraPreviewFrame elementId="asset-picker-scan-reader" />
      <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        {status === "starting" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังเปิดกล้อง...</>}
        {status === "scanning" && <><ScanLine className="h-3.5 w-3.5 text-primary" /> เล็งบาร์โค้ด</>}
        {status === "error" && <span className="text-destructive">เปิดกล้องไม่ได้ — ตรวจสอบสิทธิ์กล้อง หรือพิมพ์ค้นหาเอง</span>}
      </p>
      {status === "error" && (
        <Button type="button" variant="outline" size="sm" className="mx-auto flex gap-1.5 text-xs" onClick={() => { setStatus("starting"); setAttempt((n) => n + 1); }}>
          <RotateCw className="h-3.5 w-3.5" /> ลองใหม่
        </Button>
      )}
    </div>
  );
}
