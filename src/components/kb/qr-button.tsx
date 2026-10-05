"use client";

import { useState } from "react";
import { toast } from "sonner";
import { QrCode, Printer, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NX_DIALOG } from "@/components/design/design-actions";

/**
 * ปุ่มสร้าง QR code สำหรับปริ้นแปะเครื่อง — สแกนแล้วเข้าหน้าเอกสารสาธารณะ /kb/[token] ทันที
 * `nx` = ใช้ในหน้าธีม nx (ปุ่มแคปซูล .nxr-btn + หน้าต่างสีกลางของธีม) · ไม่ใส่ = หน้าตาเดิม (หน้าสต็อกยังใช้อยู่)
 */
export function QrButton({ url, title, nx = false, label = "QR Code" }: { url: string; title: string; nx?: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function openDialog() {
    setOpen(true);
    if (dataUrl) return;
    setLoading(true);
    try {
      const QRCode = (await import("qrcode")).default;
      const png = await QRCode.toDataURL(url, { width: 480, margin: 2 });
      setDataUrl(png);
    } catch (e) {
      toast.error("สร้าง QR ไม่สำเร็จ: " + (e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function printQr() {
    if (!dataUrl) return;
    const w = window.open("", "_blank", "width=420,height=560");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${title}</title></head><body style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;text-align:center;">
      <img src="${dataUrl}" style="width:320px;height:320px" />
      <p style="margin-top:12px;font-size:16px;font-weight:600;">${title}</p>
      <script>window.onload = () => window.print();</script>
    </body></html>`);
    w.document.close();
  }

  return (
    <>
      {nx ? (
        <button type="button" className="nxr-btn" onClick={openDialog} aria-label={`QR Code ของ ${title}`}>
          <QrCode aria-hidden="true" />{label}
        </button>
      ) : (
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={openDialog}>
          <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> QR Code
        </Button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={nx ? `${NX_DIALOG} flex max-w-sm flex-col items-center gap-4` : "flex max-w-sm flex-col items-center gap-4"}>
          <DialogHeader><DialogTitle>QR Code — {title}</DialogTitle></DialogHeader>
          {loading ? (
            <div className="flex h-64 w-64 items-center justify-center rounded-xl border border-border bg-muted/30 text-xs text-muted-foreground">กำลังสร้าง…</div>
          ) : dataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={dataUrl} alt={`QR code สำหรับ ${title}`} className="h-64 w-64 rounded-xl border border-border bg-white p-2" />
          ) : null}
          <p className="break-all text-center font-mono text-2xs text-muted-foreground">{url}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs" disabled={!dataUrl} onClick={printQr}>
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> พิมพ์
            </Button>
            {dataUrl && (
              <a href={dataUrl} download={`qr-${title.replace(/[^a-zA-Z0-9ก-๙]/g, "_")}.png`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/50 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
                <Download className="h-3.5 w-3.5" aria-hidden="true" /> ดาวน์โหลด
              </a>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
