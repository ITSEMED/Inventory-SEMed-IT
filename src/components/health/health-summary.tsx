import { Tag } from "@/components/settings/nx-data-parts";

const BAND_LABEL: Record<string, string> = { good: "ดี", warn: "ควรปรับปรุง", bad: "ต้องแก้ด่วน" };
const BAND_TONE = { good: "ok", warn: "warn", bad: "bad" } as const;
const BAND_CLS = { good: "nxrt-ok", warn: "nxrt-warn", bad: "nxrt-crit" } as const;

/** สรุปคะแนนสุขภาพข้อมูล (ธีม nx) — การ์ดจำนวนปัญหากดแล้วเลื่อนไปหมวดนั้น (#sev-…) */
export function HealthSummary({
  score, band, counts,
}: {
  score: number;
  band: "good" | "warn" | "bad";
  counts: { critical: number; warning: number; info: number };
}) {
  const chips = [
    { key: "critical", label: "รุนแรง", n: counts.critical, tone: "bad" },
    { key: "warning", label: "เตือน", n: counts.warning, tone: "warn" },
    { key: "info", label: "ควรเก็บให้ครบ", n: counts.info, tone: "info" },
  ] as const;

  return (
    <div className="nxdm-tiles" style={{ "--n": 4 } as React.CSSProperties}>
      <div className="nx-card nx-still nxdm-tile">
        <h3>สุขภาพข้อมูล</h3>
        <strong className={BAND_CLS[band]}>{score}%</strong>
        <Tag tone={BAND_TONE[band]}>{BAND_LABEL[band]}</Tag>
      </div>
      {chips.map((c) => (
        <a key={c.key} href={`#sev-${c.key}`} className="nx-card nx-still nxdm-tile nxhl-jump" aria-label={`${c.label} ${c.n.toLocaleString()} รายการ — ไปที่หมวดนี้`}>
          <h3><Tag tone={c.tone}>{c.label}</Tag></h3>
          <strong>{c.n.toLocaleString()}<span>รายการ</span></strong>
        </a>
      ))}
    </div>
  );
}
