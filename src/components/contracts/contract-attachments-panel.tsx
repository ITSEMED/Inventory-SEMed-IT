"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FileText, Paperclip, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/ui/section-card";
import { EmptyState } from "@/components/ui/empty-state";
import { uploadContractAttachment, removeContractAttachment } from "@/lib/actions/media";

export type ContractAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

/** มิเรอร์ RegisterAttachmentsPanel (software/register) — ไฟล์สัญญา PDF/รูปสแกนที่ตอนนี้อ่านได้ในหน้า
 *  เต็มแล้ว (เดิมมีแค่ปุ่มแนบใน ContractDialog ไม่มีที่ไหนแสดงให้ดูโดยไม่ต้องเปิดโหมดแก้ไข) */
export function ContractAttachmentsPanel({ contractId, attachments }: { contractId: number; attachments: ContractAttachmentItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadContractAttachment(contractId, fd);
      if (r.ok) { toast.success("แนบไฟล์เรียบร้อย"); router.refresh(); }
      else toast.error(r.error ?? "ผิดพลาด");
      if (inputRef.current) inputRef.current.value = "";
    });
  }
  function onRemove(id: number) {
    start(async () => {
      const r = await removeContractAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <SectionCard
      title={`เอกสารสัญญา (${attachments.length})`}
      icon={<Paperclip className="h-4 w-4 text-muted-foreground" />}
      actions={
        <>
          <input ref={inputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPick} />
          <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => inputRef.current?.click()}>
            {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />} แนบไฟล์
          </Button>
        </>
      }
    >
      {attachments.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-8 w-8" />}
          title="ยังไม่มีไฟล์สัญญา"
          description="แนบสำเนาสัญญา/ใบเสนอราคา (PDF หรือรูปสแกน) — ใช้เป็นหลักฐานตอนตรวจ ISO"
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          {attachments.map((a) => {
            const isPdf = a.contentType === "application/pdf";
            return (
              <div key={a.id} className="group relative w-24">
                <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-24 w-24 overflow-hidden rounded-xl border border-border bg-muted">
                  {isPdf || !a.url
                    ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-6 w-6" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-contain" />}
                </a>
                <p className="mt-1 truncate text-xs text-muted-foreground" title={a.fileName ?? undefined}>{a.fileName ?? "ไฟล์แนบ"}</p>
                <button onClick={() => onRemove(a.id)} disabled={pending} aria-label={`ลบไฟล์แนบ ${a.fileName ?? "นี้"}`}
                  className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}
