import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";

/**
 * scanner.stop() ของ html5-qrcode throw แบบ synchronous (ไม่ใช่ promise reject) ถ้าเรียกตอนที่
 * scanner ไม่ได้อยู่ในสถานะ scanning/paused (เช่น ปิด dialog ก่อนกล้อง start เสร็จ หรือหลัง start
 * error ไปแล้ว) — เรียกใน useEffect cleanup ตรงๆ แล้ว React จะส่ง error ขึ้น error boundary ทันที
 * ใช้ helper นี้แทนการเรียก scanner.stop()/clear() ตรงๆ ใน cleanup ทุกจุด
 */
export function safeStopScanner(scanner: Html5Qrcode): void {
  const state = scanner.getState();
  const canStop = state === Html5QrcodeScannerState.SCANNING || state === Html5QrcodeScannerState.PAUSED;
  if (!canStop) {
    try {
      scanner.clear();
    } catch {
      // ยังไม่เคย start สำเร็จเลยก็ได้ — ไม่มีอะไรให้ clear
    }
    return;
  }
  try {
    scanner.stop().then(() => scanner.clear()).catch(() => {});
  } catch {
    // เผื่อ state เปลี่ยนระหว่าง getState() กับ stop() จริง
  }
}
