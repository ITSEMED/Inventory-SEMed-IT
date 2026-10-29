"use client";

import { useState } from "react";
import Link from "next/link";
import { FEW_RATINGS, summarizeRatings, type RatingRow } from "@/lib/performance/ratings";
import { TH_TIME_ZONE } from "@/lib/utils";

const LATEST = 5;

const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: TH_TIME_ZONE });
const hrefOf = (r: RatingRow) => (r.kind === "design" ? `/design/${r.id}` : `/repairs/requests/${r.id}`);

/**
 * ช่องดาวจากผู้แจ้ง บนการ์ดหลักคู่กับ LEVEL (docs/mockups/performance-status-a.html, ผู้ใช้ขอ 2569-10-29 ให้เห็นชัดว่าใครได้คะแนนเยอะ)
 * แสดงอย่างเดียว ไม่นับเข้าคะแนนรวม/เกรด — ตัวเลขชุดเดียวกับการ์ดด้านล่าง (summarizeRatings)
 */
export function ServiceStars({ ratings, closedCount }: { ratings: RatingRow[]; closedCount: number }) {
  const s = summarizeRatings(ratings, closedCount);
  if (s.average == null) {
    return (
      <div className="nxpb-star none">
        <span className="k">★ ผู้แจ้งให้คะแนน</span>
        <span className="v"><b>—</b></span>
        <span className="c">ยังไม่มีคะแนน{closedCount ? ` · ปิดงานแล้ว ${closedCount} งาน` : ""}</span>
      </div>
    );
  }
  const full = Math.round(s.average);
  return (
    <div className="nxpb-star" role="img" aria-label={`ผู้แจ้งให้คะแนนเฉลี่ย ${s.average.toFixed(1)} จาก 5 ดาว จาก ${s.count} คะแนน`}>
      <span className="k">★ ผู้แจ้งให้คะแนน</span>
      <span className="v">
        <b>{s.average.toFixed(1)}</b>
        <span>{"★".repeat(full)}<s>{"★".repeat(5 - full)}</s></span>
      </span>
      <span className="c">
        จาก {s.count} คะแนน
        {s.responseRate != null ? ` · ${Math.round(s.responseRate * 100)}% ของงานที่ปิด` : ""}
        {s.count < FEW_RATINGS && <> · <em>ยังน้อย</em></>}
      </span>
    </div>
  );
}

/**
 * การ์ด "ความพึงพอใจจากผู้แจ้ง" ในหน้าสถานะของ /performance (แบบ A — docs/mockups/performance-rating.html)
 * แสดงอย่างเดียว ไม่นับเข้าคะแนนรวม/เกรด (ผู้ใช้ตัดสิน 2569-10-28) · สรุปจาก summarizeRatings() เท่านั้น
 * ผู้เรียกใส่ key={employeeId} ให้ตัวกรองช่องรับงานล้างเองเมื่อสลับคน
 */
export function SatisfactionCard({ ratings, closedCount, year }: { ratings: RatingRow[]; closedCount: number; year: number }) {
  const [channel, setChannel] = useState<string | null>(null);
  const s = summarizeRatings(ratings, closedCount);
  const title = (
    <h2><span>ความพึงพอใจจากผู้แจ้ง {year} <small>แสดงอย่างเดียว ไม่นับในคะแนนรวม</small></span></h2>
  );

  if (s.average == null) {
    return (
      <section className="nx-card nx-still nxpb-card">
        {title}
        <div className="nxdm-empty">
          <b>ยังไม่มีผู้แจ้งให้คะแนนในปีนี้</b>
          {closedCount ? `งานที่ปิดหรือส่งมอบแล้ว ${closedCount} งาน · ` : ""}ผู้แจ้งให้คะแนนได้จากลิงก์ติดตามงาน หรือสแกน QR ตอนปิดงาน
        </div>
      </section>
    );
  }

  const max = Math.max(...s.distribution.slice(1));
  const list = ratings.filter((r) => !channel || r.channelKey === channel);
  const shown = list.slice(0, LATEST);
  const channelLabel = s.channels.find((c) => c.key === channel)?.label;

  return (
    <section className="nx-card nx-still nxpb-card nxpb-sat">
      {title}
      <div className="nxpb-sat-sum">
        <div className="nxpb-sat-big">
          <b>{s.average.toFixed(1)}</b>
          <span>/ 5</span>
          <span className="st" aria-hidden="true">{stars(Math.round(s.average))}</span>
          <small>
            จาก {s.count} คะแนน
            {s.responseRate != null && ` · ผู้แจ้งให้คะแนน ${Math.round(s.responseRate * 100)}% ของงานที่ปิดแล้ว (${s.count}/${closedCount})`}
            {s.count < FEW_RATINGS && <> · <em className="few">ยังน้อย ใช้ดูแนวโน้มไม่ได้</em></>}
          </small>
        </div>
        <div className="nxpb-sat-dist" role="img" aria-label={`จำนวนคะแนนแยกตามดาว: ${[5, 4, 3, 2, 1].map((k) => `${k} ดาว ${s.distribution[k]}`).join(", ")}`}>
          {[5, 4, 3, 2, 1].map((k) => (
            <div key={k}>
              <span>{k} ดาว</span>
              <i style={{ "--p": max ? s.distribution[k] / max : 0 } as React.CSSProperties} />
              <b>{s.distribution[k]}</b>
            </div>
          ))}
        </div>
        <div className="nxpb-sat-ch" role="group" aria-label="กรองตามช่องรับงาน">
          <button type="button" aria-pressed={!channel} onClick={() => setChannel(null)}>ทุกช่อง <b>{s.count}</b></button>
          {s.channels.map((c) => (
            <button key={c.key} type="button" aria-pressed={channel === c.key} onClick={() => setChannel(channel === c.key ? null : c.key)}>
              {c.label} <b>{c.average.toFixed(1)}★ · {c.count}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="nxpb-sat-list">
        <h3>คะแนนล่าสุด{channelLabel ? ` · ${channelLabel}` : ""}</h3>
        {shown.map((r) => (
          <div key={`${r.kind}-${r.id}`} className="nxpb-sat-row">
            <span className="st" role="img" aria-label={`${r.rating} จาก 5 ดาว`}>{stars(r.rating)}</span>
            <Link href={hrefOf(r)}><span translate="no">{r.requestNo}</span>&nbsp;· {r.topic}</Link>
            <span className="d">{dateOf(r.ratedAt)}</span>
            {r.comment ? <q>{r.comment}</q> : <span className="nc">ไม่มีความเห็น</span>}
          </div>
        ))}
        {list.length > LATEST && <p className="nxpb-sat-foot">แสดง {LATEST} รายการล่าสุดจากทั้งหมด {list.length} รายการ</p>}
      </div>
      <p className="nxpb-sat-foot">นับเฉพาะงานที่คนนี้เป็นผู้รับผิดชอบ และผู้แจ้งให้คะแนนในปีที่เลือก · ใบที่ผู้แจ้งไม่ได้ให้คะแนนไม่นับเป็นคะแนนต่ำ</p>
    </section>
  );
}
