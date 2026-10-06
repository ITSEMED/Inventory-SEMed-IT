import type { CSSProperties } from "react";
import type { CapaStatus } from "@prisma/client";
import { cn, formatDate } from "@/lib/utils";
import { axisMarks, capaSegment, capaSummary, type BlockerTone } from "@/lib/rca/rca-view.pure";

/** ชิ้นส่วนที่หน้าภาพรวมและหน้าเรื่องของ RCA ใช้ร่วมกัน (ไม่มี state) — CSS อยู่ที่ nx-rca.css */

export const TONE_COLOR: Record<BlockerTone, string> = {
  warn: "var(--nx-warn)",
  crit: "var(--nx-crit)",
  info: "var(--nx-info)",
  ok: "var(--nx-ok)",
  muted: "var(--nx-muted)",
};

/**
 * แกนเวลาการส่งซ่อม — จุดคือวันที่ส่งซ่อม (วันที่ชิดกันรวมเป็นจุดเดียวมีเลขกำกับ) · closedLine = เส้นประบอกวันที่ปิดเรื่องเดิมที่ต้นแกน
 * ข้อความเต็ม (วันที่ทุกครั้ง) อยู่ใน aria-label/title — จุดสีอย่างเดียวไม่ใช่ข้อมูล
 */
export function RcaAxis({ dateKeys, fromKey, toKey, fromLabel, toLabel, closedLine, tone = "warn" }: {
  dateKeys: string[]; fromKey: string; toKey: string; fromLabel: string; toLabel: string; closedLine?: boolean; tone?: "warn" | "crit";
}) {
  const marks = axisMarks(dateKeys, fromKey, toKey);
  const label = dateKeys.length ? `ส่งซ่อม ${dateKeys.map((k) => formatDate(k)).join(", ")}` : "ไม่มีใบซ่อมในช่วงนี้";
  return (
    <div className={cn("nxrc-axis", tone === "crit" && "rec")} role="img" aria-label={label} title={label}>
      <div className="t">
        {closedLine && <s style={{ "--x": "0%" } as CSSProperties} />}
        {marks.map((m, i) => <i key={i} className={m.count > 1 ? "n" : undefined} style={{ "--x": `${m.x.toFixed(1)}%` } as CSSProperties}>{m.count > 1 ? m.count : null}</i>)}
      </div>
      <div className="l"><span>{fromLabel}</span><span>{toLabel}</span></div>
    </div>
  );
}

/** แถบมาตรการ 1 ช่องต่อ 1 ข้อ (ตรวจผลแล้ว / รอตรวจผล / เกินกำหนด / กำลังทำ / รอเริ่ม) + ข้อความสรุปเมื่อ withText */
export function CapaBar({ actions, withText, emptyText }: { actions: { status: CapaStatus; overdue: boolean }[]; withText?: boolean; emptyText?: string }) {
  if (actions.length === 0) return emptyText ? <span className="nxrc-capt none">{emptyText}</span> : null;
  const s = capaSummary(actions);
  const cls = { verified: "verified", await: "await", late: "late", doing: "doing", todo: "" } as const;
  return (
    <>
      <div className="nxrc-caps" role="img" aria-label={s.label} title={s.label}>
        {actions.map((a, i) => <i key={i} className={cls[capaSegment(a)] || undefined} />)}
      </div>
      {withText && <span className={cn("nxrc-capt", s.late && "late")}>{s.text}</span>}
    </>
  );
}

/** ความลึกของสายคำถาม "ทำไม": 1 จุดต่อ 1 ขั้นที่ตอบแล้ว ปลายสายเป็นสี่เหลี่ยมทึบเมื่อสรุปสาเหตุรากแล้ว */
export function WhyDots({ count, hasRootCause }: { count: number; hasRootCause: boolean }) {
  return (
    <div className="nxrc-why" role="img" aria-label={`ถามทำไม ${count} ขั้น ${hasRootCause ? "สรุปสาเหตุรากแล้ว" : "ยังไม่สรุปสาเหตุราก"}`}>
      {Array.from({ length: Math.min(count, 8) }, (_, i) => <i key={i} />)}
      <i className={cn("root", !hasRootCause && "no")} />
      <span>ทำไม {count} ขั้น</span>
    </div>
  );
}
