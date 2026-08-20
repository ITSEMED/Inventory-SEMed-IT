"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Trash2, Loader2, Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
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

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="รูปอุปกรณ์" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
            <Camera className="h-8 w-8" />
            <span className="text-xs">ยังไม่มีรูป</span>
          </div>
        )}
        {pending && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-sm">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
        <Button variant="outline" size="sm" className="flex-1 gap-1.5 text-xs" disabled={pending}
          onClick={() => inputRef.current?.click()}>
          <ImagePlus className="h-3.5 w-3.5" /> {preview ? "เปลี่ยนรูป" : "อัปโหลดรูป"}
        </Button>
        {/* ไม่ใส่ h-8 w-8 เอง — size="icon" ของ Button จัดการเป้ากด 44px/มือถือ ให้แล้ว (ดู button.tsx บรรทัด 25:
            ที่ไหนส่ง className ความสูงมาเองจะทับ twMerge เป้ากดจะหดกลับไป 32px ต่ำกว่าเกณฑ์) */}
        {preview && (
          <Button variant="ghost" size="icon" className="text-muted-foreground hover:text-destructive" disabled={pending} onClick={onRemove}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
      {cropFile && <CropDialog file={cropFile} aspect={4 / 3} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); doUpload(f); }} />}
    </div>
  );
}
