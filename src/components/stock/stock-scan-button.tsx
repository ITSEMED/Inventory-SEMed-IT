"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { NX_DLG } from "@/styles/nx-fonts";

// html5-qrcode (~250KB) เดิม import ตรงๆ ที่หัวไฟล์ — ทั้งที่ `{open && <BarcodeScanner />}` ด้านล่าง
// กัน "เรนเดอร์" ไว้จนกว่าจะเปิดไดอะล็อกแล้วก็ตาม แต่ไม่ได้กัน "บันเดิล" เพราะ static import ถูกรวมเข้า
// initial JS ของทุกหน้าที่มีปุ่มนี้ (หน้า /stock) เสมอ ไม่ว่าจะกดสแกนหรือไม่ — เปลี่ยนเป็น dynamic import
// ให้โหลดเฉพาะตอนเปิดไดอะล็อกจริง เหมือน pattern ที่ใช้กับ recharts/three.js ทั้งระบบ (ดู lazy-charts.tsx)
const BarcodeScanner = dynamic(() => import("@/components/scan/barcode-scanner").then((m) => m.BarcodeScanner), { ssr: false });

/**
 * ปุ่ม "สแกน" บนหน้าคลัง — เปิด BarcodeScanner ตัวเดียวกับหน้า /scan ใน dialog
 * ต้องให้ Dialog ถอด component ออกตอนปิด (พฤติกรรมปกติของ Radix) กล้องจะได้ถูกปิดตาม cleanup ของ scanner
 */
export function StockScanButton({ triggerClassName }: { /** หน้าในธีม nx ส่งคลาสปุ่มของธีมมาแทน */ triggerClassName?: string } = {}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {triggerClassName ? (
        <button type="button" className={triggerClassName} aria-label="สแกนบาร์โค้ด" onClick={() => setOpen(true)}><ScanLine aria-hidden="true" /><span>สแกน</span></button>
      ) : (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
          <ScanLine className="h-3.5 w-3.5" aria-hidden="true" /> สแกน
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={`${NX_DLG} max-w-md`}>
          <DialogHeader>
            <DialogTitle>สแกนบาร์โค้ด</DialogTitle>
            <DialogDescription>สแกนสติ๊กเกอร์อุปกรณ์ หรือรหัส SKU ของรายการในคลัง</DialogDescription>
          </DialogHeader>
          {open && <BarcodeScanner />}
        </DialogContent>
      </Dialog>
    </>
  );
}
