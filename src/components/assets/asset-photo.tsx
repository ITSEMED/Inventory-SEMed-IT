"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Trash2, Loader2 } from "lucide-react";
import { uploadAssetPhoto, removeAssetPhoto } from "@/lib/actions/media";
import dynamic from "next/dynamic";
// react-easy-crop หนักและใช้เฉพาะตอนผู้ใช้เลือกรูปจริง — โหลดตอนเปิดกล่องครอปเท่านั้น
const CropDialog = dynamic(() => import("@/components/ui/crop-dialog").then((m) => m.CropDialog), { ssr: false });

export function AssetPhoto({
  assetId,
  imageUrl,
}: {
  assetId: number;
  imageUrl: string | null; // signed URL for display
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState<string | null>(imageUrl);
  const [cropFile, setCropFile] = useState<File | null>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) setCropFile(file);
    if (inputRef.current) inputRef.current.value = "";
  }

  function doUpload(file: File) {
    setPreview(URL.createObjectURL(file));
    const fd = new FormData();
    fd.append("file", file);
    startTransition(async () => {
      const res = await uploadAssetPhoto(assetId, fd);
      if (res.ok) { toast.success("อัปโหลดรูปเรียบร้อย"); router.refresh(); }
      else { toast.error(res.error ?? "อัปโหลดไม่สำเร็จ"); setPreview(imageUrl); }
    });
  }

  function onRemove() {
    startTransition(async () => {
      const res = await removeAssetPhoto(assetId);
      if (res.ok) { toast.success("ลบรูปแล้ว"); setPreview(null); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  // ธีม nx (หน้ารายละเอียดอุปกรณ์เป็นที่เดียวที่ใช้)
  return (
    <>
      {preview ? (
        <div className="nxai-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="รูปอุปกรณ์" />
          {pending && <span className="nxai-photo-wait"><Loader2 className="animate-spin" aria-hidden="true" /></span>}
        </div>
      ) : (
        <p className="nxai-empty">ยังไม่มีรูป</p>
      )}
      <div className="nxai-row">
        <input ref={inputRef} type="file" accept="image/*" hidden onChange={onPick} />
        <button type="button" className="nxai-btn sm" disabled={pending} onClick={() => inputRef.current?.click()}>
          <ImagePlus aria-hidden="true" />{preview ? "เปลี่ยนรูป" : "เพิ่มรูป"}
        </button>
        {preview && (
          <button type="button" className="nxai-btn sm" disabled={pending} onClick={onRemove}>
            <Trash2 aria-hidden="true" />ลบรูป
          </button>
        )}
      </div>
      {cropFile && <CropDialog file={cropFile} aspect={4 / 3} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); doUpload(f); }} />}
    </>
  );
}
