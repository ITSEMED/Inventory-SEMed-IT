"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Printer, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "";

/**
 * ปุ่มพิมพ์ป้ายชิ้นส่วนที่ส่งซ่อม/เคลม — ใช้ 2 จุด: (1) ทันทีหลังเปิดใบซ่อมชิ้นส่วนสำเร็จ
 * (component-bom.tsx) (2) ปุ่มพิมพ์ซ้ำในหน้ารายละเอียดใบซ่อม (ป้ายหาย/หลุดแล้วต้องพิมพ์ใหม่)
 *
 * QR ชี้ตรงไปหน้า /repairs/[ticketNo] (ต้องล็อกอินก่อนถึงจะเห็น — ตกลงกับผู้ใช้แล้วว่า OK เพราะมีแค่
 * เจ้าหน้าที่ IT เท่านั้นที่สแกน ไม่ต้องทำ public token แยกแบบ PM/track)
 */
export function PrintComponentLabelButton({
  ticketNo,
  assetIdStr,
  componentTypeLabel,
  sentDateLabel,
  variant = "outline",
  label = "พิมพ์ป้ายชิ้นส่วน",
}: {
  ticketNo: string;
  assetIdStr: string;
  componentTypeLabel: string;
  sentDateLabel: string;
  variant?: "outline" | "primary";
  label?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function handlePrint() {
    setBusy(true);
    try {
      if (!SITE_URL) throw new Error("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_SITE_URL — QR จะไม่มี domain ให้สแกน");
      const url = `${SITE_URL.replace(/\/+$/, "")}/repairs/${ticketNo}`;
      const QRCode = (await import("qrcode")).default;
      const qrDataUrl = await QRCode.toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: "M" });
      const { printComponentLabelPdf } = await import("@/lib/export/component-label-pdf");
      await printComponentLabelPdf([{ ticketNo, assetIdStr, componentTypeLabel, sentDateLabel, qrDataUrl }], {});
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "พิมพ์ป้ายไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant={variant} size="sm" className="gap-1.5 text-xs" onClick={handlePrint} disabled={busy}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Printer className="h-3.5 w-3.5" aria-hidden="true" />} {label}
    </Button>
  );
}
