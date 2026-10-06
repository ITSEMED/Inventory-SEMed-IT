import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { fmtMinutes } from "@/lib/incident-report";
import { impactMinutesNow, incidentBar, responseMinutes, waitMinutesNow, type IncidentState, type IncidentViewRow } from "@/lib/incidents-view";

/** ชิ้นส่วนที่หน้าทะเบียนและหน้ารายละเอียดของเหตุขัดข้องใช้ร่วมกัน (ไม่มี state — ใช้ได้ทั้งฝั่ง server และ client) */

export const STATE_COLOR: Record<IncidentState, string> = {
  restored: "var(--nx-ok)",
  mitigated: "var(--nx-warn)",
  down: "var(--nx-crit)",
};

/**
 * แถบเวลาของเหตุหนึ่งเหตุ: ช่วงผู้ใช้เดือดร้อน (ทึบ มีขีดบอกจุดเริ่มลงมือ) ต่อด้วยช่วงรอผู้ให้บริการ (ลายขีด)
 * สองช่วงนี้ไม่ถูกรวมเป็นเลขเดียว (docs/adr/0019) · เหตุที่ยังไม่จบปลายแถบจาง · ข้อความเต็มอยู่ใน aria-label
 */
export function IncidentBarView({ row, nowMs, scaleMinutes }: { row: IncidentViewRow; nowMs: number; scaleMinutes: number }) {
  const b = incidentBar(row, nowMs, scaleMinutes);
  const response = responseMinutes(row);
  const wait = waitMinutesNow(row, nowMs);
  const label = [
    `ผู้ใช้เดือดร้อน ${fmtMinutes(impactMinutesNow(row, nowMs))}`,
    response != null ? `เริ่มลงมือใน ${fmtMinutes(response)}` : "ยังไม่บันทึกเวลาเริ่มลงมือ",
    wait ? `รอผู้ให้บริการ ${fmtMinutes(wait)}` : null,
    b.state !== "restored" ? "ยังไม่จบ" : null,
  ].filter(Boolean).join(" · ");
  return (
    <div className={cn("nxi-bar", b.state !== "restored" && "live", b.state === "mitigated" && "mit")} role="img" aria-label={label} title={label}
      style={{ "--w": `${Math.max(4, b.width * 100).toFixed(1)}%` } as CSSProperties}>
      <span className="imp" style={{ "--a": b.impact } as CSSProperties}>
        {b.actionAt != null && <s style={{ "--t": `${b.actionAt.toFixed(1)}%` } as CSSProperties} />}
      </span>
      {b.wait > 0 && <span className="wait" style={{ "--b": b.wait } as CSSProperties} />}
    </div>
  );
}

/** เวลา 4 จุดของเหตุ เรียงเป็นเส้นเวลา — จุดที่ยังไม่บันทึกบอกเป็นข้อความ ไม่เว้นว่าง */
export function IncidentPoints({ row }: { row: IncidentViewRow }) {
  const points: { label: string; at: string | null; none: string }[] = [
    { label: "รู้เหตุ", at: row.detLabel, none: "" },
    { label: "เริ่มลงมือ / แจ้งผู้ให้บริการ", at: row.actLabel, none: "ยังไม่บันทึก" },
    { label: "ผู้ใช้กลับมาทำงานได้", at: row.mitLabel, none: row.resMs != null ? "ไม่มีทางเลี่ยง" : "ยังไม่ได้" },
    { label: "ระบบกลับมาปกติจริง", at: row.resLabel, none: "ยังไม่กลับมาปกติ" },
  ];
  return (
    <ol className="nxi-pts">
      {points.map((p) => (
        <li key={p.label} className={p.at ? undefined : "no"}><span>{p.label}</span><time>{p.at ?? p.none}</time></li>
      ))}
    </ol>
  );
}
