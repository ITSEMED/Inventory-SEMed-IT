import type { ReactNode } from "react";
import { AlertTriangle, ChevronRight, CircleCheck, Clock, PauseCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ตัวติดตามงานที่มี "เส้นตาย" — โครงกลางของทั้งใบยืมและคำขอเบิกอุปกรณ์ (ดีไซน์ 2d/2b)
 *
 * render ฝั่ง server ได้ (ไม่มี hook) · ตัวเรียกเป็นคนคำนวณ tone/ข้อความ/ขั้นตอนมาให้
 * คอมโพเนนต์นี้ไม่รู้จักใบยืมหรือคำขอเบิก รู้แค่ "มีกี่ขั้น ถึงไหนแล้ว และเลยกำหนดหรือยัง"
 *
 * ⚠️ ห้าม copy ไฟล์นี้ไปทำของหน้าอื่น — เพิ่ม tone/prop ที่นี่แทน
 * ไม่งั้นจะกลายเป็นสอง stepper ที่ค่อย ๆ ต่างกันจนผู้ใช้อ่านสองหน้าแล้วตีความคนละแบบ
 */

export type FlowTone =
  | "ok"          // อยู่ในกำหนด
  | "due-soon"    // ใกล้ถึงกำหนด
  | "overdue"     // เลยกำหนดแล้ว
  | "done"        // จบแล้วตรงเวลา
  | "done-late"   // จบแล้วแต่ช้า
  | "pending"     // ยังไม่เริ่มนับเวลา
  | "dead";       // ยกเลิก/ตีกลับ

export type FlowStepState = "done" | "active" | "todo";

export type FlowStep = {
  key: string;
  label: string;
  state: FlowStepState;
  icon?: ReactNode;
  /** เวลาจริงของขั้นนั้น — ถ้าไม่มีให้ส่งข้อความบอกตรง ๆ ห้ามเดา */
  time?: ReactNode;
  sub?: string | null;
  /** ป้ายท้ายขั้น (เช่น "คาด 5 ส.ค." / "ช้า 3 วัน") */
  badge?: ReactNode;
};

export const FLOW_TONE: Record<FlowTone, { banner: string; icon: typeof AlertTriangle; text: string; line: string; bar: string }> = {
  ok: {
    banner: "border-primary/25 bg-primary/10 text-primary",
    icon: CircleCheck, text: "text-primary",
    line: "text-primary", bar: "bg-primary",
  },
  "due-soon": {
    banner: "border-warm/25 bg-warm/10 text-warm",
    icon: Clock, text: "text-warm",
    line: "text-warm", bar: "bg-gradient-to-r from-primary to-warm",
  },
  overdue: {
    banner: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: AlertTriangle, text: "text-destructive",
    line: "text-destructive", bar: "bg-gradient-to-r from-primary to-warm",
  },
  done: {
    banner: "border-primary/25 bg-primary/10 text-primary",
    icon: CircleCheck, text: "text-primary",
    line: "text-primary", bar: "bg-primary",
  },
  "done-late": {
    banner: "border-warm/25 bg-warm/10 text-warm",
    icon: AlertTriangle, text: "text-warm",
    line: "text-warm", bar: "bg-gradient-to-r from-primary to-warm",
  },
  pending: {
    banner: "border-border bg-muted/60 text-muted-foreground",
    icon: Clock, text: "text-muted-foreground",
    line: "text-primary", bar: "bg-primary",
  },
  dead: {
    banner: "border-border bg-muted/60 text-muted-foreground",
    icon: PauseCircle, text: "text-muted-foreground",
    line: "text-muted-foreground", bar: "bg-muted-foreground",
  },
};

/** วงกลมของแต่ละขั้น — ต่างกันด้วยรูปทรง (ทึบ/เต้น/เส้นประ) ไม่พึ่งสีอย่างเดียว */
function StepCircle({ state, tone, children, small }: { state: FlowStepState; tone: FlowTone; children: ReactNode; small?: boolean }) {
  // small = ขั้นตอนแนวตั้งบนมือถือ (h-9) — แนวนอนใช้ h-12 เหมือนเดิม
  const size = small ? "h-9 w-9 [&_svg]:h-4 [&_svg]:w-4" : "h-12 w-12";
  if (state === "done") {
    return (
      <span className={cn("flex shrink-0 items-center justify-center rounded-full border border-primary/50 bg-primary/10 text-primary", size)}>
        {children}
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className={cn(
        "loan-step-pulse flex shrink-0 items-center justify-center rounded-full border", size,
        FLOW_TONE[tone].line,
        tone === "overdue" ? "border-destructive/60 bg-destructive/10" : "border-current/60 bg-primary/10",
      )}>
        {children}
      </span>
    );
  }
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-foreground/[0.02] text-muted-foreground", size)}>
      {children}
    </span>
  );
}

export type FlowBar = {
  label: string;
  /** ความยาวส่วน "ในกำหนด" (%) */
  pct: number;
  /** ความยาวส่วน "เกินกำหนด" (%) — 0 ถ้ายังไม่เกิน */
  overflowPct?: number;
  /** ข้อความสรุปท้ายแถบ */
  text: string;
  /** คำอธิบายสำหรับ screen reader */
  ariaLabel: string;
};

export function FlowTracker({
  tone, headline, hint, statusSlot, metaSlot, steps, bar, children,
}: {
  tone: FlowTone;
  /** ข้อความหลักบนแถบบน — ต้องเป็นคำเสมอ ไม่ให้ตีความจากสี (DESIGN.md §6) */
  headline: string;
  hint?: string | null;
  /** ป้ายสถานะปัจจุบัน (แต่ละโดเมนมีชุดสีของตัวเอง) */
  statusSlot?: ReactNode;
  /** มุมขวาของแถวสถานะ — กำหนดส่ง/กำหนดคืน + ปุ่มดำเนินการ */
  metaSlot?: ReactNode;
  steps: FlowStep[];
  bar?: FlowBar | null;
  /** เนื้อหาเพิ่มระหว่างแถวสถานะกับขั้นตอน (เช่น ประวัติการต่ออายุ) */
  children?: ReactNode;
}) {
  const t = FLOW_TONE[tone];
  const BannerIcon = t.icon;
  const activeIndex = steps.findIndex((s) => s.state === "active");
  const n = steps.length;
  const half = 100 / n / 2;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5 text-xs font-semibold sm:px-5", t.banner)}>
        <BannerIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{headline}</span>
        {hint && <span className="ml-auto font-normal opacity-80">{hint}</span>}
      </div>

      <div className="space-y-6 p-4 sm:p-5">
        {(statusSlot || metaSlot) && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">{statusSlot}</div>
            <div className="flex flex-wrap items-center gap-3">{metaSlot}</div>
          </div>
        )}

        {children}

        {/* บนจอมือถือ min-w คงที่ของแถวขั้นตอนกว้างกว่าจอเสมอ (4 ขั้น = 480px บนจอ ~340px)
            ต้องเลื่อนแนวนอนดูขั้นที่เหลือ — เดิมมีแค่เงาเรืองที่ขอบขวาเป็นตัวบอกใบ้ ผู้ใช้จริงเจอปัญหาว่า
            มองไม่เห็นสัญญาณนั้น (สื่อสารด้วยสีอย่างเดียว ขัด DESIGN.md §6) เห็นแค่ข้อความขั้นที่ 3 ถูกตัดกลางคำ
            แล้วคิดว่าข้อมูลค้าง/หน้าพัง — เพิ่มไอคอน "เลื่อนดูต่อ" ที่ชัดเจนกว่าเงาสีเฉยๆ */}
        {/* มือถือ (<sm): ขั้นตอนแนวตั้ง เห็นครบทุกขั้นไม่ต้องปัด — เดิมแถวแนวนอนบังคับกว้างขั้นต่ำ 22rem
            เกินจอ 360px ขั้นสุดท้าย ("ปิดงาน") ถูกซ่อนจนต้องปัดหา (audit มือถือ 2569-09-26) */}
        <ol className="sm:hidden">
          {steps.map((s, i) => {
            const next = steps[i + 1];
            const flowing = activeIndex === i + 1;
            const passed = next?.state === "done";
            return (
              <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
                {next && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-0 left-[1.125rem] top-10 w-0.5 -translate-x-1/2 rounded-full",
                      flowing ? cn("bg-current opacity-60", t.line) : passed ? "bg-primary/70" : "bg-border",
                    )}
                  />
                )}
                <StepCircle state={s.state} tone={tone} small>{s.icon}</StepCircle>
                <div className="flex min-w-0 flex-col items-start gap-0.5 pt-1.5">
                  <span className={cn("text-sm font-semibold", s.state === "todo" ? "text-muted-foreground" : "text-foreground")}>
                    {s.label}
                  </span>
                  {s.time}
                  {s.sub && <span className="text-2xs text-muted-foreground">{s.sub}</span>}
                  {s.badge}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="relative -mx-1 hidden sm:block">
          {n > 3 && (
            <div className="pointer-events-none absolute inset-y-0 right-1 z-10 flex w-10 items-center justify-end bg-gradient-to-l from-card via-card/90 to-transparent pr-0.5 sm:hidden" aria-hidden="true">
              <ChevronRight className="h-4 w-4 animate-pulse text-muted-foreground" />
            </div>
          )}
          {/* pt-3 ไม่ใช่ระยะห่างเพื่อความสวย — `overflow-x-auto` ทำให้แกน y กลายเป็น auto ตามไปด้วย
              (ตาม CSS spec: พออีกแกนไม่ใช่ visible แกนที่เหลือถูกบังคับเป็น auto) กล่องนี้จึงตัดแนวตั้ง
              วงแสงของขั้นปัจจุบัน (.loan-step-pulse) แผ่ออกนอกวง 10px — ถ้าไม่เว้นบนไว้ ขอบบนจะโดน
              เฉือนเป็นเส้นตรง ดูไม่เป็นวงกลม (ตัวเลข 10px อยู่ที่ @keyframes loan-pulse ใน globals.css
              แก้ที่นั่นต้องมาแก้ที่นี่ด้วย) — ขอบล่าง/ซ้าย/ขวาไม่ต้องเว้น เพราะมีป้ายข้อความกับ
              ช่องว่างในคอลัมน์กริดรองรับอยู่แล้ว */}
          <div className="overflow-x-auto px-1 pb-1 pt-3">
          <ol className="relative grid min-w-[22rem] sm:min-w-[30rem]" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
            {/* เส้นเชื่อมระหว่างจุดกึ่งกลางของแต่ละขั้น — ขั้นที่กำลังรอเป็นเส้นประไหล */}
            {Array.from({ length: n - 1 }, (_, i) => {
              const flowing = activeIndex === i + 1;
              const passed = steps[i + 1].state === "done";
              return (
                <span
                  key={i}
                  aria-hidden="true"
                  className={cn(
                    "absolute top-[1.4375rem] h-1 rounded-full",
                    flowing ? cn("loan-connector-active", t.line) : passed ? "bg-primary/70" : "bg-border",
                  )}
                  style={{ left: `calc(${half + i * (100 / n)}% + 1.9rem)`, width: `calc(${100 / n}% - 3.8rem)` }}
                />
              );
            })}

            {steps.map((s) => (
              <li key={s.key} className="relative flex flex-col items-center gap-2 px-1 text-center">
                <StepCircle state={s.state} tone={tone}>{s.icon}</StepCircle>
                <span className={cn("text-sm font-semibold", s.state === "todo" ? "text-muted-foreground" : "text-foreground")}>
                  {s.label}
                </span>
                {s.time}
                {s.sub && <span className="max-w-full truncate text-2xs text-muted-foreground">{s.sub}</span>}
                {s.badge}
              </li>
            ))}
          </ol>
          </div>
        </div>

        {bar && (
          <div className={cn(
            "flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3",
            tone === "overdue" ? "border-destructive/25 bg-destructive/[0.06]" : "border-border bg-foreground/[0.03]",
          )}>
            <span className="whitespace-nowrap text-xs text-muted-foreground">{bar.label}</span>
            <div className="flex h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-foreground/10" role="img" aria-label={bar.ariaLabel}>
              <span className={cn("h-full", t.bar)} style={{ width: `${bar.pct}%` }} />
              {(bar.overflowPct ?? 0) > 0 && (
                /* ส่วนเกินเป็นลายทแยง ไม่ใช่แค่สีแดง — คนตาบอดสีต้องแยกออกเหมือนกัน */
                <span
                  className="h-full"
                  style={{
                    width: `${bar.overflowPct}%`,
                    backgroundImage:
                      "repeating-linear-gradient(45deg, hsl(var(--destructive)) 0 5px, hsl(var(--destructive)/0.45) 5px 10px)",
                  }}
                />
              )}
            </div>
            <span className={cn("whitespace-nowrap text-xs font-semibold tabular-nums", t.text)}>{bar.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
