"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { DESIGN_STATUS_META } from "@/lib/design/status";
import { DESIGN_NEXT, DESIGN_TONE, dayDiff, dueInfo, isOpenDesignStatus, type DesignRow } from "@/lib/design/view";
import { useDesignActions, type DesignStaff } from "./design-actions";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-design.css";

const STAGES: readonly { key: string; label: string; match: (r: DesignRow) => boolean }[] = [
  { key: "open", label: "ยังไม่ส่ง", match: (r) => isOpenDesignStatus(r.status) },
  { key: "new", label: "รอรับงาน", match: (r) => r.status === "new" },
  { key: "doing", label: "กำลังทำ", match: (r) => r.status === "accepted" || r.status === "in_progress" },
  { key: "waiting_info", label: "หยุดรอข้อมูล", match: (r) => r.status === "waiting_info" },
  { key: "review", label: "รอผู้ขอตรวจ", match: (r) => r.status === "review" },
  { key: "delivered", label: "ส่งแล้ว", match: (r) => r.status === "delivered" },
  { key: "cancelled", label: "ยกเลิก", match: (r) => r.status === "cancelled" },
];
const PAGE = 20;
const TONE_VAR = { crit: "var(--nx-crit)", warn: "var(--nx-warn)", ok: "var(--nx-ok)", "": "var(--nx-info)" } as const;

export function StatusBadge({ status }: { status: DesignRow["status"] }) {
  return (
    <span className="nxr-st" style={{ "--c": DESIGN_TONE[status] } as CSSProperties}>
      <span className="nxr-dot" aria-hidden="true" />{DESIGN_STATUS_META[status].label}
    </span>
  );
}

export function DesignListView({ rows, staff, currentEmail, todayKey, canEdit }: {
  rows: DesignRow[]; staff: DesignStaff[]; currentEmail: string | null; todayKey: string; canEdit: boolean;
}) {
  const router = useRouter();
  const { run, busyId, dialogs } = useDesignActions({ staff, currentEmail });
  const [stage, setStage] = useState("open");
  const [mine, setMine] = useState(false);
  const [lateOnly, setLateOnly] = useState(false);
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);

  const open = useMemo(() => rows.filter((r) => isOpenDesignStatus(r.status)), [rows]);
  const late = open.filter((r) => r.late);
  const fresh = open.filter((r) => r.status === "new");
  const waiting = open.filter((r) => r.status === "waiting_info");
  const mineCount = currentEmail ? open.filter((r) => r.assignedToEmail === currentEmail).length : 0;

  const visible = useMemo(() => {
    const match = STAGES.find((s) => s.key === stage)!.match;
    const needle = q.trim().toLowerCase();
    return rows
      .filter(match)
      .filter((r) => !mine || r.assignedToEmail === currentEmail)
      .filter((r) => !lateOnly || r.late)
      .filter((r) => !needle || `${r.requestNo} ${r.title} ${r.workType} ${r.requesterName} ${r.department ?? ""} ${r.assigneeName ?? ""}`.toLowerCase().includes(needle))
      .sort((a, b) => {
        const ao = isOpenDesignStatus(a.status), bo = isOpenDesignStatus(b.status);
        if (ao !== bo) return ao ? -1 : 1;
        // งานค้าง: กำหนดส่งใกล้สุดก่อน (ยังไม่ยืนยันใช้วันที่ผู้ขออยากได้) · งานที่จบแล้ว: ใหม่สุดก่อน
        return ao ? (a.dueKey ?? a.requestedKey).localeCompare(b.dueKey ?? b.requestedKey) : b.createdAt.localeCompare(a.createdAt);
      });
  }, [rows, stage, mine, lateOnly, q, currentEmail]);
  const page = visible.slice(0, shown);
  const reset = () => setShown(PAGE);

  return (
    <div className="nxr nxg">
      <div className="nxr-wrap nx-enter">
        <div className="nxr-sum">
          <div className={cn("nxr-hero", late.length > 0 && "crit")}>
            <b>{open.length}</b>
            <div>
              <strong>งานที่ยังไม่ส่ง</strong>
              <span>{late.length > 0 ? `เลยกำหนดส่ง ${late.length} งาน` : "ไม่มีงานเลยกำหนด"} · รอรับงาน {fresh.length} · หยุดรอข้อมูล {waiting.length}</span>
            </div>
          </div>
          <div className="nxg-tools">
            {currentEmail && (
              <button type="button" className="nxr-chip nxg-chip" aria-pressed={mine} onClick={() => { setMine(!mine); reset(); }}>งานของฉัน<i>{mineCount}</i></button>
            )}
            <button type="button" className={cn("nxr-chip nxg-chip", late.length > 0 && "alert")} aria-pressed={lateOnly} onClick={() => { setLateOnly(!lateOnly); reset(); }}>เลยกำหนดส่ง<i>{late.length}</i></button>
            <label className="nxg-search">
              <span className="nx-sr">ค้นหางานกราฟิก</span>
              <Search aria-hidden="true" />
              <input type="search" value={q} onChange={(e) => { setQ(e.target.value); reset(); }} placeholder="ค้นหา เลขที่ ชื่องาน ผู้ขอ" />
            </label>
          </div>
        </div>

        <section className="nx-card nxg-axis" aria-labelledby="nxg-axh">
          <div className="nxg-axh">
            <h2 id="nxg-axh">กำหนดส่ง 14 วันข้างหน้า</h2>
            <span>1 จุด = 1 งาน · ยังไม่ยืนยันวันส่ง <b>{fresh.length}</b> งาน</span>
          </div>
          <DueAxis rows={open} todayKey={todayKey} />
          <div className="nxg-lgd">
            <span><i style={{ "--c": "var(--nx-crit)" } as CSSProperties} />เลยกำหนด</span>
            <span><i style={{ "--c": "var(--nx-warn)" } as CSSProperties} />ครบกำหนดวันนี้ พรุ่งนี้ หรือนาฬิกาหยุด</span>
            <span><i style={{ "--c": "var(--nx-info)" } as CSSProperties} />ยังอยู่ในกำหนด</span>
          </div>
        </section>

        <div className="nxg-stages" role="group" aria-label="ขั้นของงาน">
          {STAGES.map((s) => (
            <button key={s.key} type="button" className="nxr-chip nxg-chip" aria-pressed={stage === s.key} onClick={() => { setStage(s.key); reset(); }}>
              {s.label}<i>{rows.filter(s.match).length}</i>
            </button>
          ))}
        </div>

        <div className="nxg-tblw">
          {page.length === 0 ? (
            <div className="nxg-empty">
              {rows.length === 0 ? "ยังไม่มีงานกราฟิก · งานจะเข้ามาเมื่อมีคนส่งแบบฟอร์มขอสั่งทำกราฟิก" : "ไม่มีงานที่ตรงกับตัวกรองนี้"}
            </div>
          ) : (
            <>
              <table className="nxg-tbl">
                <thead>
                  <tr>
                    <th className="w-job">งาน</th><th className="w-who">ผู้ขอ</th><th className="w-asg">ผู้รับผิดชอบ</th>
                    <th className="w-st">สถานะ</th><th className="w-due">กำหนดส่ง</th>
                    <th className="w-act"><span className="nx-sr">ขั้นถัดไป</span></th>
                  </tr>
                </thead>
                <tbody>
                  {page.map((r) => {
                    const di = dueInfo(r);
                    const next = DESIGN_NEXT[r.status][0];
                    return (
                      <tr key={r.id} onClick={() => router.push(`/design/${r.id}`)}>
                        <td className="c-job">
                          <div className="nxg-job">
                            <b><Link href={`/design/${r.id}`} onClick={(e) => e.stopPropagation()}>{r.title}</Link></b>
                            <span>
                              <code translate="no">{r.requestNo}</code>
                              <span className="nxr-tag">{r.workType}</span>
                              {r.attachmentCount > 0 && <span className="nxr-tag">ไฟล์อ้างอิง {r.attachmentCount}</span>}
                              {r.rating != null && <span className="nxr-tag rate" aria-label={`ผู้ขอให้คะแนน ${r.rating} จาก 5 ดาว`}>★ {r.rating}/5</span>}
                            </span>
                          </div>
                        </td>
                        <td className="c-who"><span className="k">ผู้ขอ</span><div className="nxg-2"><span>{r.requesterName}</span>{r.department && <small>{r.department}</small>}</div></td>
                        <td className="c-asg"><span className="k">ผู้รับผิดชอบ</span>{r.assigneeName ? <div className="nxg-2"><span>{r.assigneeName}</span></div> : <span className="nxg-none">ยังไม่มี</span>}</td>
                        <td className="c-st"><span className="k">สถานะ</span><StatusBadge status={r.status} /></td>
                        <td className="c-due">
                          <span className="k">กำหนดส่ง</span>
                          <div className="nxg-2">
                            <span>{r.dueKey ? formatDate(r.dueKey) : <span className="nxg-none">ยังไม่ยืนยัน</span>}</span>
                            {r.dueKey ? (di.text && <small className={di.tone || undefined}>{di.text}</small>) : isOpenDesignStatus(r.status) && <small>ขอไว้ {formatDate(r.requestedKey)}</small>}
                          </div>
                        </td>
                        <td className="c-act" onClick={(e) => e.stopPropagation()}>
                          {canEdit && next && (
                            <button type="button" className="nxr-btn" disabled={busyId === r.id} onClick={() => run(next.key, r)}>{next.short}</button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="nxg-foot">
                <span>แสดง {page.length} จาก {visible.length} งาน</span>
                {visible.length > page.length
                  ? <button type="button" className="nxr-btn" onClick={() => setShown(shown + PAGE)}>แสดงเพิ่ม</button>
                  : <span>งานค้างเรียงตามกำหนดส่งใกล้สุดก่อน</span>}
              </div>
            </>
          )}
        </div>
      </div>
      {dialogs}
    </div>
  );
}

/** เส้นกำหนดส่ง: ย้อนหลัง 4 วัน + ข้างหน้า 14 วัน · วัดความกว้างจริงแล้ววาด 1:1 (DESIGN.md §15 — viewBox ตายตัวทำให้ตัวหนังสือถูกย่อ) */
function DueAxis({ rows, todayKey }: { rows: DesignRow[]; todayKey: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const BACK = 4, FWD = 14, N = BACK + FWD, H = 92, Y = 44, PAD = 8;
  const step = w > 0 ? (w - PAD * 2) / N : 0;
  const today = new Date(`${todayKey}T00:00:00Z`);
  const days = Array.from({ length: N }, (_, i) => new Date(today.getTime() + (i - BACK) * 86_400_000));
  const stack = new Map<number, number>();
  const dots = rows.filter((r) => r.dueKey).flatMap((r) => {
    const k = dayDiff(r.dueKey!, todayKey);
    if (k < -BACK || k >= FWD) return [];
    const level = stack.get(k) ?? 0;
    stack.set(k, level + 1);
    return [{ r, k, level, di: dueInfo(r) }];
  });
  const hidden = rows.filter((r) => r.dueKey && (dayDiff(r.dueKey, todayKey) < -BACK || dayDiff(r.dueKey, todayKey) >= FWD)).length;
  const tx = PAD + BACK * step + step / 2;

  return (
    <>
      <div className="nxg-ax" ref={ref}>
        {w >= 120 && (
          <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`เส้นกำหนดส่งงาน 14 วันข้างหน้า มี ${dots.length} งาน`}>
            <rect className="late" x={PAD} y={Y - 30} width={BACK * step} height={60} rx={10} />
            {days.map((d, i) => {
              const x = PAD + i * step;
              return (
                <g key={i}>
                  {d.getUTCDay() === 0 && <rect className="off" x={x} y={Y - 30} width={step} height={60} />}
                  <line className="tick" x1={x} x2={x} y1={Y - 5} y2={Y + 5} />
                  {(step > 30 || i % 2 === 0) && <text x={x + step / 2} y={H - 4} textAnchor="middle">{d.getUTCDate()}</text>}
                </g>
              );
            })}
            <line className="line" x1={PAD} x2={w - PAD} y1={Y} y2={Y} />
            <line className="today" x1={tx} x2={tx} y1={Y - 34} y2={Y + 14} />
            <text className="t" x={tx} y={Y - 38} textAnchor="middle">วันนี้</text>
            {dots.map(({ r, k, level, di }) => {
              const c = TONE_VAR[di.tone];
              return (
                <a key={r.id} href={`/design/${r.id}`} aria-label={`${r.title} กำหนดส่ง ${formatDate(r.dueKey)} ${di.text}`}>
                  <title>{`${r.title} · ${formatDate(r.dueKey)} · ${di.text}`}</title>
                  <circle cx={PAD + (k + BACK) * step + step / 2} cy={Y - level * 17} r={7} style={{ fill: c, filter: `drop-shadow(0 0 6px ${c})` }} />
                </a>
              );
            })}
          </svg>
        )}
      </div>
      {hidden > 0 && <p className="nx-note">อีก {hidden} งานมีกำหนดส่งนอกช่วงที่แสดง ดูได้ในตารางด้านล่าง</p>}
    </>
  );
}
