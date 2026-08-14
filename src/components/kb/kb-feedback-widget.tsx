"use client";

import { useEffect, useState } from "react";
import { ThumbsUp, ThumbsDown, ArrowRight } from "lucide-react";
import { voteKbArticleFeedback } from "@/lib/actions/kb";

function storageKey(publicToken: string) {
  return `kb-feedback-${publicToken}`;
}

/** เฉพาะหน้าสาธารณะสแกน QR (/kb/[token]) — ไม่ล็อกอิน กันโหวตซ้ำต่อเครื่อง/เบราว์เซอร์ด้วย localStorage เท่านั้น */
export function KbFeedbackWidget({
  publicToken, helpfulCount, notHelpfulCount,
}: {
  publicToken: string;
  helpfulCount: number;
  notHelpfulCount: number;
}) {
  const [voted, setVoted] = useState(true);
  // เดิมโหวต "ยังไม่ช่วย" แล้วจบแค่นั้น — คนอ่านหน้านี้ยืนอยู่หน้าเครื่องเสียจริง ต้องมีทางไปต่อ
  // ไม่ใช่ปล่อยให้ค้างเงียบๆ พอดี /report-issue เป็นหน้าสาธารณะไม่ต้องล็อกอินเหมือนกันอยู่แล้ว
  const [showEscalate, setShowEscalate] = useState(false);
  const [counts, setCounts] = useState({ helpful: helpfulCount, notHelpful: notHelpfulCount });

  useEffect(() => {
    setVoted(localStorage.getItem(storageKey(publicToken)) === "1");
  }, [publicToken]);

  function vote(helpful: boolean) {
    if (voted) return;
    setVoted(true);
    if (!helpful) setShowEscalate(true);
    localStorage.setItem(storageKey(publicToken), "1");
    setCounts((c) => (helpful ? { ...c, helpful: c.helpful + 1 } : { ...c, notHelpful: c.notHelpful + 1 }));
    void voteKbArticleFeedback(publicToken, helpful);
  }

  return (
    <div className="rounded-xl border border-border bg-foreground/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">บทความนี้ช่วยแก้ปัญหาของคุณได้หรือไม่?</p>
        <div className="flex items-center gap-2">
          <button
            type="button" onClick={() => vote(true)} disabled={voted}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
          >
            <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /> มีประโยชน์ <span className="tabular-nums">{counts.helpful}</span>
          </button>
          <button
            type="button" onClick={() => vote(false)} disabled={voted}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-border bg-card/50 px-3 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
          >
            <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" /> ยังไม่ช่วย <span className="tabular-nums">{counts.notHelpful}</span>
          </button>
        </div>
      </div>
      {showEscalate && (
        <a
          href="/report-issue"
          className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-primary/15"
        >
          วิธีนี้ยังแก้ปัญหาไม่ได้? แจ้งฝ่าย IT ต่อได้ที่นี่ <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}
