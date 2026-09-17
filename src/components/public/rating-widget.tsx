"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Star, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ให้คะแนนการบริการ — ใช้ร่วมกันทั้งหน้าติดตามคำร้องแจ้งปัญหา (/track) และงานกราฟิก (/track-design)
 * เดิมมีแค่ก็อปเดียวใน status-tracker.tsx ผูกกับ endpoint ของ RepairRequest ตรงๆ — แยกออกมาให้ endpoint
 * เป็น prop แทน (ดู B กลุ่ม C ใน vectorized-marinating-thimble.md: DesignRequest.rating/ratingComment/
 * ratedAt เก็บไว้ตั้งแต่ต้นแต่ไม่เคยมี UI ให้กรอกเลย)
 */
export function RatingWidget({
  endpoint,
  existingRating,
  existingComment,
}: {
  /** เส้นทาง API เต็ม เช่น `/api/track/${trackToken}/rate` หรือ `/api/track-design/${trackToken}/rate` */
  endpoint: string;
  existingRating: number | null;
  existingComment: string | null;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (existingRating != null || submitted) {
    const finalRating = submitted ? rating : existingRating!;
    const finalComment = submitted ? comment : existingComment;
    return (
      <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/10 p-4">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className={cn("h-5 w-5", n <= finalRating ? "fill-warm text-warm" : "text-muted-foreground")}
            />
          ))}
        </div>
        {finalComment && <p className="text-sm text-foreground">{finalComment}</p>}
        <p className="text-xs text-primary">ขอบคุณสำหรับการให้คะแนน</p>
      </div>
    );
  }

  async function handleSubmit() {
    if (rating < 1 || rating > 5) {
      setError("กรุณาเลือกคะแนน");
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
    <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <p className="text-sm font-semibold text-foreground">ให้คะแนนการบริการ</p>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            className="transition-transform hover:scale-110"
          >
            <Star
              className={cn(
                "h-7 w-7",
                n <= (hover || rating) ? "fill-warm text-warm" : "text-muted-foreground"
              )}
            />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="ความคิดเห็นเพิ่มเติม (ถ้ามี)"
        rows={3}
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/40"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {loading ? "กำลังส่ง..." : "ส่งคะแนน"}
      </button>
    </div>
  );
}
