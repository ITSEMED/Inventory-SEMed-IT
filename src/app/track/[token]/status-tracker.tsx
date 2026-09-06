"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RequestStatus, RepairStatus, RepairType } from "@prisma/client";
import { CheckCircle2, Circle, Clock, Wrench, Truck, PackageCheck, Star, Loader2, MessageSquare, Send, ThumbsUp } from "lucide-react";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { isOpenRepairStatus } from "@/lib/repair-status";
import { isProgrammerStream } from "@/lib/programmer-workflow";

// เฉพาะฟิลด์ที่หน้านี้ใช้จริง — หน้าแม่ (page.tsx) เลือก select เท่านี้เพราะเป็นหน้าสาธารณะ
// ห้ามขยาย type นี้ให้กว้างกว่านี้โดยไม่เช็คว่า page.tsx select เพิ่มด้วย ไม่งั้นข้อมูลภายในจะรั่วลง RSC payload
type RequestWithRelations = {
  requestNo: string;
  trackToken: string | null;
  status: RequestStatus;
  createdAt: Date;
  updatedAt: Date;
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

interface Step {
  key: string;
  title: string;
  icon: typeof CheckCircle2;
  reached: boolean;
  timestamp: Date | null;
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

  return [
    {
      key: "submitted",
      title: "ส่งแจ้งซ่อม",
      icon: Circle,
      reached: true,
      timestamp: request.createdAt,
    },
    {
      key: "received",
      title: "รับเรื่องแล้ว",
      icon: Clock,
      reached: received,
      timestamp: received ? request.updatedAt : null,
      subtitle: received ? (assignedToName ? `ผู้ดูแล: ${assignedToName}` : "รับเรื่องโดยฝ่าย IT") : "รอดำเนินการ",
    },
    {
      key: "in_progress",
      title: "กำลังดำเนินการ",
      icon: Wrench,
      reached: inProgress,
      timestamp: inProgress ? ticket?.createdAt ?? request.updatedAt : null,
      subtitle: request.status === "waiting_parts" ? "รออะไหล่" : undefined,
    },
    {
      key: "sent_out",
      title: sentOut && !sentOutside ? "กำลังซ่อมภายใน" : "ส่งซ่อมอยู่",
      icon: sentOut && !sentOutside ? Wrench : Truck,
      reached: sentOut,
      timestamp: sentOut ? ticket?.sentDate ?? ticket?.createdAt ?? null : null,
      subtitle: sentOut && !done ? (sentOutside ? "อยู่ระหว่างซ่อมที่ร้าน" : "ทีม IT กำลังซ่อมอยู่ เครื่องยังอยู่ในโรงพยาบาล") : undefined,
    },
    {
      key: "completed",
      title: "ดำเนินการเสร็จสิ้น",
      icon: PackageCheck,
      reached: done,
      timestamp: done ? ticket?.returnedDate ?? request.updatedAt : null,
    },
  ];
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

  return [
    { key: "submitted", title: "ส่งคำร้อง", icon: Circle, reached: true, timestamp: request.createdAt },
    {
      key: "received", title: "รับเรื่องแล้ว", icon: Clock, reached: received,
      timestamp: received ? request.updatedAt : null,
      subtitle: received ? (assignedToName ? `ผู้ดูแล: ${assignedToName}` : "รับเรื่องแล้ว") : "รอดำเนินการ",
    },
    {
      key: "working", title: "กำลังแก้ไข", icon: Wrench, reached: working,
      timestamp: working ? request.updatedAt : null,
      // แสดงเฉพาะตอนยังไม่ถึงขั้นสุดท้าย — พอเข้าขั้น "รอคุณยืนยัน" แล้วให้ subtitle ของขั้นนั้นพูดแทน
      subtitle: working && !awaiting && request.committedDueDate
        ? `คาดว่าจะแก้เสร็จ: ${formatDate(request.committedDueDate)}`
        : undefined,
    },
    {
      key: "awaiting", title: "รอคุณยืนยัน", icon: CheckCircle2, reached: awaiting,
      timestamp: awaiting ? request.updatedAt : null,
      subtitle: request.status === "testing"
        ? (request.reporterConfirmedAt ? "คุณยืนยันแล้ว — รอเจ้าหน้าที่ปิดงาน" : "แก้เสร็จแล้ว รบกวนช่วยตรวจสอบ")
        : undefined,
    },
    { key: "completed", title: "ปิดงาน", icon: PackageCheck, reached: closed, timestamp: closed ? request.updatedAt : null },
  ];
}

export function StatusTracker({ request, assignedToName, waitingPartsLabel, comments }: { request: RequestWithRelations; assignedToName: string | null; waitingPartsLabel: string; comments: PublicComment[] }) {
  const programmer = isProgrammerStream(request.streamCode);
  const steps = programmer ? buildProgrammerSteps(request, assignedToName) : buildSteps(request, assignedToName);
  const completed = steps[steps.length - 1].reached;
  const reporter = [request.reporterName, request.reporterSurname].filter(Boolean).join(" ");

  const stepItems: StepItem[] = steps.map((step, idx) => {
    const isLast = idx === steps.length - 1;
    const nextReached = isLast ? true : steps[idx + 1].reached;
    const state: StepItem["state"] = !step.reached ? "todo" : nextReached ? "done" : "active";
    return {
      key: step.key,
      label: step.title,
      state,
      icon: isLast ? <PackageCheck className="h-4 w-4" /> : undefined,
    };
  });
  const stepsWithTimestamp = steps.filter((step) => step.timestamp);

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="space-y-2 rounded-xl border border-border bg-background/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-primary">{request.requestNo}</span>
          <RefreshButton />
        </div>
        {/* ผู้แจ้ง */}
        <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
          <p className="text-xs text-muted-foreground">ผู้แจ้ง</p>
          <p className="text-sm font-semibold text-foreground">{reporter || "-"}</p>
          <p className="text-xs text-muted-foreground">{request.department ? `แผนก ${request.department.name}` : "ไม่ระบุแผนก"}{request.reporterPhone ? ` · ☎ ${request.reporterPhone}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {/* HIS/CRM ไม่เก็บสถานที่ตั้งแต่ในฟอร์มแล้ว — โชว์ "สถานที่: " เปล่า ๆ ดูเหมือนข้อมูลหาย */}
          {!programmer && <span>สถานที่: {request.location}</span>}
          <span>แจ้งเมื่อ: {formatDate(request.createdAt)}</span>
        </div>
        {request.status === "waiting_parts" && (
          <p className="rounded-lg border border-warm/25 bg-warm/10 px-3 py-2 text-xs text-warm">⏸ สถานะ: {waitingPartsLabel} — เจ้าหน้าที่จะอัปเดตความคืบหน้าให้ทราบ</p>
        )}
        {/* กำหนดส่งคืนที่โปรแกรมเมอร์ประเมินเอง — โชว์ตลอดตราบใดที่ยังไม่ปิดงาน ไม่ผูกกับขั้นไหนขั้นหนึ่ง
            เพราะประเมินได้ตั้งแต่ยังไม่ทันกดรับเรื่องเป็นทางการก็ได้ (ดู docs/adr/0012) */}
        {programmer && !completed && request.committedDueDate && (
          <p className="rounded-lg border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary">
            📅 คาดว่าจะแก้เสร็จ: {formatDate(request.committedDueDate)}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {request.problemTypes.map((pt) => (
            <span
              key={pt}
              className="rounded-lg border border-border bg-muted/30 px-2 py-0.5 text-xs text-muted-foreground"
            >
              {PROBLEM_TYPE_LABELS[pt] ?? pt}
            </span>
          ))}
        </div>
        <p className="text-sm text-foreground">{request.description}</p>
      </div>

      {/* Stepper สถานะ (แนวนอน) */}
      <StepTracker steps={stepItems} />

      {/* รายละเอียดวันที่/ผู้ดูแลของแต่ละขั้นตอนที่ถึงแล้ว */}
      {stepsWithTimestamp.length > 0 && (
        <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-4">
          {stepsWithTimestamp.map((step) => (
            <div key={step.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-sm font-semibold text-foreground">{step.title}</p>
              <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
                <span>{formatDate(step.timestamp)}</span>
                {step.subtitle && <span>{step.subtitle}</span>}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ยืนยันว่าใช้งานได้แล้ว — เฉพาะขั้น "รอทดสอบ/ยืนยัน" ซึ่งเป็นขั้นเดียวที่คำถามนี้มีความหมาย
          ไม่ปิดใบเอง เป็นการส่งสัญญาณให้ทีมเท่านั้น (ดู docs/adr/0011) */}
      {request.status === "testing" && request.trackToken && (
        <ConfirmWidget trackToken={request.trackToken} confirmedAt={request.reporterConfirmedAt} />
      )}

      {/* กล่องคุยกับเจ้าหน้าที่ — เปิดทุก stream เพราะคนแจ้งซ่อม IT เจอทางตันเดียวกัน
          (เครื่องยังไม่หายดีหลังรับคืน แล้วไม่มีที่พิมพ์บอก) */}
      {request.trackToken && <ReplyThread trackToken={request.trackToken} comments={comments} />}

      {/* Rating widget */}
      {completed && request.trackToken && (
        <RatingWidget
          trackToken={request.trackToken}
          existingRating={request.rating}
          existingComment={request.ratingComment}
        />
      )}
    </div>
  );
}

function RatingWidget({
  trackToken,
  existingRating,
  existingComment,
}: {
  trackToken: string;
  existingRating: number | null;
  existingComment: string | null;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (existingRating != null || submitted) {
    const finalRating = submitted ? rating : existingRating!;
    const finalComment = submitted ? comment : existingComment;
    return (
      <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/10 p-4">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className={cn("h-5 w-5", n <= finalRating ? "fill-warm text-warm" : "text-muted-foreground")}
            />
          ))}
        </div>
        {finalComment && <p className="text-sm text-foreground">{finalComment}</p>}
        <p className="text-xs text-primary">ขอบคุณสำหรับการให้คะแนน</p>
      </div>
    );
  }

  async function handleSubmit() {
    if (rating < 1 || rating > 5) {
      setError("กรุณาเลือกคะแนน");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/track/${trackToken}/rate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, comment: comment.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง");
        setLoading(false);
        return;
      }
      setSubmitted(true);
      router.refresh();
    } catch {
      setError("ไม่สามารถส่งข้อมูลได้ กรุณาลองใหม่อีกครั้ง");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <p className="text-sm font-semibold text-foreground">ให้คะแนนการบริการ</p>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            className="transition-transform hover:scale-110"
          >
            <Star
              className={cn(
                "h-7 w-7",
                n <= (hover || rating) ? "fill-warm text-warm" : "text-muted-foreground"
              )}
            />
          </button>
        ))}
      </div>
      <textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="ความคิดเห็นเพิ่มเติม (ถ้ามี)"
        rows={3}
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/40"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {loading ? "กำลังส่ง..." : "ส่งคะแนน"}
      </button>
    </div>
  );
}

/**
 * ปุ่ม "ใช้งานได้แล้ว" — ตั้งธงอย่างเดียว ไม่เปลี่ยนสถานะ
 * ตั้งใจไม่มีปุ่ม "ยังไม่หาย" คู่กัน: คนที่ยังไม่หายพิมพ์บอกได้ที่กล่องคุยด้านล่าง ซึ่งไม่ไปยุ่งกับขั้นของงาน
 * ที่เป็นของเจ้าหน้าที่ (ตัดสินใจร่วมกับผู้ใช้ 2569-09-06 — ดู docs/adr/0011)
 */
function ConfirmWidget({ trackToken, confirmedAt }: { trackToken: string; confirmedAt: Date | null }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  if (confirmedAt || done) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/10 p-4 text-sm text-primary">
        <ThumbsUp className="h-4 w-4 shrink-0" aria-hidden />
        <span>คุณยืนยันแล้วว่าใช้งานได้ — รอเจ้าหน้าที่ตรวจสอบและปิดงาน</span>
      </div>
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
    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-4">
      <p className="text-sm font-semibold text-foreground">เจ้าหน้าที่แก้ไขเสร็จแล้ว ใช้งานได้ปกติไหม</p>
      <p className="text-xs text-muted-foreground">
        ถ้าใช้งานได้แล้ว กดยืนยันเพื่อให้เจ้าหน้าที่ปิดงาน · ถ้ายังไม่หาย พิมพ์บอกได้ที่กล่องข้อความด้านล่าง
      </p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <button
        type="button"
        onClick={submit}
        disabled={loading}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ThumbsUp className="h-4 w-4" aria-hidden />}
        {loading ? "กำลังส่ง..." : "ใช้งานได้แล้ว"}
      </button>
    </div>
  );
}

/** กล่องคุยระหว่างผู้แจ้งกับเจ้าหน้าที่ — ผู้แจ้งเห็นเฉพาะข้อความที่เจ้าหน้าที่ติ๊ก "ตอบผู้แจ้ง" (internal=false) */
function ReplyThread({ trackToken, comments }: { trackToken: string; comments: PublicComment[] }) {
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
    <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <MessageSquare className="h-4 w-4 text-muted-foreground" aria-hidden /> คุยกับเจ้าหน้าที่
      </p>

      {comments.length > 0 && (
        <ol className="space-y-2">
          {comments.map((c) => (
            <li
              key={c.id}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                c.fromReporter ? "border-border bg-muted/30" : "border-primary/25 bg-primary/[0.07]"
              )}
            >
              <p className="whitespace-pre-wrap text-foreground">{c.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {c.fromReporter ? "คุณ" : "เจ้าหน้าที่"} · {formatDateTime(c.createdAt)}
              </p>
            </li>
          ))}
        </ol>
      )}

      <label className="sr-only" htmlFor="track-reply">ข้อความถึงเจ้าหน้าที่</label>
      <textarea
        id="track-reply"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="พิมพ์ข้อความถึงเจ้าหน้าที่ เช่น อาการที่ยังเจออยู่…"
        rows={3}
        maxLength={1000}
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-all focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/15"
      />
      {error && <p className="text-xs text-destructive">{error}</p>}
      {sent && !error && <p className="text-xs text-primary">ส่งข้อความแล้ว เจ้าหน้าที่จะได้รับแจ้งเตือน</p>}
      <button
        type="button"
        onClick={submit}
        disabled={loading || !body.trim()}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        {loading ? "กำลังส่ง..." : "ส่งข้อความ"}
      </button>
      <p className="text-xs text-muted-foreground">
        ข้อความนี้ไม่เปลี่ยนสถานะงาน — เจ้าหน้าที่จะเป็นคนอัปเดตสถานะให้เอง
      </p>
    </div>
  );
}
