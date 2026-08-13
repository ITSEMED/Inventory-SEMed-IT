import Link from "next/link";

export interface AlertMarqueeItem {
  href: string;
  label: string;
  count: number;
}

/** แถบแจ้งเตือนด่วนบนสุดของแดชบอร์ด — เลื่อนอัตโนมัติ หยุดเมื่อ hover/focus (ดูนิยามที่ globals.css) */
export function AlertMarquee({ items }: { items: AlertMarqueeItem[] }) {
  if (items.length === 0) return null;

  // เรนเดอร์ซ้ำหนึ่งชุดเพื่อให้ลูปเลื่อนต่อเนื่องไม่กระตุก (translateX(-50%) พอดีครึ่งความกว้าง)
  const doubled = [...items, ...items];

  return (
    <div className="marquee-wrap" role="region" aria-label="แจ้งเตือนด่วน วางเมาส์ค้างเพื่อหยุดเลื่อน">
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
