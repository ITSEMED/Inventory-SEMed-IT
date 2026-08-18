"use client";

import { useState } from "react";
import { ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { BarcodeScanner } from "@/components/scan/barcode-scanner";

/**
 * ปุ่ม "สแกน" บนหน้าคลัง — เปิด BarcodeScanner ตัวเดียวกับหน้า /scan ใน dialog
 * ต้องให้ Dialog ถอด component ออกตอนปิด (พฤติกรรมปกติของ Radix) กล้องจะได้ถูกปิดตาม cleanup ของ scanner
 */
export function StockScanButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        <ScanLine className="h-3.5 w-3.5" aria-hidden="true" /> สแกน
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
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
