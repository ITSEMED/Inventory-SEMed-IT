"use client";

import Link from "@/components/ui/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import { voteKbArticleFeedback } from "@/lib/actions/kb";

function storageKey(publicToken: string) {
  return `kb-feedback-${publicToken}`;
}

/** "loading" = ยังไม่ได้อ่านค่าที่จำไว้ในเครื่อง · "before" = เคยตอบแล้วในเครื่องนี้ (ค่าเดิมไม่ได้จำว่าตอบอะไร) */
type Voted = "loading" | "none" | "yes" | "no" | "before";

/**
 * เฉพาะหน้าสาธารณะสแกน QR (/kb/[token]) — ธีม nx (nxkp-, แบบ docs/mockups/public-rest-nx-minimal.html)
 * ไม่ล็อกอิน กันโหวตซ้ำต่อเครื่อง/เบราว์เซอร์ด้วย localStorage เท่านั้น
 * ตอบว่ายังแก้ไม่ได้ = ปุ่มแจ้งฝ่าย IT ขึ้นทันที (คนอ่านยืนอยู่หน้าเครื่องเสียจริง ต้องมีทางไปต่อ)
 */
export function KbFeedbackWidget({
  publicToken, articleCode, helpfulCount, notHelpfulCount,
}: {
  publicToken: string;
  articleCode: string;
  helpfulCount: number;
  notHelpfulCount: number;
}) {
  const [voted, setVoted] = useState<Voted>("loading");

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(storageKey(publicToken)); } catch { /* โหมดส่วนตัว: ถือว่ายังไม่เคยตอบ */ }
    setVoted(saved === "yes" || saved === "no" ? saved : saved ? "before" : "none");
  }, [publicToken]);

  function vote(helpful: boolean) {
    if (voted !== "none") return;
    setVoted(helpful ? "yes" : "no");
    try { localStorage.setItem(storageKey(publicToken), helpful ? "yes" : "no"); } catch { /* จำไม่ได้ก็ยังส่งคำตอบ */ }
    void voteKbArticleFeedback(publicToken, helpful);
  }

  if (voted === "yes") {
    return (
      <section className="nxtk-act" role="status">
        <h2>ขอบคุณ บันทึกแล้วว่าวิธีนี้แก้ได้</h2>
      </section>
    );
  }
  if (voted === "no" || voted === "before") {
    return (
      <section className="nxtk-act" role="status">
        <h2>{voted === "no" ? "ยังแก้ไม่ได้ ให้ฝ่าย IT มาดู" : "คุณตอบเรื่องนี้ไปแล้ว ถ้ายังมีปัญหา ให้ฝ่าย IT มาดู"}</h2>
        <p>แจ้งปัญหาได้เลยโดยไม่ต้องเข้าสู่ระบบ บอกในใบแจ้งว่าลองทำตาม {articleCode} แล้ว</p>
        <Link className="nxsf-send" href="/report-issue">
          แจ้งปัญหาให้ฝ่าย IT <ArrowRight aria-hidden />
        </Link>
      </section>
    );
  }
  return (
    <section className="nxtk-act">
      <h2>วิธีนี้แก้ปัญหาได้ไหม</h2>
      <div className="nxkp-vote">
        <button type="button" className="nxkp-vb" disabled={voted === "loading"} onClick={() => vote(true)}>
          <Check aria-hidden="true" />แก้ได้แล้ว <small aria-label={`${helpfulCount} คน`}>{helpfulCount}</small>
        </button>
        <button type="button" className="nxkp-vb" disabled={voted === "loading"} onClick={() => vote(false)}>
          <X aria-hidden="true" />ยังแก้ไม่ได้ <small aria-label={`${notHelpfulCount} คน`}>{notHelpfulCount}</small>
        </button>
      </div>
    </section>
  );
}
