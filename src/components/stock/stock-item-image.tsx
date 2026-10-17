"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { uploadStockItemImage, removeStockItemImage } from "@/lib/actions/stock";
import { NX_DLG } from "@/styles/nx-fonts";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

/** รูปอุปกรณ์บน hero ของหน้ารายละเอียด — ลากวาง / วางจากคลิปบอร์ด / คลิกเลือก
 *  (แพตเทิร์นเดียวกับกล่องโลโก้ใน software-form-dialog แต่รูปอัปโหลดทันทีเพราะรายการมีอยู่แล้วเสมอ) */
export function StockItemImage({ id, name, imageUrl }: { id: number; name: string; imageUrl: string | null }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pending, start] = useTransition();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  function upload(file: File) {
    if (!IMAGE_TYPES.includes(file.type)) { setUploadError("รองรับเฉพาะรูปภาพ (PNG/JPG/WebP/SVG)"); return; }
    setUploadError(null);
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const res = await uploadStockItemImage(id, fd);
      if (res.ok) { toast.success("อัปโหลดรูปแล้ว"); router.refresh(); }
      else toast.error(res.error ?? "อัปโหลดไม่สำเร็จ");
    });
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files?.[0]; if (f) upload(f); }}
      onPaste={(e) => { const f = e.clipboardData.files?.[0]; if (f) upload(f); }}
      tabIndex={0}
      role="group"
      aria-label={`รูปอุปกรณ์ ${name} — ลากรูปมาวาง วางจากคลิปบอร์ด หรือคลิกเลือกไฟล์`}
      className={cn(
        "group relative flex h-40 w-40 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-48 sm:w-48",
        dragOver ? "border-primary/70 bg-primary/[0.08]" : "border-border bg-muted/30 hover:border-primary/35"
      )}
    >
      <input ref={inputRef} type="file" accept={IMAGE_TYPES.join(",")} className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />

      {imageUrl ? (
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="h-full w-full cursor-zoom-in"
          aria-label={`ดูรูป ${name} ขนาดใหญ่`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt={`รูป ${name}`} className="h-full w-full object-contain p-2" />
        </button>
      ) : (
        <button type="button" onClick={() => inputRef.current?.click()}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-muted-foreground">
          {pending ? <Loader2 className="h-6 w-6 animate-spin" /> : <ImagePlus className="h-6 w-6" />}
          {uploadError ? (
            <span className="px-2 text-center text-2xs leading-tight text-destructive">{uploadError}</span>
          ) : (
            <span className="px-2 text-center text-2xs leading-tight">ลากรูปอุปกรณ์มาวาง<br />หรือคลิกเลือก</span>
          )}
        </button>
      )}

      {imageUrl && (
        <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 bg-background/85 p-1 opacity-0 backdrop-blur transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <Button variant="ghost" size="icon" title="เปลี่ยนรูป" aria-label="เปลี่ยนรูปอุปกรณ์"
            disabled={pending} onClick={() => inputRef.current?.click()}>
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          </Button>
          <Button variant="ghost" size="icon" className="text-destructive" title="ลบรูป" aria-label="ลบรูปอุปกรณ์"
            disabled={pending}
            onClick={() => start(async () => {
              const res = await removeStockItemImage(id);
              if (res.ok) { toast.success("ลบรูปแล้ว"); router.refresh(); }
              else toast.error(res.error ?? "ลบไม่สำเร็จ");
            })}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {imageUrl && (
        <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
          <DialogContent className={`${NX_DLG} flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl items-center justify-center p-4`}>
            <DialogTitle className="sr-only">รูป {name}</DialogTitle>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt={`รูป ${name}`} className="max-h-[80dvh] w-full object-contain" />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
