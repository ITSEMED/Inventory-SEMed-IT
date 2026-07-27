"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, Paperclip, FileText, X, Loader2, Eye, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { createKbArticle, updateKbArticle, deleteKbArticle } from "@/lib/actions/kb";
import { uploadKbAttachment, removeKbAttachment } from "@/lib/actions/media";
import { MarkdownView } from "./markdown-view";
import { QrButton } from "./qr-button";

export type KbAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };

export type KbArticleDetail = {
  id: number;
  publicToken: string;
  title: string;
  summary: string | null;
  contentMd: string;
  published: boolean;
  attachments: KbAttachmentItem[];
};

const PLACEHOLDER = `# ปัญหาที่เจอบ่อย

## อาการ
อธิบายอาการที่พบ...

## วิธีแก้
1. ขั้นตอนที่ 1
2. ขั้นตอนที่ 2
`;

export function KbEditorDialog({
  article, publicBaseUrl, triggerLabel, triggerVariant = "primary",
}: {
  article?: KbArticleDetail;
  publicBaseUrl: string;
  triggerLabel?: string; triggerVariant?: "primary" | "outline";
}) {
  const router = useRouter();
  const isEdit = !!article;
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(article?.title ?? "");
  const [summary, setSummary] = useState(article?.summary ?? "");
  const [contentMd, setContentMd] = useState(article?.contentMd ?? PLACEHOLDER);
  const [published, setPublished] = useState(article?.published ?? true);

  // ยกเลิก/ปิดไดอะล็อกต้องคืนค่ากลับของเดิมเสมอ ไม่ว่าจะโหมดแก้ไขหรือสร้างใหม่ — ก่อนหน้านี้โหมดแก้ไข reset()
  // เป็น no-op ทำให้แก้ไขแล้วกด "ยกเลิก" ข้อความที่พิมพ์ค้างอยู่ เปิดใบเดิมอีกครั้งเห็นของที่ยังไม่ได้บันทึกอยู่ดี
  function reset() {
    if (isEdit && article) {
      setTitle(article.title); setSummary(article.summary ?? ""); setContentMd(article.contentMd); setPublished(article.published);
      return;
    }
    setTitle(""); setSummary(""); setContentMd(PLACEHOLDER); setPublished(true);
  }

  function submit() {
    if (!title.trim()) { toast.error("กรุณากรอกชื่อเรื่อง"); return; }
    if (!contentMd.trim()) { toast.error("กรุณากรอกเนื้อหา"); return; }
    start(async () => {
      const r = isEdit
        ? await updateKbArticle(article!.id, { title, summary: summary || null, contentMd, published })
        : await createKbArticle({ title, summary: summary || null, contentMd, published });
      if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      toast.success(isEdit ? "แก้ไขเอกสารแล้ว" : "สร้างเอกสารแล้ว");
      setOpen(false); reset(); router.refresh();
    });
  }

  function onDelete() {
    if (!article) return;
    if (!confirm(`ลบเอกสาร "${article.title}"?`)) return;
    start(async () => {
      const r = await deleteKbArticle(article.id);
      if (r.success) { toast.success("ลบเอกสารแล้ว"); setOpen(false); router.refresh(); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  function onPickAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !article) return;
    const fd = new FormData();
    fd.append("file", file);
    start(async () => {
      const r = await uploadKbAttachment(article.id, fd, file.type === "application/pdf" ? "manual" : "image");
      if (r.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
      if (attachInputRef.current) attachInputRef.current.value = "";
    });
  }
  function removeAttachment(id: number) {
    start(async () => {
      const r = await removeKbAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // publicBaseUrl มาจาก NEXT_PUBLIC_SITE_URL — ถ้ายังไม่ได้ตั้งค่า (เป็นค่าว่าง) QR จะเข้ารหัสแค่ path เปล่าๆ
  // สแกนไม่ได้เพราะไม่มี scheme/host เลย → fallback ไปใช้ origin ของเบราว์เซอร์ปัจจุบันแทน (ฝั่ง client เท่านั้น)
  const base = publicBaseUrl || (typeof window !== "undefined" ? window.location.origin : "");
  const publicUrl = article && base ? `${base}/kb/${article.publicToken}` : "";

  return (
    <>
      <Button variant={triggerVariant} size="sm" className="gap-1.5 text-xs" onClick={() => setOpen(true)}>
        {isEdit ? triggerLabel ?? "แก้ไข" : <><Plus className="h-3.5 w-3.5" /> {triggerLabel ?? "เพิ่มเอกสาร"}</>}
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
        <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{isEdit ? `แก้ไขเอกสาร` : "เพิ่มเอกสารความรู้ใหม่"}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Field label="ชื่อเรื่อง" hint="ตั้งเป็นชื่อรุ่นเครื่อง เช่น Kyocera 5054ci">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น Kyocera TASKalfa 5054ci" />
            </Field>
            <Field label="สรุปย่อ" hint="ไม่บังคับ — แสดงใต้ชื่อเรื่อง">
              <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="เช่น เครื่องถ่ายเอกสารส่วนกลาง อาคาร 111" />
            </Field>

            {isEdit && publicUrl && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-foreground/[0.02] p-3">
                <span className="text-xs text-muted-foreground">ลิงก์สาธารณะ (ไม่ต้องล็อกอิน):</span>
                <a href={publicUrl} target="_blank" rel="noopener noreferrer" className="break-all font-mono text-2xs text-primary hover:underline">{publicUrl}</a>
                <div className="ml-auto"><QrButton url={publicUrl} title={title} /></div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">เนื้อหา (Markdown)</p>
              <button type="button" onClick={() => setPreview((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground">
                {preview ? <><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไข</> : <><Eye className="h-3.5 w-3.5" aria-hidden="true" /> ดูตัวอย่าง</>}
              </button>
            </div>
            {preview ? (
              <div className="rounded-xl border border-border p-4"><MarkdownView content={contentMd} /></div>
            ) : (
              <Textarea value={contentMd} onChange={(e) => setContentMd(e.target.value)} rows={14} className="font-mono text-xs" />
            )}

            <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-foreground">
              <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              เผยแพร่ (ถ้าปิดไว้ สแกน QR จะขึ้น &ldquo;ไม่พบเอกสาร&rdquo;)
            </label>

            {isEdit && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-foreground">ไฟล์แนบ (รูปประกอบ/คู่มือ PDF) — {article!.attachments.length}</p>
                  <input ref={attachInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={onPickAttachment} />
                  <Button variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => attachInputRef.current?.click()}>
                    {pending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Paperclip className="h-3 w-3" aria-hidden="true" />} แนบไฟล์
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {article!.attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
                  {article!.attachments.map((a) => {
                    const isPdf = a.contentType === "application/pdf";
                    return (
                      <div key={a.id} className="group relative">
                        <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                          {isPdf || !a.url
                            ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                            // eslint-disable-next-line @next/next/no-img-element
                            : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
                        </a>
                        <button onClick={() => removeAttachment(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100">
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="items-center sm:justify-between">
            {isEdit ? (
              <button onClick={onDelete} disabled={pending}
                className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" /> ลบเอกสาร
              </button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => { setOpen(false); reset(); }} disabled={pending}>ยกเลิก</Button>
              <Button variant="primary" onClick={submit} loading={pending}>บันทึก</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
