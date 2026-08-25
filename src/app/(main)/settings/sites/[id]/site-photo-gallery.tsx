"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { uploadSitePhoto, removeSitePhoto } from "@/lib/actions/sites";
import { useConfirm } from "@/components/ui/use-confirm";

const MAX_SITE_PHOTOS = 12;

export function SitePhotoGallery({ siteId, siteName, photos }: { siteId: number; siteName: string; photos: { path: string; url: string | null }[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [removingPath, setRemovingPath] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // เลือกไฟล์เดิมซ้ำได้ทันที
    if (!file) return;
    start(async () => {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadSitePhoto(siteId, fd);
      if (!r.success) { toast.error(r.error ?? "อัปโหลดไม่สำเร็จ"); return; }
      toast.success("เพิ่มรูปแล้ว");
      router.refresh();
    });
  }

  async function handleRemove(path: string) {
    const ok = await confirm({ title: "ลบรูปนี้?", description: "ลบแล้วกู้คืนไม่ได้", tone: "destructive" });
    if (!ok) return;
    setRemovingPath(path);
    start(async () => {
      const r = await removeSitePhoto(siteId, path);
      setRemovingPath(null);
      if (!r.success) { toast.error(r.error ?? "ลบไม่สำเร็จ"); return; }
      toast.success("ลบรูปแล้ว");
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">ยังไม่มีรูปสถานที่</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {photos.map((p, i) => (
            <div key={p.path} className="group relative aspect-square overflow-hidden rounded-xl border border-border bg-muted/30">
              {p.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- Supabase signed URL หมดอายุเร็ว ไม่คุ้มค่า optimize ผ่าน next/image
                <img src={p.url} alt={`รูปสถานที่ ${siteName} (${i + 1}/${photos.length})`} loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-2xs text-muted-foreground">โหลดรูปไม่สำเร็จ</div>
              )}
              <button
                type="button"
                onClick={() => handleRemove(p.path)}
                disabled={pending}
                aria-label="ลบรูปนี้"
                className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-black/60 text-white opacity-0 transition-opacity hover:bg-destructive focus-visible:opacity-100 group-hover:opacity-100"
              >
                {removingPath === p.path ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          ))}
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={handleUpload} />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={pending || photos.length >= MAX_SITE_PHOTOS}
        className="flex items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        {pending && !removingPath ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
        {photos.length >= MAX_SITE_PHOTOS ? `เพิ่มได้สูงสุด ${MAX_SITE_PHOTOS} รูป` : "เพิ่มรูป"}
      </button>
      {confirmDialog}
    </div>
  );
}
