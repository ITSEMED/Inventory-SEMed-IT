"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RepairRequest, RepairTicket, Department } from "@prisma/client";
import { CheckCircle2, Circle, Clock, Wrench, PackageCheck, Star, RefreshCw, Loader2 } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";

type RequestWithRelations = RepairRequest & {
  department: Department | null;
  convertedTicket: RepairTicket | null;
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

function buildSteps(request: RequestWithRelations, assignedToName: string | null): Step[] {
  const ticket = request.convertedTicket;

  const step2Reached = request.status === "reviewing" || request.status === "on_hold" || request.status === "converted" || request.status === "closed";
  const step3Reached = !!ticket && (ticket.status === "open" || ticket.status === "in_progress" || ticket.status === "returned");
  const step4Reached = ticket?.status === "returned" || request.status === "closed";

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
      reached: step2Reached,
      timestamp: step2Reached ? request.updatedAt : null,
      subtitle: step2Reached ? (assignedToName ? `ผู้ดูแล: ${assignedToName}` : "รับเรื่องโดยฝ่าย IT") : "รอดำเนินการ",
    },
    {
      key: "in_progress",
      title: "กำลังดำเนินการ",
      icon: Wrench,
      reached: step3Reached,
      timestamp: step3Reached ? ticket!.sentDate ?? ticket!.createdAt : null,
    },
    {
      key: "completed",
      title: "ดำเนินการเสร็จสิ้น",
      icon: PackageCheck,
      reached: step4Reached,
      timestamp: step4Reached ? ticket?.returnedDate ?? request.updatedAt : null,
    },
  ];
}

export function StatusTracker({ request, assignedToName }: { request: RequestWithRelations; assignedToName: string | null }) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const steps = buildSteps(request, assignedToName);
  const completed = steps[3].reached;
  const reporter = [request.reporterName, request.reporterSurname].filter(Boolean).join(" ");

  function handleRefresh() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 600);
  }

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="space-y-2 rounded-xl border border-border bg-background/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-semibold text-primary">{request.requestNo}</span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 rounded-lg border border-border bg-background/60 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-all hover:bg-muted/40 disabled:opacity-50"
          >
            <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
            รีเฟรชสถานะ
          </button>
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
        {request.status === "on_hold" && (
          <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">⏸ กำลังรอข้อมูลเพิ่มเติมจากผู้แจ้ง — เจ้าหน้าที่อาจติดต่อกลับ</p>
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

      {/* Timeline */}
      <div className="space-y-0">
        {steps.map((step, idx) => {
          const Icon = step.timestamp ? CheckCircle2 : step.icon;
          const isLast = idx === steps.length - 1;
          const nextReached = !isLast && steps[idx + 1].reached;

          return (
            <div key={step.key} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-all",
                    step.reached
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background/60 text-muted-foreground"
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                {!isLast && (
                  <div
                    className={cn(
                      "w-0.5 flex-1 min-h-[2.5rem]",
                      step.reached && nextReached ? "bg-primary/50" : "bg-border"
                    )}
                  />
                )}
              </div>
              <div className={cn("pb-8", isLast && "pb-0")}>
                <p className={cn("text-sm font-semibold", step.reached ? "text-foreground" : "text-muted-foreground")}>
                  {step.title}
                </p>
                {step.timestamp ? (
                  <>
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(step.timestamp)}</p>
                    {step.subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{step.subtitle}</p>}
                  </>
                ) : (
                  step.subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{step.subtitle}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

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
      <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              className={cn("h-5 w-5", n <= finalRating ? "fill-amber-400 text-amber-400" : "text-muted-foreground")}
            />
          ))}
        </div>
        {finalComment && <p className="text-sm text-foreground">{finalComment}</p>}
        <p className="text-xs text-emerald-600 dark:text-emerald-400">ขอบคุณสำหรับการให้คะแนน</p>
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
                n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-muted-foreground"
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
        className="w-full rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground/60 transition-all focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary/40"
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
