"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Copy } from "lucide-react";
import { formatTrackToken } from "@/lib/track-token";

/**
 * หน้าจอ "ส่งสำเร็จ" ของฟอร์มสาธารณะ (ธีม nx · nxsf-done) — แบบ docs/mockups/service-form-nx-minimal.html
 * รหัสติดตามเป็นของชิ้นใหญ่ที่สุด เพราะเป็นของอย่างเดียวที่ผู้แจ้งต้องเก็บ
 *
 * ย้ายโฟกัสไปหัวข้อเมื่อแสดง — ผลลัพธ์ทั้งหมดอยู่นอกจุดโฟกัสเดิม (ปุ่มส่ง) ผู้ใช้โปรแกรมอ่านจอจะไม่รู้ว่าเกิดอะไร
 * children = ส่วนเฉพาะของฟอร์มนั้น (รายการเครื่องที่ยืม เครื่องที่ถูกข้าม ฯลฯ) วางใต้รหัส
 */
export function ServiceDone({
  heading,
  sub,
  trackToken,
  trackLabel = "รหัสติดตาม ใช้เปิดดูสถานะได้ตลอดโดยไม่ต้องเข้าสู่ระบบ",
  requestNo,
  requestNoLabel = "เลขที่คำร้อง",
  keepNote,
  trackHref,
  trackCta = "ดูสถานะคำร้อง",
  again,
  children,
}: {
  heading: React.ReactNode;
  sub?: React.ReactNode;
  trackToken?: string | null;
  trackLabel?: string;
  requestNo?: string | null;
  requestNoLabel?: string;
  keepNote?: React.ReactNode;
  trackHref?: string;
  trackCta?: string;
  again?: { label: string; onClick: () => void };
  children?: React.ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState<"no" | "code" | null>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function copy(text: string, which: "no" | "code") {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* เบราว์เซอร์ไม่ยอมให้คัดลอก — รหัสยังเลือกข้อความเองได้ */
    }
  }

  return (
    <section className="nxsf-done" role="status" aria-live="polite">
      <div>
        <h2 ref={headingRef} tabIndex={-1} style={{ outline: "none" }}>{heading}</h2>
        {sub && <p>{sub}</p>}
      </div>

      {trackToken && (
        <div className="nxsf-code">
          <span>{trackLabel}</span>
          <div>
            <b>{formatTrackToken(trackToken)}</b>
            <button type="button" className="nxsf-copy" onClick={() => copy(trackToken, "code")} aria-label="คัดลอกรหัสติดตาม">
              {copied === "code" ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied === "code" ? "คัดลอกแล้ว" : "คัดลอก"}
            </button>
          </div>
        </div>
      )}

      {requestNo && (
        <dl className="nxsf-kv">
          <div>
            <dt>{requestNoLabel}</dt>
            <dd>
              {requestNo}
              <button type="button" className="nxsf-copy" onClick={() => copy(requestNo, "no")} aria-label={`คัดลอก${requestNoLabel}`}>
                {copied === "no" ? <Check aria-hidden /> : <Copy aria-hidden />}
              </button>
            </dd>
          </div>
        </dl>
      )}

      {children}

      {keepNote && <p className="nxsf-keep">{keepNote}</p>}

      {(trackHref || again) && (
        <div className="nxsf-acts">
          {trackHref && (
            <a className="nxsf-send" href={trackHref} target="_blank" rel="noopener noreferrer">
              {trackCta} <ArrowRight aria-hidden />
            </a>
          )}
          {again && (
            <button type="button" className="nxsf-alt" onClick={again.onClick}>
              {again.label}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
