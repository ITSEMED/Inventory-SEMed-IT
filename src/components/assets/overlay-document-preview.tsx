"use client";

import { Printer, FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/assets/back-button";

/**
 * เหมือน DocumentPreview แต่สำหรับ PDF ที่ server สร้างสำเร็จรูปมาให้แล้ว (พิมพ์แบบวางค่าทับแม่แบบ
 * ต้นฉบับจริงด้วย pdf-lib — ดู access-form-render.ts) จึงฝัง <iframe> ชี้ตรงไปที่ URL ได้เลย ไม่ต้อง
 * generate blob ฝั่งเบราว์เซอร์เหมือน DocumentPreview (ที่ generate จาก FormSpec ด้วย react-pdf)
 */
export function OverlayDocumentPreview({
  pdfUrl, filename, title, subtitle, backFallback = "/dashboard",
}: {
  pdfUrl: string; filename: string; title: string; subtitle?: string; backFallback?: string;
}) {
  function handlePrint() {
    const win = window.open(pdfUrl, "_blank");
    win?.addEventListener("load", () => win.print());
  }
  function handleDownload() {
    const a = document.createElement("a");
    a.href = pdfUrl;
    a.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
    a.click();
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-2.5 pl-16 md:pl-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{title}</p>
          {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        <Button size="sm" variant="outline" onClick={handlePrint}>
          <Printer className="h-4 w-4" aria-hidden /> พิมพ์
        </Button>
        <Button size="sm" onClick={handleDownload}>
          <FileDown className="h-4 w-4" aria-hidden /> ดาวน์โหลด PDF
        </Button>
        <BackButton fallback={backFallback} />
      </div>
      <div className="relative flex-1 bg-muted/30">
        <iframe src={pdfUrl} title={title} className="h-full w-full border-0" />
      </div>
    </div>
  );
}
