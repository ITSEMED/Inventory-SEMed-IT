"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Trash2, Paperclip, FileText, X, Loader2, Eye, Pencil, Tag as TagIcon, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/ui/field";
import { Combobox } from "@/components/ui/combobox";
import dynamic from "next/dynamic";
// react-easy-crop หนักและใช้เฉพาะตอนผู้ใช้เลือกรูปจริง — โหลดตอนเปิดกล่องครอปเท่านั้น
const CropDialog = dynamic(() => import("@/components/ui/crop-dialog").then((m) => m.CropDialog), { ssr: false });
import { createKbArticle, updateKbArticle, deleteKbArticle } from "@/lib/actions/kb";
import { createKbCategory } from "@/lib/actions/kb-category";
import { uploadKbAttachment, removeKbAttachment } from "@/lib/actions/media";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useConfirm } from "@/components/ui/use-confirm";
import { useFormDraft } from "@/lib/use-form-draft";
import { cn } from "@/lib/utils";
import { MarkdownView } from "./markdown-view";
import { QrButton } from "./qr-button";

export type KbAttachmentItem = { id: number; fileName: string | null; contentType: string | null; url: string | null };
export type KbCategoryOption = { id: number; nameTh: string };

export type KbArticleDetail = {
  id: number;
  publicToken: string;
  title: string;
  summary: string | null;
  contentMd: string;
  published: boolean;
  kbCategoryId: number | null;
  attachments: KbAttachmentItem[];
  tags: string[];
};

const PLACEHOLDER = `# ปัญหาที่เจอบ่อย

## อาการ
อธิบายอาการที่พบ…

## วิธีแก้
1. ขั้นตอนที่ 1
2. ขั้นตอนที่ 2
`;

type DraftShape = {
  title: string; summary: string; contentMd: string; published: boolean; categoryName: string; tags: string[];
};

export function KbArticleForm({
  article, publicBaseUrl, categories, allTags = [],
}: {
  article?: KbArticleDetail;
  publicBaseUrl: string;
  categories: KbCategoryOption[];
  /** แท็กที่มีอยู่แล้วทั้งระบบ — ให้ Combobox แนะนำแทนต้องพิมพ์เดาเอง */
  allTags?: string[];
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const isEdit = !!article;
  const [pending, start] = useTransition();
  const [preview, setPreview] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  // หมวด — ผู้ใช้พิมพ์/เลือก "ชื่อ" ผ่าน Combobox ไม่ใช่ id โดยตรง แปลงกลับเป็น id ตอน submit
  const catNameById = useMemo(() => new Map(categories.map((c) => [c.id, c.nameTh])), [categories]);
  const catIdByName = useMemo(() => new Map(categories.map((c) => [c.nameTh, c.id])), [categories]);
  const categoryOptions = useMemo(() => categories.map((c) => c.nameTh), [categories]);

  const [title, setTitle] = useState(article?.title ?? "");
  const [summary, setSummary] = useState(article?.summary ?? "");
  const [contentMd, setContentMd] = useState(article?.contentMd ?? PLACEHOLDER);
  const [published, setPublished] = useState(article?.published ?? true);
  const [categoryName, setCategoryName] = useState(
    article?.kbCategoryId != null ? (catNameById.get(article.kbCategoryId) ?? "") : ""
  );
  const [tags, setTags] = useState<string[]>(article?.tags ?? []);
  // ไฟล์ที่เลือกไว้ตอนสร้างเอกสารใหม่ — ยังไม่มี article.id ให้อัปโหลด รอจนกด "บันทึก" แล้วค่อยทยอยอัปโหลดต่อ
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [attachments, setAttachments] = useState(article?.attachments ?? []);
  // รูปที่รอครอปก่อนอัปโหลด/เก็บเข้าคิว — ทำทีละไฟล์ (คิวว่างเมื่อ [0] undefined)
  const [cropQueue, setCropQueue] = useState<File[]>([]);
  const cropFile = cropQueue[0] ?? null;

  const initial = useMemo(() => ({
    title: article?.title ?? "", summary: article?.summary ?? "", contentMd: article?.contentMd ?? PLACEHOLDER,
    published: article?.published ?? true,
    categoryName: article?.kbCategoryId != null ? (catNameById.get(article.kbCategoryId) ?? "") : "",
    tags: article?.tags ?? [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [article]);
  const dirty = title !== initial.title || summary !== initial.summary || contentMd !== initial.contentMd
    || published !== initial.published || categoryName !== initial.categoryName
    || tags.length !== initial.tags.length || tags.some((t, i) => t !== initial.tags[i])
    || pendingFiles.length > 0;

  const guardDialog = useUnsavedChangesGuard(dirty);

  // ร่างกันหาย — เนื้อหา markdown มักยาว รีเฟรชพลาด/idle-logout หลุดแล้วพิมพ์ใหม่ทั้งใบไม่คุ้ม
  const draftKey = isEdit ? `kb-draft:${article!.id}` : "kb-draft:new";
  const { draft, applyDraft, clearDraft } = useFormDraft<DraftShape>(
    draftKey,
    { title, summary, contentMd, published, categoryName, tags },
    (v) => { setTitle(v.title); setSummary(v.summary); setContentMd(v.contentMd); setPublished(v.published); setCategoryName(v.categoryName); setTags(v.tags); }
  );

  function addTag(raw: string) {
    const t = raw.trim();
    if (!t || tags.includes(t)) return;
    setTags((prev) => [...prev, t]);
  }
  function removeTag(t: string) {
    setTags((prev) => prev.filter((x) => x !== t));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { toast.error("กรุณากรอกชื่อเรื่อง"); return; }
    if (!contentMd.trim()) { toast.error("กรุณากรอกเนื้อหา"); return; }
    start(async () => {
      // หมวด: ชื่อที่พิมพ์/เลือกมาอาจเป็นหมวดใหม่ที่ยังไม่มีในระบบ — สร้างให้ก่อนถ้าจำเป็น
      // หมวดเป็นฟิลด์ไม่บังคับ — ถ้าสร้างหมวดใหม่ไม่สำเร็จ (เช่น สิทธิ์ไม่พอ) ให้เตือนแล้วบันทึกต่อ
      // แบบไม่ระบุหมวดแทนที่จะบล็อกทั้งบทความไว้เฉย ๆ
      let kbCategoryIdValue: number | null = null;
      const trimmedCat = categoryName.trim();
      if (trimmedCat) {
        const existingId = catIdByName.get(trimmedCat);
        if (existingId != null) {
          kbCategoryIdValue = existingId;
        } else {
          const created = await createKbCategory({ name: trimmedCat });
          if (!created.ok || created.id == null) toast.warning(`สร้างหมวด "${trimmedCat}" ไม่สำเร็จ (${created.error ?? "ผิดพลาด"}) — บันทึกบทความแบบไม่ระบุหมวดแทน`);
          else kbCategoryIdValue = created.id;
        }
      }

      if (isEdit) {
        const r = await updateKbArticle(article!.id, { title, summary: summary || null, contentMd, published, kbCategoryId: kbCategoryIdValue, tags });
        if (!r.success) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
        clearDraft();
        toast.success("แก้ไขเอกสารแล้ว");
        router.push(`/kb/article/${article!.id}`);
        return;
      }
      const r = await createKbArticle({ title, summary: summary || null, contentMd, published, kbCategoryId: kbCategoryIdValue, tags });
      if (!r.success || !r.id) { toast.error(r.error ?? "บันทึกไม่สำเร็จ"); return; }
      // ทยอยอัปโหลดไฟล์ที่เลือกไว้ก่อนบันทึก — เอกสารสร้างสำเร็จแล้ว ต่อให้บางไฟล์หลุดก็เปิดแก้ไขมาแนบใหม่ได้
      let failed = 0;
      for (const file of pendingFiles) {
        const fd = new FormData();
        fd.append("file", file);
        const up = await uploadKbAttachment(r.id!, fd, file.type === "application/pdf" ? "manual" : "image");
        if (!up.ok) failed++;
      }
      clearDraft();
      if (failed > 0) toast.warning(`สร้างเอกสารแล้ว แต่แนบไฟล์ไม่สำเร็จ ${failed} ไฟล์ — เปิดแก้ไขเพื่อแนบใหม่ได้`);
      else toast.success("สร้างเอกสารแล้ว");
      router.push(`/kb/article/${r.id}`);
    });
  }

  async function onDelete() {
    if (!article) return;
    const ok = await confirm({
      title: `ลบเอกสาร "${article.title}"?`,
      description: "เอกสารจะถูกลบออกจากคลังความรู้ และลิงก์/QR ที่แจกไปแล้วจะเปิดไม่ได้อีก",
      confirmLabel: "ลบเอกสาร",
      tone: "destructive",
    });
    if (!ok) return;
    start(async () => {
      const r = await deleteKbArticle(article.id);
      if (r.success) { toast.success("ลบเอกสารแล้ว"); router.push("/kb"); } else toast.error(r.error ?? "ลบไม่สำเร็จ");
    });
  }

  // ไฟล์พร้อมใช้แล้ว (ไม่ใช่รูปที่ยังรอครอป) — PDF มาตรงนี้เลย, รูปมาถึงนี่หลังครอปเสร็จ
  function handleFileReady(file: File) {
    if (isEdit && article) {
      const fd = new FormData();
      fd.append("file", file);
      start(async () => {
        const up = await uploadKbAttachment(article.id, fd, file.type === "application/pdf" ? "manual" : "image");
        if (up.ok) { toast.success("แนบไฟล์แล้ว"); router.refresh(); } else toast.error(up.error ?? "ผิดพลาด");
      });
      return;
    }
    // โหมดสร้างใหม่ — ยังไม่มี article.id ให้อัปโหลด เก็บไว้ก่อน จะทยอยอัปโหลดตอนกด "บันทึก"
    setPendingFiles((prev) => [...prev, file]);
  }

  // รับไฟล์จากทั้ง <input multiple> และลากวาง — แยกรูปไปเข้าคิวครอปทีละไฟล์, ที่เหลือ (PDF) ผ่านตรง
  function enqueueFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    const others = files.filter((f) => !f.type.startsWith("image/"));
    if (images.length) setCropQueue((q) => [...q, ...images]);
    others.forEach(handleFileReady);
  }

  function onPickAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) enqueueFiles(e.target.files);
    if (attachInputRef.current) attachInputRef.current.value = "";
  }
  function onCropDone(f: File) {
    setCropQueue((q) => q.slice(1));
    handleFileReady(f);
  }
  function onCropCancel() {
    // ข้ามไฟล์นี้ไปไฟล์ถัดไปในคิว ไม่ใช่เลิกทั้งคิว — ผู้ใช้อาจแค่ไม่อยากได้รูปนี้รูปเดียว
    setCropQueue((q) => q.slice(1));
  }
  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files) enqueueFiles(e.dataTransfer.files);
  }

  function removePendingFile(index: number) {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  }
  function removeAttachment(id: number) {
    start(async () => {
      const r = await removeKbAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); setAttachments((prev) => prev.filter((a) => a.id !== id)); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // publicBaseUrl มาจาก NEXT_PUBLIC_SITE_URL — ถ้ายังไม่ได้ตั้งค่า (เป็นค่าว่าง) QR จะเข้ารหัสแค่ path เปล่าๆ
  // สแกนไม่ได้เพราะไม่มี scheme/host เลย → fallback ไปใช้ origin ของเบราว์เซอร์ปัจจุบันแทน (ฝั่ง client เท่านั้น)
  const base = publicBaseUrl || (typeof window !== "undefined" ? window.location.origin : "");
  const publicUrl = article && base ? `${base}/kb/${article.publicToken}` : "";

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <BackLink href="/kb" label="กลับ" />
        {isEdit && (
          <button type="button" onClick={onDelete} disabled={pending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20 disabled:opacity-50">
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> ลบเอกสาร
          </button>
        )}
      </div>

      <h1 className="font-manrope text-xl font-bold tracking-tight text-foreground">
        {isEdit ? "แก้ไขเอกสาร" : "เพิ่มเอกสารความรู้ใหม่"}
      </h1>

      {/* ร่างที่ค้างอยู่ — ไม่เติมให้เอง เพราะผู้ใช้จะงงว่าค่าพวกนี้มาจากไหน ให้กดเลือกเอง */}
      {draft && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/[0.07] px-3 py-2 text-xs">
          <span className="text-foreground">มีร่างที่กรอกค้างไว้</span>
          <button type="button" onClick={applyDraft} className="rounded-lg border border-primary/40 bg-primary/10 px-2 py-1 font-medium text-primary hover:bg-primary/15">
            กู้คืนร่าง
          </button>
          <button type="button" onClick={clearDraft} className="rounded-lg px-2 py-1 text-muted-foreground hover:text-foreground">
            ทิ้งร่าง
          </button>
        </div>
      )}

      <Card className="p-5">
        <form onSubmit={submit} className="grid gap-3">
          <Field label="ชื่อเรื่อง" hint="ตั้งเป็นชื่อรุ่นเครื่อง เช่น Kyocera 5054ci">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น Kyocera TASKalfa 5054ci" />
          </Field>
          <Field label="สรุปย่อ" hint="ไม่บังคับ — แสดงใต้ชื่อเรื่อง">
            <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="เช่น เครื่องถ่ายเอกสารส่วนกลาง อาคาร 111" />
          </Field>
          <Field label="หมวดคลังความรู้" hint="ไม่บังคับ — เลือกจากหมวดที่มี หรือพิมพ์ชื่อใหม่เพื่อสร้างหมวดทันทีตอนบันทึก">
            <Combobox value={categoryName} onChange={setCategoryName} options={categoryOptions} placeholder="เลือกหรือพิมพ์ชื่อหมวด…" />
          </Field>
          <Field label="แท็ก" hint="ไม่บังคับ — พิมพ์แล้วกด Enter หรือเลือกจากแท็กที่มีอยู่แล้ว">
            <div className="space-y-2">
              <Combobox value="" onChange={addTag} options={allTags.filter((t) => !tags.includes(t))} placeholder="พิมพ์เพื่อเพิ่มแท็ก…" clearable={false} />
              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-full border border-border bg-foreground/[0.03] py-1 pl-2.5 pr-1 text-2xs font-medium text-muted-foreground">
                      <TagIcon className="h-3 w-3" aria-hidden="true" /> {t}
                      <button type="button" onClick={() => removeTag(t)} aria-label={`เอาแท็ก ${t} ออก`}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-foreground/[0.06] hover:text-destructive">
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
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
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground lg:hidden">
              {preview ? <><Pencil className="h-3.5 w-3.5" aria-hidden="true" /> แก้ไข</> : <><Eye className="h-3.5 w-3.5" aria-hidden="true" /> ดูตัวอย่าง</>}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Textarea
              aria-label="เนื้อหา (Markdown)"
              value={contentMd} onChange={(e) => setContentMd(e.target.value)} rows={22}
              className={`font-mono text-xs ${preview ? "hidden lg:block" : ""}`}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") e.currentTarget.form?.requestSubmit(); }}
            />
            <div className={`rounded-xl border border-border p-4 ${preview ? "block" : "hidden"} lg:block`}>
              <MarkdownView content={contentMd} />
            </div>
          </div>

          <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-foreground">
            <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={published} onChange={(e) => setPublished(e.target.checked)} />
            เผยแพร่ (ถ้าปิดไว้ สแกน QR จะขึ้น &ldquo;ไม่พบเอกสาร&rdquo;)
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-foreground">
                ไฟล์แนบ (รูปประกอบ/คู่มือ PDF) — {isEdit ? attachments.length : pendingFiles.length}
              </p>
              <input ref={attachInputRef} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={onPickAttachment} />
              <Button type="button" variant="outline" size="sm" className="gap-1 text-xs" disabled={pending} onClick={() => attachInputRef.current?.click()}>
                {pending ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Paperclip className="h-3 w-3" aria-hidden="true" />} แนบไฟล์
              </Button>
            </div>
            {!isEdit && (
              <p className="mb-2 text-2xs text-muted-foreground">เลือกไฟล์ไว้ได้เลย — จะอัปโหลดให้อัตโนมัติตอนกด &ldquo;บันทึก&rdquo;</p>
            )}
            {/* ลากไฟล์วางได้ — เลือกได้หลายไฟล์พร้อมกันทั้งจากปุ่มและลากวาง */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={cn(
                "rounded-xl border-2 border-dashed p-3 transition-colors",
                dragOver ? "border-primary bg-primary/[0.06]" : "border-border-strong"
              )}
            >
              <div className="mb-2 flex items-center gap-1.5 text-2xs text-muted-foreground">
                <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" /> ลากไฟล์มาวางตรงนี้ได้ (รูปจะให้ครอปก่อนแนบ)
              </div>
              <div className="flex flex-wrap gap-2">
                {isEdit ? (
                  <>
                    {attachments.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่มีไฟล์แนบ</p>}
                    {attachments.map((a) => {
                      const isPdf = a.contentType === "application/pdf";
                      return (
                        <div key={a.id} className="group relative">
                          <a href={a.url ?? "#"} target="_blank" rel="noopener noreferrer" className="block h-16 w-16 overflow-hidden rounded-lg border border-border bg-muted">
                            {isPdf || !a.url
                              ? <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-muted-foreground"><FileText className="h-4 w-4" aria-hidden="true" /><span className="text-2xs">{isPdf ? "PDF" : "ไฟล์"}</span></div>
                              // eslint-disable-next-line @next/next/no-img-element
                              : <img src={a.url} alt={a.fileName ?? "แนบ"} className="h-full w-full object-cover" />}
                          </a>
                          <button type="button" onClick={() => removeAttachment(a.id)} disabled={pending} aria-label="ลบไฟล์แนบนี้"
                            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </>
                ) : (
                  <>
                    {pendingFiles.length === 0 && <p className="text-xs text-muted-foreground">ยังไม่ได้เลือกไฟล์</p>}
                    {pendingFiles.map((f, i) => {
                      const isPdf = f.type === "application/pdf";
                      return (
                        <div key={i} className="group relative flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-border bg-muted text-center text-muted-foreground">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          <span className="text-2xs">{isPdf ? "PDF" : "รูป"}</span>
                          <span className="max-w-[56px] truncate px-1 text-2xs">{f.name}</span>
                          <button type="button" onClick={() => removePendingFile(i)} aria-label={`เอา ${f.name} ออก`}
                            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-card text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Link href="/kb" className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground">
              ยกเลิก
            </Link>
            <Button type="submit" variant="primary" loading={pending}>บันทึก</Button>
          </div>
        </form>
      </Card>

      {cropFile && <CropDialog file={cropFile} aspect={4 / 3} onCancel={onCropCancel} onDone={onCropDone} />}
      {dialog}
      {guardDialog}
    </div>
  );
}
