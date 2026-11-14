import Link from "@/components/ui/link";
import type { ReactNode } from "react";
import { countedPercent } from "@/lib/stocktake/stocktake-view.pure";

/**
 * การ์ดความคืบหน้าของรอบตรวจนับ (ธีม nx แบบ A — docs/mockups/stocktake-nx-minimal.html)
 * ใช้ทั้งหน้ารายการรอบ (ช่องตัวเลขเป็นลิงก์ไปหน้ารอบ) และหน้ารอบ (ช่องตัวเลขเป็นตัวกรองของตาราง)
 * ไฟล์นี้ไม่มี "use client" — หน้ารายการเรียกจาก server ได้ตรง ๆ ส่วนหน้ารอบส่ง onView มาจากฝั่ง client
 */

export type StocktakeView = "pending" | "mismatch" | "unreg";

export type StocktakeTotals = { expected: number; counted: number; mismatch: number; unregistered: number };

/** แถบซ้อนสี: นับแล้วตรง · นับแล้วตำแหน่งไม่ตรง · ที่เหลือ = ยังไม่นับ (สีมีคำอธิบายกำกับในการ์ดเสมอ) */
export function StocktakeBar({ counted, mismatch, expected }: { counted: number; mismatch: number; expected: number }) {
  const ok = Math.max(counted - mismatch, 0);
  const w = (n: number) => `${expected > 0 ? (n / expected) * 100 : 0}%`;
  return (
    <div className="nxst-bar" role="img" aria-label={`นับแล้วตำแหน่งตรง ${ok} ตำแหน่งไม่ตรง ${mismatch} ยังไม่นับ ${Math.max(expected - counted, 0)}`}>
      <i className="ok" style={{ width: w(ok) }} />
      <i className="mm" style={{ width: w(mismatch) }} />
    </div>
  );
}

export function StocktakeProgressCard({
  title, open, totals, note, pendingLabel, hrefFor, view, onView, children,
}: {
  title: string;
  open: boolean;
  totals: StocktakeTotals;
  /** ข้อความท้ายบรรทัดตัวเลข เช่น "เปิดมา 50 วัน" หรือ "ตัวเลข ณ วันปิดรอบ" */
  note?: string;
  /** ระหว่างรอบ = "ยังไม่นับ" · ปิดรอบแล้ว = "หาไม่เจอ" */
  pendingLabel: string;
  /** ส่งมา = ช่องตัวเลขเป็นลิงก์ */
  hrefFor?: (v: StocktakeView) => string;
  /** ส่งมาคู่กับ onView = ช่องตัวเลขเป็นตัวกรอง */
  view?: StocktakeView | null;
  onView?: (v: StocktakeView) => void;
  children?: ReactNode;
}) {
  const pct = countedPercent(totals.counted, totals.expected);
  const stats: { key: StocktakeView; cls: string; n: number; label: string }[] = [
    { key: "pending", cls: "", n: Math.max(totals.expected - totals.counted, 0), label: pendingLabel },
    { key: "mismatch", cls: " mm", n: totals.mismatch, label: "ตำแหน่งไม่ตรง" },
    { key: "unreg", cls: " un", n: totals.unregistered, label: "ไม่มีในระบบ" },
  ];
  return (
    <section className="nx-card nxst-prog">
      <div className="nxst-pt">
        <h2>{title}</h2>
        <span className="nx-pill" style={open ? undefined : { ["--nx-tone" as string]: "var(--nx-muted)" }}>{open ? "กำลังนับ" : "ปิดรอบแล้ว"}</span>
      </div>
      <div className="nxst-fig">
        <b>{totals.counted.toLocaleString()}</b>
        <span>/ {totals.expected.toLocaleString()} เครื่อง</span>
        <em>{pct}%{note ? ` · ${note}` : ""}</em>
      </div>
      <StocktakeBar counted={totals.counted} mismatch={totals.mismatch} expected={totals.expected} />
      <div className="nx-lgd" style={{ marginTop: 0 }}>
        <span><i style={{ background: "var(--nx-ok)" }} />นับแล้ว ตำแหน่งตรง</span>
        <span><i style={{ background: "var(--nx-warn)" }} />นับแล้ว ตำแหน่งไม่ตรง</span>
        <span><i className="nx-dd" />{pendingLabel}</span>
      </div>
      <div className="nxst-stats">
        {stats.map((s) =>
          hrefFor ? (
            <Link key={s.key} href={hrefFor(s.key)} className={`nxst-stat${s.cls}`}>
              <b>{s.n.toLocaleString()}</b><span>{s.label}</span>
            </Link>
          ) : (
            <button key={s.key} type="button" className={`nxst-stat${s.cls}`} aria-pressed={view === s.key} onClick={() => onView?.(s.key)}>
              <b>{s.n.toLocaleString()}</b><span>{s.label}</span>
            </button>
          ),
        )}
      </div>
      {children}
    </section>
  );
}
