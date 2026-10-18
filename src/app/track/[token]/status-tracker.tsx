"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RequestStatus, RepairStatus, RepairType } from "@prisma/client";
import { Loader2, ArrowUp, ThumbsUp } from "lucide-react";
import { formatDate, formatDateTime } from "@/lib/utils";
import { TrackHeader, TrackMeter, TrackTimeline, TrackFolds, TrackFold, type TrackStep } from "@/components/public/track-frame";
import { isOpenRepairStatus } from "@/lib/repair-status";
import { isProgrammerStream } from "@/lib/programmer-workflow";
import { RatingWidget } from "@/components/public/rating-widget";

// เฉพาะฟิลด์ที่หน้านี้ใช้จริง — หน้าแม่ (page.tsx) เลือก select เท่านี้เพราะเป็นหน้าสาธารณะ
// ห้ามขยาย type นี้ให้กว้างกว่านี้โดยไม่เช็คว่า page.tsx select เพิ่มด้วย ไม่งั้นข้อมูลภายในจะรั่วลง RSC payload
type RequestWithRelations = {
  requestNo: string;
  trackToken: string | null;
  status: RequestStatus;
  createdAt: Date;
  updatedAt: Date;
  /** เวลาที่เจ้าหน้าที่ตอบรับจริง / เวลาที่ปิดงานจริง — ใช้เป็นเวลาของขั้นในไทม์ไลน์ */
  respondedAt: Date | null;
  closedAt: Date | null;
  testingAt: Date | null;
  description: string;
  location: string;
  problemTypes: string[];
  reporterName: string;
  reporterSurname: string | null;
  reporterPhone: string | null;
  rating: number | null;
  ratingComment: string | null;
  /** ประเภทคำร้อง — ตัดสินว่าจะโชว์ขั้นตอนของงานซ่อมหรือของงานซอฟต์แวร์ */
  streamCode: string;
  /** ปิดด้วย "ไม่รับดำเนินการ" — ไม่มีขั้นซ่อม/แก้ไข และไม่ขอคะแนน (เหตุผลอยู่ในกล่องคุย) */
  declined: boolean;
  /** ผู้แจ้งกดยืนยันเองแล้วหรือยัง (มีความหมายเฉพาะขั้น "รอทดสอบ/ยืนยัน") */
  reporterConfirmedAt: Date | null;
  /** วันที่โปรแกรมเมอร์ประเมิน+ยืนยันเองว่าจะแก้เสร็จ — มีความหมายเฉพาะ stream non-it_support */
  committedDueDate: Date | null;
  department: { name: string } | null;
  convertedTicket: { status: RepairStatus; type: RepairType; sentDate: Date | null; returnedDate: Date | null; createdAt: Date } | null;
};

const PROBLEM_TYPE_LABELS: Record<string, string> = {
  hardware: "Hardware",
  software: "Software",
  network: "Network",
  other: "อื่นๆ",
};

/**
 * timestamp ต้องเป็นเวลาที่ขั้นนั้นเกิดขึ้นจริงเท่านั้น (createdAt, respondedAt, closedAt, วันที่ของใบซ่อม)
 * ขั้นที่ระบบไม่ได้เก็บเวลาไว้ให้เป็น null — ห้ามใส่ updatedAt แทน (เดิมทุกขั้นขึ้นวันที่ของการแก้ไขล่าสุดเหมือนกันหมด
 * ซึ่งไม่ใช่เวลาของขั้นนั้น) ขั้นปัจจุบันที่ไม่มีเวลาจะแสดง "อัปเดตล่าสุด" จาก updatedAt แทนใน StatusTracker
 */
interface Step {
  key: string;
  title: string;
  reached: boolean;
  timestamp: Date | null;
  /** คอลัมน์เป็น @db.Date (ไม่มีเวลา) — แสดงเฉพาะวันที่ */
  dateOnly?: boolean;
  subtitle?: string;
}

/**
 * ขั้นตอนที่ผู้แจ้งเห็นในหน้าติดตาม
 *
 * เดิมมี 4 ขั้นและกระโดดจาก "กำลังดำเนินการ" ไป "เสร็จสิ้น" เลย ผู้แจ้งจึงไม่มีทางรู้ว่า
 * เครื่องถูกส่งออกไปร้านแล้ว — เป็นช่วงที่รอนานที่สุดพอดี จึงแยก "ส่งซ่อม/รออะไหล่" ออกมาให้เห็น
 */
function buildSteps(request: RequestWithRelations, assignedToName: string | null): Step[] {
  const ticket = request.convertedTicket;
  const done = ticket?.status === "returned" || request.status === "closed";

  // รับเรื่องแล้ว = หลุดจาก "ใหม่" ไปแล้วทุกกรณี (on_hold คือค่าเก่าที่เลิกใช้ ยังเช็คไว้เผื่อแถวตกค้าง)
  const received = request.status !== "new";
  // ระหว่างทาง = มีใบซ่อมเปิดอยู่ หรือรออะไหล่ (ยังไม่ได้เปิดใบซ่อมแต่สั่งของแล้ว)
  const inProgress = done || request.status === "waiting_parts" || (!!ticket && ticket.status !== "cancelled");
  // ขั้นนี้มีจริงเฉพาะเคสที่เปิดใบซ่อม — แต่ "ส่งซ่อมอยู่" มีความหมายแค่กับใบที่เครื่องออกจากตึกจริง
  // (type ไม่ใช่ "internal") ใบซ่อมภายในที่ทีม IT ซ่อมเองไม่เคยพาเครื่องออกจากตึกเลย บอกผู้แจ้งว่า
  // "ส่งซ่อมอยู่" จะกลายเป็นข้อมูลเท็จ (เจอจริง — เดิมไม่แยกตาม type)
  const sentOut = done || (!!ticket && isOpenRepairStatus(ticket.status));
  const sentOutside = sentOut && ticket?.type !== "internal";

  // ไม่รับดำเนินการ: ไม่เคยมีงานซ่อมเกิดขึ้น — เหลือแค่ ส่ง → รับเรื่อง → ไม่รับ
  if (request.declined) {
    return [
      { key: "submitted", title: "ส่งแจ้งซ่อม", reached: true, timestamp: request.createdAt },
      { key: "received", title: "รับเรื่องแล้ว", reached: true, timestamp: request.respondedAt, subtitle: "รับเรื่องโดยฝ่าย IT" },
      { key: "completed", title: "ไม่รับดำเนินการ", reached: true, timestamp: request.closedAt, subtitle: "ดูเหตุผลในกล่องข้อความด้านล่าง" },
    ];
  }

  const all: Step[] = [
    {
      key: "submitted",
      title: "ส่งแจ้งซ่อม",
      reached: true,
      timestamp: request.createdAt,
    },
    {
      key: "received",
      title: "รับเรื่องแล้ว",
      reached: received,
      timestamp: received ? request.respondedAt : null,
      subtitle: received ? (assignedToName ? `ผู้ดูแล: ${assignedToName}` : "รับเรื่องโดยฝ่าย IT") : "รอดำเนินการ",
    },
    {
      key: "in_progress",
      title: "กำลังดำเนินการ",
      reached: inProgress,
      timestamp: inProgress ? ticket?.createdAt ?? null : null,
      subtitle: request.status === "waiting_parts" ? "รออะไหล่" : undefined,
    },
    {
      key: "sent_out",
      title: sentOut && !sentOutside ? "กำลังซ่อมภายใน" : "ส่งซ่อมอยู่",
      reached: sentOut,
      timestamp: sentOut ? ticket?.sentDate ?? null : null,
      dateOnly: true,
      subtitle: sentOut && !done ? (sentOutside ? "อยู่ระหว่างซ่อมที่ร้าน" : "ทีม IT กำลังซ่อมอยู่ เครื่องยังอยู่ในโรงพยาบาล") : undefined,
    },
    {
      key: "completed",
      title: "ดำเนินการเสร็จสิ้น",
      reached: done,
      // มีใบซ่อม = วันที่รับเครื่องคืน (closedAt ของคำร้องคือตอนเปิดใบซ่อม ไม่ใช่ตอนงานเสร็จ)
      timestamp: done ? (ticket ? ticket.returnedDate : request.closedAt) : null,
      dateOnly: !!ticket,
    },
  ];
  // ปิดงานโดยไม่เคยเปิดใบซ่อม = ไม่เคยมีขั้น "ส่งซ่อมอยู่" — เดิมขั้นนี้ติ๊กถูกตามไปด้วยทั้งที่เครื่องไม่เคยออกจากโต๊ะ
  return done && !ticket ? all.filter((s) => s.key !== "sent_out") : all;
}

/** ข้อความในกล่องคุย — ของผู้แจ้ง (fromReporter) หรือของเจ้าหน้าที่ที่ตั้งใจตอบผู้แจ้ง */
export type PublicComment = { id: number; body: string; createdAt: Date; fromReporter: boolean };

/**
 * ขั้นตอนของงานซอฟต์แวร์ (HIS/CRM) — คนละเส้นทางกับงานซ่อมโดยสิ้นเชิง
 *
 * เดิมหน้านี้ใช้ buildSteps() ของงานซ่อมกับทุก stream ผู้แจ้ง HIS จึงเห็นขั้น "ส่งซ่อมอยู่" พร้อมไอคอน
 * รถบรรทุก ซึ่งไม่มีทางเกิดกับบั๊กโปรแกรม และสถานะ "รอทดสอบ/ยืนยัน" ไม่เข้าเงื่อนไขไหนเลย ผู้แจ้งจึง
 * เห็นแค่ "รับเรื่องแล้ว" ทั้งที่โปรแกรมเมอร์ส่งงานคืนไปแล้ว (เจอตอนตรวจ 2569-09-06)
 */
function buildProgrammerSteps(request: RequestWithRelations, assignedToName: string | null): Step[] {
  const closed = request.status === "closed";
  const received = request.status !== "new";
  const working = closed || request.status === "reviewing" || request.status === "testing";
  const awaiting = closed || request.status === "testing";

  if (request.declined) {
    return [
      { key: "submitted", title: "ส่งคำร้อง", reached: true, timestamp: request.createdAt },
      { key: "received", title: "รับเรื่องแล้ว", reached: true, timestamp: request.respondedAt },
      { key: "completed", title: "ไม่รับดำเนินการ", reached: true, timestamp: request.closedAt, subtitle: "ดูเหตุผลในกล่องข้อความด้านล่าง" },
    ];
  }

  return [
    { key: "submitted", title: "ส่งคำร้อง", reached: true, timestamp: request.createdAt },
    {
      key: "received", title: "รับเรื่องแล้ว", reached: received,
      timestamp: received ? request.respondedAt : null,
      subtitle: received ? (assignedToName ? `ผู้ดูแล: ${assignedToName}` : "รับเรื่องแล้ว") : "รอดำเนินการ",
    },
    {
      key: "working", title: "กำลังแก้ไข", reached: working,
      // ออกจาก "ใหม่" = เข้าขั้นกำลังแก้ไขทันที (ไม่มีสถานะคั่นกลาง) จึงเป็นเวลาเดียวกับที่รับเรื่อง
      timestamp: working ? request.respondedAt : null,
      // แสดงเฉพาะตอนยังไม่ถึงขั้นสุดท้าย — พอเข้าขั้น "รอคุณยืนยัน" แล้วให้ subtitle ของขั้นนั้นพูดแทน
      subtitle: working && !awaiting && request.committedDueDate
        ? `คาดว่าจะแก้เสร็จ: ${formatDate(request.committedDueDate)}`
        : undefined,
    },
    {
      key: "awaiting", title: "รอคุณยืนยัน", reached: awaiting,
      // ใบที่เข้าขั้นนี้ก่อนมีคอลัมน์ testingAt (2569-10-12) ไม่มีเวลา
      timestamp: awaiting ? request.testingAt : null,
      subtitle: request.status === "testing"
        ? (request.reporterConfirmedAt ? "คุณยืนยันแล้ว — รอเจ้าหน้าที่ปิดงาน" : "แก้เสร็จแล้ว รบกวนช่วยตรวจสอบ")
        : undefined,
    },
    { key: "completed", title: "ปิดงาน", reached: closed, timestamp: closed ? request.closedAt : null },
  ];
}

/**
 * ประโยคคำตอบบนสุดของหน้า ("เรื่องของฉันถึงไหนแล้ว") — คิดจากขั้นล่าสุดที่ถึงแล้วของ buildSteps/buildProgrammerSteps
 * เพิ่มขั้นใหม่ต้องเพิ่มประโยคที่นี่ด้วย (ขั้นที่ไม่มีประโยคจะใช้ชื่อขั้นแทน)
 */
function headline(request: RequestWithRelations, current: Step, programmer: boolean, waitingPartsLabel: string): string {
  // "ฝ่าย IT" ลงท้ายด้วยอักษรละติน ต่อกับคำไทยต้องเว้นวรรค (เคยขึ้น "รอฝ่าย ITรับเรื่อง")
  const who = programmer ? "ผู้ดูแลระบบ" : "ฝ่าย IT ";
  if (request.declined) return `${who}ไม่รับดำเนินการเรื่องนี้`;
  switch (current.key) {
    case "submitted": return `ส่งเรื่องแล้ว รอ${who}รับเรื่อง`;
    case "received": return `${who}รับเรื่องแล้ว`;
    case "in_progress": return request.status === "waiting_parts" ? `กำลังดำเนินการ ${waitingPartsLabel}` : "กำลังดำเนินการ";
    case "sent_out": return request.convertedTicket?.type === "internal" ? "ทีม IT กำลังซ่อมเครื่องอยู่" : "เครื่องอยู่ระหว่างซ่อมที่ร้าน";
    case "working": return "กำลังแก้ไข";
    case "awaiting": return request.reporterConfirmedAt ? "คุณยืนยันแล้ว รอเจ้าหน้าที่ปิดงาน" : "แก้เสร็จแล้ว รอคุณยืนยัน";
    case "completed": return programmer ? "ปิดงานแล้ว" : "ดำเนินการเสร็จแล้ว";
    default: return current.title;
  }
}

export function StatusTracker({ request, assignedToName, waitingPartsLabel, comments, kind }: { request: RequestWithRelations; assignedToName: string | null; waitingPartsLabel: string; comments: PublicComment[]; /** ชื่อบริการที่แสดงเหนือประโยคคำตอบ (ชื่อเดียวกับป้ายบน /service) */ kind: string }) {
  const programmer = isProgrammerStream(request.streamCode);
  const steps = programmer ? buildProgrammerSteps(request, assignedToName) : buildSteps(request, assignedToName);
  const completed = steps[steps.length - 1].reached;
  const reporter = [request.reporterName, request.reporterSurname].filter(Boolean).join(" ");

  // ขั้นปัจจุบัน = ขั้นล่าสุดที่ถึงแล้ว (ขั้นแรกถึงเสมอ)
  const currentIdx = steps.reduce((last, s, i) => (s.reached ? i : last), 0);
  const current = steps[currentIdx];
  const trackSteps: TrackStep[] = steps.map((s, i) => ({
    key: s.key,
    title: s.title,
    state: !s.reached ? "todo" : i === currentIdx ? "now" : "done",
    date: s.timestamp
      ? (s.dateOnly ? formatDate(s.timestamp) : formatDateTime(s.timestamp))
      : i === currentIdx ? `อัปเดตล่าสุด ${formatDateTime(request.updatedAt)}` : null,
    note: s.subtitle,
  }));
  // ข้อมูลของเรื่องที่แจ้ง — อยู่บนหัวใต้เรื่องที่แจ้ง (เดิมซ้ำอยู่ในส่วนพับ "เรื่องที่แจ้งไว้" ด้านล่าง ผู้ใช้ให้ยกขึ้นมา 2569-10-12)
  const meta = [
    { label: "ผู้แจ้ง", value: reporter || "-" },
    { label: "แผนก", value: request.department?.name ?? "ไม่ระบุแผนก" },
    // HIS/CRM ไม่เก็บสถานที่ตั้งแต่ในฟอร์มแล้ว — โชว์ "สถานที่" เปล่า ๆ ดูเหมือนข้อมูลหาย
    ...(!programmer && request.location ? [{ label: "สถานที่", value: request.location }] : []),
    ...(request.problemTypes.length > 0 ? [{ label: "ประเภท", value: request.problemTypes.map((pt) => PROBLEM_TYPE_LABELS[pt] ?? pt).join(", ") }] : []),
    { label: "แจ้งเมื่อ", value: formatDateTime(request.createdAt) },
  ];
  // จบงานแบบสำเร็จ (ไม่ใช่ "ไม่รับดำเนินการ") — ทั้งแถบและไทม์ไลน์เป็นสีสำเร็จ
  const finished = completed && !request.declined;

  // บรรทัดรองใต้ประโยคคำตอบ: ผู้ดูแล และกำหนดที่โปรแกรมเมอร์ประเมินเอง (โชว์ตราบที่ยังไม่ปิดงาน — ดู docs/adr/0012)
  const sub = [
    request.declined ? "ดูเหตุผลในข้อความจากเจ้าหน้าที่" : null,
    !request.declined && assignedToName ? `ผู้ดูแล: ${assignedToName}` : null,
    programmer && !completed && request.committedDueDate ? `คาดว่าจะแก้เสร็จ: ${formatDate(request.committedDueDate)}` : null,
  ].filter(Boolean).join(" · ");

  return (
    <div className="nxtk-page">
      {/* จอกว้าง: หัว + แถบขั้นพร้อมชื่อและเวลาเต็มความกว้าง แล้วค่อยแบ่งสองคอลัมน์ (สิ่งที่ต้องทำ/เรื่องที่แจ้ง | ห้องคุย)
          เดิมทุกอย่างซ้อนลงมาในคอลัมน์ซ้ายยาวเกินจอ ขณะที่คอลัมน์ขวาว่าง */}
      <div className="nxtk-head">
        <TrackHeader
          service={request.streamCode === "his" ? "his" : request.streamCode === "crm" ? "crm" : "repair"}
          kind={kind}
          heading={headline(request, current, programmer, waitingPartsLabel)}
          sub={sub || null}
          topic={request.description}
          meta={meta}
          finished={finished}
          requestNo={request.requestNo}
          trackToken={request.trackToken}
        />
        <TrackMeter steps={trackSteps} finished={finished} labels />
      </div>

      <div className="nxtk-main">
      <div className="nxtk-side">

        {request.status === "waiting_parts" && (
          <p className="nxtk-note warn">
            <span><b>{waitingPartsLabel}</b> เจ้าหน้าที่จะอัปเดตความคืบหน้าให้ทราบ</span>
          </p>
        )}

        {/* ยืนยันว่าใช้งานได้แล้ว — เฉพาะขั้น "รอทดสอบ/ยืนยัน" ซึ่งเป็นขั้นเดียวที่คำถามนี้มีความหมาย
            ไม่ปิดใบเอง เป็นการส่งสัญญาณให้ทีมเท่านั้น (ดู docs/adr/0011) */}
        {request.status === "testing" && request.trackToken && (
          <ConfirmWidget trackToken={request.trackToken} confirmedAt={request.reporterConfirmedAt} />
        )}

        {/* id="rate": QR ให้คะแนนที่เจ้าหน้าที่ยื่นให้ตอนปิดงานชี้มาที่ /track/<token>#rate — เปิดแล้วเลื่อนมาที่ดาวเลย */}
        {completed && !request.declined && request.trackToken && (
          <div id="rate" style={{ scrollMarginTop: 16 }}>
            <RatingWidget
              endpoint={`/api/track/${request.trackToken}/rate`}
              existingRating={request.rating}
              existingComment={request.ratingComment}
            />
          </div>
        )}

        <TrackFolds>
          <TrackFold id="track-steps" title="ขั้นของงานทั้งหมด" narrowOnly>
            <TrackTimeline steps={trackSteps} finished={finished} />
          </TrackFold>
        </TrackFolds>
      </div>

      {/* ห้องคุยกับเจ้าหน้าที่ — เปิดทุก stream เพราะคนแจ้งซ่อม IT เจอทางตันเดียวกัน
          (เครื่องยังไม่หายดีหลังรับคืน แล้วไม่มีที่พิมพ์บอก) */}
      {request.trackToken && <ReplyThread trackToken={request.trackToken} comments={comments} closed={completed} />}
      </div>
    </div>
  );
}

/**
 * ปุ่ม "ใช้งานได้แล้ว" — ตั้งธงอย่างเดียว ไม่เปลี่ยนสถานะ
 * ตั้งใจไม่มีปุ่ม "ยังไม่หาย" คู่กัน: คนที่ยังไม่หายพิมพ์บอกได้ที่ห้องคุย ซึ่งไม่ไปยุ่งกับขั้นของงาน
 * ที่เป็นของเจ้าหน้าที่ (ตัดสินใจร่วมกับผู้ใช้ 2569-09-06 — ดู docs/adr/0011)
 */
function ConfirmWidget({ trackToken, confirmedAt }: { trackToken: string; confirmedAt: Date | null }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  if (confirmedAt || done) {
    return (
      <p className="nxtk-note">
        <span><b>คุณยืนยันแล้วว่าใช้งานได้</b> รอเจ้าหน้าที่ตรวจสอบและปิดงาน</span>
      </p>
    );
  }

  async function submit() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/track/${trackToken}/confirm`, { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
        setLoading(false);
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setError("ไม่สามารถส่งข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
      setLoading(false);
    }
  }

  return (
    <section className="nxtk-act">
      <h2>เจ้าหน้าที่แก้ไขเสร็จแล้ว ใช้งานได้ปกติไหม</h2>
      <p>ถ้าใช้งานได้แล้ว กดยืนยันเพื่อให้เจ้าหน้าที่ปิดงาน ถ้ายังไม่หาย พิมพ์บอกในช่องข้อความ</p>
      {error && <p className="nxtk-err" role="alert">{error}</p>}
      <button type="button" className="nxsf-send" onClick={submit} disabled={loading} aria-busy={loading || undefined}>
        {loading ? <Loader2 className="spin" aria-hidden /> : <ThumbsUp aria-hidden />}
        {loading ? "กำลังส่ง…" : "ใช้งานได้แล้ว"}
      </button>
    </section>
  );
}

/** ห้องคุยระหว่างผู้แจ้งกับเจ้าหน้าที่ — ผู้แจ้งเห็นเฉพาะข้อความที่เจ้าหน้าที่ติ๊ก "ตอบผู้แจ้ง" (internal=false) */
function ReplyThread({ trackToken, comments, closed }: { trackToken: string; comments: PublicComment[]; /** งานจบแล้ว — ยังพิมพ์ได้ (ข้อความไม่เปลี่ยนสถานะ และเจ้าหน้าที่ยังได้รับแจ้งเตือน) */ closed: boolean }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit() {
    const text = body.trim();
    if (!text) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/track/${trackToken}/comment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "ส่งข้อความไม่สำเร็จ");
        setLoading(false);
        return;
      }
      setBody("");
      setSent(true);
      setLoading(false);
      router.refresh();
    } catch {
      setError("ไม่สามารถส่งข้อความได้ กรุณาลองใหม่อีกครั้ง");
      setLoading(false);
    }
  }

  return (
    <section className={comments.length > 0 ? "nxtk-room" : "nxtk-room empty"}>
      <h2>คุยกับเจ้าหน้าที่</h2>

      {comments.length > 0 ? (
        <ol className="nxtk-msgs">
          {comments.map((c) => (
            <li key={c.id} className={c.fromReporter ? "me" : undefined}>
              <p>{c.body}</p>
              <small>{c.fromReporter ? "คุณ" : "เจ้าหน้าที่"} · {formatDateTime(c.createdAt)}</small>
            </li>
          ))}
        </ol>
      ) : (
        <p className="nxtk-empty">
          {closed
            ? "ยังไม่มีข้อความ งานนี้จบแล้ว แต่ถ้ายังมีปัญหาเรื่องเดิม พิมพ์บอกได้ที่นี่ เจ้าหน้าที่จะได้รับแจ้งเตือน"
            : "ยังไม่มีข้อความ ถ้ามีรายละเอียดเพิ่ม พิมพ์บอกได้เลย"}
        </p>
      )}

      <div className="nxtk-dockbar">
        <div className="nxtk-compose">
          <textarea
            id="track-reply"
            className="nxsf-in"
            aria-label="ข้อความถึงเจ้าหน้าที่"
            value={body}
            onChange={(e) => { setBody(e.target.value); setSent(false); }}
            placeholder="พิมพ์ข้อความถึงเจ้าหน้าที่…"
            maxLength={1000}
          />
          <button type="button" className="nxtk-go" onClick={submit} disabled={loading || !body.trim()} aria-label="ส่งข้อความ">
            {loading ? <Loader2 className="nxtk-spin" aria-hidden /> : <ArrowUp aria-hidden />}
          </button>
        </div>
      </div>
      {error && <p className="nxtk-err" role="alert">{error}</p>}
      {sent && !error && <p className="nxtk-ok" role="status">ส่งข้อความแล้ว เจ้าหน้าที่จะได้รับแจ้งเตือน</p>}
      <p className="nxtk-help">ข้อความไม่เปลี่ยนสถานะงาน เจ้าหน้าที่เป็นคนเปลี่ยนสถานะ</p>
    </section>
  );
}
