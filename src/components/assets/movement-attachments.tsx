"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Paperclip, FileText, X, Loader2 } from "lucide-react";
import { uploadMovementAttachment, removeMovementAttachment } from "@/lib/actions/media";

export type Attachment = {
  id: number;
  fileName: string | null;
  contentType: string | null;
  url: string | null; // signed URL
};

export function MovementAttachments({
  movementId,
  attachments,
}: {
  movementId: number;
  attachments: Attachment[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    startTransition(async () => {
      const res = await uploadMovementAttachment(movementId, fd);
      if (res.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(res.error ?? "แนบไฟล์ไม่สำเร็จ");
      if (inputRef.current) inputRef.current.value = "";
    });
  }

  function onRemove(id: number) {
    startTransition(async () => {
      const res = await removeMovementAttachment(id);
      if (res.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); }
      else toast.error(res.error ?? "ลบไม่สำเร็จ");
    });
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {attachments.map((a) => {
        const isPdf = a.contentType === "application/pdf";
        return (
          <div key={a.id} className="group relative">
            <ImagePopupLink href={a.url} images={viewerImages(attachments)}
              className="block h-14 w-14 overflow-hidden rounded-lg border border-border bg-muted">
              {isPdf || !a.url ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  <span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />
              )}
            </ImagePopupLink>
            <button
              onClick={() => onRemove(a.id)}
              disabled={pending}
              className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
              title="ลบไฟล์"
              aria-label="ลบไฟล์"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={pending}
        className="flex h-14 w-14 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
        title="แนบไฟล์/ใบเสร็จ"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        <span className="text-2xs">แนบไฟล์</span>
      </button>
    </div>
  );
}
