"use client";

import { useEffect, useRef, useState } from "react";
import { Printer, FileDown, Loader2, AlertTriangle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BackButton } from "@/components/assets/back-button";
import { useInkSaver } from "@/lib/export/use-ink-saver";
import { cn } from "@/lib/utils";
import type { FormSpec } from "@/lib/export/form-document";

/**
 * หน้าพิมพ์เอกสารเซ็นได้ทุกใบ (ใบยืม/ใบเบิก/ใบซ่อม/ใบรับแจ้ง/ใบส่งมอบ/RMA) ใช้ตัวนี้ตัวเดียว —
 * แทนที่ PrintButton+FormPdfButton+ข้อความ "กดปุ่มด้านบน" เดิมที่เป็นหน้าขาวรอกดกว่าจะเห็น PDF
 *
 * generate PDF blob ทันทีตอน mount (และทุกครั้งที่สลับประหยัดหมึก) แล้วฝังด้วย iframe เต็มพื้นที่ —
 * เห็นเอกสารจริงทันทีที่เปิดหน้า ไม่ต้องกดอะไรก่อน ปุ่มพิมพ์/ดาวน์โหลดใช้ blob ที่มีอยู่แล้วซ้ำ
 * ไม่ generate ใหม่ทุกครั้งที่กด
 */
export function DocumentPreview({
  spec, filename, title, subtitle, backFallback = "/dashboard",
}: {
  spec: FormSpec; filename: string; title: string; subtitle?: string; backFallback?: string;
}) {
  const [inkSaver, setInkSaver] = useInkSaver();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const blobRef = useRef<Blob | null>(null);
  const specRef = useRef(spec);
  specRef.current = spec;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const { generateFormPdf } = await import("@/lib/export/form-document");
        const blob = await generateFormPdf({ ...specRef.current, inkSaver });
        if (cancelled) return;
        blobRef.current = blob;
        setBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return URL.createObjectURL(blob);
        });
      } catch (e) {
        if (!cancelled) setError((e as Error).message || "สร้างเอกสารไม่สำเร็จ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [inkSaver, attempt]);

  // revoke blob URL ตัวสุดท้ายตอนออกจากหน้า กัน memory leak
  useEffect(() => {
    const url = blobUrl;
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [blobUrl]);

  async function handlePrint() {
    if (!blobRef.current) return;
    const { printPdfBlob } = await import("@/lib/export/csv");
    printPdfBlob(blobRef.current);
  }

  function handleDownload() {
    if (!blobRef.current) return;
    const url = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex h-[100dvh] flex-col bg-background">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-4 py-2.5 pl-16 md:pl-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{title}</p>
          {subtitle ? <p className="truncate text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={inkSaver}
          onClick={() => setInkSaver(!inkSaver)}
          title="โหมดสีของ PDF"
          className={cn(
            "flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors sm:h-8",
            inkSaver ? "border-primary/40 bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"
          )}
        >
          <span className={cn("relative h-4 w-7 shrink-0 rounded-full transition-colors", inkSaver ? "bg-primary" : "bg-muted-foreground/30")}>
            <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", inkSaver ? "left-[0.875rem]" : "left-0.5")} />
          </span>
          ประหยัดหมึก
        </button>

        <Button size="sm" variant="outline" onClick={handlePrint} disabled={!blobRef.current || loading}>
          <Printer className="h-4 w-4" aria-hidden /> พิมพ์
        </Button>
        <Button size="sm" onClick={handleDownload} disabled={!blobRef.current || loading}>
          <FileDown className="h-4 w-4" aria-hidden /> ดาวน์โหลด PDF
        </Button>
        <BackButton fallback={backFallback} />
      </div>

      <div className="relative flex-1 bg-muted/30">
        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden />
            <p className="text-xs">กำลังสร้างเอกสาร…</p>
          </div>
        ) : null}
        {error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertTriangle className="h-6 w-6 text-destructive" aria-hidden />
            <p className="text-sm text-foreground">สร้างเอกสารไม่สำเร็จ</p>
            <p className="max-w-sm text-xs text-muted-foreground">{error}</p>
            <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCw className="h-3.5 w-3.5" aria-hidden /> ลองใหม่
            </Button>
          </div>
        ) : null}
        {blobUrl && !error ? (
          <iframe src={blobUrl} title={title} className="h-full w-full border-0" />
        ) : null}
      </div>
    </div>
  );
}
