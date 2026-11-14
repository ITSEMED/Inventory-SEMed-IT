"use client";

import Link from "@/components/ui/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CheckCircle2, ChevronDown, ChevronLeft, RefreshCw } from "lucide-react";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { formatTrackToken } from "@/lib/track-token";

/**
 * ชิ้นส่วนของหน้าผลการติดตามในหมวดบริการ (ธีม nx · nxtk-, CSS อยู่ใน nx-public.css)
 * แบบ: docs/mockups/service-track-nx-minimal-b.html "ห้องคุย" + เลขที่และรหัสติดตามอยู่บนหน้า (ผู้ใช้เลือก 2569-10-07)
 *
 * ลำดับของหน้า: คำตอบเป็นประโยค → เลขที่/รหัส → แถบ 1 ช่องต่อ 1 ขั้น → สิ่งที่ผู้แจ้งต้องทำ (ถ้ามี)
 * → ส่วนพับ (ขั้นของงานทั้งหมด, เรื่องที่แจ้งไว้) → ห้องคุย
 */

export type TrackStep = { key: string; title: string; state: "done" | "now" | "todo"; date?: string | null; note?: string };

const STATE_SR = { done: "ถึงแล้ว", now: "ขั้นปัจจุบัน", todo: "ยังไม่ถึง" } as const;

/** แถวทางออกบนสุด — กลับหน้าบริการ และไปค้นรหัสอื่น (ช่องรหัสรวมอยู่ที่ /service) */
export function TrackNav() {
  return (
    <nav className="nxsf-nav" aria-label="ทางออก">
      <Link href="/service">
        <ChevronLeft aria-hidden="true" />
        บริการทั้งหมด
      </Link>
      <Link href="/service">ค้นรหัสอื่น</Link>
    </nav>
  );
}

/** ส่วนบน: ชนิดของเรื่อง → คำตอบเป็นประโยค (ตัวหนังสือใหญ่สุดของหน้า) → เลขที่และรหัสติดตาม */
export function TrackHeader({
  service,
  kind,
  heading,
  sub,
  requestNo,
  requestNoLabel = "เลขที่",
  trackToken,
  topic,
  meta,
  finished,
}: {
  service: ServiceKey;
  kind: string;
  heading: string;
  sub?: string | null;
  requestNo?: string | null;
  requestNoLabel?: string;
  trackToken?: string | null;
  /** เรื่องที่แจ้ง (ข้อความของผู้แจ้งเอง) — ตัวใหญ่รองจากประโยคคำตอบ · ยาวเกิน 3 บรรทัดตัดไว้ มีปุ่มกางอ่านทั้งหมด */
  topic?: string | null;
  /** ข้อมูลของเรื่อง (ผู้แจ้ง แผนก แจ้งเมื่อ …) — แถวเดียวใต้เรื่องที่แจ้ง */
  meta?: { label: string; value: string }[];
  /** จบงานแบบสำเร็จ — ประโยคคำตอบมีเครื่องหมายถูกสีสำเร็จนำหน้า */
  finished?: boolean;
}) {
  const Icon = PUBLIC_SERVICES[service].icon;
  const [openTopic, setOpenTopic] = useState(false);
  const longTopic = !!topic && (topic.length > 220 || topic.split("\n").length > 3);
  return (
    <header className="nxtk-top">
      <span className="nxtk-kind">
        <i>
          <Icon strokeWidth={1.9} aria-hidden="true" />
        </i>
        {kind}
      </span>
      <h1 className={finished ? "fin" : undefined}>
        {finished && <CheckCircle2 strokeWidth={1.6} aria-hidden="true" />}
        {heading}
      </h1>
      {sub && <p>{sub}</p>}
      {topic && (
        <div className="nxtk-topic">
          <span>เรื่องที่แจ้ง</span>
          <q className={longTopic && !openTopic ? "clamp" : undefined}>{topic}</q>
          {longTopic && (
            <button type="button" className="nxtk-more" aria-expanded={openTopic} onClick={() => setOpenTopic(!openTopic)}>
              {openTopic ? "ย่อ" : "อ่านทั้งหมด"}
            </button>
          )}
        </div>
      )}
      {meta && meta.length > 0 && (
        <dl className="nxtk-meta">
          {meta.map((m) => (
            <div key={m.label}>
              <dt>{m.label}</dt>
              <dd>{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {(requestNo || trackToken) && (
        <div className="nxtk-ids">
          {requestNo && (
            <span className="nxtk-plate">
              <span>{requestNoLabel}</span>
              <b>{requestNo}</b>
            </span>
          )}
          {trackToken && (
            <span className="nxtk-plate">
              <span>รหัสติดตาม</span>
              <b>{formatTrackToken(trackToken)}</b>
            </span>
          )}
        </div>
      )}
    </header>
  );
}

/** แถบ 1 ช่อง = 1 ขั้นของงาน + "ขั้น 3 จาก 5 · ถัดไป: …" + ปุ่มโหลดสถานะล่าสุด (โหลดข้อมูลของหน้าใหม่ — ผู้แจ้งเปลี่ยนสถานะเองไม่ได้ ชื่อปุ่มจึงไม่ใช้คำว่า "อัปเดต") */
export function TrackMeter({ steps, refresh = true, finished, labels }: { steps: TrackStep[]; /** จบงานแบบสำเร็จ — ทุกช่องเป็นสีสำเร็จ */ finished?: boolean; /** จอกว้าง: ชื่อขั้น + เวลาใต้แต่ละช่อง (แทนไทม์ไลน์แนวตั้ง — ใช้คู่กับ TrackFold narrowOnly) จอแคบซ่อน */ labels?: boolean; /** หน้าที่มีหลายแถบ (ยืมหลายเครื่อง) ให้มีปุ่มอัปเดตที่แถบแรกแถบเดียว */ refresh?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // ไม่มีขั้นปัจจุบัน = ถึงขั้นสุดท้ายแล้ว (หรือเรื่องหยุดกลางทาง) → ชี้ขั้นล่าสุดที่ถึงแล้ว
  const nowIdx = steps.findIndex((s) => s.state === "now");
  const idx = nowIdx >= 0 ? nowIdx : Math.max(0, steps.map((s) => s.state).lastIndexOf("done"));
  const next = steps[idx + 1];
  return (
    <div className="nxtk-meter">
      <div className={finished ? "nxtk-segs fin" : "nxtk-segs"} aria-hidden="true">
        {steps.map((s) => (
          <i key={s.key} className={s.state === "todo" ? undefined : s.state} />
        ))}
      </div>
      {labels && (
        <ol className={finished ? "nxtk-steps fin" : "nxtk-steps"} style={{ ["--n" as string]: steps.length }}>
          {steps.map((s) => (
            <li key={s.key} className={s.state}>
              <b>
                {s.title}
                <span className="nx-sr"> ({STATE_SR[s.state]})</span>
              </b>
              {s.date && <time>{s.date}</time>}
              {s.note && <span>{s.note}</span>}
            </li>
          ))}
        </ol>
      )}
      <div className="nxtk-where">
        <span>
          ขั้น <b>{idx + 1} จาก {steps.length}</b>
          {next ? ` · ถัดไป: ${next.title}` : finished ? " · ครบทุกขั้นแล้ว" : " · ขั้นสุดท้าย"}
        </span>
        {refresh && (
          <button type="button" className="nxtk-ref" onClick={() => start(() => router.refresh())} aria-busy={pending || undefined}>
            <RefreshCw aria-hidden className={pending ? "nxtk-spin" : undefined} />
            {pending ? "กำลังโหลด…" : "โหลดสถานะล่าสุด"}
          </button>
        )}
      </div>
    </div>
  );
}

/** ขั้นของงานแบบเส้นแนวตั้ง — ถึงแล้ว = จุดทึบมีเครื่องหมายถูก · ขั้นปัจจุบัน = วงสีบริการ · ยังไม่ถึง = เส้นประ (มีข้อความกำกับสถานะสำหรับโปรแกรมอ่านจอ) */
export function TrackTimeline({ steps, finished }: { steps: TrackStep[]; /** จบงานแบบสำเร็จ — ขั้นสุดท้ายเป็นเครื่องหมายถูกสีสำเร็จ */ finished?: boolean }) {
  return (
    <ol className={finished ? "nxtk-tl fin" : "nxtk-tl"}>
      {steps.map((s) => (
        <li key={s.key} className={s.state}>
          {(s.state === "done" || (finished && s.state === "now")) && <Check className="ck" strokeWidth={3} aria-hidden="true" />}
          <b>
            {s.title}
            <span className="nx-sr"> ({STATE_SR[s.state]})</span>
          </b>
          {s.date && <time>{s.date}</time>}
          {s.note && (s.state === "todo" ? <em>{s.note}</em> : <span>{s.note}</span>)}
        </li>
      ))}
    </ol>
  );
}

const WIDE_QUERY = "(min-width: 932px)"; // เท่ากับเนื้อหากว้าง 900px (หักขอบซ้ายขวา 16px) ที่หน้าเป็นสองคอลัมน์
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** กล่องของส่วนพับ */
export function TrackFolds({ children }: { children: React.ReactNode }) {
  return <div className="nxtk-folds">{children}</div>;
}

/**
 * ส่วนพับ — หัวข้อเป็น <h2><button aria-expanded> (ไม่ใช้ <summary>: โปรแกรมอ่านจอบางตัวไม่นับเป็นหัวข้อ)
 * openOnWide: จอกว้างกางไว้ตั้งแต่แรก จอแคบพับ · ผู้ใช้กดเองแล้วใช้ค่าที่กดเสมอ
 */
export function TrackFold({ id, title, small, openOnWide = false, narrowOnly = false, children }: { id: string; title: string; small?: string | null; openOnWide?: boolean; /** ซ่อนบนจอกว้าง — เนื้อหาเดียวกันแสดงที่อื่นแล้ว (ชื่อขั้นใต้แถบของ TrackMeter labels) */ narrowOnly?: boolean; children: React.ReactNode }) {
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? (openOnWide && wide);
  return (
    <section className={narrowOnly ? "nxtk-fold narrow" : "nxtk-fold"}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setChosen(!open)}>
          <span>
            {title}
            {small && <small>{small}</small>}
          </span>
          <ChevronDown aria-hidden="true" />
        </button>
      </h2>
      <div id={id}>{children}</div>
    </section>
  );
}

/** ไม่พบเรื่องที่ใช้รหัสนี้ — ไม่ทำทางตัน: กลับไปใส่รหัสใหม่ หรือเริ่มเรื่องใหม่ */
export function TrackNotFound({ token, newHref, newLabel }: { token: string; newHref: string; newLabel: string }) {
  return (
    <section className="nxtk-nf">
      <h1>ไม่พบเรื่องที่ใช้รหัสนี้</h1>
      <p>
        รหัสที่เปิดคือ <b className="nxtk-mono">{token.slice(0, 40)}</b> ตรวจตัวอักษรกับรหัสที่ได้รับตอนส่งเรื่องอีกครั้ง
      </p>
      <div className="nxsf-acts">
        <Link className="nxsf-send" href="/service">
          ใส่รหัสใหม่ <ArrowRight aria-hidden />
        </Link>
        <Link className="nxsf-alt" href={newHref}>
          {newLabel}
        </Link>
      </div>
    </section>
  );
}

/** หน้าติดตามที่ไม่มีห้องคุย (เบิก ยืม สิทธิ์ กราฟิก ไอเดีย) — คอลัมน์เดียว เรียงส่วนบนลงล่าง */
export function TrackSolo({ children }: { children: React.ReactNode }) {
  return <div className="nxtk-solo">{children}</div>;
}

/** บรรทัดแจ้ง: จุดสี + ข้อความเสมอ (warn = รอ, crit = ไม่อนุมัติ/ยกเลิก, ไม่ระบุ = ข้อมูลทั่วไป) */
export function TrackNote({ tone, children }: { tone?: "warn" | "crit" | "ok"; children: React.ReactNode }) {
  return (
    <p className={tone ? `nxtk-note ${tone}` : "nxtk-note"}>
      <span>{children}</span>
    </p>
  );
}
