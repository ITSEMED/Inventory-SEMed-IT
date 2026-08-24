"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadRepairAttachment, removeRepairAttachment } from "@/lib/actions/media";

export type RepairAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

export function RepairAttachmentsPanel({ ticketId, attachments }: { ticketId: number; attachments: RepairAttachmentItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadRepairAttachment(ticketId, fd, "receipt");
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  function onRemove(id: number) {
    start(async () => {
      const r = await removeRepairAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-foreground">ไฟล์แนบ (ใบเสร็จ/รูปซ่อม) — {attachments.length}</p>
        <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
        <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
          {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} แนบไฟล์
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
        {attachments.map((a) => {
          const isPdf = a.contentType === "application/pdf";
          return (
            <div key={a.id} className="group relative">
              <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-20 w-20 overflow-hidden rounded-lg border border-border bg-muted">
                {isPdf || !a.url
                  ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-5 w-5" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
              </a>
              <button onClick={() => onRemove(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
