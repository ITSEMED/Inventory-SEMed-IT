"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Star } from "lucide-react";

/**
 * ให้คะแนนการบริการ — ใช้ร่วมกันทั้งหน้าติดตามคำร้องแจ้งปัญหา (/track) และงานกราฟิก (/track-design)
 * endpoint เป็น prop (เดิมมีก็อปเดียวใน status-tracker.tsx ผูกกับ endpoint ของ RepairRequest ตรงๆ)
 *
 * ธีม nx (nxtk-act / nxtk-stars ใน components/public/nx-public.css — ทั้งสองหน้าอยู่ใต้ .nxsf-root)
 * ดาว 1 ดวง = ปุ่ม 48px มีชื่อกำกับ ("3 ดาว") · ปุ่มส่งขึ้นเมื่อเลือกคะแนนแล้ว และบอกจำนวนดาวที่จะส่ง
 */
/** คำกำกับของแต่ละระดับ — ดาวอย่างเดียวไม่บอกว่า 1 คือแย่หรือดี */
const RATING_WORDS = ["", "ต้องปรับปรุง", "พอใช้", "ปานกลาง", "ดี", "ดีมาก"] as const;

export function RatingWidget({
  endpoint,
  existingRating,
  existingComment,
  id,
}: {
  /** เส้นทาง API เต็ม เช่น `/api/track/${trackToken}/rate` หรือ `/api/track-design/${trackToken}/rate` */
  endpoint: string;
  existingRating: number | null;
  existingComment: string | null;
  /** id ของ section — หน้าติดตามใช้ "rate" ให้ QR ตอนปิดงาน (/track/<token>#rate) เลื่อนมาที่ดาว
   *  ต้องใส่ที่ section ตรง ๆ ห้ามห่อ div: nx-public.css ซ่อนคอลัมน์ข้างเมื่อไม่มี .nxtk-act เป็นลูกโดยตรง */
  id?: string;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (existingRating != null || submitted) {
    const finalRating = submitted ? rating : existingRating!;
    const finalComment = submitted ? comment : existingComment;
    return (
      <section className="nxtk-act" id={id} style={id ? { scrollMarginTop: 16 } : undefined}>
        <h2>ขอบคุณสำหรับการให้คะแนน</h2>
        <div className="nxtk-stars" role="img" aria-label={`${finalRating} จาก 5 ดาว ${RATING_WORDS[finalRating] ?? ""}`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={n <= finalRating ? "on" : undefined}>
              <Star aria-hidden />
            </span>
          ))}
        </div>
        {finalComment && <p>{finalComment}</p>}
      </section>
    );
  }

  async function handleSubmit() {
    if (rating < 1 || rating > 5) {
      setError("เลือกคะแนนก่อน");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
        setLoading(false);
        return;
      }
      setSubmitted(true);
      router.refresh();
    } catch {
      setError("ไม่สามารถส่งข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
      setLoading(false);
    }
  }

  return (
    <section className="nxtk-act" id={id} style={id ? { scrollMarginTop: 16 } : undefined}>
      <h2>งานนี้เป็นอย่างไรบ้าง</h2>
      <p>ให้คะแนนการบริการครั้งนี้ — 1 ดาว = ต้องปรับปรุง · 5 ดาว = ดีมาก</p>
      <div className="nxtk-stars" role="group" aria-label="คะแนน">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={n <= rating ? "on" : undefined} aria-label={`${n} ดาว ${RATING_WORDS[n]}`} aria-pressed={n <= rating} onClick={() => { setRating(n); setError(""); }}>
            <Star aria-hidden />
          </button>
        ))}
      </div>
      <p className="nxtk-rate" aria-live="polite">
        {rating > 0 ? <><b>{RATING_WORDS[rating]}</b> · ยังไม่ถูกส่งจนกว่าจะกด &ldquo;ส่งคะแนน&rdquo;</> : "กดเลือกดาว แล้วกดส่งคะแนน"}
      </p>
      {rating > 0 && (
        <textarea
          className="nxsf-in"
          aria-label="ความคิดเห็นเพิ่มเติม"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="ความคิดเห็นเพิ่มเติม (ถ้ามี)"
          rows={3}
        />
      )}
      {error && <p className="nxtk-err" role="alert">{error}</p>}
      {rating > 0 && (
        <button type="button" className="nxsf-send" onClick={handleSubmit} disabled={loading} aria-busy={loading || undefined}>
          {loading ? <Loader2 className="spin" aria-hidden /> : null}
          {loading ? "กำลังส่ง…" : <>ส่งคะแนน {rating} ดาว <ArrowRight aria-hidden /></>}
        </button>
      )}
    </section>
  );
}
