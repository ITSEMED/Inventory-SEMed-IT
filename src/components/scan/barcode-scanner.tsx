"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Loader2, ScanLine, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { resolveScan } from "@/lib/actions/lookups";
import { safeStopScanner } from "@/lib/utils/scanner";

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

export function BarcodeScanner() {
  const router = useRouter();
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const busyRef = useRef(false);
  const [status, setStatus] = useState<"idle" | "starting" | "scanning" | "error">("idle");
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

  useEffect(() => {
    let cancelled = false;
    const el = "barcode-reader";
    const scanner = new Html5Qrcode(el, { formatsToSupport: FORMATS, verbose: false });
    scannerRef.current = scanner;
    setStatus("starting");
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decoded) => { if (!cancelled) handleCode(decoded); },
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

      <div className="rounded-xl border border-border bg-card/50 p-4">
        <p className="mb-2 text-xs text-muted-foreground">หรือพิมพ์รหัส / Asset ID เอง</p>
        <div className="flex gap-2">
          <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="เช่น 11001002"
            onKeyDown={(e) => { if (e.key === "Enter" && manual.trim()) { busyRef.current = false; handleCode(manual.trim()); } }} />
          <Button variant="primary" className="gap-1.5" disabled={!manual.trim()}
            onClick={() => { busyRef.current = false; handleCode(manual.trim()); }}>
            <Search className="h-4 w-4" /> ค้นหา
          </Button>
        </div>
      </div>
    </div>
  );
}
