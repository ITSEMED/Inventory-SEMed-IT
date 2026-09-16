"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { UploadCloud, FileText, X, Loader2, Sparkles, RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { generateKbDraftFromDoc, type KbAiDraftResult } from "@/lib/actions/kb-ai";
import { MarkdownView } from "./markdown-view";

const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const MAX_FILE_BYTES = 15 * 1024 * 1024;

/** อ่านไฟล์เป็น base64 (ไม่มี "data:...;base64," นำหน้า) — ทำฝั่ง client แล้วส่งเป็น object ธรรมดา
 * ให้ server action รับ (25mb bodySizeLimit ของ server actions รองรับสบาย ๆ) */
function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function pickFileError(file: File): string | null {
  if (!ALLOWED_MIME.has(file.type)) return "รองรับเฉพาะไฟล์ PDF หรือรูปภาพ (JPG/PNG/WEBP)";
  if (file.size > MAX_FILE_BYTES) return "ไฟล์ใหญ่เกิน 15MB กรุณาบีบอัดหรือแยกไฟล์";
  return null;
}

export function GrillWithDocsForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [topic, setTopic] = useState("");
  const [topicError, setTopicError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Extract<KbAiDraftResult, { success: true }>["draft"] | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function pickFile(f: File | undefined) {
    if (!f) return;
    const err = pickFileError(f);
    setFile(err ? null : f);
    setFileError(err);
  }

  function reset() {
    setFile(null);
    setFileError(null);
    setTopic("");
    setTopicError(null);
    setError(null);
    setDraft(null);
  }

  function generate() {
    let hasError = false;
    if (!file) { setFileError("กรุณาแนบคู่มืออุปกรณ์ก่อน"); hasError = true; }
    if (!topic.trim()) { setTopicError("กรุณาระบุหัวข้อ/อาการ"); hasError = true; }
    if (hasError || !file) return;
    setTopicError(null);
    setError(null);
    start(async () => {
      try {
        const fileBase64 = await readFileAsBase64(file);
        const res = await generateKbDraftFromDoc({ topic: topic.trim(), fileMimeType: file.type, fileBase64 });
        if (res.success) {
          setDraft(res.draft);
        } else {
          setError(res.error);
          toast.error(res.error);
        }
      } catch (e) {
        const msg = (e as Error).message || "อ่านไฟล์ไม่สำเร็จ";
        setError(msg);
        toast.error(msg);
      }
    });
  }

  function useDraft() {
    if (!draft) return;
    // ใช้ระบบ autosave/restore-draft เดิมของฟอร์มเขียนบทความ (kb-article-form.tsx) —
    // เขียน localStorage ตามรูปแบบเดียวกันแล้วไปที่ /kb/new เลย ฟอร์มจะโชว์แบนเนอร์ "กู้คืนร่าง?"
    // เอง โดยไม่ต้องแก้ kb-article-form.tsx แม้แต่บรรทัดเดียว
    localStorage.setItem("kb-draft:new", JSON.stringify({
      at: Date.now(),
      data: {
        title: draft.title,
        summary: draft.summary,
        contentMd: draft.contentMd,
        published: false, // บังคับให้คนตรวจแล้วกดเปิดเผยแพร่เองอีกที ไม่ default เผยแพร่ทันที
        categoryName: "",
        tags: [] as string[],
      },
    }));
    toast.success("ร่างพร้อมแล้ว กรุณาตรวจสอบก่อนบันทึก");
    router.push("/kb/new");
  }

  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <div>
          <p className="mb-2 text-xs font-semibold text-foreground">คู่มืออุปกรณ์ (PDF หรือรูปภาพ)</p>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => { pickFile(e.target.files?.[0]); if (fileInputRef.current) fileInputRef.current.value = ""; }}
          />
          <div
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
            className={cn(
              "rounded-xl border-2 border-dashed p-4 transition-colors",
              dragOver ? "border-primary bg-primary/[0.06]" : "border-border-strong"
            )}
          >
            {!file ? (
              <button type="button" onClick={() => fileInputRef.current?.click()} className="flex w-full flex-col items-center gap-2 py-4 text-center">
                <UploadCloud className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                <span className="text-xs text-muted-foreground">ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์ (สูงสุด 15MB)</span>
              </button>
            ) : (
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{file.name}</p>
                  <p className="text-2xs text-muted-foreground">{(file.size / 1024 / 1024).toFixed(1)} MB</p>
                </div>
                <button type="button" onClick={() => { setFile(null); setFileError(null); }} aria-label="เอาไฟล์นี้ออก"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-destructive">
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          {fileError && <p className="mt-1.5 text-2xs text-destructive">{fileError}</p>}
        </div>

        <Field label="หัวข้อ/อาการ" required error={topicError} hint={topicError ? undefined : "เช่น กระดาษติด, error E-04"}>
          <Input value={topic} onChange={(e) => { setTopic(e.target.value); if (topicError) setTopicError(null); }} placeholder="เช่น กระดาษติด, error E-04" />
        </Field>

        <div className="flex gap-2">
          <Button onClick={generate} disabled={pending} loading={pending} className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> ร่างบทความด้วย AI
          </Button>
          {(file || topic || draft) && (
            <Button type="button" variant="outline" onClick={reset} disabled={pending} className="gap-1.5">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> เริ่มใหม่
            </Button>
          )}
        </div>
        {error && !draft && <p className="text-xs text-destructive">{error}</p>}
      </Card>

      {draft && (
        <Card className="space-y-4 p-5">
          {!draft.grounded && (
            <div className="flex items-start gap-2.5 rounded-xl border border-warm/40 bg-warm/10 p-3 text-xs text-warm">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>
                AI ไม่พบข้อมูลเรื่องนี้ในเอกสารที่แนบ ผลลัพธ์อาจไม่แม่นยำ — โปรดตรวจสอบก่อนบันทึก
                {draft.groundingNote && <span className="block mt-1 text-warm/80">{draft.groundingNote}</span>}
              </p>
            </div>
          )}
          <div>
            <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">ชื่อเรื่อง</p>
            <p className="mt-1 text-sm font-semibold text-foreground">{draft.title}</p>
          </div>
          {draft.summary && (
            <div>
              <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">สรุปย่อ</p>
              <p className="mt-1 text-sm text-muted-foreground">{draft.summary}</p>
            </div>
          )}
          <div>
            <p className="mb-1.5 text-2xs font-medium uppercase tracking-wider text-muted-foreground">เนื้อหา</p>
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <MarkdownView content={draft.contentMd} />
            </div>
          </div>
          <Button onClick={useDraft} className="gap-1.5">
            ใช้ร่างนี้ — ไปที่ฟอร์มเขียนบทความ
          </Button>
        </Card>
      )}
    </div>
  );
}
