"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";

export function RegisterQr({ url }: { url: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    import("qrcode").then((QRCode) =>
      QRCode.default.toDataURL(url, { width: 160, margin: 1, errorCorrectionLevel: "M" })
    ).then((d) => { if (active) setDataUrl(d); }).catch(() => {});
    return () => { active = false; };
  }, [url]);

  if (!dataUrl) return null;
  return (
    <Card className="flex flex-col items-center gap-2 p-4">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={dataUrl} alt={`QR code ไปยัง ${url}`} className="h-32 w-32" />
      <p className="text-2xs text-muted-foreground">สแกนเพื่อเปิดหน้านี้</p>
    </Card>
  );
}
