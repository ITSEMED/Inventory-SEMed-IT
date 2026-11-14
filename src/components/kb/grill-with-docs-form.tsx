"use client";

import { useRef, useState, useTransition, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/ui/link";
import { toast } from "sonner";
import { ArrowLeft, UploadCloud, FileText, X, Sparkles, RotateCcw } from "lucide-react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { generateKbDraftFromDoc, type KbAiDraftResult } from "@/lib/actions/kb-ai";
import { NxMarkdown } from "./nx-markdown";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "@/components/access-requests/nx-access.css";
import "./nx-kb.css";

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

/** หน้าสร้างบทความจากคู่มืออุปกรณ์ด้วย AI ในธีม nx (docs/mockups/kb-nx-minimal.html แบบ A) — ตรรกะเดิมทั้งหมด */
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
    <div className="nxr nxk">
      <div className="nxr-wrap nx-enter nxr-detail">
        <div className="nxr-dhead">
          <Link href="/kb" className="nxr-link"><ArrowLeft aria-hidden="true" />กลับคลังความรู้</Link>
        </div>
        <div className="nxr-title">
          <small>คลังความรู้ (KEDB) · ร่างด้วย AI</small>
          <h1>สร้างบทความจากคู่มืออุปกรณ์</h1>
        </div>

        <div className="nxk-ai">
          <section className="nx-card nxk-card" style={{ gap: 20 }}>
            <div className="grid gap-1.5">
              <span className="text-[13.5px] text-[var(--nx-soft)]" id="nxk-file-l">คู่มืออุปกรณ์ (PDF หรือรูปภาพ)</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                className="hidden"
                aria-labelledby="nxk-file-l"
                onChange={(e) => { pickFile(e.target.files?.[0]); if (fileInputRef.current) fileInputRef.current.value = ""; }}
              />
              {!file ? (
                <button
                  type="button"
                  className={cn("nxk-fdrop", dragOver && "over")}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
                >
                  <UploadCloud aria-hidden="true" />
                  <span>ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์ (สูงสุด 15MB)</span>
                </button>
              ) : (
                <div className="nxk-picked">
                  <span className="nxk-ic"><FileText aria-hidden="true" /></span>
                  <div style={{ minWidth: 0 }}>
                    <b>{file.name}</b>
                    <span>{(file.size / 1024 / 1024).toFixed(1)} MB</span>
                  </div>
                  <button type="button" onClick={() => { setFile(null); setFileError(null); }} aria-label="เอาไฟล์นี้ออก"><X aria-hidden="true" /></button>
                </div>
              )}
              {fileError
                ? <p role="alert" className="nxp-err">{fileError}</p>
                : <p className="nx-note" style={{ marginTop: 0 }}>รองรับ PDF, JPG, PNG, WEBP</p>}
            </div>

            <Field label="หัวข้อ/อาการ" required error={topicError} hint={topicError ? undefined : "เช่น กระดาษติด, error E-04 · บอกอาการที่ต้องการให้ AI หาวิธีแก้จากคู่มือ"}>
              <Input value={topic} onChange={(e) => { setTopic(e.target.value); if (topicError) setTopicError(null); }} placeholder="เช่น กระดาษติด, error E-04" />
            </Field>

            <div className="nxk-gen">
              <button type="button" className="nxr-btn pri" onClick={generate} disabled={pending}>
                {pending ? <><span className="nxk-spin" aria-hidden="true" />กำลังร่างบทความ…</> : <><Sparkles aria-hidden="true" />ร่างบทความด้วย AI</>}
              </button>
              {(file || topic || draft) && (
                <button type="button" className="nxr-btn" onClick={reset} disabled={pending}><RotateCcw aria-hidden="true" />เริ่มใหม่</button>
              )}
            </div>
            {error && !draft && <p role="alert" className="nxp-err">{error}</p>}
          </section>

          {draft && (
            <section className="nx-card nxk-card" style={{ gap: 18 }} aria-live="polite">
              {!draft.grounded && (
                <div className="nxp-warn">
                  <span>
                    <b>AI ไม่พบข้อมูลเรื่องนี้ในเอกสารที่แนบ</b> ผลลัพธ์อาจไม่แม่นยำ โปรดตรวจสอบก่อนบันทึก
                    {draft.groundingNote && <><br /><span style={{ color: "var(--nx-muted)" } as CSSProperties}>{draft.groundingNote}</span></>}
                  </span>
                                </div>
              )}
              <div className="nxk-draft"><span className="k">ชื่อเรื่อง</span><span className="v">{draft.title}</span></div>
              {draft.summary && <div className="nxk-draft"><span className="k">สรุปย่อ</span><span style={{ fontSize: 15, color: "var(--nx-soft)" }}>{draft.summary}</span></div>}
              <div className="nxk-draft">
                <span className="k">เนื้อหา</span>
                <div className="nxk-pane" style={{ minHeight: 0, maxHeight: "none" }}><NxMarkdown content={draft.contentMd} /></div>
              </div>
              <div className="nxk-gen">
                <button type="button" className="nxr-btn pri" onClick={useDraft}>ใช้ร่างนี้ — ไปที่ฟอร์มเขียนบทความ</button>
              </div>
              <p className="nx-note">ร่างจะถูกบันทึกเป็น “ร่าง” ไม่เผยแพร่เอง ต้องตรวจแล้วเปิดเผยแพร่ทีหลัง</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
