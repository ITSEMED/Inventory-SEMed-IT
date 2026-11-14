"use client";

import { ImagePopupLink } from "@/components/ui/image-popup-link";
import { viewerImages } from "@/lib/image-viewer.pure";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft, Paperclip, FileText, X, Tag as TagIcon, UploadCloud, Trash2 } from "lucide-react";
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
import { usePageExitGuard } from "@/hooks/use-page-exit-guard";
import { useConfirm } from "@/components/ui/use-confirm";
import { useFormDraft } from "@/lib/use-form-draft";
import { cn } from "@/lib/utils";
import { NxMarkdown } from "./nx-markdown";
import { QrButton } from "./qr-button";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";
import "./nx-kb.css";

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

type Errors = { title?: string; content?: string };

/**
 * ฟอร์มเขียน/แก้ไขบทความในธีม nx (docs/mockups/kb-nx-minimal.html แบบ A) — ฟอร์มยาวหลายส่วนแบบเดียวกับคำขอสิทธิ์
 * (.nxp-form) แต่ส่วนเนื้อหาเต็มความกว้างให้พิมพ์กับดูตัวอย่างคู่กัน · ตรรกะทั้งหมด (ร่างอัตโนมัติ กันออกจากหน้า ครอปรูป
 * อัปโหลดทยอยตอนบันทึก) ยกมาจากฟอร์มเดิมโดยไม่เปลี่ยน เปลี่ยนเฉพาะหน้าตาและข้อความผิดพลาดที่ขึ้นใต้ช่อง
 */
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
  const [errors, setErrors] = useState<Errors>({});
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const errorCount = Object.values(errors).filter(Boolean).length;
  useEffect(() => { if (errorCount > 0) summaryRef.current?.focus(); }, [errorCount]);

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
  // แนบไฟล์ตอนแก้ไข → router.refresh() ส่ง props ใหม่มา แต่ state เริ่มจาก props ครั้งเดียว รูปย่อจึงไม่ขึ้นจนกว่าจะรีโหลดหน้า
  // (บั๊กเดิมของฟอร์ม) — sync ลง state เมื่อ props เปลี่ยน ด้วยรูปแบบ "ปรับ state ระหว่างเรนเดอร์" ไม่ใช้ effect
  const [seenAttachments, setSeenAttachments] = useState(article?.attachments);
  if (article?.attachments !== seenAttachments) { setSeenAttachments(article?.attachments); setAttachments(article?.attachments ?? []); }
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

  const guardDialog = usePageExitGuard(dirty);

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
    const next: Errors = {};
    if (!title.trim()) next.title = "กรอกชื่อเรื่อง";
    if (!contentMd.trim()) next.content = "กรอกเนื้อหา";
    setErrors(next);
    if (next.title || next.content) return;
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
  // ถามก่อนแล้วค่อยเริ่ม transition (confirm ใน startTransition ค้าง — React 19 เลื่อน setState ที่เปิดกล่อง)
  async function removeAttachment(id: number) {
    const name = attachments.find((a) => a.id === id)?.fileName ?? "ไฟล์นี้";
    const ok = await confirm({ title: "ลบไฟล์แนบ?", description: `${name} จะถูกลบออกจากบทความทันที กู้คืนไม่ได้`, confirmLabel: "ลบไฟล์", tone: "destructive" });
    if (!ok) return;
    start(async () => {
      const r = await removeKbAttachment(id);
      if (r.ok) { toast.success("ลบไฟล์แล้ว"); setAttachments((prev) => prev.filter((a) => a.id !== id)); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  // publicBaseUrl มาจาก NEXT_PUBLIC_SITE_URL — ถ้ายังไม่ได้ตั้งค่า (เป็นค่าว่าง) QR จะเข้ารหัสแค่ path เปล่าๆ
  // สแกนไม่ได้เพราะไม่มี scheme/host เลย → fallback ไปใช้ origin ของเบราว์เซอร์ปัจจุบันแทน (ฝั่ง client เท่านั้น)
  const base = publicBaseUrl || (typeof window !== "undefined" ? window.location.origin : "");
  const publicUrl = article && base ? `${base}/kb/${article.publicToken}` : "";
  const backHref = isEdit ? `/kb/article/${article!.id}` : "/kb";
  const fileCount = isEdit ? attachments.length : pendingFiles.length;

  return (
    <div className="nxr nxk">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href={backHref} className="nxr-link"><ArrowLeft aria-hidden="true" />กลับ</Link>
        </div>
        <div className="nxr-title">
          <small>คลังความรู้ (KEDB)</small>
          <h1>{isEdit ? "แก้ไขเอกสาร" : "เพิ่มเอกสารความรู้ใหม่"}</h1>
        </div>

        {/* ร่างที่ค้างอยู่ — ไม่เติมให้เอง เพราะผู้ใช้จะงงว่าค่าพวกนี้มาจากไหน ให้กดเลือกเอง */}
        {draft && (
          <div className="nx-banner nxp-banner" style={{ "--bc": "var(--nx-info)" } as CSSProperties} role="status">
            <span>มีร่างที่กรอกค้างไว้ ไม่เติมให้เอง กดเลือกเอง</span>
            <span className="flex flex-wrap gap-2">
              <button type="button" className="nxr-btn pri nxp-btn44" onClick={applyDraft}>กู้คืนร่าง</button>
              <button type="button" className="nxr-btn nxp-btn44" onClick={clearDraft}>ทิ้งร่าง</button>
            </span>
          </div>
        )}

        <form className="nxp-form" noValidate onSubmit={submit}>
          <div className="nx-card nxp-secs">
            <section className="nxp-sec" aria-labelledby="nxk-s1">
              <header>
                <h2 id="nxk-s1">ข้อมูลเอกสาร</h2>
                <p>ตั้งชื่อเป็น<b>ชื่อรุ่นเครื่อง</b> เช่น Kyocera 5054ci เพื่อให้ค้นเจอจากหน้าเครื่องได้เร็ว</p>
              </header>
              <div className="nxp-body">
                <Field label="ชื่อเรื่อง" required error={errors.title}>
                  <Input value={title} onChange={(e) => { setTitle(e.target.value); if (errors.title) setErrors((x) => ({ ...x, title: undefined })); }} placeholder="เช่น Kyocera TASKalfa 5054ci" />
                </Field>
                <Field label="สรุปย่อ" hint="ไม่บังคับ · แสดงใต้ชื่อเรื่อง">
                  <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="เช่น เครื่องถ่ายเอกสารส่วนกลาง อาคาร 111" />
                </Field>
                <Field label="หมวดคลังความรู้" hint="ไม่บังคับ · เลือกจากหมวดที่มี หรือพิมพ์ชื่อใหม่เพื่อสร้างหมวดทันทีตอนบันทึก">
                  <Combobox value={categoryName} onChange={setCategoryName} options={categoryOptions} placeholder="เลือกหรือพิมพ์ชื่อหมวด…" />
                </Field>
                <Field label="แท็ก" hint="ไม่บังคับ · พิมพ์แล้วกด Enter หรือเลือกจากแท็กที่มีอยู่แล้ว">
                  <div className="grid gap-2">
                    <Combobox value="" onChange={addTag} options={allTags.filter((t) => !tags.includes(t))} placeholder="พิมพ์เพื่อเพิ่มแท็ก…" clearable={false} />
                    {tags.length > 0 && (
                      <div className="nxk-chips">
                        {tags.map((t) => (
                          <span key={t} className="nxr-tag">
                            <TagIcon aria-hidden="true" style={{ width: 12, height: 12 }} />{t}
                            <button type="button" onClick={() => removeTag(t)} aria-label={`เอาแท็ก ${t} ออก`}><X aria-hidden="true" /></button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </Field>
              </div>
            </section>

            <section className="nxp-sec nxk-wide" aria-labelledby="nxk-s2">
              <header>
                <h2 id="nxk-s2">เนื้อหา (Markdown)</h2>
                <p>ใช้ <b>#</b> สำหรับหัวข้อ · <b>1.</b> สำหรับขั้นตอน · <b>&gt;</b> สำหรับข้อควรระวัง · <b>Ctrl+Enter</b> เพื่อบันทึก</p>
              </header>
              <div className="nxp-body">
                <div className="nx-seg nxk-edtabs" role="group" aria-label="โหมดเนื้อหา">
                  <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>แก้ไข</button>
                  <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>ดูตัวอย่าง</button>
                </div>
                <div className="nxk-editor" data-tab={preview ? "view" : "edit"}>
                  <Textarea
                    aria-label="เนื้อหา (Markdown)"
                    aria-invalid={errors.content ? true : undefined}
                    value={contentMd}
                    onChange={(e) => { setContentMd(e.target.value); if (errors.content) setErrors((x) => ({ ...x, content: undefined })); }}
                    rows={22}
                    className="nxk-mono"
                    onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") e.currentTarget.form?.requestSubmit(); }}
                  />
                  <div className="nxk-pane"><NxMarkdown content={contentMd} /></div>
                </div>
                {errors.content && <p role="alert" className="nxp-err">{errors.content}</p>}
              </div>
            </section>

            <section className="nxp-sec" aria-labelledby="nxk-s3">
              <header>
                <h2 id="nxk-s3">ไฟล์แนบ</h2>
                <p>รูปประกอบหรือคู่มือ PDF · รูปจะให้<b>ครอป</b>ก่อนแนบ{isEdit ? "" : " · อัปโหลดให้อัตโนมัติตอนกดบันทึก"}</p>
              </header>
              <div className="nxp-body">
                {/* ลากไฟล์วางได้ — เลือกได้หลายไฟล์พร้อมกันทั้งจากปุ่มและลากวาง */}
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={onDrop}
                  className={cn("nxk-drop", dragOver && "over")}
                >
                  <p><UploadCloud aria-hidden="true" />ลากไฟล์มาวางตรงนี้ได้ (เลือกได้หลายไฟล์พร้อมกัน)</p>
                  <div className="nxk-thumbs">
                    {fileCount === 0 && <span className="nxk-pre" style={{ fontSize: 14 }}>{isEdit ? "ยังไม่มีไฟล์แนบ" : "ยังไม่ได้เลือกไฟล์"}</span>}
                    {isEdit ? attachments.map((a) => {
                      const isPdf = a.contentType === "application/pdf";
                      return (
                        <div key={a.id} className="nxk-thumb">
                          <ImagePopupLink href={a.url} images={viewerImages(attachments)} className={isPdf || !a.url ? "nxk-file" : "nxk-file img"} aria-label={a.fileName ?? "ไฟล์แนบ"}>
                            {isPdf || !a.url
                              ? <><FileText aria-hidden="true" /><span>{isPdf ? "PDF" : "ไฟล์"}</span></>
                              // eslint-disable-next-line @next/next/no-img-element -- signed URL อายุสั้นจาก Storage ไม่ผ่าน next/image
                              : <img src={a.url} alt={a.fileName ?? "แนบ"} />}
                          </ImagePopupLink>
                          <button type="button" onClick={() => removeAttachment(a.id)} disabled={pending} aria-label={`ลบไฟล์แนบ ${a.fileName ?? ""}`.trim()}><X aria-hidden="true" /></button>
                        </div>
                      );
                    }) : pendingFiles.map((f, i) => {
                      const isPdf = f.type === "application/pdf";
                      return (
                        <div key={i} className="nxk-thumb">
                          <span className="nxk-file"><FileText aria-hidden="true" /><span>{isPdf ? "PDF" : "รูป"}</span><span style={{ maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span></span>
                          <button type="button" onClick={() => removePendingFile(i)} aria-label={`เอา ${f.name} ออก`}><X aria-hidden="true" /></button>
                        </div>
                      );
                    })}
                  </div>
                  <div>
                    <input ref={attachInputRef} type="file" multiple accept="image/*,application/pdf" className="hidden" onChange={onPickAttachment} aria-label="เลือกไฟล์แนบ" />
                    <button type="button" className="nxr-btn nxp-btn44" disabled={pending} onClick={() => attachInputRef.current?.click()}>
                      <Paperclip aria-hidden="true" />{pending ? "กำลังอัปโหลด…" : "แนบไฟล์"}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <aside className="nx-card nxp-aside" aria-labelledby="nxk-as">
            <h2 id="nxk-as">การเผยแพร่</h2>
            <label className="nxk-switch">
              <input type="checkbox" checked={published} onChange={(e) => setPublished(e.target.checked)} />
              <span className="tr" aria-hidden="true" />
              <span className="t"><b style={{ fontWeight: 500 }}>{published ? "เผยแพร่" : "ร่าง"}</b><small>ถ้าปิดไว้ สแกน QR จะขึ้น “ไม่พบเอกสาร”</small></span>
            </label>
            {isEdit && publicUrl && (
              <>
                <h2>ลิงก์สาธารณะ</h2>
                <div className="nxk-share">
                  <code translate="no">{publicUrl}</code>
                  <QrButton nx url={publicUrl} title={title || article!.title} label="QR" />
                  <small>เปิดได้โดยไม่ต้องล็อกอิน</small>
                </div>
              </>
            )}
            {errorCount > 0 && (
              <p ref={summaryRef} role="alert" tabIndex={-1} className="nxp-err">ยังบันทึกไม่ได้ มี {errorCount} จุดที่ต้องแก้ ดูข้อความใต้ช่อง</p>
            )}
            <div className="nxk-actions">
              <button type="submit" className="nxr-btn pri" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึก"}</button>
              <Link href={backHref} className="nxr-btn">ยกเลิก</Link>
              {isEdit && (
                <button type="button" className="nxr-btn nxr-danger" onClick={onDelete} disabled={pending}>
                  <Trash2 aria-hidden="true" />ลบเอกสาร
                </button>
              )}
            </div>
          </aside>
        </form>
      </div>

      {cropFile && <CropDialog file={cropFile} aspect={4 / 3} onCancel={onCropCancel} onDone={onCropDone} />}
      {dialog}
      {guardDialog}
    </div>
  );
}
