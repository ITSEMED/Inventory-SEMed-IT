import { FileText } from "lucide-react";

export type KbAttachmentView = { id: number; fileName: string | null; contentType: string | null; url: string | null };

/** กริดไฟล์แนบ (รูป/PDF) — ใช้ร่วมกันทั้งหน้าสาธารณะและหน้ารายละเอียดฝั่งเจ้าหน้าที่ */
export function KbAttachmentGrid({ attachments }: { attachments: KbAttachmentView[] }) {
  if (attachments.length === 0) return null;
  return (
    <div className="border-t border-border pt-4">
      <p className="mb-2 text-xs font-semibold text-foreground">ไฟล์แนบ</p>
      <div className="flex flex-wrap gap-2">
        {attachments.map((a) => {
          if (!a.url) return null;
          const isPdf = a.contentType === "application/pdf";
          return (
            <a key={a.id} href={a.url} target="_blank" rel="noopener noreferrer"
              className="flex h-20 w-20 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg border border-border bg-muted text-muted-foreground transition-colors hover:border-primary/40">
              {isPdf ? (
                <><FileText className="h-5 w-5" aria-hidden="true" /><span className="text-2xs">คู่มือ PDF</span></>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.url} alt={a.fileName ?? "รูปประกอบ"} className="h-full w-full object-cover" />
              )}
            </a>
          );
        })}
      </div>
    </div>
  );
}
