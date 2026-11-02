"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, Loader2 } from "lucide-react";
import { uploadBudgetProjectAttachment, removeBudgetProjectAttachment } from "@/lib/actions/media";

export type ProjectAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

/** ไฟล์แนบโครงการ — ตรรกะ mirror RegisterAttachmentsPanel (software/register) ต่างแค่ action ที่เรียก
    หน้าตาเป็นธีม nx (.nxpj-files/.nxpj-file) ต้องอยู่ใต้ .nasx > .nxbg ของหน้าโครงการ */
export function ProjectAttachmentsPanel({ projectId, attachments, canWrite }: { projectId: number; attachments: ProjectAttachmentItem[]; canWrite: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadBudgetProjectAttachment(projectId, fd);
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  function onRemove(id: number) {
    start(async () => {
      const r = await removeBudgetProjectAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <section className="nx-card">
      <div className="nxbg-head">
        <h2>ไฟล์แนบโครงการ <small>{attachments.length} ไฟล์</small></h2>
        {canWrite && (
          <>
            <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
            <button type="button" className="nxbg-btn" disabled={pending} onClick={() => inputRef.current?.click()}>
              {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Paperclip aria-hidden />} แนบไฟล์
            </button>
          </>
        )}
      </div>
      {attachments.length === 0 ? (
        <p className="nxbg-empty">ยังไม่มีไฟล์แนบ — แนบใบเสนอราคา เอกสารประกอบ หรือภาพหน้างานได้ที่นี่</p>
      ) : (
        <div className="nxpj-files">
          {attachments.map((a) => {
            const isPdf = a.contentType === "application/pdf";
            const label = a.fileName ?? (isPdf ? "PDF" : "ไฟล์");
            return (
              // ปุ่มลบเป็นพี่น้องของลิงก์ ไม่ซ้อนในลิงก์ (ปุ่มใน <a> ผิดสเปก HTML และกดลบแล้วจะเปิดไฟล์ไปด้วย)
              <div key={a.id} className="nxpj-file">
                <ImagePopupLink href={a.url} images={viewerImages(attachments)} title={label}
                  className="grid h-full w-full place-items-center content-center gap-1 overflow-hidden rounded-lg">
                  {isPdf || !a.url
                    ? <><FileText aria-hidden /><span className="line-clamp-2">{label}</span></>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-contain" />}
                </ImagePopupLink>
                {canWrite && (
                  <button type="button" onClick={() => onRemove(a.id)} disabled={pending} aria-label={`ลบไฟล์แนบ ${a.fileName ?? a.id}`}>
                    <i aria-hidden>✕</i>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="nx-note">รองรับรูปภาพและ PDF ไม่เกิน 10MB ต่อไฟล์</p>
    </section>
  );
}
