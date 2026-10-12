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
  const full = photos.length >= MAX_SITE_PHOTOS;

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
    <>
      {photos.length === 0 ? (
        <p className="nxdm-note">ยังไม่มีรูปสถานที่</p>
      ) : (
        <div className="nxloc-photos">
          {photos.map((p, i) => (
            <div key={p.path} className="nxloc-photo">
              {p.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- Supabase signed URL หมดอายุเร็ว ไม่คุ้มค่า optimize ผ่าน next/image
                <img src={p.url} alt={`รูปสถานที่ ${siteName} (${i + 1}/${photos.length})`} loading="lazy" />
              ) : (
                <span>โหลดรูปไม่สำเร็จ</span>
              )}
              {/* ปุ่มลบแสดงตลอด — ของเดิมโผล่เมื่อชี้เมาส์เท่านั้น จอสัมผัสจึงลบไม่ได้ */}
              <button type="button" onClick={() => handleRemove(p.path)} disabled={pending} aria-label={`ลบรูปที่ ${i + 1}`} title="ลบรูปนี้">
                {removingPath === p.path ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
              </button>
            </div>
          ))}
        </div>
      )}

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={handleUpload} />
      <div className="nxloc-acts">
        <button type="button" className="nxr-btn" onClick={() => fileRef.current?.click()} disabled={pending || full}>
          {pending && !removingPath ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ImagePlus aria-hidden="true" />}เพิ่มรูป
        </button>
        <span className="nxdm-note">{full ? `ครบ ${MAX_SITE_PHOTOS} รูปแล้ว ลบรูปเดิมก่อนเพิ่ม` : `เพิ่มได้อีก ${MAX_SITE_PHOTOS - photos.length} รูป (สูงสุด ${MAX_SITE_PHOTOS})`}</span>
      </div>
      {confirmDialog}
    </>
  );
}
