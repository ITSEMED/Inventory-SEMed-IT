"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import type { AlertItem, NoOwnerAlertItem, StockAlertItem, PendingRequestAlertItem, PendingAccessRequestAlertItem } from "@/lib/alerts";
import { AssignOwnerRow } from "@/components/today/assign-owner-row";
import { QuickReceiveStockRow } from "@/components/today/quick-receive-stock-row";
import { PENDING_REQUEST_STALE_DAYS } from "@/lib/utils/pending-request-age";
import { useCountTo } from "@/hooks/use-count-to";
import { NxFx } from "@/components/nx/nx-fx";
import "@/styles/nx-theme.css";
import "./nx-today.css";

/*
 * หน้า /today ธีมดาร์กมินิมอล (ADR 0025 · DESIGN.md §15) — แบบที่อนุมัติ: docs/mockups/today-nx-minimal-v3.html
 * ต้องอยู่ใต้กล่องที่มี nxFontVars (ดู app/(main)/today/page.tsx)
 */

export type TodayData = {
  overdueRepair: AlertItem[];
  dueTodayRepair: AlertItem[];
  pendingRequests: PendingRequestAlertItem[];
  hisPendingRequests: AlertItem[];
  crmPendingRequests: AlertItem[];
  facilityPendingRequests: AlertItem[];
  ackOverdue: AlertItem[];
  waitingPartsLong: AlertItem[];
  reporterConfirmed: AlertItem[];
  reporterReplied: AlertItem[];
  pendingAccessRequests: PendingAccessRequestAlertItem[];
  designPendingRequests: AlertItem[];
  designOverdue: AlertItem[];
  pmOverdue: AlertItem[];
  pmDueToday: AlertItem[];
  outOfStock: StockAlertItem[];
  lowStock: StockAlertItem[];
  noOwner: NoOwnerAlertItem[];
  kpiPending: AlertItem[];
  projectOverdue: AlertItem[];
  projectChangeRequestPending: AlertItem[];
  pendingProcurementRequests: AlertItem[];
  pendingLoanRequests: AlertItem[];
  procurementStockArrived: AlertItem[];
  nasDegraded: AlertItem[];
  nasOffline: AlertItem[];
  nasLowSpace: AlertItem[];
  resignedHolding: AlertItem[];
  restoreDrillDue: AlertItem[];
  onboardingNotReady: AlertItem[];
  pdpaBreachUnreported: AlertItem[];
  pdpaRequestDue: AlertItem[];
  screenOffline: AlertItem[];
  serviceDown: AlertItem[];
};

type Key = keyof TodayData;
type Urgency = "overdue" | "today" | "backlog";
type Tone = "crit" | "warn" | "info";

// tone = สีจุด/ตัวเลขของหมวด · ไม่ระบุ = ตามความเร่งด่วนของหมวด (เกินกำหนด=แดง วันนี้=เหลือง งานค้าง=ฟ้า)
// หมวดงานค้างที่ระบุ tone เอง: ของหมด (แดง — กระทบงานทันที) · ของใกล้หมด/ไม่มีผู้ถือครอง/รออะไหล่นาน (เหลือง)
// ลำดับในรายการนี้ = ลำดับการ์ดในแต่ละส่วน (การ์ดจับคู่ซ้าย-ขวาตามลำดับ)
const MODULES: { key: Key; title: string; urgency: Urgency; tone?: Tone }[] = [
  { key: "pdpaBreachUnreported", title: "เหตุละเมิด PDPA ยังไม่แจ้ง สคส.", urgency: "overdue", tone: "crit" },   // เส้นตายตามกฎหมาย 72 ชม.
  { key: "serviceDown", title: "บริการล่ม (HIS/CRM/เว็บ)", urgency: "overdue", tone: "crit" },   // ทั้งองค์กรใช้งานไม่ได้ ต้องลงมือทันที
  { key: "overdueRepair", title: "ส่งซ่อมเกินกำหนดคืน", urgency: "overdue" },
  { key: "pmOverdue", title: "PM เกินกำหนด", urgency: "overdue" },
  { key: "ackOverdue", title: "เกิน SLA ตอบรับ ยังไม่มีใครรับ", urgency: "overdue" },
  { key: "designOverdue", title: "งานกราฟิกเลยกำหนดส่ง", urgency: "overdue" },
  { key: "projectOverdue", title: "โครงการเลยกำหนดแต่ยังไม่เสร็จ", urgency: "overdue" },
  { key: "dueTodayRepair", title: "ส่งซ่อมครบกำหนดคืนวันนี้", urgency: "today" },
  { key: "pmDueToday", title: "PM ครบกำหนดวันนี้", urgency: "today" },
  { key: "pdpaRequestDue", title: "คำขอเจ้าของข้อมูลใกล้ครบ 30 วัน", urgency: "today", tone: "warn" },
  { key: "screenOffline", title: "จอประชาสัมพันธ์หลุด", urgency: "today", tone: "warn" },
  { key: "nasDegraded", title: "NAS ดิสก์หรือ RAID ผิดปกติ", urgency: "today", tone: "crit" },
  { key: "nasOffline", title: "NAS ข้อมูลไม่เข้าเกิน 3 ชม.", urgency: "overdue", tone: "crit" },   // ขึ้นกองเกินกำหนด สีแดง (ผู้ใช้ตัดสิน 2569-10-16 — ระบบเฝ้าระวังมองไม่เห็น NAS)
  { key: "outOfStock", title: "ของสิ้นเปลืองหมด", urgency: "backlog", tone: "crit" },
  { key: "lowStock", title: "ของสิ้นเปลืองใกล้หมด", urgency: "backlog", tone: "warn" },
  { key: "nasLowSpace", title: "NAS พื้นที่เหลือต่ำกว่าเกณฑ์", urgency: "backlog", tone: "warn" },
  { key: "resignedHolding", title: "ลาออกแล้วยังค้างคืนอุปกรณ์", urgency: "backlog", tone: "warn" },
  { key: "restoreDrillDue", title: "ครบกำหนดซ้อมกู้คืนข้อมูล", urgency: "backlog", tone: "warn" },
  { key: "onboardingNotReady", title: "ใกล้วันเริ่มงานแต่ยังเตรียมไม่ครบ", urgency: "today", tone: "warn" },
  { key: "pendingRequests", title: "ใบแจ้งซ่อมรอรับเข้า", urgency: "backlog" },
  { key: "hisPendingRequests", title: "คำร้องระบบ HIS รอรับเข้า", urgency: "backlog" },
  { key: "crmPendingRequests", title: "คำร้องระบบ CRM รอรับเข้า", urgency: "backlog" },
  { key: "facilityPendingRequests", title: "คำร้องระบบ รปภ/แม่บ้าน/ยานพาหนะ รอรับเข้า", urgency: "backlog" },
  { key: "waitingPartsLong", title: "รออะไหล่นานเกิน 30 วัน", urgency: "backlog", tone: "warn" },
  { key: "reporterConfirmed", title: "ผู้แจ้งยืนยันแล้ว รอปิดงาน", urgency: "backlog" },
  { key: "reporterReplied", title: "ผู้แจ้งตอบกลับ รอทีมตอบ", urgency: "backlog" },
  { key: "designPendingRequests", title: "งานกราฟิกรอรับงาน", urgency: "backlog" },
  { key: "pendingProcurementRequests", title: "คำขอเบิกของรอตรวจสอบ", urgency: "backlog" },
  { key: "pendingLoanRequests", title: "คำขอยืมของรออนุมัติ", urgency: "backlog" },
  { key: "procurementStockArrived", title: "ของเข้าแล้ว รอจ่ายตามคำขอ", urgency: "backlog" },
  { key: "noOwner", title: "ใช้งานอยู่แต่ไม่มีผู้ถือครอง", urgency: "backlog", tone: "warn" },
  { key: "kpiPending", title: "งวด KPI ยังไม่ได้กรอก", urgency: "backlog" },
  { key: "pendingAccessRequests", title: "คำขอสิทธิ์รออนุมัติ", urgency: "backlog" },
  { key: "projectChangeRequestPending", title: "คำขอแก้ไขโครงการรออนุมัติ", urgency: "backlog" },
];

const URGENCY_META: Record<Urgency, { label: string; tone: Tone }> = {
  overdue: { label: "เกินกำหนด", tone: "crit" },
  today: { label: "วันนี้", tone: "warn" },
  backlog: { label: "งานค้าง", tone: "info" },
};
const ORDER: Urgency[] = ["overdue", "today", "backlog"];
const TONE_RANK: Record<Tone, number> = { crit: 0, warn: 1, info: 2 };
const toneOf = (m: (typeof MODULES)[number]): Tone => m.tone ?? URGENCY_META[m.urgency].tone;

// จำนวนแถวที่โชว์ก่อนกด "ดูทั้งหมด" — หมวดที่มีรายการเป็นร้อย (เช่น "ไม่มีผู้ถือครอง") ทำให้การ์ดสูงเป็นพันพิกเซล
const TOP = 5;
/** ข้อความรองที่สั้นพอจะเป็นป้ายแคปซูลชิดขวา (เช่น "เกินกำหนด 63 วัน") — ยาวกว่านี้ลงไปอยู่ใต้ชื่อ */
const TAG_MAX = 24;

function TodayCard({ m, items }: { m: (typeof MODULES)[number]; items: AlertItem[] }) {
  const [showAll, setShowAll] = useState(false);
  if (items.length === 0) return null;
  const tone = toneOf(m);
  const shown = showAll ? items : items.slice(0, TOP);
  return (
    <article className="nx-card" id={`today-${m.key}`}>
      <div className="nxt-ch">
        <h3>{m.title}</h3>
        <p className={tone === "crit" ? "nx-big crit" : "nx-big"}>{items.length}</p>
      </div>
      <ul className="nxt-rows">
        {shown.map((it, i) => {
          if (m.key === "noOwner") return <AssignOwnerRow key={`${it.href}-${i}`} item={it as NoOwnerAlertItem} />;
          if (m.key === "outOfStock" || m.key === "lowStock") return <QuickReceiveStockRow key={`${it.href}-${i}`} item={it as StockAlertItem} />;
          const stale = m.key === "pendingRequests" && (it as PendingRequestAlertItem).ageDays > PENDING_REQUEST_STALE_DAYS;
          const sub = stale ? `${it.sub} · ค้าง ${(it as PendingRequestAlertItem).ageDays} วัน` : it.sub;
          const asTag = sub.length > 0 && sub.length <= TAG_MAX;
          return (
            <li key={`${it.href}-${i}`} className={stale ? "stale" : undefined}>
              <span className="nxt-m">
                <Link href={it.href}>
                  <span>{it.name}</span>
                  {!asTag && sub && <small>{sub}</small>}
                </Link>
              </span>
              {asTag && <span className={`nxt-tag c-${stale ? "crit" : tone}`}>{sub}</span>}
            </li>
          );
        })}
      </ul>
      {items.length > TOP && (
        <button type="button" className="nxt-more" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? "ย่อรายการ" : `ดูทั้งหมด (+${items.length - TOP})`}
        </button>
      )}
    </article>
  );
}

export function TodayBoard({ data, dateLabel }: {
  data: TodayData;
  /** วันที่ของวันนี้ — คำนวณฝั่ง server ตามเวลาไทย (ห้ามคำนวณตอน render ฝั่ง client: hydration ไม่ตรง) */
  dateLabel: string;
}) {
  const active = MODULES.filter((m) => data[m.key].length > 0);
  const total = active.reduce((s, m) => s + data[m.key].length, 0);
  const countOf = (u: Urgency) => active.filter((m) => m.urgency === u).reduce((s, m) => s + data[m.key].length, 0);
  const overdue = countOf("overdue");
  const shownTotal = useCountTo(total);
  // สีของวัน: แดงเมื่อมีงานเกินกำหนด · เหลืองเมื่อเหลือแต่งานวันนี้/งานค้าง · เขียวเมื่อเคลียร์หมด
  const dayTone = total === 0 ? "ok" : overdue > 0 ? "crit" : "warn";
  // ทางลัดหมวดเรียงตามความด่วน (แดง → เหลือง → ฟ้า) · sort เสถียร ลำดับใน MODULES ตัดสินเมื่อเท่ากัน
  const jumps = [...active].sort((a, b) => TONE_RANK[toneOf(a)] - TONE_RANK[toneOf(b)]);

  return (
    <div className={`nasx nxt t-${dayTone}`}>
      <NxFx />
      <div className="nx-wrap" style={{ "--nx-tone": `var(--nx-${dayTone})` } as React.CSSProperties}>
        <header className="nx-top nx-rv" style={{ "--i": 0 } as React.CSSProperties}>
          <div>
            <p className="nxt-h1">{dateLabel}</p>
            <p className="nx-meta">รายการที่ทีมต้องลงมือทำ</p>
          </div>
          <div className="nxt-topr">
            <span className="nx-pill">{total === 0 ? "ไม่มีงานค้าง" : overdue > 0 ? `เกินกำหนด ${overdue} เรื่อง` : "ไม่มีงานเกินกำหนด"}</span>
            <Link className="nx-chip" href="/calendar">ปฏิทินงาน</Link>
          </div>
        </header>

        <section className="nx-hero nx-rv" style={{ "--i": 1 } as React.CSSProperties} aria-label="สรุปงานที่ต้องทำ">
          <p className="nx-k">ต้องลงมือทำ</p>
          {/* ตัวเลขที่เห็นวิ่งไปหาค่าจริง — screen reader อ่านค่าจริงจาก aria-label ไม่ใช่ค่าระหว่างทาง */}
          <p className={total === 0 ? "nx-num clear" : "nx-num"} role="status" aria-label={`ต้องลงมือทำ ${total} รายการ`}>
            <b aria-hidden="true">{shownTotal}</b><span aria-hidden="true">รายการ</span>
          </p>
          {total === 0 ? (
            <p className="nx-sub">งานของทีมทั้งหมดอยู่ในเกณฑ์ปกติ — เช็คอีกครั้งพรุ่งนี้</p>
          ) : (
            <p className="nx-sub">
              {ORDER.filter((u) => countOf(u) > 0).map((u, i) => (
                <span key={u}>{i > 0 && " · "}{URGENCY_META[u].label} <b>{countOf(u)}</b></span>
              ))}
            </p>
          )}
          {jumps.length > 0 && (
            <nav className="nxt-jump" aria-label="ไปยังหมวด">
              {jumps.map((m) => (
                <a key={m.key} className={`c-${toneOf(m)}`} href={`#today-${m.key}`}>
                  <span>{m.title}</span><b>{data[m.key].length}</b>
                </a>
              ))}
            </nav>
          )}
        </section>

        {ORDER.map((u, si) => {
          const ms = active.filter((m) => m.urgency === u);
          if (ms.length === 0) return null;
          return (
            <section key={u} className="nxt-sec nx-rv" style={{ "--i": 2 + si } as React.CSSProperties}>
              <h2 className={`nxt-sech c-${URGENCY_META[u].tone}`}>{URGENCY_META[u].label} <b>{countOf(u)}</b></h2>
              <div className="nxt-cols">
                {ms.map((m) => <TodayCard key={m.key} m={m} items={data[m.key]} />)}
              </div>
            </section>
          );
        })}
        {total > 0 && <p className="nx-foot">หมวดที่ไม่มีงานจะไม่แสดง</p>}
      </div>
    </div>
  );
}
