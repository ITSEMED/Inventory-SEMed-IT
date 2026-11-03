"use client";

import { useConfirm } from "@/components/ui/use-confirm";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Camera, RefreshCw, Repeat, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { confirmEmployeeClip, createClipUploadTicket, removeEmployeeClip } from "@/lib/actions/media";
import { dominantTone } from "@/lib/performance/clip-tone";
import type { BoardEmployee } from "./types";

const MAX_CLIP_MB = 50;

export function ProfileClip({
  employee,
  canEdit,
  replaySignal,
  toolsHost,
  onUploaded,
  onRemoved,
}: {
  employee: BoardEmployee;
  canEdit: boolean;
  replaySignal: number;
  /** กล่องในแท็บ "คลิป" ที่จะวางปุ่มคลิปลงไป — null = แท็บอื่นเปิดอยู่ ไม่ต้องแสดงปุ่ม */
  toolsHost: HTMLElement | null;
  /** เรียกหลังอัปโหลด+บันทึกสำเร็จ — ส่ง object URL สำหรับพรีวิวทันทีในแท็บนี้ (URL จริงจาก signed URL ต้องรอโหลดหน้าใหม่) + สีประจำตัวที่หาได้ */
  onUploaded: (previewUrl: string, clipAccent: string | null) => void;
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

  // สีประจำตัวจากคลิป: 4 เฟรมช่วงต้นถึงท้าย ย่อเหลือ 48px แล้วให้ dominantTone หาเฉดเด่น
  // หาไม่ได้/เบราว์เซอร์ไม่รองรับ = null → ใช้สีสำรองตามลำดับในทีม (ไม่ขวางการอัปโหลด)
  const sampleClipTone = (file: File): Promise<string | null> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = url;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 48;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const marks = [0.1, 0.35, 0.6, 0.85];
      const frames: Uint8ClampedArray[] = [];
      let done = false;
      const finish = (hex: string | null) => {
        if (done) return;
        done = true;
        clearTimeout(timeout);
        URL.revokeObjectURL(url);
        resolve(hex);
      };
      const timeout = setTimeout(() => finish(frames.length ? dominantTone(frames) : null), 10000);
      const next = () => { v.currentTime = (v.duration || 1) * marks[frames.length]; };
      v.addEventListener("loadeddata", () => { if (!ctx) finish(null); else next(); }, { once: true });
      v.addEventListener("seeked", () => {
        if (!ctx || done) return;
        ctx.drawImage(v, 0, 0, 48, 48);
        frames.push(ctx.getImageData(0, 0, 48, 48).data);
        if (frames.length < marks.length) next();
        else finish(dominantTone(frames));
      });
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

      const accent = await sampleClipTone(file).catch(() => null);
      const confirm = await confirmEmployeeClip(employee.id, ticket.path, posterPath, accent);
      if (!confirm.ok) { toast.error(confirm.error ?? "บันทึกไม่สำเร็จ"); return; }

      onUploaded(URL.createObjectURL(file), accent);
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

  const tools = (
    <div className="nxpb-tools">
      <button type="button" className="nxr-btn" onClick={playClip} disabled={!employee.clipUrl}>
        <RefreshCw aria-hidden /> เล่นซ้ำ
      </button>
      <button
        type="button"
        className="nxr-btn"
        onClick={() => { const on = !loopClip; if (!on && videoRef.current) cancelRewind(videoRef.current); setLoopClip(on); }}
        aria-pressed={loopClip}
      >
        <Repeat aria-hidden /> วนไป–กลับ
      </button>
      {canEdit && (
        <>
          <button type="button" className="nxr-btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Camera aria-hidden /> {uploading ? "กำลังอัปโหลด…" : employee.clipUrl ? "เปลี่ยนคลิป .mp4" : "เลือกคลิป .mp4"}
          </button>
          {employee.clipUrl && (
            <button type="button" className="nxr-btn dng" onClick={handleRemove} disabled={removing}>
              <Trash2 aria-hidden /> {removing ? "กำลังลบ…" : "ลบคลิป"}
            </button>
          )}
          <input ref={fileRef} type="file" accept="video/mp4" onChange={handleFile} className="sr-only" />
        </>
      )}
    </div>
  );

  return (
    <>
    <div className="nxpb-fig">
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
        className="nxpb-frame nxpb-clip"
      >
        {employee.clipUrl ? (
          <video
            ref={videoRef}
            poster={employee.clipPosterUrl ?? undefined}
            preload="auto"
            className={reducedMotion ? undefined : "nxpb-in"}
          />
        ) : employee.photoUrl ? (
          <Image src={employee.photoUrl} alt={`รูปของ ${employee.fullName}`} fill sizes="(max-width: 980px) 100vw, 500px" className="nxpb-pic" />
        ) : (
          <div className="nxpb-noclip">
            <Camera aria-hidden size={40} strokeWidth={1.3} />
            <span>ยังไม่มีคลิปโปรไฟล์ (.mp4)</span>
          </div>
        )}

        {sweeping && <div className="nxpb-sweep" aria-hidden="true" />}

        {(["lt", "rt", "lb", "rb"] as const).map((key) => (
          <div key={key} className={`nxpb-corner ${key}`} aria-hidden="true" />
        ))}
      </div>

    </div>
    {toolsHost && createPortal(tools, toolsHost)}
    {dialog}
    </>
  );
}
