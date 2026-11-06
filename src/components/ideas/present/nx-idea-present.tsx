"use client";

import { Select } from "@/components/ui/select";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowDown, ArrowLeft, BarChart3, ChevronLeft, ChevronRight, LayoutGrid, Lightbulb, Maximize, Moon, MousePointerClick, Star, Sun, Table2, TrendingUp, Users, X,
} from "lucide-react";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-requests.css";
import "./nx-idea-present.css";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";
import { IDEA_SYSTEM_TAG_LABEL } from "@/lib/idea/status";
import {
  FY_MONTHS, NO_DEPT, PRESENT_STATUS_LABEL, TH_MONTHS_SHORT, buildIdeaReport, canShow, cumulative, deptButterfly, drillRows, featuredIdeas, fiscalYearSpan,
  presentStatus, presentStatuses, shortThaiDate,
  type Audience, type Drill, type IdeaReportProject, type IdeaReportRow, type PresentStatus,
} from "@/lib/idea/report.pure";
import type { IdeaSystemTag } from "@prisma/client";

const PST: Record<string, string> = { pending: "รอเริ่ม", in_progress: "กำลังทำ", done: "เสร็จแล้ว", delayed: "ล่าช้า" };
const TAGS: IdeaSystemTag[] = ["his", "crm", "other"];
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
const css = (v: Record<string, string | number>) => v as React.CSSProperties;
const subscribeNever = () => () => {};

type Panel = null | { k: "list"; f: Drill; title: string } | { k: "idea"; id: number; back: Panel } | { k: "project"; id: number; back: Panel } | { k: "table" };
type Slide = { key: string; title: string; idea?: boolean; body: () => React.ReactNode; table: () => { cols: string[]; rows: (string | number)[][] } };

/** ตัวเลขนับขึ้นตอนเข้าสไลด์ (ปิดเมื่อเครื่องตั้งลดการเคลื่อนไหว) */
function CountUp({ value }: { value: number }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / 900); el.textContent = String(Math.round(value * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span ref={ref} className="num">{value}</span>;
}

function Ring({ p }: { p: IdeaReportProject }) {
  const C = 2 * Math.PI * 44;
  return (
    <span className="nxib-ring" data-ps={p.status}>
      <svg viewBox="0 0 104 104" aria-hidden="true">
        <circle className="bg" r="44" cx="52" cy="52" />
        <circle className="v" r="44" cx="52" cy="52" strokeDasharray={`${(p.resultPct / 100) * C} ${C}`} />
        {p.planPct > 0 && <circle className="pl" r="44" cx="52" cy="52" strokeDasharray={`2.5 ${C}`} strokeDashoffset={-((p.planPct / 100) * C) + 1.25} />}
      </svg>
      <b>{p.resultPct}%</b>
    </span>
  );
}

/**
 * โหมดนำเสนอไอเดีย — แบบ B "ห้องข้อมูลเล่าเรื่อง" (docs/mockups/ideas-present-b.html) · อ่านอย่างเดียว
 * ทุกกราฟกดเจาะดูรายการจริงได้ (แผงขวา) · ปุ่ม "ตาราง"/คีย์ D = ตัวเลขชุดเดียวกับกราฟ · ผู้ชม พนักงาน/ผู้บริหาร ตามกติกาใน report.pure.ts
 */
export function NxIdeaPresent({ fy, years, rows, started, presenter, dateText, qrSrc, qrUrl, exitHref, fontVars }: {
  fy: number; years: number[]; rows: IdeaReportRow[]; started: number; presenter: string | null; dateText: string;
  qrSrc: string | null; qrUrl: string; exitHref: string; fontVars: string;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(subscribeNever, () => true, () => false);
  const [aud, setAud] = React.useState<Audience>("staff");
  const [index, setIndex] = React.useState(0);
  const [panel, setPanel] = React.useState<Panel>(null);
  const [q, setQ] = React.useState("");
  const [toc, setToc] = React.useState(false);
  const [bare, setBare] = React.useState(false);
  const tipRef = React.useRef<HTMLDivElement>(null);
  const touchX = React.useRef<number | null>(null);

  const report = React.useMemo(() => buildIdeaReport(rows), [rows]);
  const exec = aud === "exec";
  const sts = presentStatuses(aud);
  const stCount = (s: PresentStatus) => rows.filter((r) => presentStatus(r.status, aud) === s).length;
  const feat = React.useMemo(() => featuredIdeas(report, rows, aud), [report, rows, aud]);
  const byId = React.useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  const openList = (f: Drill, title: string) => { setQ(""); setPanel({ k: "list", f, title }); };
  const openIdea = (id: number) => setPanel((p) => ({ k: "idea", id, back: p && p.k === "list" ? p : null }));
  const openProject = (id: number) => setPanel((p) => ({ k: "project", id, back: p && p.k === "list" ? p : null }));

  /* ───── สไลด์ ───── */
  const total = report.total;
  // เป็นฟังก์ชันธรรมดา ไม่ใช่คอมโพเนนต์ — ประกาศคอมโพเนนต์ใน render จะได้ชนิดใหม่ทุกครั้ง แล้วตัวเลขนับขึ้นเล่นซ้ำทุกครั้งที่เปิดแผง
  const Hd = ({ eye, children, hint = true }: { eye: string; children: React.ReactNode; hint?: boolean }) => (
    <header className="nxib-hd">
      <div><p className="nxib-eye">{eye}</p><h2 className="nxib-h1">{children}</h2></div>
      {hint && total > 0 && <span className="nxib-hint"><MousePointerClick aria-hidden="true" />กดชิ้นในกราฟเพื่อดูรายการจริง</span>}
    </header>
  );
  const empty = <p className="nxib-empty">ยังไม่มีไอเดียที่ส่งเข้ามาในปีงบ {fy}</p>;

  const slides: Slide[] = [];
  slides.push({
    key: "cover", title: "ปก",
    body: () => (
      <div className="nxib-slide nxib-cover">
        <div>
          <h1><small>ไอเดียปรับปรุงพัฒนาระบบ · ปีงบประมาณ {fy}</small><span>จากปัญหาหน้างาน</span> <span className="nxib-grad">สู่ระบบที่ดีขึ้น</span></h1>
          <div className="nxib-who">{presenter && <span>นำเสนอโดย <b>{presenter}</b></span>}<span>{dateText}</span><span>{fiscalYearSpan(fy)}</span></div>
          <p className="nxib-keys"><span><kbd>←</kbd> <kbd>→</kbd> เปลี่ยนหน้า</span><span><kbd>D</kbd> ตารางข้อมูล</span><span><kbd>G</kbd> สารบัญ</span><span><kbd>F</kbd> เต็มจอ</span><span><kbd>H</kbd> ซ่อนแถบ</span><span><kbd>Esc</kbd> ปิดแผง</span></p>
        </div>
        <dl className="nxib-kpis">
          <div className="nxib-kpi" style={css({ "--c": "var(--nx-c1)" })}><dt>ไอเดียที่ส่งเข้ามา</dt><dd><CountUp value={total} /><small>เรื่อง</small></dd><p>จาก {report.proposers.length} แผนก</p></div>
          <div className="nxib-kpi" style={css({ "--c": "var(--nx-c7)" })}><dt>กลายเป็นโครงการ</dt><dd><CountUp value={report.promoted} /><small>เรื่อง</small></dd><p>{exec ? (report.promotionRate == null ? "ยังไม่มีเรื่องที่ตัดสิน" : `อัตรายกเป็นโครงการ ${report.promotionRate}%`) : "กำลังทำและทำเสร็จแล้ว"}</p></div>
          <div className="nxib-kpi" style={css({ "--c": "var(--nx-c4)" })}><dt>ครั้งที่มีคนเจอเหมือนกัน</dt><dd><CountUp value={report.supportTotal} /><small>ครั้ง</small></dd><p>จาก {report.supportPeople} คน</p></div>
          <div className="nxib-kpi" style={css({ "--c": "var(--nx-c3)" })}><dt>ยังเปิดพิจารณาอยู่</dt><dd><CountUp value={report.open} /><small>เรื่อง</small></dd><p>ใหม่ · กำลังพิจารณา · พักไว้</p></div>
        </dl>
      </div>
    ),
    table: () => ({ cols: ["ตัวเลข", "ค่า"], rows: [["ไอเดียที่ส่งเข้ามา", total], ["กลายเป็นโครงการ", report.promoted], ["ครั้งที่มีคนเจอเหมือนกัน", report.supportTotal], ["คนที่เจอเหมือนกัน (ไม่ซ้ำ)", report.supportPeople], ["ยังเปิดพิจารณาอยู่", report.open]] }),
  });

  slides.push({
    key: "status", title: "ไอเดียไปถึงไหนแล้ว",
    body: () => {
      const C = 2 * Math.PI * 80; let acc = 0;
      const decidedPct = pct(report.decided, total);
      return (
        <div className="nxib-slide">
          {Hd({ eye: `สถานะ ณ วันนี้ · ปีงบ ${fy}`, children: <>{total ? <><em>{decidedPct}%</em> ของไอเดีย{exec ? "ตัดสินแล้ว" : "ได้คำตอบแล้ว"} — {report.promoted} เรื่องกลายเป็นโครงการ</> : "ยังไม่มีไอเดียในปีงบนี้"}</> })}
          {total ? (
            <div className="nxib-two">
              <section className="nxib-panel"><h2>สัดส่วนตามสถานะ <small>{total} เรื่อง</small></h2>
                <div className="nxib-donutw">
                  <div className="nxib-donut">
                    <svg viewBox="0 0 200 200" role="img" aria-label={sts.map((s) => `${PRESENT_STATUS_LABEL[s]} ${stCount(s)}`).join(", ")}>
                      <circle className="bg" r="80" cx="100" cy="100" />
                      {sts.map((s) => {
                        const c = stCount(s), len = (c / total) * C, off = acc; acc += len;
                        return c ? <circle key={s} r="80" cx="100" cy="100" data-st={s} style={{ stroke: "var(--t)" }} strokeDasharray={`${Math.max(0, len - 3)} ${C}`} strokeDashoffset={-off}
                          tabIndex={0} role="button" aria-label={`${PRESENT_STATUS_LABEL[s]} ${c} เรื่อง เปิดรายการ`} data-tip={`${PRESENT_STATUS_LABEL[s]}\n${c} เรื่อง · ${pct(c, total)}%\nกดเพื่อดูรายการ`}
                          onClick={() => openList({ k: "status", s }, PRESENT_STATUS_LABEL[s])} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openList({ k: "status", s }, PRESENT_STATUS_LABEL[s]); } }} /> : null;
                      })}
                    </svg>
                    <div><b><CountUp value={total} /></b><span>เรื่อง</span></div>
                  </div>
                  <div className="nxib-legend">
                    {sts.map((s) => <button key={s} type="button" data-st={s} onClick={() => openList({ k: "status", s }, PRESENT_STATUS_LABEL[s])}><i /><b>{PRESENT_STATUS_LABEL[s]}</b><em>{stCount(s)}</em><small>{pct(stCount(s), total)}%</small></button>)}
                  </div>
                </div>
              </section>
              <section className="nxib-panel"><h2>เส้นทางจากไอเดียสู่โครงการ <small>กรวยแปลงผล</small></h2>
                <div className="nxib-funnel">
                  <button type="button" className="nxib-fs" style={css({ "--c": "var(--nx-c1)", "--w": "100%" })} onClick={() => openList({ k: "all" }, "ไอเดียทั้งหมด")}><u className="gx" /><span>ส่งเข้ามา</span><b><CountUp value={total} /><small>เรื่อง</small></b></button>
                  <p className="nxib-conv"><ArrowDown aria-hidden="true" />{exec ? <><b>{decidedPct}%</b> ได้รับการตัดสินแล้ว</> : "ได้รับคำตอบแล้ว"}</p>
                  <button type="button" className="nxib-fs" style={css({ "--c": "var(--nx-c3)", "--w": `${(report.decided / total) * 100}%` })} onClick={() => openList({ k: "decided" }, exec ? "ตัดสินแล้ว" : "ได้คำตอบแล้ว")}>
                    <u className="gx" style={css({ "--k": 3 })} /><span>{exec ? `ตัดสินแล้ว (ยกเป็นโครงการ ${report.promoted} · ไม่ผ่าน ${report.rejected})` : "ได้คำตอบแล้ว"}</span><b><CountUp value={report.decided} /><small>เรื่อง</small></b>
                  </button>
                  <p className="nxib-conv"><ArrowDown aria-hidden="true" />{exec ? <><b>{report.promotionRate == null ? "—" : `${report.promotionRate}%`}</b> อัตรายกเป็นโครงการ</> : "กลายเป็นโครงการ"}</p>
                  <button type="button" className="nxib-fs" style={css({ "--c": "var(--nx-c7)", "--w": `${(report.promoted / total) * 100}%` })} onClick={() => openList({ k: "status", s: "promoted" }, PRESENT_STATUS_LABEL.promoted)}>
                    <u className="gx" style={css({ "--k": 6 })} /><span>ยกเป็นโครงการแล้ว</span><b><CountUp value={report.promoted} /><small>เรื่อง</small></b>
                  </button>
                </div>
              </section>
            </div>
          ) : empty}
        </div>
      );
    },
    table: () => ({ cols: ["สถานะ", "เรื่อง", "%"], rows: sts.map((s) => [PRESENT_STATUS_LABEL[s], stCount(s), `${pct(stCount(s), total)}%`]) }),
  });

  slides.push({
    key: "month", title: "ส่งเข้ารายเดือน",
    body: () => {
      const by = report.byMonth, mx = Math.max(1, ...by), cum = cumulative(by);
      const pk = by.indexOf(Math.max(...by)), half = cum.findIndex((x) => x >= total / 2);
      const pts = cum.slice(0, Math.max(started, 1)).map((x, i) => `${((i + 0.5) / 12) * 1000},${100 - (x / Math.max(1, total)) * 100}`).join(" ");
      const months = Math.max(1, started);
      return (
        <div className="nxib-slide">
          {Hd({ eye: `ส่งเข้ารายเดือน · ปีงบ ${fy}`, children: <>{total ? <>เดือนที่ส่งมามากที่สุดคือ <em>{TH_MONTHS_SHORT[FY_MONTHS[pk] - 1]}</em> {by[pk]} เรื่อง</> : "ยังไม่มีไอเดียในปีงบนี้"}</> })}
          <div className="nxib-21">
            <section className="nxib-panel"><h2>จำนวนเรื่องต่อเดือน <span className="nxib-key"><span><i style={css({ "--c": "var(--nx-c1)" })} />ส่งเข้าในเดือน</span><span><i className="ln" />ยอดสะสม</span></span></h2>
              <div className="nxib-mchart">
                {total > 0 && <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} /></svg>}
                {FY_MONTHS.map((m, i) => {
                  const fut = i >= started;
                  return (
                    <button key={m} type="button" className={`nxib-mb${fut ? " fut" : ""}`} disabled={fut} aria-label={`${TH_MONTHS_SHORT[m - 1]} ${by[i]} เรื่อง สะสม ${cum[i]} เปิดรายการ`}
                      data-tip={fut ? undefined : `${TH_MONTHS_SHORT[m - 1]} ${m >= 10 ? fy - 1 : fy}\nส่งเข้า ${by[i]} เรื่อง\nสะสม ${cum[i]} เรื่อง`}
                      onClick={() => openList({ k: "month", m }, `ส่งเข้าเดือน${TH_MONTHS_SHORT[m - 1]}`)}>
                      <u className="gy" style={css({ "--v": fut ? 0 : by[i] / mx, "--k": i })}><b>{fut ? "–" : by[i]}</b></u><span>{TH_MONTHS_SHORT[m - 1]}</span>
                    </button>
                  );
                })}
              </div>
            </section>
            <section className="nxib-panel"><h2>อ่านกราฟนี้อย่างไร</h2>
              <ul className="nxib-insight">
                <li><i style={css({ "--c": "var(--nx-c1)" })}><TrendingUp aria-hidden="true" /></i><span>เฉลี่ย <b>{(total / months).toFixed(1)} เรื่องต่อเดือน</b> ({months} เดือนที่ผ่านมา)</span></li>
                <li><i style={css({ "--c": "var(--nx-c7)" })}><Star aria-hidden="true" /></i><span>{total ? <>เดือนที่มากที่สุดคือ <b>{TH_MONTHS_SHORT[FY_MONTHS[pk] - 1]} {by[pk]} เรื่อง</b></> : "ยังไม่มีเดือนที่มีไอเดีย"}</span></li>
                <li><i style={css({ "--c": "var(--nx-c4)" })}><Lightbulb aria-hidden="true" /></i><span>{total && half >= 0 ? <>ถึงครึ่งทาง ({Math.ceil(total / 2)} เรื่อง) ใน<b>เดือน{TH_MONTHS_SHORT[FY_MONTHS[half] - 1]}</b></> : "เส้นสีส้มคือยอดสะสมตั้งแต่ต้นปีงบ"}</span></li>
              </ul>
            </section>
          </div>
        </div>
      );
    },
    table: () => { const cum = cumulative(report.byMonth); return { cols: ["เดือน", "ส่งเข้า", "สะสม"], rows: FY_MONTHS.map((m, i) => [TH_MONTHS_SHORT[m - 1], report.byMonth[i], cum[i]]) }; },
  });

  slides.push({
    key: "tag", title: "แยกตามระบบ",
    body: () => {
      const topTag = [...TAGS].sort((a, b) => report.byTag[b] - report.byTag[a])[0];
      return (
        <div className="nxib-slide">
          {Hd({ eye: "แยกตามระบบที่เกี่ยวข้อง · แต่ละแถบคือ 100% ของระบบนั้น", children: <>{total ? <><em>{IDEA_SYSTEM_TAG_LABEL[topTag]}</em> มีเรื่องเข้ามามากที่สุด {report.byTag[topTag]} เรื่อง ({pct(report.byTag[topTag], total)}%)</> : "ยังไม่มีไอเดียในปีงบนี้"}</> })}
          {total ? (
            <section className="nxib-panel">
              <div className="nxib-stack">
                {TAGS.map((t, k) => {
                  const rs = rows.filter((r) => r.systemTag === t);
                  return (
                    <div key={t} className="nxib-srow"><b>{IDEA_SYSTEM_TAG_LABEL[t]}</b>
                      <div className="nxib-bar100 gx" style={css({ "--k": k * 3 })}>
                        {rs.length === 0 && <span className="nxib-hint">ยังไม่มีเรื่อง</span>}
                        {sts.map((s) => {
                          const c = rs.filter((r) => presentStatus(r.status, aud) === s).length;
                          return c ? <button key={s} type="button" data-st={s} className={c / rs.length < 0.12 ? "thin" : ""} style={css({ "--n": c })} aria-label={`${IDEA_SYSTEM_TAG_LABEL[t]} ${PRESENT_STATUS_LABEL[s]} ${c} เรื่อง`}
                            data-tip={`${IDEA_SYSTEM_TAG_LABEL[t]} · ${PRESENT_STATUS_LABEL[s]}\n${c} จาก ${rs.length} เรื่อง (${pct(c, rs.length)}%)\nกดเพื่อดูรายการ`}
                            onClick={() => openList({ k: "tagStatus", t, s }, `${IDEA_SYSTEM_TAG_LABEL[t]} · ${PRESENT_STATUS_LABEL[s]}`)}><b>{c}</b><small>{pct(c, rs.length)}%</small></button> : null;
                        })}
                      </div>
                      <em>{rs.length}<small>{pct(rs.length, total)}%</small></em>
                    </div>
                  );
                })}
              </div>
              <div className="nxib-key">{sts.map((s) => <span key={s} data-st={s}><i />{PRESENT_STATUS_LABEL[s]}</span>)}</div>
            </section>
          ) : empty}
        </div>
      );
    },
    table: () => ({ cols: ["ระบบ", ...sts.map((s) => PRESENT_STATUS_LABEL[s]), "รวม"], rows: TAGS.map((t) => { const rs = rows.filter((r) => r.systemTag === t); return [IDEA_SYSTEM_TAG_LABEL[t], ...sts.map((s) => rs.filter((r) => presentStatus(r.status, aud) === s).length), rs.length]; }) }),
  });

  const fly = deptButterfly(rows);
  slides.push({
    key: "dept", title: "แผนก",
    body: () => {
      const rs = fly.slice(0, 8), m1 = Math.max(1, ...rs.map((r) => r.proposed)), m2 = Math.max(1, ...rs.map((r) => r.supports));
      return (
        <div className="nxib-slide">
          {Hd({ eye: `${rs.length < fly.length ? "8 แผนกแรก · " : ""}ซ้าย = เรื่องที่เสนอ · ขวา = ครั้งที่เจอปัญหาเดียวกัน`, children: <>{total ? <><em>{report.affected.length} แผนก</em> เคยกดว่าเจอปัญหาเดียวกัน</> : "ยังไม่มีไอเดียในปีงบนี้"}</> })}
          {total ? (
            <section className="nxib-panel">
              <div className="nxib-bfly">
                <div className="nxib-bh"><span><i style={css({ "--c": "var(--nx-c1)" })} />เสนอ (เรื่อง)</span><span>แผนก</span><span><i style={css({ "--c": "var(--nx-c4)" })} />เจอเหมือนกัน (ครั้ง)</span></div>
                {rs.map((d, k) => (
                  <button key={d.name} type="button" className="nxib-br" aria-label={`${d.name} เสนอ ${d.proposed} เรื่อง เจอเหมือนกัน ${d.supports} ครั้ง`} data-tip={`${d.name}\nเสนอ ${d.proposed} เรื่อง\nเจอเหมือนกัน ${d.supports} ครั้ง\nกดเพื่อดูรายการ`}
                    onClick={() => openList({ k: "dept", d: d.name }, `เกี่ยวกับแผนก${d.name}`)}>
                    <span><em>{d.proposed}</em><u className="gx gxr" style={css({ "--w": `${(d.proposed / m1) * 100}%`, "--k": k })} /></span>
                    <span>{d.name}</span>
                    <span><u className="gx" style={css({ "--w": `${(d.supports / m2) * 100}%`, "--k": k })} /><em>{d.supports}</em></span>
                  </button>
                ))}
              </div>
            </section>
          ) : empty}
        </div>
      );
    },
    table: () => ({ cols: ["แผนก", "เสนอ (เรื่อง)", "เจอเหมือนกัน (ครั้ง)"], rows: fly.map((d) => [d.name, d.proposed, d.supports]) }),
  });

  slides.push({
    key: "top", title: "10 อันดับ",
    body: () => {
      const mx = Math.max(1, ...report.top.map((r) => r.supporters.length));
      return (
        <div className="nxib-slide">
          {Hd({ eye: "10 อันดับที่มีคนเจอปัญหาเดียวกันมากที่สุด · เฉพาะเรื่องที่ยังเปิดอยู่", children: <>ปัญหาที่ <em>หลายคนเจอพร้อมกัน</em> ควรถูกหยิบก่อน</> })}
          <section className="nxib-panel">
            {report.top.length ? (
              <div className="nxib-lolli">
                {report.top.map((r, i) => (
                  <button key={r.id} type="button" className="nxib-lr" aria-label={`อันดับ ${i + 1} ${canShow(r, aud) ? r.title : "เรื่องที่ยังไม่เผยแพร่"} ${r.supporters.length} คน`} onClick={() => openIdea(r.id)}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <span>{canShow(r, aud) ? <b>{r.title}</b> : <b className="mask">เรื่องที่ยังไม่เผยแพร่</b>}<small>{r.department ?? NO_DEPT} · {IDEA_SYSTEM_TAG_LABEL[r.systemTag]} · {PRESENT_STATUS_LABEL[presentStatus(r.status, aud)]}</small></span>
                    <span className="nxib-stick"><u className="gx" style={css({ "--w": `${(r.supporters.length / mx) * 100}%`, "--k": i })} /><i style={css({ "--w": `${(r.supporters.length / mx) * 100}%` })} /></span>
                    <em>{r.supporters.length}<small>คน</small></em>
                  </button>
                ))}
              </div>
            ) : <p className="nxib-empty">ยังไม่มีเรื่องที่เปิดอยู่และมีคนกดว่าเจอเหมือนกัน</p>}
          </section>
        </div>
      );
    },
    table: () => ({ cols: ["อันดับ", "เรื่อง", "แผนก", "คน"], rows: report.top.map((r, i) => [i + 1, canShow(r, aud) ? r.title : "เรื่องที่ยังไม่เผยแพร่", r.department ?? NO_DEPT, r.supporters.length]) }),
  });

  feat.forEach((f, k) => {
    const r = f.row, st = presentStatus(r.status, aud);
    const deps = [...new Set(r.supporters.map((s) => s.department ?? NO_DEPT))].map((d) => [d, r.supporters.filter((s) => (s.department ?? NO_DEPT) === d).length] as const).sort((a, b) => b[1] - a[1]);
    const dm = Math.max(1, ...deps.map((d) => d[1]));
    const step = r.status === "promoted" ? 4 : r.status === "new" ? 0 : 1;
    const path: [string, string][] = [
      ["ส่งเข้ามา", shortThaiDate(r.createdDate)],
      ["พิจารณา", r.status === "parked" ? "พักไว้ก่อน" : r.status === "new" ? "รอรับเรื่อง" : "รับเรื่องแล้ว"],
      ["ตัดสิน", r.status === "promoted" ? `ผ่าน${r.decidedDate ? ` · ${shortThaiDate(r.decidedDate)}` : ""}` : "รอ"],
      ["เป็นโครงการ", r.project ? PST[r.project.status] : "—"],
    ];
    slides.push({
      key: `idea-${r.id}`, title: r.title, idea: true,
      body: () => (
        <div className="nxib-slide">
          <p className="nxib-eye"><b>ไอเดียเด่น {k + 1}/{feat.length}</b>{f.reason === "top" ? `อันดับ ${f.rank} ของคนที่เจอปัญหาเดียวกัน` : "ยกเป็นโครงการแล้ว"}</p>
          <div className="nxib-idea">
            <div className="nxib-il">
              <div className="nxib-pills"><span className="nxib-pill" data-st={st}>{PRESENT_STATUS_LABEL[st]}</span><span className="nxib-pill plain">{IDEA_SYSTEM_TAG_LABEL[r.systemTag]}</span><span className="nxib-pill plain">แผนก{r.department ?? " ไม่ระบุ"}</span></div>
              <h2 className="nxib-h1">{r.title}</h2>
              <p className="nxib-desc">{r.description}</p>
              {(r.frequency || r.workaround) && <dl className="nxib-qa"><div><dt>เจอบ่อยแค่ไหน</dt><dd>{r.frequency ?? "—"}</dd></div><div><dt>ตอนนี้แก้ขัดอย่างไร</dt><dd>{r.workaround ?? "—"}</dd></div></dl>}
              <section className="nxib-panel"><h2>เส้นทางของเรื่องนี้</h2>
                <ol className="nxib-path" data-st={st}>
                  {path.map(([a, b], j) => <li key={a} className={j < step || (step === 4) ? "done" : j === step ? "now" : "todo"}><b>{a}</b><span>{b}</span></li>)}
                </ol>
              </section>
            </div>
            <div className="nxib-il">
              <section className="nxib-panel nxib-sup"><h2>คนที่เจอปัญหาเดียวกัน</h2>
                <strong><CountUp value={r.supporters.length} /><small>คน · {deps.length} แผนก</small></strong>
                {deps.length ? <div className="nxib-mini">{deps.map(([d, c], j) => <div key={d}><span>{d}</span><u className="gx" style={css({ "--w": `${(c / dm) * 100}%`, "--k": j })} /><b>{c}</b></div>)}</div> : <p className="nxib-hint">ยังไม่มีคนกดว่าเจอเหมือนกัน</p>}
              </section>
              {r.project && (
                <button type="button" className="nxib-rc" data-ps={r.project.status} onClick={() => openProject(r.id)}>
                  <Ring p={r.project} /><span><small>โครงการที่มาจากไอเดียนี้</small><b>{r.project.name}</b><span className="nxib-pill" data-ps={r.project.status}>{PST[r.project.status]}</span></span>
                </button>
              )}
            </div>
          </div>
        </div>
      ),
      table: () => ({ cols: ["แผนก", "คนที่เจอเหมือนกัน"], rows: deps.map(([d, c]) => [d, c]) }),
    });
  });

  slides.push({
    key: "projects", title: "โครงการจากไอเดีย",
    body: () => {
      const ps = report.projects, vis = ps.filter((r) => canShow(r, aud));
      const done = ps.filter((r) => r.project!.status === "done").length, late = ps.filter((r) => r.project!.resultPct < r.project!.planPct).length;
      return (
        <div className="nxib-slide">
          {Hd({ eye: "โครงการที่มาจากไอเดีย · วงสี = % Result · ขีด = % Plan", hint: vis.length > 0, children: <>{ps.length ? <><em>{ps.length} ไอเดีย</em> กลายเป็นโครงการ เสร็จแล้ว {done} · ช้ากว่าแผน {late}</> : "ยังไม่มีไอเดียของปีงบนี้ที่ยกเป็นโครงการ"}</> })}
          {vis.length > 0 && (
            <div className="nxib-rings">
              {vis.map((r) => (
                <button key={r.id} type="button" className="nxib-rc" data-ps={r.project!.status} data-tip={`${r.project!.name}\nResult ${r.project!.resultPct}% · Plan ${r.project!.planPct}%`} onClick={() => openProject(r.id)}>
                  <Ring p={r.project!} /><span><b>{r.project!.name}</b><small>แผนก{r.department ?? " ไม่ระบุ"}</small><span className="nxib-pill" data-ps={r.project!.status}>{PST[r.project!.status]}</span></span>
                </button>
              ))}
            </div>
          )}
          {ps.length > vis.length && <p className="nxib-hint">อีก {ps.length - vis.length} โครงการมาจากไอเดียที่ยังไม่เผยแพร่ — แสดงในโหมดผู้บริหาร</p>}
        </div>
      );
    },
    table: () => ({ cols: ["โครงการ", "สถานะ", "Plan", "Result"], rows: report.projects.filter((r) => canShow(r, aud)).map((r) => [r.project!.name, PST[r.project!.status], `${r.project!.planPct}%`, `${r.project!.resultPct}%`]) }),
  });

  slides.push({
    key: "end", title: "ปิด · ส่งไอเดีย",
    body: () => (
      <div className="nxib-slide">
        <div className="nxib-end">
          <div style={{ display: "grid", gap: "clamp(16px,3vh,30px)", minWidth: 0 }}>
            <p className="nxib-eye">ขอบคุณทุกเสียงจากหน้างาน</p>
            <h2 className="nxib-h1" style={{ fontSize: "clamp(32px,4.4vw,70px)", fontWeight: 200 }}><span style={{ display: "inline-block" }}>เจอปัญหาในงานประจำวัน</span> <em>บอกเราได้เสมอ</em></h2>
            <ul className="nxib-insight">
              <li><i style={css({ "--c": "var(--nx-c1)" })}><Lightbulb aria-hidden="true" /></i><span>เล่าแค่ว่า<b>เจออะไร บ่อยแค่ไหน</b> ไม่ต้องเขียนยาว</span></li>
              <li><i style={css({ "--c": "var(--nx-c4)" })}><Users aria-hidden="true" /></i><span>เจอเรื่องเดียวกับคนอื่น กด <b>&ldquo;เจอเหมือนกัน&rdquo;</b> — ยิ่งหลายคน ยิ่งถูกหยิบก่อน</span></li>
              <li><i style={css({ "--c": "var(--nx-c7)" })}><Star aria-hidden="true" /></i><span>ปีงบนี้มี <b>{report.promoted} เรื่อง</b> ที่กลายเป็นโครงการจริงแล้ว</span></li>
            </ul>
          </div>
          <div className="nxib-qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- QR เป็น data URL ที่ server สร้าง ไม่มีอะไรให้ next/image ปรับ */}
            {qrSrc && <img src={qrSrc} alt="QR ไปหน้าส่งไอเดีย" />}
            <b>สแกนเพื่อส่งไอเดีย</b><span>{qrUrl.replace(/^https?:\/\//, "")}</span>
          </div>
        </div>
      </div>
    ),
    table: () => ({ cols: ["ลิงก์", "ใช้ทำอะไร"], rows: [[qrUrl, "ส่งไอเดีย · กดเจอเหมือนกัน · ติดตามเรื่อง"]] }),
  });

  const count = slides.length;
  const i = Math.min(index, count - 1);
  const slide = slides[i];
  const go = React.useCallback((n: number) => { setIndex(Math.max(0, n)); setPanel(null); }, []);
  const switchAud = (a: Audience) => {
    if (a === aud) return;
    const key = slide.key;
    // คงหน้าเดิมไว้ ถ้าหน้านั้นยังอยู่ในชุดของผู้ชมใหม่ (หน้าไอเดียเด่นอาจหายในโหมดพนักงาน)
    const nextFeat = featuredIdeas(report, rows, a).map((f) => `idea-${f.row.id}`);
    const keys = ["cover", "status", "month", "tag", "dept", "top", ...nextFeat, "projects", "end"];
    const j = keys.indexOf(key);
    setAud(a); setPanel(null);
    setIndex(j >= 0 ? j : Math.min(i, keys.length - 1));
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  const live = React.useRef({ i, count, panel, toc, bare });
  React.useEffect(() => { live.current = { i, count, panel, toc, bare }; });
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = live.current, k = e.key;
      if (k === "Escape") { if (s.toc) setToc(false); else if (s.panel) setPanel(null); else if (s.bare) setBare(false); return; }
      if (el?.matches?.("select, input, textarea")) return;
      if (s.toc) return;
      if (k === "ArrowRight" || k === "PageDown" || (k === " " && !el?.matches?.("button, a, [role=button]"))) { e.preventDefault(); go(Math.min(s.count - 1, s.i + 1)); }
      else if (k === "ArrowLeft" || k === "PageUp") { e.preventDefault(); go(s.i - 1); }
      else if (k === "Home") go(0);
      else if (k === "End") go(s.count - 1);
      else if (k === "g" || k === "G") setToc(true);
      else if (k === "d" || k === "D") setPanel((p) => (p?.k === "table" ? null : { k: "table" }));
      else if (k === "f" || k === "F") toggleFullscreen();
      else if (k === "h" || k === "H") setBare((v) => !v);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go]);

  /* ป้ายลอย — อ่านจาก data-tip อัปเดต DOM ตรง ไม่ re-render ทั้งสไลด์ */
  const tipAt = (t: HTMLElement | null, x?: number, y?: number) => {
    const tip = tipRef.current; if (!tip) return;
    const text = t?.dataset.tip;
    if (!text) { tip.hidden = true; return; }
    tip.textContent = text; tip.hidden = false;
    const r = t!.getBoundingClientRect();
    const left = x ?? r.left, top = y != null ? y + 18 : r.top - tip.offsetHeight - 10;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, left + (x != null ? 16 : 0)))}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  };

  /* ───── แผงข้อมูล ───── */
  const panelNode = () => {
    if (!panel) return null;
    let title = "", sub = "", body: React.ReactNode = null, search = false;
    const back = (panel.k === "idea" || panel.k === "project") ? panel.back : null;
    if (panel.k === "table") {
      const t = slide.table(); title = `ตารางข้อมูล · ${slide.title}`; sub = "ตัวเลขชุดเดียวกับกราฟบนสไลด์";
      body = t.rows.length
        ? <table className="nxib-tbl"><thead><tr>{t.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{t.rows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci}>{c}</td>)}</tr>)}</tbody></table>
        : <p className="nxib-empty">ไม่มีข้อมูล</p>;
    } else if (panel.k === "list") {
      search = true;
      const list = drillRows(rows, panel.f, aud);
      const qq = q.trim().toLowerCase();
      const shown = list.filter((r) => !qq || (canShow(r, aud) && r.title.toLowerCase().includes(qq)) || (r.department ?? "").toLowerCase().includes(qq));
      title = panel.title; sub = `${list.length} เรื่อง · กดเพื่อดูรายละเอียด`;
      body = shown.length ? shown.map((r) => (
        <button key={r.id} type="button" className="nxib-it" onClick={() => openIdea(r.id)}>
          {canShow(r, aud) ? <b>{r.title}</b> : <b className="mask">เรื่องที่ยังไม่เผยแพร่</b>}
          <small>{r.department ?? NO_DEPT} · {IDEA_SYSTEM_TAG_LABEL[r.systemTag]} · เจอเหมือนกัน {r.supporters.length} คน</small>
          <span className="nxib-pill" data-st={presentStatus(r.status, aud)}>{PRESENT_STATUS_LABEL[presentStatus(r.status, aud)]}</span>
        </button>
      )) : <p className="nxib-empty">{list.length ? "ไม่พบเรื่องที่ตรงกับคำค้น" : "ไม่มีเรื่องในกลุ่มนี้"}</p>;
    } else {
      const r = byId.get(panel.id);
      if (!r) return null;
      if (panel.k === "idea" && !canShow(r, aud)) {
        title = "เรื่องที่ยังไม่เผยแพร่"; sub = `${r.department ?? NO_DEPT} · ${IDEA_SYSTEM_TAG_LABEL[r.systemTag]}`;
        body = <p className="nxib-empty">เรื่องนี้ยังไม่ได้เผยแพร่ จึงไม่แสดงรายละเอียดในโหมดพนักงาน — สลับเป็นผู้บริหารเพื่อดู</p>;
      } else if (panel.k === "idea") {
        const st = presentStatus(r.status, aud);
        const deps = [...new Set(r.supporters.map((s) => s.department ?? NO_DEPT))];
        title = r.title; sub = `${r.ideaNo} · ส่งเมื่อ ${shortThaiDate(r.createdDate)}`;
        body = (
          <div className="nxib-drd">
            <div className="nxib-pills"><span className="nxib-pill" data-st={st}>{PRESENT_STATUS_LABEL[st]}</span><span className="nxib-pill plain">{IDEA_SYSTEM_TAG_LABEL[r.systemTag]}</span></div>
            <p>{r.description}</p>
            <dl>
              <div><dt>แผนกที่เสนอ</dt><dd>{r.department ?? NO_DEPT}</dd></div>
              {r.frequency && <div><dt>เจอบ่อยแค่ไหน</dt><dd>{r.frequency}</dd></div>}
              {r.workaround && <div><dt>แก้ขัดอย่างไร</dt><dd>{r.workaround}</dd></div>}
              <div><dt>คนที่เจอเหมือนกัน</dt><dd>{r.supporters.length} คน{deps.length ? ` · ${deps.map((d) => `${d} ${r.supporters.filter((s) => (s.department ?? NO_DEPT) === d).length}`).join(" · ")}` : ""}</dd></div>
              {r.decidedDate && <div><dt>ตัดสินเมื่อ</dt><dd>{shortThaiDate(r.decidedDate)}</dd></div>}
              {r.project && <div><dt>โครงการ</dt><dd><button type="button" className="nxr-btn" onClick={() => openProject(r.id)}>{r.project.name} · {PST[r.project.status]} · Result {r.project.resultPct}%</button></dd></div>}
            </dl>
          </div>
        );
      } else if (r.project) {
        const p = r.project;
        title = p.name; sub = `จากไอเดีย ${r.ideaNo}`;
        body = (
          <div className="nxib-drd">
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}><Ring p={p} /><span className="nxib-pill" data-ps={p.status}>{PST[p.status]}</span></div>
            <dl>
              <div><dt>% Plan</dt><dd>{p.planPct}%</dd></div>
              <div><dt>% Result</dt><dd>{p.resultPct}%</dd></div>
              <div><dt>ช้ากว่าแผน</dt><dd>{Math.max(0, p.planPct - p.resultPct)}%</dd></div>
              <div><dt>ไอเดียต้นทาง</dt><dd>{canShow(r, aud) ? <button type="button" className="nxr-btn" onClick={() => openIdea(r.id)}>{r.title}</button> : "เรื่องที่ยังไม่เผยแพร่"}</dd></div>
              <div><dt>แผนก</dt><dd>{r.department ?? NO_DEPT}</dd></div>
            </dl>
            <a className="nxr-btn" href={`/budget/projects/${p.id}`} target="_blank" rel="noreferrer">เปิดหน้าโครงการ</a>
          </div>
        );
      }
    }
    return (
      <aside className="nxib-dr" aria-label="แผงข้อมูล">
        <div className="nxib-drh">
          {back && <button type="button" className="nxr-btn ico" aria-label="กลับไปรายการ" onClick={() => setPanel(back)}><ArrowLeft aria-hidden="true" /></button>}
          <div><h2>{title}</h2><p>{sub}</p></div>
          <button type="button" className="nxr-btn ico" aria-label="ปิดแผงข้อมูล" onClick={() => setPanel(null)}><X aria-hidden="true" /></button>
        </div>
        {search ? <div className="nxib-drs"><input type="search" placeholder="ค้นชื่อเรื่องหรือแผนก" aria-label="ค้นในรายการ" value={q} onChange={(e) => setQ(e.target.value)} /></div> : <div />}
        <div className="nxib-drb">{body}</div>
      </aside>
    );
  };

  if (!mounted) return <p className="nxib-empty" role="status">กำลังเปิดโหมดนำเสนอ…</p>;
  const isDark = resolvedTheme === "dark";

  return (
    <FullscreenPortal active>
      <div className={fontVars}>
        <div className="nasx nxib-root">
          <div className={`nxr nxib${bare ? " bare" : ""}${panel ? " dr-open" : ""}`}
            onPointerOver={(e) => tipAt((e.target as HTMLElement).closest<HTMLElement>("[data-tip]"), e.clientX, e.clientY)}
            onPointerMove={(e) => { if (tipRef.current && !tipRef.current.hidden) tipAt((e.target as HTMLElement).closest<HTMLElement>("[data-tip]"), e.clientX, e.clientY); }}
            onPointerLeave={() => tipAt(null)}
            onFocus={(e) => tipAt((e.target as HTMLElement).closest<HTMLElement>("[data-tip]"))}
            onBlur={() => tipAt(null)}>
            <header className="nxib-top">
              <div className="nxib-brand"><i><Lightbulb aria-hidden="true" /></i><div><b>นำเสนอไอเดียปรับปรุงพัฒนาระบบ</b><span>ปีงบ {fy} · อ่านอย่างเดียว</span></div></div>
              <div className="nxib-aud" role="group" aria-label="ผู้ชม">
                <button type="button" aria-pressed={aud === "staff"} onClick={() => switchAud("staff")}><Users aria-hidden="true" />พนักงาน</button>
                <button type="button" aria-pressed={aud === "exec"} onClick={() => switchAud("exec")}><BarChart3 aria-hidden="true" />ผู้บริหาร</button>
              </div>
              <Select className="nxib-sel" aria-label="ปีงบประมาณ" value={fy} onChange={(e) => router.push(`/reports/ideas/present?fy=${e.target.value}`)}>
                {years.map((y) => <option key={y} value={y}>ปีงบ {y}</option>)}
              </Select>
              <div className="nxib-tools">
                <button type="button" className="nxr-btn" aria-pressed={panel?.k === "table"} onClick={() => setPanel((p) => (p?.k === "table" ? null : { k: "table" }))}><Table2 aria-hidden="true" /><span className="lbl">ตาราง</span></button>
                <button type="button" className="nxr-btn ico opt" aria-label={isDark ? "เปลี่ยนเป็นโหมดสว่าง" : "เปลี่ยนเป็นโหมดมืด"} title="โหมดสว่างเหมาะกับห้องที่โปรเจกเตอร์สู้แสงไม่ได้" onClick={() => setTheme(isDark ? "light" : "dark")}>{isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}</button>
                <button type="button" className="nxr-btn ico opt" aria-label="เต็มจอ" title="เต็มจอ (F)" onClick={toggleFullscreen}><Maximize aria-hidden="true" /></button>
                <button type="button" className="nxr-btn ico" aria-label="ออกจากการนำเสนอ" onClick={() => router.push(exitHref)}><X aria-hidden="true" /></button>
              </div>
            </header>

            <div className="nxib-body">
              <main className="nxib-stage"
                onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
                onTouchEnd={(e) => {
                  const x0 = touchX.current; touchX.current = null;
                  if (x0 == null || panel || toc) return;
                  const dx = e.changedTouches[0].clientX - x0;
                  if (Math.abs(dx) > 70) go(Math.min(count - 1, i + (dx < 0 ? 1 : -1)));
                }}>
                <React.Fragment key={`${slide.key}:${aud}`}>{slide.body()}</React.Fragment>
              </main>
              {panelNode()}
            </div>

            <footer className="nxib-nav">
              <div className="nxib-navl">
                <button type="button" className="nxr-btn" disabled={i === 0} aria-label="สไลด์ก่อนหน้า" onClick={() => go(i - 1)}><ChevronLeft aria-hidden="true" /><span className="lbl">ก่อนหน้า</span></button>
                <button type="button" className="nxr-btn" aria-label={`สารบัญ สไลด์ ${i + 1} จาก ${count}`} onClick={() => setToc(true)}><LayoutGrid aria-hidden="true" />{i + 1} / {count}</button>
              </div>
              <div className="nxib-prog" role="group" aria-label="ไปที่สไลด์">
                {slides.map((s, k) => <button key={s.key} type="button" className={`nxib-seg${s.idea ? " idea" : ""}`} aria-current={k === i} aria-label={`${k + 1}. ${s.title}`} title={`${k + 1}. ${s.title}`} onClick={() => go(k)}><i /></button>)}
              </div>
              <div className="nxib-navr">
                <button type="button" className="nxr-btn pri" disabled={i >= count - 1} aria-label="สไลด์ถัดไป" onClick={() => go(i + 1)}><span className="lbl">ถัดไป</span><ChevronRight aria-hidden="true" /></button>
              </div>
            </footer>

            {toc && (
              <div className="nxib-ovl" onClick={(e) => { if (e.target === e.currentTarget) setToc(false); }}>
                <div className="nxib-tocp" role="dialog" aria-modal="true" aria-label="สารบัญสไลด์">
                  <div><h2>สารบัญ · {count} หน้า</h2><button type="button" className="nxr-btn" onClick={() => setToc(false)}>ปิด <kbd>Esc</kbd></button></div>
                  <div className="nxib-toc">
                    {slides.map((s, k) => <button key={s.key} type="button" className={s.idea ? "idea" : ""} aria-current={k === i} onClick={() => { go(k); setToc(false); }}><small>{String(k + 1).padStart(2, "0")}{s.idea ? " · ไอเดียเด่น" : ""}</small><b>{s.title}</b></button>)}
                  </div>
                </div>
              </div>
            )}
            <div ref={tipRef} className="nxib-tip" hidden />
          </div>
        </div>
      </div>
    </FullscreenPortal>
  );
}
