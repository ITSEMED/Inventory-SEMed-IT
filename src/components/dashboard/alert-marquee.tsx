"use client";

import { useState } from "react";
import Link from "next/link";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AlertMarqueeItem {
  href: string;
  label: string;
  count: number;
}

/** แถบแจ้งเตือนด่วนบนสุดของแดชบอร์ด — เลื่อนอัตโนมัติ หยุดเมื่อ hover/focus (ดูนิยามที่ globals.css)
 *  บนจอสัมผัสไม่มี hover เลย จึงต้องมีปุ่มหยุด/เล่นแยกจากลิงก์ในแถบ — ไม่ทำให้ทั้งแถบเป็นปุ่มเดียว
 *  เพราะจะไปชนกับการแตะเพื่อไปหน้ารายการ (ดูงานภาคสนามบนแท็บเล็ต/มือถือใน PRODUCT.md) */
export function AlertMarquee({ items }: { items: AlertMarqueeItem[] }) {
  const [paused, setPaused] = useState(false);
  if (items.length === 0) return null;

  // เรนเดอร์ซ้ำหนึ่งชุดเพื่อให้ลูปเลื่อนต่อเนื่องไม่กระตุก (translateX(-50%) พอดีครึ่งความกว้าง)
  const doubled = [...items, ...items];

  return (
    <div
      className={cn("marquee-wrap", paused && "marquee-paused")}
      role="region"
      aria-label="แจ้งเตือนด่วน วางเมาส์ค้างหรือกดปุ่มหยุดเพื่ออ่าน"
    >
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-pressed={paused}
        aria-label={paused ? "เล่นแถบแจ้งเตือนด่วนต่อ" : "หยุดแถบแจ้งเตือนด่วนเพื่ออ่าน"}
        className="marquee-pause-btn"
      >
        {paused ? <Play className="h-3 w-3" aria-hidden="true" /> : <Pause className="h-3 w-3" aria-hidden="true" />}
      </button>
      <div className="marquee-track">
        {doubled.map((item, i) => (
          <Link key={`${item.href}|${item.label}|${i}`} href={item.href} className="marquee-item">
            <span className="marquee-dot" aria-hidden="true" />
            {item.label} <b>{item.count.toLocaleString()}</b>
          </Link>
        ))}
      </div>
    </div>
  );
}
