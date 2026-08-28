"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Html5Qrcode, type Html5QrcodeSupportedFormats, type CameraDevice } from "html5-qrcode";
import { safeStopScanner } from "@/lib/utils/scanner";

export type ScannerStatus = "starting" | "scanning" | "error";

export type ZoomRange = { min: number; max: number; step: number; value: number };

/**
 * ตัว hook กลางที่ห่อ html5-qrcode ไว้จุดเดียว — เดิม 3 ไฟล์ (barcode-scanner, asset-picker-scan,
 * barcode-capture-field) แต่ละไฟล์ copy การ start/stop scanner เองหมด พอผู้ใช้แจ้งว่ากล้องโฟกัสไม่ติด/
 * เบลอ เลยรวมมาไว้ที่เดียวแล้วเสริม 3 อย่างที่ default ของ browser ไม่ได้ให้มา:
 *   1. ขอ resolution สูงขึ้น (ideal 1920x1080 แทนดีฟอลต์ ~640x480) — บาร์โค้ดสติ๊กเกอร์เล็ก ความละเอียด
 *      ต่ำทำให้เส้นบาร์โค้ดเบลอจนอ่านไม่ออกก่อนจะพูดถึงเรื่องโฟกัสเลยด้วยซ้ำ
 *   2. บังคับ focusMode: "continuous" ตอน start — บางเบราว์เซอร์/มือถือ lock โฟกัสไว้ตำแหน่งแรกที่เจอ
 *      แล้วไม่ขยับตามอีก โดยเฉพาะเวลาเปลี่ยนระยะห่างจากสติ๊กเกอร์
 *   3. เปิดให้เลือกกล้อง/เลนส์ (มือถือหลายตัวมีเลนส์หลังมากกว่า 1 ตัว — ultra-wide เข้าโฟกัสระยะใกล้ไม่ได้
 *      แต่ browser อาจเลือกให้เองตอน facingMode:"environment") + ไฟฉาย + ซูม ผ่าน
 *      getRunningTrackCameraCapabilities()/applyVideoConstraints() ของ html5-qrcode (มีจริงตั้งแต่ v2.x
 *      ตาม node_modules/html5-qrcode/esm/camera/core.d.ts — ไม่ใช่ raw MediaTrackCapabilities ที่ต้อง
 *      เช็ค support เองทุกจุด)
 * ทั้งหมดนี้ wrap ใน try/catch เพราะไม่ใช่ทุกอุปกรณ์/เบราว์เซอร์รองรับ (เช่น iOS Safari ไม่รองรับ torch/zoom
 * ผ่าน getUserMedia เลย) — ไม่รองรับก็แค่ไม่โชว์ปุ่มนั้น ไม่ใช่ error
 */
export function useBarcodeScanner({
  elementId,
  formats,
  onDecode,
  active = true,
}: {
  elementId: string;
  formats: Html5QrcodeSupportedFormats[];
  onDecode: (text: string) => void;
  active?: boolean;
}) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const onDecodeRef = useRef(onDecode);
  useEffect(() => { onDecodeRef.current = onDecode; }, [onDecode]);

  const [status, setStatus] = useState<ScannerStatus>("starting");
  const [attempt, setAttempt] = useState(0);
  const [cameras, setCameras] = useState<CameraDevice[]>([]);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoomRange] = useState<ZoomRange | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const scanner = new Html5Qrcode(elementId, { formatsToSupport: formats, verbose: false });
    scannerRef.current = scanner;
    setStatus("starting");
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);

    // html5-qrcode's createVideoConstraints() ยอมรับ `cameraIdOrConfig` (arg แรก) เฉพาะ object ที่มี
    // key เดียวคือ facingMode หรือ deviceId เท่านั้น — ใส่ width/height/advanced ปนเข้าไปมันโยน
    // "'cameraIdOrConfig' object should have exactly 1 key" แล้ว start() reject ทันที (สแกนแล้วขึ้น
    // "เปิดกล้องไม่ได้" ทั้งที่จริงกล้องไม่มีปัญหาเลย) — constraints เต็มรูปแบบต้องส่งผ่าน
    // `configuration.videoConstraints` (arg ที่สอง) แทน ซึ่งตอนมันมีค่า ห้องสมุดจะ "ใช้ตัวนี้แทนทั้งยวง"
    // (ไม่สน cameraIdOrConfig เลย) ดู node_modules/html5-qrcode/esm/html5-qrcode.js บรรทัด ~128-149
    const cameraSelector: MediaTrackConstraints = cameraId
      ? { deviceId: { exact: cameraId } }
      : { facingMode: "environment" };

    scanner
      .start(
        cameraSelector,
        {
          fps: 10,
          qrbox: { width: 260, height: 160 },
          videoConstraints: {
            ...cameraSelector,
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
          },
        },
        (decoded) => { if (!cancelled) onDecodeRef.current(decoded); },
        () => {}
      )
      .then(() => {
        if (cancelled) return;
        setStatus("scanning");
        try {
          const caps = scanner.getRunningTrackCameraCapabilities();
          const torch = caps.torchFeature();
          setTorchSupported(torch.isSupported());
          const z = caps.zoomFeature();
          if (z.isSupported()) {
            setZoomRange({ min: z.min(), max: z.max(), step: z.step() || 0.1, value: z.value() ?? z.min() });
          }
        } catch {
          // capability API ไม่รองรับในเบราว์เซอร์นี้ — ปล่อยเป็นค่าเริ่มต้น (ไม่โชว์ปุ่ม)
        }
      })
      .catch(() => { if (!cancelled) setStatus("error"); });

    return () => {
      cancelled = true;
      safeStopScanner(scanner);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elementId, cameraId, attempt, active]);

  // enumerate cameras หลัง start สำเร็จครั้งแรกเท่านั้น (ต้องมี permission ก่อนถึงจะได้ label ที่มีความหมาย)
  useEffect(() => {
    if (status !== "scanning" || cameras.length > 0) return;
    Html5Qrcode.getCameras().then((list) => setCameras(list)).catch(() => {});
  }, [status, cameras.length]);

  const retry = useCallback(() => { setStatus("starting"); setAttempt((n) => n + 1); }, []);

  const toggleTorch = useCallback(async () => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    const next = !torchOn;
    try {
      await scanner.applyVideoConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      // อุปกรณ์บอกว่ารองรับแต่สั่งจริงไม่ผ่าน — ปล่อย state เดิมไว้
    }
  }, [torchOn]);

  const setZoom = useCallback(async (value: number) => {
    const scanner = scannerRef.current;
    if (!scanner) return;
    try {
      await scanner.applyVideoConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] });
      setZoomRange((z) => (z ? { ...z, value } : z));
    } catch {
      // ไม่ผ่านก็ไม่อัปเดต value ปล่อย slider กลับตำแหน่งเดิมรอบ re-render ถัดไป
    }
  }, []);

  return { status, retry, cameras, cameraId, setCameraId, torchSupported, torchOn, toggleTorch, zoom, setZoom };
}
