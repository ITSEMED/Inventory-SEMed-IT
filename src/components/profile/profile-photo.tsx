"use client";

import { useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/use-confirm";
import { removeMyPhoto, uploadMyPhoto } from "@/lib/actions/media";

const CropDialog = dynamic(() => import("@/components/ui/crop-dialog").then((m) => m.CropDialog), { ssr: false });

/** รูปในบัตรประจำตัว — เจ้าของบัญชีเปลี่ยน/ลบเองได้ ใช้รูปเดียวกับหน้าตั้งค่า */
export function ProfilePhoto({ photoUrl, display, ini }: { photoUrl: string | null; display: string; ini: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTx] = useTransition();
  const { confirm, dialog: confirmDialog } = useConfirm();

  const upload = (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    setError(null);
    startTx(async () => {
      const r = await uploadMyPhoto(fd);
      if (r.ok) { toast.success("เปลี่ยนรูปแล้ว"); router.refresh(); } else setError(r.error ?? "อัปโหลดไม่สำเร็จ");
    });
  };

  const remove = async () => {
    // confirm() ต้องอยู่นอก startTransition — ซ้อนกันแล้วหน้าต่างยืนยันไม่ขึ้น
    const ok = await confirm({
      title: "ลบรูปโปรไฟล์?",
      description: "รูปจะถูกลบออกจากระบบถาวร รวมถึงทุกหน้าที่แสดงรูปของคุณ",
      confirmLabel: "ลบรูป",
      tone: "destructive",
    });
    if (!ok) return;
    setError(null);
    startTx(async () => {
      const r = await removeMyPhoto();
      if (r.ok) { toast.success("ลบรูปแล้ว"); router.refresh(); } else setError(r.error ?? "ลบรูปไม่สำเร็จ");
    });
  };

  return (
    <>
      {confirmDialog}
      <div className="nxme-ph">
        {photoUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt="" aria-hidden="true" className="bg" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl} alt={display} />
          </>
        ) : (
          <span aria-hidden="true">{ini}</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="เลือกรูปโปรไฟล์"
          onChange={(e) => { const file = e.target.files?.[0]; if (file) setCropFile(file); e.target.value = ""; }}
        />
        <div className="nxme-pha">
          <button type="button" className="nxr-btn" onClick={() => inputRef.current?.click()} disabled={pending}>
            <Camera aria-hidden="true" />{pending ? "กำลังบันทึก..." : photoUrl ? "เปลี่ยนรูป" : "เพิ่มรูป"}
          </button>
          {photoUrl && (
            <button type="button" className="nxr-btn" onClick={remove} disabled={pending}>
              <Trash2 aria-hidden="true" />ลบรูป
            </button>
          )}
        </div>
      </div>
      {error && <p className="nxme-pherr" role="alert">{error}</p>}
      {cropFile && (
        <CropDialog file={cropFile} aspect={9 / 16} onCancel={() => setCropFile(null)} onDone={(f) => { setCropFile(null); upload(f); }} />
      )}
    </>
  );
}
