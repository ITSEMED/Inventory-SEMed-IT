"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * ปุ่มสั่งพิมพ์หน้าที่กำลังดูอยู่ — คู่กับคลาส `.no-print` / `.print-only` ใน globals.css
 * ต่างจาก `PrintButton` ใน components/assets ซึ่งเป็น "แถบเครื่องมือ" เต็มแถวของหน้าพิมพ์เฉพาะทาง
 * ตัวนี้เป็นปุ่มเดี่ยวสำหรับแทรกในแถวปุ่มของหน้าปกติ
 */
export function PrintPageButton({ label = "พิมพ์" }: { label?: string }) {
  return (
    <Button variant="outline" size="sm" className="gap-1 text-xs" onClick={() => window.print()}>
      <Printer className="h-3.5 w-3.5" aria-hidden="true" /> {label}
    </Button>
  );
}
