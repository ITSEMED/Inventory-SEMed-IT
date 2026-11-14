"use client";

import "@/styles/nx-theme.css";
import "./nx-dashboard.css";
import { NxFx } from "@/components/nx/nx-fx";
import Link from "@/components/ui/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { TH_TIME_ZONE } from "@/lib/utils";
import { scoreBand } from "@/lib/data-quality/score";

/**
 * Dashboard ธีมดาร์กมินิมอล (ภาษาภาพเดียวกับหน้า NAS — ขยายไปทั้งแอปทีละหน้า ตัดสินใจ 2569-10-03)
 * ข้อมูลทั้งหมดเตรียมเป็นค่า serialize ได้ที่ page.tsx (server) — ไฟล์นี้มีแต่การแสดงผล + นาฬิกา/นับเลข/สลับความหนาแน่น
 */

export type NxTone = "ok" | "warn" | "crit" | "info";
export type NxDashboardData = {
  name: string | null;
  ticker: { href: string; label: string; count: number; tone: NxTone }[];
  actions: { href: string; label: string; count: number; sub?: string; progress?: number; tone: NxTone }[];
  total: number;
  status: { key: "active" | "spare" | "retired" | "repair" | "lost"; label: string; count: number }[];
  warrantyIn90: number;
  categories: { name: string; value: number; href: string | null }[];
  categoryTotal: number;
  warranty: { assetId: string; title: string; sub: string; days: number; href: string }[];
  movements: { id: number; tag: string; tone: NxTone; title: string; sub: string; at: string; atLabel: string; href: string }[];
  kpi: { year: number; month: number; pass: number; fail: number; empty: number; total: number; problems: { key: string; name: string; status: "fail" | "empty" }[] } | null;
  health: { score: number; issues: number } | null;
  alertCounts: { critical: number; warning: number; info: number };
};

type Density = "bal" | "full";
const DENSITY_KEY = "dashboard:density";
const toneVar = (t: NxTone) => `var(--nx-${t})`;

/** 5 ใบลงไม่เกินแถวเดียว · มากกว่านั้นแบ่งสองแถวใกล้เคียงกัน */
const podColumns = (n: number) => (n <= 5 ? Math.max(n, 1) : Math.ceil(n / 2));
const POD_RANK: Partial<Record<NxTone, number>> = { crit: 0, warn: 1, info: 2 };
/** การ์ดที่ด่วนกว่าขึ้นก่อน · การ์ดที่นับได้ 0 ไปท้ายสุด · ระดับเดียวกันคงลำดับเดิม */
const sortPods = <T extends { count: number; tone: NxTone }>(pods: T[]) =>
  [...pods].sort((a, b) => (a.count > 0 ? POD_RANK[a.tone] ?? 3 : 4) - (b.count > 0 ? POD_RANK[b.tone] ?? 3 : 4));
const fmt = (n: number) => n.toLocaleString("en-US");
const MONTH_TH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];

// ความหนาแน่นจำไว้ในเบราว์เซอร์ (ไม่ใช่ข้อมูลสำคัญ) — อ่านผ่าน useSyncExternalStore กัน hydration mismatch
const densityListeners = new Set<() => void>();
function readDensity(): Density {
  try {
    return localStorage.getItem(DENSITY_KEY) === "full" ? "full" : "bal";
  } catch {
    return "bal";
  }
}
function writeDensity(d: Density) {
  try {
    localStorage.setItem(DENSITY_KEY, d);
  } catch {
    /* โหมดส่วนตัว/บล็อก storage — ใช้ได้แค่รอบนี้ */
  }
  densityListeners.forEach((l) => l());
}
function useDensity(): [Density, (d: Density) => void] {
  const d = useSyncExternalStore(
    (cb) => {
      densityListeners.add(cb);
      return () => densityListeners.delete(cb);
    },
    readDensity,
    () => "bal" as Density,
  );
  return [d, writeDensity];
}

function useClock(everyMs: number) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs);
    const first = setTimeout(() => setNow(new Date()), 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [everyMs]);
  return now;
}

/**
 * ตัวเลขนาฬิกาที่เดินทุกวินาที — แยกเป็นคอมโพเนนต์ใบของตัวเอง ให้ re-render แค่ตรงนี้
 * (เดิม useClock อยู่ใน NxDashboard ทำให้ทั้งหน้า รวมกราฟและตาราง render ใหม่ทุก 1 วินาที)
 */
function LiveTime() {
  const now = useClock(1000);
  const hms = now ? now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: TH_TIME_ZONE }) : "--:--:--";
  return <p className="nxd-time" suppressHydrationWarning>{hms.slice(0, 5)}<span>{hms.slice(5)}</span></p>;
}

function useCountUp(to: number) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = reduce ? 1 : Math.min(1, (t - t0) / 1300);
      setV(Math.round(to * (1 - Math.pow(1 - p, 4))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return v;
}

const STATUS_CLASS = { active: "s-active", spare: "s-spare", retired: "s-retired", repair: "s-repair", lost: "s-lost" } as const;
const STATUS_RING: Record<string, { color: string; glow: boolean }> = {
  active: { color: "var(--nx-inv)", glow: true },
  spare: { color: "rgb(var(--nx-w) / 0.3)", glow: false },
  retired: { color: "rgb(var(--nx-w) / 0.14)", glow: false },
  repair: { color: "var(--nx-warn)", glow: true },
  lost: { color: "var(--nx-crit)", glow: true },
};

/** แบ่งวงแหวนสถานะ — ช่วงเล็กมาก (เช่น 1 จาก 927) ยาวขั้นต่ำพอมองเห็น ตัวเลขจริงอยู่ในรายการ/คำอธิบายเสมอ */
function ringSegments(status: NxDashboardData["status"], total: number) {
  const C = 2 * Math.PI * 80, gap = 4;
  return status
    .filter((s) => s.count > 0)
    .reduce<{ key: string; len: number; off: number; C: number; end: number }[]>((out, s) => {
      const raw = total ? (C * s.count) / total : 0;
      const len = Math.max(3, raw - gap);
      const start = out.length ? out[out.length - 1].end : 0;
      return [...out, { key: s.key, len, off: -start, C, end: start + Math.max(raw, len + gap) }];
    }, []);
}

export function NxDashboard({ data }: { data: NxDashboardData }) {
  const [density, setDensity] = useDensity();
  // คำทักทายกับวันที่เปลี่ยนเป็นชั่วโมง/วัน — ทั้งหน้าเดินทุกนาทีพอ วินาทีอยู่ใน <LiveTime>
  const now = useClock(60_000);
  const shown = useCountUp(data.total);
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);

  const hour = now ? Number(now.toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: TH_TIME_ZONE })) : 9;
  const greet = hour < 5 ? "ดึกแล้ว" : hour < 12 ? "อรุณสวัสดิ์" : hour < 17 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนเย็น";
  const dateStr = now ? now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE }) : " ";

  const pending = data.actions.reduce((a, x) => a + x.count, 0);
  const active = data.status.find((s) => s.key === "active")?.count ?? 0;
  const spare = data.status.find((s) => s.key === "spare")?.count ?? 0;
  const activePct = data.total ? (active / data.total) * 100 : 0;
  const pct = (n: number) => (data.total ? `${((n / data.total) * 100).toFixed(1)}%` : "0%");
  const problemStatus = data.status.filter((s) => (s.key === "lost" || s.key === "repair") && s.count > 0);
  const tickerDur = `${Math.max(30, data.ticker.length * 6)}s`;

  // วงแหวนสถานะ — ช่วงเล็กมาก (เช่น 1 จาก 927) ให้ยาวขั้นต่ำพอมองเห็น ตัวเลขจริงอยู่ในรายการด้านล่างเสมอ
  const ring = ringSegments(data.status, data.total).map((g) => {
    const st = STATUS_RING[g.key];
    return <circle key={g.key} cx={100} cy={100} r={80} fill="none" strokeWidth={14} strokeLinecap="round" strokeDasharray={`${g.len} ${g.C - g.len}`} strokeDashoffset={g.off} transform="rotate(-90 100 100)" style={{ stroke: st.color, filter: st.glow ? `drop-shadow(0 0 6px ${st.color})` : undefined }} />;
  });

  const kpiCaps = data.kpi
    ? [
        ...Array.from({ length: data.kpi.pass }, (_, i) => ({ key: `pass-${i}`, name: "ผ่านเกณฑ์", status: "pass" as const })),
        ...data.kpi.problems.map((p) => ({ key: p.key, name: p.name, status: p.status })),
      ]
    : [];
  const alertTotal = data.alertCounts.critical + data.alertCounts.warning + data.alertCounts.info;

  return (
    <div className={`nxd ${density}`}>
      <div className="nasx">
        <NxFx />
        <div className="nx-wrap" style={{ "--nx-tone": pending > 0 ? "var(--nx-warn)" : "var(--nx-ok)" } as React.CSSProperties}>
          <header className="nxd-head nx-rv" style={{ "--i": 0 } as React.CSSProperties}>
            <div>
              <p className="nxd-hi">{greet}</p>
              <p className="nxd-name">ยินดีต้อนรับ, <b>คุณ{data.name || "ผู้ใช้งาน"}</b></p>
            </div>
            <div className="nxd-clock">
              <LiveTime />
              <div className="nxd-date">
                <span suppressHydrationWarning>{dateStr}</span>
                {pending > 0 && <span className="nx-pill">{fmt(pending)} เรื่องต้องดำเนินการ</span>}
                <span className="nxd-tools" role="group" aria-label="ความหนาแน่นของหน้า">
                  <button type="button" aria-pressed={density === "bal"} onClick={() => setDensity("bal")}>สมดุล</button>
                  <button type="button" aria-pressed={density === "full"} onClick={() => setDensity("full")}>เต็ม</button>
                </span>
              </div>
            </div>
          </header>

          {data.ticker.length > 0 && (
            <nav className="nxd-tick nx-rv" style={{ "--i": 1, "--dur": tickerDur } as React.CSSProperties} aria-label="แจ้งเตือนล่าสุด">
              <div className="nxd-tick-track">
                {[0, 1].map((copy) => (
                  <div key={copy} className="nxd-tick-set" aria-hidden={copy === 1 || undefined}>
                    {data.ticker.map((t) => (
                      <Link key={t.label} href={t.href} tabIndex={copy === 1 ? -1 : undefined} style={{ "--c": toneVar(t.tone) } as React.CSSProperties}>
                        {t.label} <b>{fmt(t.count)}</b>
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            </nav>
          )}

          <section className="nxd-pods nx-rv" style={{ "--i": 1, "--cols": podColumns(data.actions.length) } as React.CSSProperties} aria-label="ต้องดำเนินการ">
            {sortPods(data.actions).map((a) => (
              <Link key={a.href + a.label} href={a.href} className={`nxd-pod c-${a.count > 0 ? a.tone : "ok"}${a.count === 0 ? " zero" : ""}`}>
                <span className="k">{a.label}</span>
                <span className="v">{fmt(a.count)}</span>
                {a.sub && <span className="s">{a.sub}</span>}
                {a.progress != null && <span className="mini" aria-hidden="true"><i style={{ width: `${Math.round(a.progress * 100)}%` }} /></span>}
              </Link>
            ))}
          </section>

          {/* ผู้ใช้สั่ง 2569-10-18: ย้ายขึ้นมาไว้เหนือการ์ดทรัพย์สิน IT ทั้งหมด (เดิมอยู่แถวล่างคู่กับ KPI) */}
          <article className="nx-card nx-rv" id="nxd-h" style={{ "--i": 2 } as React.CSSProperties} aria-labelledby="nxd-c6">
            <h2 id="nxd-c6">สุขภาพข้อมูล &amp; แจ้งเตือน</h2>
            <p className="nx-big">{data.health ? `${data.health.score}%` : "—"}<small>ข้อมูลครบ</small></p>
            <p className="nx-note">{data.health ? `${fmt(data.health.issues)} จุดยังต้องตรวจ · ` : "ตรวจสุขภาพข้อมูลไม่สำเร็จ · "}แจ้งเตือนทั้งหมด {fmt(alertTotal)} รายการ</p>
            <div className="nxd-health">
              <Link href="/health" aria-label={`สุขภาพข้อมูล ${data.health?.score ?? "-"} เปอร์เซ็นต์`}>
                <svg viewBox="0 0 128 128" aria-hidden="true">
                  <circle cx={64} cy={64} r={52} fill="none" strokeWidth={9} style={{ stroke: "rgb(var(--nx-w) / 0.08)" }} />
                  {data.health && (
                    <circle cx={64} cy={64} r={52} fill="none" strokeWidth={9} strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 52 * (data.health.score / 100)} ${2 * Math.PI * 52}`} transform="rotate(-90 64 64)"
                      style={{ stroke: ({ good: "var(--nx-ok)", warn: "var(--nx-warn)", bad: "var(--nx-crit)" } as const)[scoreBand(data.health.score)], filter: "drop-shadow(0 0 6px currentColor)" }} />
                  )}
                  <text x={64} y={70} textAnchor="middle" style={{ fill: "var(--nx-text)", fontSize: 22, fontWeight: 300 }}>{data.health ? `${data.health.score}%` : "—"}</text>
                </svg>
              </Link>
              <div className="nxd-stack">
                {([["critical", "เร่งด่วน", "crit"], ["warning", "เตือน", "warn"], ["info", "งานค้าง", "info"]] as const).map(([k, label, tone]) => (
                  <Link key={k} href="/alerts" className={`c-${tone}`}>
                    <span className="l"><span>{label}</span><b>{fmt(data.alertCounts[k])}</b></span>
                    <span className="t"><i style={{ width: `${alertTotal ? (data.alertCounts[k] / alertTotal) * 100 : 0}%` }} /></span>
                  </Link>
                ))}
              </div>
            </div>
          </article>

          <section className="nx-hero nx-rv" style={{ "--i": 2 } as React.CSSProperties} aria-labelledby="nxd-hk">
            <p className="nx-k" id="nxd-hk">ทรัพย์สิน IT ทั้งหมด</p>
            <p className="nx-num"><b>{fmt(shown)}</b><span>ชิ้น</span></p>
            <p className="nx-sub">ใช้งานอยู่ <b>{fmt(active)}</b> ({pct(active)}) · สำรองรอจ่าย <b>{fmt(spare)}</b> · ประกันหมดใน 90 วัน <b>{fmt(data.warrantyIn90)}</b></p>
            <div className="nxd-seg" role="img" aria-label={data.status.map((s) => `${s.label} ${s.count}`).join(" ")}>
              {data.status.filter((s) => s.count > 0).map((s) => (
                <i
                  key={s.key}
                  className={STATUS_CLASS[s.key]}
                  style={{ flex: Math.max(s.count, data.total * 0.006) }}
                  onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ x: r.left + r.width / 2, y: r.top, text: `${s.label} ${fmt(s.count)} · ${pct(s.count)}` }); }}
                  onMouseLeave={() => setTip(null)}
                />
              ))}
            </div>
            <p className="nxd-legend">
              {data.status.map((s) => (
                <span key={s.key}><i className={STATUS_CLASS[s.key]} />{s.label} <b>{fmt(s.count)}</b></span>
              ))}
            </p>
          </section>

          <div className="nxd-board nx-rv" style={{ "--i": 3 } as React.CSSProperties}>
            <div className="nxd-row2">
              <article className="nx-card" id="nxd-cat" aria-labelledby="nxd-c1">
                <h2 id="nxd-c1">อุปกรณ์ตามประเภท · {data.categories.length} ประเภทแรก</h2>
                <p className="nx-big">{fmt(data.categoryTotal)}<small>เครื่อง</small></p>
                <p className="nx-note">กดแถบเพื่อดูรายการของประเภทนั้น</p>
                <div className="nxd-bars">
                  {data.categories.map((c, i) => {
                    const max = data.categories[0]?.value || 1;
                    const inner = (
                      <>
                        <span title={c.name}>{c.name}</span>
                        <span className="t"><i style={{ width: `${(c.value / max) * 100}%`, "--i": i } as React.CSSProperties} /></span>
                        <b>{fmt(c.value)}</b>
                      </>
                    );
                    return c.href ? <Link key={c.name} href={c.href} className="nxd-bar">{inner}</Link> : <div key={c.name} className="nxd-bar">{inner}</div>;
                  })}
                </div>
              </article>

              <article className="nx-card" id="nxd-st" aria-labelledby="nxd-c2">
                <h2 id="nxd-c2">สถานะอุปกรณ์</h2>
                {problemStatus.length ? (
                  <>
                    <p className="nx-big">{fmt(problemStatus.reduce((n, s) => n + s.count, 0))}<small>เครื่องต้องติดตาม</small></p>
                    <p className="nx-note">{problemStatus.map((s) => `${s.label} ${fmt(s.count)}`).join(" · ")}</p>
                  </>
                ) : (
                  <>
                    <p className="nx-big">ปกติ</p>
                    <p className="nx-note">ไม่มีเครื่องสูญหายหรือส่งซ่อม</p>
                  </>
                )}
                <div className="nxd-ringwrap">
                  <svg viewBox="0 0 200 200" aria-hidden="true">
                    <circle cx={100} cy={100} r={80} fill="none" strokeWidth={14} style={{ stroke: "rgb(var(--nx-w) / 0.05)" }} />
                    {ring}
                  </svg>
                  <div className="nxd-ringc"><b>{Math.round(activePct)}%</b><span>ใช้งานอยู่</span></div>
                </div>
                <div className="nxd-rows">
                  {data.status.map((s) => (
                    <div key={s.key}><i className={STATUS_CLASS[s.key]} /><span>{s.label}</span><b>{fmt(s.count)}</b><em>{pct(s.count)}</em></div>
                  ))}
                </div>
              </article>
            </div>

            <div className="nxd-row2 even">
              <article className="nx-card" id="nxd-w" aria-labelledby="nxd-c3">
                <h2 id="nxd-c3">ประกันใกล้หมด · 90 วันข้างหน้า</h2>
                <p className="nx-big">{fmt(data.warrantyIn90)}<small>{data.warranty[0] ? `เครื่อง · ใกล้สุดอีก ${data.warranty[0].days} วัน` : "เครื่อง"}</small></p>
                {data.warranty.length > 0 && <WarrantyLine items={data.warranty} />}
                {data.warranty.length === 0 ? (
                  <p className="nxd-empty">ไม่มีอุปกรณ์ที่ประกันจะหมดใน 90 วันข้างหน้า</p>
                ) : (
                  <div className="nxd-list">
                    {data.warranty.slice(0, 6).map((w) => {
                      const tone: NxTone = w.days <= 30 ? "crit" : w.days <= 60 ? "warn" : "info";
                      return (
                        <Link key={w.assetId} href={w.href} style={{ "--c": toneVar(tone) } as React.CSSProperties}>
                          <span><b>{w.title}</b><small>{w.sub}</small></span>
                          <span className="nxd-chip">{w.days} วัน</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
                <Link className="nxd-more" href="/alerts">ดูทั้งหมดที่หน้าแจ้งเตือน →</Link>
              </article>

              <article className="nx-card" id="nxd-mv" aria-labelledby="nxd-c4">
                <h2 id="nxd-c4">การเคลื่อนไหวล่าสุด</h2>
                {data.movements.length === 0 ? (
                  <p className="nxd-empty">ยังไม่มีการเคลื่อนไหว</p>
                ) : (
                  <>
                    <p className="nx-big">{data.movements[0].atLabel.split(" ").slice(0, 2).join(" ")}<small>ล่าสุด · {data.movements[0].atLabel.split(" ").slice(-1)[0]} น.</small></p>
                    <ol className="nxd-tl">
                      {data.movements.map((m) => (
                        <li key={m.id} style={{ "--c": toneVar(m.tone) } as React.CSSProperties}>
                          <Link href={m.href}>
                            <span className="row1"><span className="tag">{m.tag}</span><b>{m.title}</b><time dateTime={m.at}>{m.atLabel}</time></span>
                            {m.sub && <small>{m.sub}</small>}
                          </Link>
                        </li>
                      ))}
                    </ol>
                  </>
                )}
                <Link className="nxd-more" href="/reports/executive">ดูประวัติทั้งหมด →</Link>
              </article>
            </div>

            <div className="nxd-row2 solo">
              <article className="nx-card" id="nxd-kpi" aria-labelledby="nxd-c5">
                <h2 id="nxd-c5">KPI เดือน{data.kpi ? `${MONTH_TH[data.kpi.month - 1]} ${data.kpi.year + 543}` : "นี้"}</h2>
                {data.kpi ? (
                  <>
                    <p className="nx-big">{data.kpi.pass}<small>จาก {data.kpi.total} ผ่าน{data.kpi.empty ? ` · ยังไม่กรอก ${data.kpi.empty}` : ""}</small></p>
                    <p className="nx-note">แคปซูลเต็มคือผ่าน · สีแดงคือไม่ถึงเป้า · เส้นประคือยังไม่กรอก</p>
                    <div className="nxd-kpi">
                      {kpiCaps.map((k) => {
                        const body = (
                          <>
                            <span className="cap"><i /></span>
                            <span>{k.name}</span>
                            <em>{k.status === "pass" ? "ผ่าน" : k.status === "fail" ? "ไม่ถึงเป้า" : "ยังไม่กรอก"}</em>
                          </>
                        );
                        return k.status === "pass" ? (
                          <div key={k.key} className="nxd-k pass">{body}</div>
                        ) : (
                          <Link key={k.key} href={`/kpi/${k.key}?year=${data.kpi!.year}`} className={`nxd-k ${k.status}`}>{body}</Link>
                        );
                      })}
                    </div>
                    <p className="nx-lgd"><span><i className="nx-dp" />ผ่าน</span><span><i style={{ background: "var(--nx-crit)" }} />ไม่ถึงเป้า</span><span><i style={{ border: "1px dashed rgb(var(--nx-w) / 0.45)" }} />ยังไม่กรอก</span></p>
                  </>
                ) : (
                  <p className="nxd-empty">โหลดสรุป KPI ไม่สำเร็จ — ดูที่หน้า KPI</p>
                )}
                <Link className="nxd-more" href="/kpi">ดูภาพรวม KPI →</Link>
              </article>
            </div>
          </div>
        </div>
      </div>
      {tip && <div className="nxd-tip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  );
}

/** เส้นเวลา 0–90 วัน รวมจุดตามวันหมดประกัน (วันเดียวกันรวมเป็นจุดเดียว + จำนวน) */
function WarrantyLine({ items }: { items: { days: number }[] }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [w, setW] = useState(520);
  useEffect(() => {
    if (!box) return;
    const ro = new ResizeObserver(([e]) => {
      const x = Math.round(e.contentRect.width);
      if (x > 0) setW(x);
    });
    ro.observe(box);
    return () => ro.disconnect();
  }, [box]);
  const W = Math.max(260, w), m = 14, X = (d: number) => m + (Math.min(90, Math.max(0, d)) / 90) * (W - 2 * m);
  const groups = new Map<number, number>();
  items.forEach((i) => groups.set(i.days, (groups.get(i.days) ?? 0) + 1));
  const first = items[0];
  return (
    <div ref={setBox}>
      <svg className="nx-chart" viewBox={`0 0 ${W} 96`} role="img" aria-label="วันหมดประกันในอีก 90 วัน">
        <rect x={X(0)} y={34} width={X(30) - X(0)} height={22} rx={11} style={{ fill: "var(--nx-crit)", fillOpacity: 0.1 }} />
        <path className="nx-cgrid" d={`M${m} 45H${W - m}`} style={{ strokeWidth: 2 }} />
        {[...groups.entries()].map(([d, n]) => {
          const c = d <= 30 ? "var(--nx-crit)" : d <= 60 ? "var(--nx-warn)" : "var(--nx-info)";
          return (
            <g key={d}>
              <circle cx={X(d)} cy={45} r={6 + Math.min(8, n * 1.5)} style={{ fill: c, fillOpacity: 0.15 }} />
              <circle cx={X(d)} cy={45} r={5} style={{ fill: c }} />
            </g>
          );
        })}
        {first && <text className="nx-crosst" x={X(first.days) + 14} y={28}>{groups.get(first.days)} เครื่อง · อีก {first.days} วัน</text>}
        {[0, 30, 60, 90].map((d) => (
          <text key={d} className="nx-ax" x={X(d)} y={84} textAnchor={d === 0 ? "start" : d === 90 ? "end" : "middle"} style={d === 0 ? { fill: "var(--nx-text)" } : undefined}>{d === 0 ? "วันนี้" : `${d} วัน`}</text>
        ))}
      </svg>
    </div>
  );
}
