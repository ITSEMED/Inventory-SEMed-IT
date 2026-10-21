import { Suspense } from "react";
import Link from "next/link";
import Form from "next/form";
import { PageShell } from "@/components/layout/page-shell";
import { fmtBusinessMinutes } from "@/lib/business-minutes-format";
import { PRIORITY_META } from "@/app/(main)/repairs/requests/shared";
import { requireAuth } from "@/lib/actions/_session";
import { PERIOD_LABEL, resolveRange, type ReportRange } from "@/lib/report-range";
import { nxFontVars } from "@/styles/nx-fonts";
import { NxFx } from "@/components/nx/nx-fx";
import {
  loadServiceDeskOverview,
  type DesignStat, type IntakePoint, type IntakeUnit, type SlaTrendPoint, type SpeedStat, type StreamStat,
  type UrgentRow, type WorkloadRow,
} from "@/lib/service-desk-overview";
import { accentVar, ChannelSlot, cvar, Duration, fmtAge, shortStream } from "@/components/service-desk/nx-parts";
import { AllRequestsTable } from "./requests-table";
import "@/styles/nx-theme.css";
import "@/components/service-desk/nx-service-desk.css";

export const dynamic = "force-dynamic";

type SearchParams = { tab?: string; period?: string; from?: string; to?: string; streamFilter?: string };
type Tab = "overview" | "requests";
const PRESETS = ["today", "week", "month", "quarter", "year", "fiscal"] as const;

/**
 * แดชบอร์ดรวมงานบริการทั้ง 3 ประเภท (IT support / HIS / CRM) + งานกราฟิก — **อ่านอย่างเดียว ไม่ใช่
 * กระดานปฏิบัติการ** (ตกลงกับผู้ใช้ 2569-09-05) ทุกตัวเลขบนหน้านี้กดลงไปถึงงานจริงได้เสมอ
 *
 * ธีม nx (ADR 0025) — แบบที่อนุมัติ: docs/mockups/service-desk-nx-minimal-b.html
 * 2 แท็บ: "ภาพรวม" กับ "คำร้องทั้งหมด" ทั้งคู่กรองช่วงเวลาชุดเดียวกัน — ตัวเลข snapshot (ค้าง/เกินกำหนด/
 * ยังไม่มอบหมาย/แจ้งเข้าวันนี้) เป็นค่าสดเสมอ ไม่ผูกกับช่วงที่เลือก
 *
 * แท็บ/ช่วงเวลาเป็น <Link> ล้วน (ไม่มี client state) ต้องคงพารามิเตอร์อื่นไว้ทุกครั้งที่กด — ดู href()
 * page.tsx เองไม่ await ข้อมูลหนัก — <OverviewData> อยู่ใน <Suspense> กันแท็บ/ตัวกรองกะพริบหายตอนสลับ
 * ไม่ใช้ Recharts เลยโดยตั้งใจ — กราฟบนหน้านี้วาดด้วย CSS/SVG ฝั่ง server ได้ตรง ๆ
 */
export default async function ServiceDeskOverviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAuth();
  const sp = await searchParams;
  const tab: Tab = sp.tab === "requests" ? "requests" : "overview";
  const range = resolveRange(sp);
  const streamFilter = sp.streamFilter ?? null;

  // query ของช่วงเวลา (period/from/to) ที่ต้องคงไว้เวลาสลับแท็บ/ตัวกรองช่องรับงาน — ขึ้นต้นด้วย & ถ้าไม่ว่าง
  const carry = new URLSearchParams();
  if (sp.period) carry.set("period", sp.period);
  if (sp.from) carry.set("from", sp.from);
  if (sp.to) carry.set("to", sp.to);
  const query = carry.toString() ? `&${carry.toString()}` : "";
  const keep = `${tab === "requests" ? "&tab=requests" : ""}${streamFilter ? `&streamFilter=${encodeURIComponent(streamFilter)}` : ""}`;
  const isCustom = range.period === "custom";

  return (
    <PageShell title="ภาพรวมงานบริการ" subtitle="งานที่ยังไม่จบและคำร้องที่ได้รับทุกช่องรับงาน กดตัวเลขหรือใบงานเพื่อไปทำงานจริง">
      <div className={nxFontVars}>
        <div className="nasx nxsd">
          <NxFx />
          <div className="nxsd-wrap">
            <div className="nxsd-bar">
              <nav className="nxsd-seg" aria-label="มุมมองของหน้า">
                <Link href={`/service-desk-overview?tab=overview${query}`} aria-current={tab === "overview" ? "page" : undefined}>ภาพรวม</Link>
                <Link href={`/service-desk-overview?tab=requests${query}`} aria-current={tab === "requests" ? "page" : undefined}>คำร้องทั้งหมด</Link>
              </nav>
              <div className="nxsd-range">
                <nav className="nxsd-seg" aria-label="ช่วงเวลา">
                  {PRESETS.map((p) => (
                    <Link key={p} href={`/service-desk-overview?period=${p}${keep}`} aria-current={range.period === p ? "true" : undefined}>
                      {PERIOD_LABEL[p]}
                    </Link>
                  ))}
                </nav>
                <details className="nxsd-custom">
                  <summary className={`nxsd-date${isCustom ? " on" : ""}`}>{isCustom ? range.label : "กำหนดเอง"}</summary>
                  <Form action="/service-desk-overview" className="nxsd-pop">
                    <input type="hidden" name="period" value="custom" />
                    {tab === "requests" && <input type="hidden" name="tab" value="requests" />}
                    {streamFilter && <input type="hidden" name="streamFilter" value={streamFilter} />}
                    <label>จากวันที่<input id="sdo-from" type="date" name="from" defaultValue={sp.from ?? ""} required /></label>
                    <label>ถึงวันที่<input id="sdo-to" type="date" name="to" defaultValue={sp.to ?? ""} required /></label>
                    <button type="submit">ใช้ช่วงนี้</button>
                  </Form>
                </details>
              </div>
            </div>

            <Suspense key={`${tab}|${range.period}|${sp.from ?? ""}|${sp.to ?? ""}`} fallback={<Skeleton />}>
              <OverviewData range={range} tab={tab} streamFilter={streamFilter} query={query} />
            </Suspense>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function Skeleton() {
  return (
    <div className="nxsd-stack" aria-busy="true">
      <div className="nxsd-top"><span className="nx-sk h-72" /><span className="nx-sk h-72" /></div>
      <span className="nx-sk h-40" />
      <div className="nxsd-two"><span className="nx-sk h-80" /><span className="nx-sk h-80" /></div>
    </div>
  );
}

/** ส่วนที่ await ข้อมูลหนักจริง — แยกออกมาให้ <Suspense> ครอบเฉพาะตรงนี้ */
async function OverviewData({ range, tab, streamFilter, query }: { range: ReportRange; tab: Tab; streamFilter: string | null; query: string }) {
  const data = await loadServiceDeskOverview(range);
  if (tab === "requests") {
    return <AllRequestsTable data={data.requestsTab} perDay={data.minutesPerDay} streamFilter={streamFilter} query={query} rangeLabel={range.label} />;
  }

  const { streams, design, totals, urgent, workload, intake, intakeUnit, intakeMax, slaTrend, speed, topDepartments } = data;
  const intakeTotal = intake.reduce((s, d) => s + d.total, 0);
  const accentOf = new Map(data.requestsTab.streams.map((s) => [s.code, s.accent]));
  const tone = totals.overdue > 0 ? "crit" : totals.unassigned > 0 ? "warn" : "ok";
  const pill = totals.overdue > 0 ? `เกินกำหนด ${totals.overdue} ใบ ต้องจัดการก่อน`
    : totals.unassigned > 0 ? `ยังไม่มอบหมาย ${totals.unassigned} ใบ`
    : totals.open > 0 ? "ทุกใบอยู่ในกำหนด" : "ไม่มีงานค้าง";
  const channels = [
    ...streams.map((s) => ({ key: s.code, open: s.open, color: accentVar(accentOf.get(s.code)) })),
    { key: "design", open: design.open, color: accentVar("violet") },
  ];
  const openAll = channels.reduce((n, c) => n + c.open, 0);

  return (
    <div className="nxsd-stack">
      {/* ---------- 1. ตอนนี้หนักแค่ไหน + หนักที่ทีมไหน (สด — ไม่ผูกช่วงเวลา) ---------- */}
      <div className="nxsd-top">
        <section className="nxsd-hero nx-rv" aria-label="งานค้างตอนนี้">
          <span className="nx-k">งานค้าง ณ ตอนนี้</span>
          <p className={`nx-num${tone === "crit" ? " low" : tone === "warn" ? " watch" : ""}`}><b>{totals.open}</b><span>ใบ</span></p>
          <p className="nx-sub">
            {totals.overdue > 0 ? `เกินกำหนด ${totals.overdue} ใบ` : "ไม่มีใบเกินกำหนด"} · {totals.unassigned > 0 ? `ยังไม่มอบหมาย ${totals.unassigned} ใบ` : "มีเจ้าของครบทุกใบ"}
          </p>
          <span className="nx-pill" style={{ "--nx-tone": `var(--nx-${tone})` } as React.CSSProperties}>{pill} · วันนี้แจ้งเข้า {totals.newToday} ใบ</span>
        </section>

        <section className="nx-card nx-rv" style={{ "--i": 1 } as React.CSSProperties} aria-labelledby="sdo-ch">
          <div className="nxsd-hd"><h2 id="sdo-ch">แบ่งตามช่องรับงาน</h2><span>กดช่องเพื่อเปิดกระดานของทีมนั้น</span></div>
          <div className={`nxsd-pbar${openAll === 0 ? " none" : ""}`} role="img"
            aria-label={openAll === 0 ? "ไม่มีงานค้างในทุกช่อง" : channels.filter((c) => c.open > 0).map((c) => `${c.key} ${c.open} ใบ`).join(", ")}>
            {openAll === 0 ? <i /> : channels.filter((c) => c.open > 0).map((c) => <i key={c.key} style={{ flex: c.open, ...cvar(c.color) }} />)}
          </div>
          <div className="nxsd-chan">
            {streams.map((s) => <StreamSlot key={s.code} stat={s} color={accentVar(accentOf.get(s.code))} />)}
            <DesignSlot stat={design} />
          </div>
        </section>
      </div>

      {/* ---------- 2. ในช่วงที่เลือก ---------- */}
      <section className="nx-card nx-rv" style={{ "--i": 2 } as React.CSSProperties} aria-labelledby="sdo-kp">
        <div className="nxsd-hd"><h2 id="sdo-kp">ในช่วงที่เลือก</h2><span>{range.label}</span></div>
        <div className="nxsd-kpis" style={{ marginTop: 14 }}>
          <div className="nxsd-kpi">
            <span>รับเข้า</span><b>{intakeTotal}<small>ใบ</small></b>
            <em>เฉลี่ย {(intakeTotal / Math.max(1, intake.length)).toFixed(1)} ใบต่อ{INTAKE_UNIT_LABEL[intakeUnit]}</em>
          </div>
          <div className="nxsd-kpi"><span>ปิดงานแล้ว</span><b>{totals.finished}<small>ใบ</small></b><em>ค้างอยู่ตอนนี้ {totals.open} ใบ</em></div>
          <SpeedCell perDay={data.minutesPerDay} label="ตอบรับเฉลี่ย" value={speed.respondMinutes} prev={speed.prevRespondMinutes} sample={speed.respondSample} prevSample={speed.prevRespondSample} />
          <SpeedCell perDay={data.minutesPerDay} label="ปิดงานเฉลี่ย" value={speed.resolveMinutes} prev={speed.prevResolveMinutes} sample={speed.resolveSample} prevSample={speed.prevResolveSample} />
        </div>
      </section>

      {/* ---------- 3. ต้องหยิบใบไหนก่อน (+ ใครถืออยู่) / งานไหลเข้าเท่าไร ---------- */}
      <div className="nxsd-two">
        <section className="nx-card nx-rv" style={{ "--i": 3 } as React.CSSProperties} aria-labelledby="sdo-pk">
          <div className="nxsd-hd"><h2 id="sdo-pk">ต้องหยิบก่อน</h2><span>เกินกำหนด → ด่วนสูง → ค้างนานสุด</span></div>
          {urgent.length === 0 ? (
            <p className="nxsd-empty">ไม่มีงานค้างเลย ทุกคำร้องถูกปิดหรือส่งต่อไปแล้ว</p>
          ) : (
            <ul className="nxsd-pick">{urgent.map((r) => <UrgentItem key={r.id} row={r} />)}</ul>
          )}
          <div className="nxsd-hold">
            <h3>ภาระงานที่ถืออยู่<span>ณ ตอนนี้</span></h3>
            {workload.length === 0 ? (
              <p className="nx-note">ยังไม่มีใบไหนถูกมอบหมาย</p>
            ) : (
              <ul className="nxsd-rank">{workload.map((w) => <WorkloadBar key={w.email} row={w} max={Math.max(...workload.map((x) => x.open))} />)}</ul>
            )}
          </div>
        </section>

        <section className="nx-card nx-rv" style={{ "--i": 4 } as React.CSSProperties} aria-labelledby="sdo-in">
          <div className="nxsd-hd"><h2 id="sdo-in">งานที่แจ้งเข้ามา</h2><span>ราย{INTAKE_UNIT_LABEL[intakeUnit]}</span></div>
          <IntakeChart intake={intake} unit={intakeUnit} max={intakeMax} total={intakeTotal} />
        </section>
      </div>

      {/* ---------- 4. ทำได้ตามเกณฑ์ไหม / แผนกไหนแจ้งเยอะ ---------- */}
      <div className="nxsd-pair">
        <section className="nx-card nx-rv" style={{ "--i": 5 } as React.CSSProperties} aria-labelledby="sdo-sla">
          <div className="nxsd-hd"><h2 id="sdo-sla">ทันตามกำหนด SLA รายเดือน</h2><span>6 เดือนล่าสุดเสมอ</span></div>
          <SlaRings points={slaTrend} />
          {/* ตัวเลขนี้ดูแนวโน้ม ไม่ใช่ KPI ที่ส่ง QMR (รวมทุก stream ปนกัน ใช้ closedAt/convertedTicket ไม่ผ่าน judge()/การล็อกงวด) */}
          <p className="nx-note" style={{ marginTop: 16 }}>
            ตัวเลขนี้ดูแนวโน้ม ไม่ใช่ KPI ที่ส่ง QMR ดูตัวเลขทางการที่ <Link href="/kpi" className="nxsd-link">ตัวชี้วัด KPI</Link>
          </p>
        </section>
        <section className="nx-card nx-rv" style={{ "--i": 6 } as React.CSSProperties} aria-labelledby="sdo-dp">
          <div className="nxsd-hd"><h2 id="sdo-dp">แผนกที่แจ้งมากที่สุด</h2><span>{range.label}</span></div>
          {topDepartments.length === 0 ? (
            <p className="nxsd-empty">ยังไม่มีคำร้องในช่วงเวลานี้</p>
          ) : (
            <ul className="nxsd-rank">
              {topDepartments.map((d) => (
                <li key={d.name}><span>{d.name}</span><b>{d.count} ใบ</b><i style={{ "--p": `${(d.count / Math.max(1, topDepartments[0].count)) * 100}%` } as React.CSSProperties} /></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

const INTAKE_UNIT_LABEL: Record<IntakeUnit, string> = { day: "วัน", week: "สัปดาห์", month: "เดือน" };
const PRIORITY_VAR: Record<string, string> = { high: "var(--nx-crit)", medium: "var(--nx-warn)", low: "var(--nx-muted)" };

/** ช่องของประเภทคำร้องหนึ่งประเภท — กดทั้งช่องเพื่อไปกระดานจริง */
function StreamSlot({ stat: s, color }: { stat: StreamStat; color: string }) {
  const stages = s.byStatus.filter((x) => x.count > 0).map((x) => `${x.label} ${x.count}`).join(" · ");
  const line2 = s.overdue > 0 ? `เกินกำหนด ${s.overdue}` : s.unassigned > 0 ? `ยังไม่มอบหมาย ${s.unassigned}`
    : s.oldestOpenHours !== null ? `ค้างนานสุด ${fmtAge(s.oldestOpenHours)}` : `วันนี้แจ้งเข้า ${s.newToday}`;
  return (
    <ChannelSlot href={s.href} label={shortStream(s.code, s.name)} fullName={s.name} color={color} value={s.open} unit="ใบค้าง"
      line1={s.open > 0 ? stages || "มีงานค้าง" : "คิวว่าง"} line2={line2}
      line2Tone={s.overdue > 0 ? "bad" : s.unassigned > 0 ? "warn" : undefined} go="เปิดกระดาน →" />
  );
}

/** ช่องงานกราฟิก (DesignRequest) — คนละชนิดจาก StreamSlot โดยตั้งใจ: ไม่มี "ยังไม่มอบหมาย" (ทีมมีคนเดียว)
 *  ใช้ "ยังไม่ยืนยันวันส่ง" แทน เพราะยังไม่ยืนยัน = ตัดสินเกินกำหนดไม่ได้ */
function DesignSlot({ stat: s }: { stat: DesignStat }) {
  const stages = s.byStatus.filter((x) => x.count > 0).map((x) => `${x.label} ${x.count}`).join(" · ");
  const line2 = s.overdue > 0 ? `เกินกำหนด ${s.overdue}` : s.unconfirmed > 0 ? `ยังไม่ยืนยันวันส่ง ${s.unconfirmed}`
    : s.oldestOpenHours !== null ? `ค้างนานสุด ${fmtAge(s.oldestOpenHours)}` : `วันนี้แจ้งเข้า ${s.newToday}`;
  return (
    <ChannelSlot href={s.href} label="กราฟิก" fullName="งานกราฟิก" color={accentVar("violet")} value={s.open} unit="ใบค้าง"
      line1={s.open > 0 ? stages || "มีงานค้าง" : "คิวว่าง"} line2={line2}
      line2Tone={s.overdue > 0 ? "bad" : s.unconfirmed > 0 ? "warn" : undefined} go="เปิดกระดาน →" />
  );
}

/** หนึ่งใบในคิว "ต้องหยิบก่อน" — กดแล้วไปหน้ารายละเอียดคำร้องใบนั้นตรง ๆ */
function UrgentItem({ row: r }: { row: UrgentRow }) {
  const pm = PRIORITY_META[r.priority] ?? PRIORITY_META.medium;
  return (
    <li>
      <Link className="nxsd-it" href={`/repairs/requests/${r.id}`}>
        <span className="no" translate="no">{r.requestNo}</span>
        <span className="m">
          <b>{r.description || "—"}</b>
          <span>
            {shortStream(r.streamCode, r.streamName)} · {r.reporterName}{r.departmentName ? ` · ${r.departmentName}` : ""} · {r.assigneeName ?? "ยังไม่มอบหมาย"}
          </span>
        </span>
        <span className="r">
          <span className="nxsd-tag" style={cvar(r.overdue ? "var(--nx-crit)" : "var(--nx-warn)")}>{r.overdue ? `เกินกำหนด · ${r.statusLabel}` : r.statusLabel}</span>
          <span style={{ color: PRIORITY_VAR[r.priority] ?? "var(--nx-muted)" }}>ค้าง {fmtAge(r.ageHours)} · ด่วน{pm.short}</span>
        </span>
      </Link>
    </li>
  );
}

/** ภาระงานรายคน — แท่งเทียบกับคนที่ถืองานมากที่สุด */
function WorkloadBar({ row: w, max }: { row: WorkloadRow; max: number }) {
  return (
    <li>
      <span>{w.name}</span>
      <b>{w.overdue > 0 && <span style={{ color: "var(--nx-crit)" }}>เกินกำหนด {w.overdue} · </span>}{w.open} ใบ</b>
      <i style={{ "--p": `${(w.open / Math.max(1, max)) * 100}%` } as React.CSSProperties} />
    </li>
  );
}

/**
 * เวลาเฉลี่ยหนึ่งค่า + ทิศทางเทียบกับช่วงก่อนหน้าที่ยาวเท่ากัน — เร็วขึ้น (ตัวเลขลดลง) = ดี
 * ซ่อน % เทียบเมื่อกลุ่มตัวอย่างฝั่งใดฝั่งหนึ่งน้อยกว่า 5 ใบ (% ที่ได้ไม่มีความหมาย แสดง "จาก N ใบ" แทน)
 */
function SpeedCell({ label, value, prev, sample, prevSample, perDay }: {
  label: string; value: SpeedStat["respondMinutes"]; prev: number | null; sample: number; prevSample: number;
  /** นาทีทำการต่อวันจากค่าตั้งจริง — ไม่ส่ง = fmtBusinessMinutes ใช้ 420 ตายตัว */
  perDay: number;
}) {
  const enough = sample >= 5 && prevSample >= 5;
  const delta = enough && value !== null && prev !== null && prev > 0 ? ((value - prev) / prev) * 100 : null;
  return (
    <div className="nxsd-kpi">
      <span>{label}</span>
      {value === null ? <b>—</b> : <Duration text={fmtBusinessMinutes(value, perDay)} />}
      {sample === 0 ? <em>ไม่มีข้อมูลในช่วงนี้</em>
        : delta === null || Math.abs(delta) < 1 ? <em>นับเวลาทำการ · จาก {sample} ใบ</em>
        : <em className={delta < 0 ? "up" : "down"}>{delta < 0 ? `เร็วขึ้น ${Math.abs(Math.round(delta))}%` : `ช้าลง ${Math.round(delta)}%`} · จาก {sample} ใบ</em>}
    </div>
  );
}

/**
 * กราฟแท่งงานเข้า — CSS ล้วน หน่วยแท่ง (วัน/สัปดาห์/เดือน) เปลี่ยนตามความยาวช่วงเวลา (pickIntakeUnit)
 * ตัวเลขกำกับเหนือแท่งเฉพาะแท่งที่มีค่า · ป้ายแกนโชว์หัว-ท้าย ทุกแท่งมี title เต็ม
 */
function IntakeChart({ intake, unit, max, total }: { intake: IntakePoint[]; unit: IntakeUnit; max: number; total: number }) {
  const peak = intake.reduce<IntakePoint | null>((a, d) => (d.total > (a?.total ?? 0) ? d : a), null);
  const showValue = intake.length <= 45;
  return (
    <>
      <p className="nx-big">{total}<small>ใบ{peak ? ` · มากสุด ${peak.total} ใบ เมื่อ ${peak.label}` : ""}</small></p>
      <div className="nxsd-bars" role="img" aria-label={`งานที่แจ้งเข้ามาราย${INTAKE_UNIT_LABEL[unit]} ${intake.length} ช่วง รวม ${total} ใบ`}>
        {intake.map((d) => (
          <span key={d.key} className={d.total > 0 ? undefined : "z"} title={`${d.label}: ${d.total} ใบ`}>
            {d.total > 0 && showValue && <em>{d.total}</em>}
            <i style={{ height: d.total > 0 ? `${Math.max(6, (d.total / Math.max(1, max)) * 78)}%` : 0 }} />
          </span>
        ))}
      </div>
      <div className="nxsd-axis"><span>{intake[0]?.label}</span><span>{intake[intake.length - 1]?.label}</span></div>
    </>
  );
}

/**
 * % ทันกำหนดรายเดือนเป็นวงแหวน (6 เดือนย้อนหลังจากวันนี้เสมอ ไม่ผูกตัวกรองช่วงเวลา)
 * เดือนที่ไม่มีใบปิดเลย = วงเส้นประ + ขีด ไม่ใช่ 0% (ไม่มีข้อมูล ≠ ทำไม่ทันทุกใบ) · เขียว ≥90 เหลือง 70–89 แดง <70
 */
function SlaRings({ points }: { points: SlaTrendPoint[] }) {
  const latest = [...points].reverse().find((p) => p.pct !== null);
  const r = 26, c = 2 * Math.PI * r;
  return (
    <>
      <p className="nx-big">{latest?.pct != null ? `${latest.pct}%` : "—"}{latest && <small>{latest.label}</small>}</p>
      <p className="nx-note">
        {latest ? `ปิดทันกำหนด ${latest.onTime} จาก ${latest.closed} ใบ · เดือนที่ไม่มีใบปิดแสดงเป็นขีด` : "ยังไม่มีใบที่ปิดใน 6 เดือนนี้"}
      </p>
      <div className="nxsd-rings" role="img"
        aria-label={`ทันกำหนด SLA รายเดือน: ${points.map((p) => `${p.label} ${p.pct === null ? "ไม่มีใบที่ปิด" : `${p.pct}%`}`).join(", ")}`}>
        {points.map((p) => {
          const color = p.pct === null ? "var(--nx-muted)" : p.pct >= 90 ? "var(--nx-ok)" : p.pct >= 70 ? "var(--nx-warn)" : "var(--nx-crit)";
          return (
            <div key={p.month} className={`nxsd-ring${p.pct !== null ? " on" : ""}`}
              title={p.pct === null ? `${p.label}: ไม่มีใบที่ปิด` : `${p.label}: ทันกำหนด ${p.onTime}/${p.closed} ใบ (${p.pct}%)`}>
              <svg viewBox="0 0 68 68" aria-hidden="true">
                <circle cx="34" cy="34" r={r} fill="none" strokeWidth="4" strokeDasharray={p.pct === null ? "2 6" : undefined} style={{ stroke: "rgb(var(--nx-w) / 0.1)" }} />
                {p.pct !== null && (
                  <circle cx="34" cy="34" r={r} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(c * p.pct) / 100} ${c}`}
                    transform="rotate(-90 34 34)" style={{ stroke: color }} />
                )}
                <text x="34" y="39" textAnchor="middle" style={{ fill: p.pct !== null ? "var(--nx-text)" : "var(--nx-muted)" }}>{p.pct ?? "—"}</text>
              </svg>
              <span>{p.label}</span>
            </div>
          );
        })}
      </div>
    </>
  );
}
