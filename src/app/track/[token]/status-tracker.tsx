"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RequestStatus, RepairStatus, RepairType } from "@prisma/client";
import { CheckCircle2, Circle, Clock, Wrench, Truck, PackageCheck, Star, Loader2 } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { RefreshButton } from "@/components/ui/refresh-button";
import { StepTracker, type StepItem } from "@/components/ui/step-tracker";
import { isOpenRepairStatus } from "@/lib/repair-status";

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

export function StatusTracker({ request, assignedToName, waitingPartsLabel }: { request: RequestWithRelations; assignedToName: string | null; waitingPartsLabel: string }) {
  const steps = buildSteps(request, assignedToName);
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
          <span>สถานที่: {request.location}</span>
          <span>แจ้งเมื่อ: {formatDate(request.createdAt)}</span>
        </div>
        {request.status === "waiting_parts" && (
          <p className="rounded-lg border border-warm/25 bg-warm/10 px-3 py-2 text-xs text-warm">⏸ สถานะ: {waitingPartsLabel} — เจ้าหน้าที่จะอัปเดตความคืบหน้าให้ทราบ</p>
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
