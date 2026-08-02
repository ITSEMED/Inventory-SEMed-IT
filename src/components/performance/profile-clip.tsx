"use client";

import { useConfirm } from "@/components/ui/use-confirm";

import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { confirmEmployeeClip, createClipUploadTicket, removeEmployeeClip } from "@/lib/actions/media";
import type { BoardEmployee } from "./types";

const MAX_CLIP_MB = 20;

export function ProfileClip({
  employee,
  canEdit,
  replaySignal,
  onUploaded,
  onRemoved,
}: {
  employee: BoardEmployee;
  canEdit: boolean;
  replaySignal: number;
  /** เรียกหลังอัปโหลด+บันทึกสำเร็จ — ส่ง object URL สำหรับพรีวิวทันทีในแท็บนี้ (URL จริงจาก signed URL ต้องรอโหลดหน้าใหม่) */
  onUploaded: (previewUrl: string) => void;
  onRemoved: () => void;
}) {
  const { confirm, dialog } = useConfirm();
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rewindTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rewindStepHandler = useRef<(() => void) | null>(null);
  const [loopClip, setLoopClip] = useState(true);
  const [sweeping, setSweeping] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // เดินหน้าถอยด้วย v.currentTime เอง (video ไม่มี playbackRate ติดลบให้ใช้ตรง ๆ)
  // ก่อนหน้านี้ลดเวลาทุก 40ms ด้วย setInterval แบบไม่รอ browser seek เสร็จก่อน — seek ผ่านวิดีโอบิตอัตรา
  // สูงต้อง decode จาก keyframe ก่อนหน้าใหม่ทุกครั้ง ถ้าช้ากว่า 40ms ก็จะค้าง (queue ค้าง) แต่ตัวจับเวลานับ
  // ครบตามรอบไปเรื่อย ๆ พอถึงเงื่อนไขจบก็เด้งไปเล่นจากต้นทันที ดูเหมือน "ค้างแล้วเริ่มใหม่" — เปลี่ยนมา
  // เดินตาม event "seeked" จริงแทน (มี fallback timeout กันเหนียวเผื่อบางเบราว์เซอร์ไม่ยิง seeked ให้ step เล็ก ๆ)
  const cancelRewind = (v: HTMLVideoElement) => {
    if (rewindTimer.current) { clearTimeout(rewindTimer.current); rewindTimer.current = null; }
    if (rewindStepHandler.current) { v.removeEventListener("seeked", rewindStepHandler.current); rewindStepHandler.current = null; }
  };

  const rewind = (v: HTMLVideoElement) => {
    cancelRewind(v);
    const STEP = 1 / 24;
    const FALLBACK_MS = 120;

    const step = () => {
      cancelRewind(v);
      if (!v.isConnected) return;
      const t = v.currentTime - STEP;
      if (t <= 0.04) {
        v.currentTime = 0;
        v.play().catch(() => {});
        return;
      }
      rewindStepHandler.current = step;
      v.addEventListener("seeked", step, { once: true });
      rewindTimer.current = setTimeout(step, FALLBACK_MS);
      v.currentTime = t;
    };
    step();
  };

  const playClip = () => {
    const v = videoRef.current;
    if (!v || !employee.clipUrl) return;
    if (v.src !== employee.clipUrl) v.src = employee.clipUrl;
    v.muted = true;
    v.playsInline = true;
    v.loop = false;
    v.currentTime = 0;
    v.play().catch(() => {});
  };

  useEffect(() => {
    if (videoRef.current) cancelRewind(videoRef.current);
    setSweeping(!reducedMotion);
    const t = setTimeout(() => setSweeping(false), 1200);
    playClip();
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employee.id, employee.clipUrl, replaySignal]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onEnded = () => { if (loopClip) rewind(v); };
    v.addEventListener("ended", onEnded);
    return () => v.removeEventListener("ended", onEnded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loopClip, employee.clipUrl]);

  // จับเฟรมแรก ๆ ของคลิปเป็น JPG ตอนอัปโหลด — ไว้โชว์แทนจอดำก่อนวิดีโอจริงโหลดเฟรมทัน
  // (preload="metadata" ของ <video> ไม่ดึงพิกเซลจริงมาวาด จอจะดำเปล่าจนกว่าจะเริ่มเล่น)
  const captureFramePoster = (file: File): Promise<Blob | null> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = url;
      let done = false;
      const finish = (blob: Blob | null) => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        URL.revokeObjectURL(url);
        resolve(blob);
      };
      const timeout = setTimeout(() => finish(null), 8000);
      v.addEventListener("loadeddata", () => {
        // ขยับจากเฟรม 0 เล็กน้อย — ไฟล์บางตัวเฟรมแรกเป็นดำ/เฟรมเปล่าก่อน encoder จะ warm up
        v.currentTime = Math.min(0.15, (v.duration || 1) / 2);
      }, { once: true });
      v.addEventListener("seeked", () => {
        const canvas = document.createElement("canvas");
        canvas.width = v.videoWidth || 480;
        canvas.height = v.videoHeight || 640;
        const ctx = canvas.getContext("2d");
        if (!ctx) { finish(null); return; }
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => finish(blob), "image/jpeg", 0.82);
      }, { once: true });
      v.addEventListener("error", () => finish(null), { once: true });
    });

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.type !== "video/mp4") {
      toast.error("รองรับเฉพาะไฟล์ .mp4");
      return;
    }
    if (file.size > MAX_CLIP_MB * 1024 * 1024) {
      toast.error(`ไฟล์ต้องไม่เกิน ${MAX_CLIP_MB}MB`);
      return;
    }
    setUploading(true);
    try {
      // ขอ "ตั๋วอัปโหลด" จากเซิร์ฟเวอร์ก่อน แล้วส่งไฟล์ตรงไปที่ Supabase Storage จาก browser เลย —
      // ไม่ผ่าน server action เพราะ Vercel จำกัด body ของ serverless function ไว้แค่ ~4.5MB (ปรับไม่ได้)
      const ticket = await createClipUploadTicket(employee.id);
      if (!ticket.ok) { toast.error(ticket.error); return; }

      const supabase = createClient();
      const { error: uploadError } = await supabase.storage
        .from(ticket.bucket)
        .uploadToSignedUrl(ticket.path, ticket.token, file, { contentType: "video/mp4" });
      if (uploadError) { toast.error(uploadError.message); return; }

      // เฟรม poster เป็นแค่ของเสริม — จับ/อัปโหลดไม่สำเร็จก็ยังบันทึกคลิปได้ปกติ แค่ไม่มีภาพตัวอย่าง
      let posterPath: string | null = null;
      const posterBlob = await captureFramePoster(file).catch(() => null);
      if (posterBlob) {
        const { error: posterError } = await supabase.storage
          .from(ticket.bucket)
          .uploadToSignedUrl(ticket.posterPath, ticket.posterToken, posterBlob, { contentType: "image/jpeg" });
        if (!posterError) posterPath = ticket.posterPath;
      }

      const confirm = await confirmEmployeeClip(employee.id, ticket.path, posterPath);
      if (!confirm.ok) { toast.error(confirm.error ?? "บันทึกไม่สำเร็จ"); return; }

      onUploaded(URL.createObjectURL(file));
      toast.success("อัปโหลดคลิปสำเร็จ");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ");
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    if (!(await confirm({ title: "ลบคลิปโปรไฟล์นี้?", description: "คลิปจะถูกลบถาวรและไม่มีการอัปโหลดใหม่แทนให้อัตโนมัติ" }))) return;
    setRemoving(true);
    try {
      const res = await removeEmployeeClip(employee.id);
      if (!res.ok) { toast.error(res.error ?? "ลบไม่สำเร็จ"); return; }
      onRemoved();
      toast.success("ลบคลิปแล้ว");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "ลบไม่สำเร็จ");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <>
    <div>
      <div
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.style.setProperty("--pb-px", (((e.clientX - r.left) / r.width) - 0.5).toFixed(3));
          e.currentTarget.style.setProperty("--pb-py", (((e.clientY - r.top) / r.height) - 0.5).toFixed(3));
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.setProperty("--pb-px", "0");
          e.currentTarget.style.setProperty("--pb-py", "0");
        }}
        className="pb-panel"
        style={{
          position: "relative", aspectRatio: "3/4", overflow: "hidden",
          background: "linear-gradient(180deg, color-mix(in oklch, var(--pb-acc) 7%, transparent), transparent 60%)",
        }}
      >
        {employee.clipUrl ? (
          <video
            ref={videoRef}
            poster={employee.clipPosterUrl ?? undefined}
            preload="auto"
            className={reducedMotion ? undefined : "pb-anim-in"}
            style={{
              position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
              transform: "translate3d(calc(var(--pb-px, 0) * 16px), calc(var(--pb-py, 0) * 12px), 0)",
            }}
          />
        ) : (
          <div style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", justifyItems: "center", gap: 10, color: "var(--pb-ghost)", fontSize: "12.5px" }}>
            <Camera aria-hidden size={40} strokeWidth={1.3} />
            <span>ยังไม่มีคลิปโปรไฟล์ (.mp4)</span>
          </div>
        )}

        {sweeping && (
          <div
            style={{
              position: "absolute", left: 0, right: 0, height: "34%", pointerEvents: "none",
              background: "linear-gradient(180deg, transparent, color-mix(in oklch, var(--pb-acc) 26%, transparent), transparent)",
              animation: "pbSweep 1.15s cubic-bezier(.4,0,.2,1) both",
            }}
          />
        )}

        {(["left-12-top-12-l-t", "right-12-top-12-r-t", "left-12-bottom-12-l-b", "right-12-bottom-12-r-b"] as const).map((key, i) => (
          <div
            key={key}
            style={{
              position: "absolute",
              left: i % 2 === 0 ? 12 : undefined,
              right: i % 2 === 1 ? 12 : undefined,
              top: i < 2 ? 12 : undefined,
              bottom: i >= 2 ? 12 : undefined,
              width: 26, height: 26, opacity: 0.7,
              borderLeft: i % 2 === 0 ? "1.5px solid var(--pb-acc)" : undefined,
              borderRight: i % 2 === 1 ? "1.5px solid var(--pb-acc)" : undefined,
              borderTop: i < 2 ? "1.5px solid var(--pb-acc)" : undefined,
              borderBottom: i >= 2 ? "1.5px solid var(--pb-acc)" : undefined,
            }}
          />
        ))}
      </div>

      {canEdit && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            style={{ border: "1px solid var(--pb-line)", borderRadius: 999, padding: "6px 14px", fontSize: 12, color: "var(--pb-dim)", display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Camera size={14} aria-hidden /> {uploading ? "กำลังอัปโหลด…" : "เลือกคลิป .mp4"}
          </button>
          <button
            onClick={playClip}
            disabled={!employee.clipUrl}
            style={{ border: "1px solid var(--pb-line)", borderRadius: 999, padding: "6px 14px", fontSize: 12, color: "var(--pb-dim)", display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <RefreshCw size={14} aria-hidden /> เล่นซ้ำ
          </button>
          <button
            onClick={() => { const on = !loopClip; if (!on && videoRef.current) cancelRewind(videoRef.current); setLoopClip(on); }}
            aria-pressed={loopClip}
            className={loopClip ? "pb-variant-on" : undefined}
            style={{ border: "1px solid var(--pb-line)", borderRadius: 999, padding: "6px 14px", fontSize: 12, color: "var(--pb-dim)", display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <Repeat size={14} aria-hidden /> วนไป–กลับ
          </button>
          {employee.clipUrl && (
            <button
              onClick={handleRemove}
              disabled={removing}
              style={{ border: "1px solid var(--pb-line)", borderRadius: 999, padding: "6px 14px", fontSize: 12, color: "var(--pb-warn)", display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Trash2 size={14} aria-hidden /> {removing ? "กำลังลบ…" : "ลบคลิป"}
            </button>
          )}
          <input ref={fileRef} type="file" accept="video/mp4" onChange={handleFile} className="sr-only" />
        </div>
      )}
    </div>
    {dialog}
    </>
  );
}
