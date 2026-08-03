import type { ReactNode } from "react";
import { Check, Circle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * stepper แนวนอนใช้ร่วมกัน — หน้าติดตามคำขอเบิก (PR), แจ้งซ่อม (RQ), ยืม-คืน (LN) และหน้าใบยืมหลังบ้าน
 *
 * สามสถานะต้องแยกออกจากกัน **โดยไม่ต้องพึ่งสี** (DESIGN.md §6) จึงต่างกันสามชั้น:
 * รูปไอคอน (✓ / วงหมุน / วงกลมโปร่ง) + ขนาดวงกลม + ป้าย "อยู่ขั้นนี้" ใต้ขั้นปัจจุบัน
 * ปัญหาเดิมคือ done กับ active หน้าตาใกล้กันมากจนดูไม่ออกว่าตอนนี้ถึงไหน
 *
 * สี: ใช้คู่ 600/400 (light/dark) ตามที่ไฟล์อื่นในโปรเจกต์ใช้ เพราะ *-500 บนพื้นขาวโหมดสว่าง
 * คอนทราสต์ไม่พอ — ต้องอ่านง่ายทั้งสองโหมด ไม่ใช่ออกแบบให้โหมดมืดอย่างเดียว
 */
export type StepItem = {
  key: string;
  label: string;
  state: "done" | "active" | "todo";
  icon?: ReactNode;
  /** บรรทัดล่าง เช่น วันเวลาที่ผ่านขั้นนี้ — ไม่ใส่ก็ได้ (ผู้เรียกเดิมไม่ต้องแก้) */
  hint?: string;
};

const CIRCLE: Record<StepItem["state"], string> = {
  done: "h-9 w-9 border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  active: "h-11 w-11 border-amber-500/60 bg-amber-500/15 text-amber-600 ring-4 ring-amber-500/15 dark:text-amber-400",
  todo: "h-9 w-9 border-dashed border-border bg-muted/30 text-muted-foreground/50",
};

const LABEL: Record<StepItem["state"], string> = {
  done: "text-foreground",
  active: "font-semibold text-amber-700 dark:text-amber-300",
  todo: "text-muted-foreground/60",
};

/** คำอ่านสำหรับ screen reader — สีกับไอคอนสื่อไม่ถึงคนที่ใช้เสียง */
const SR_STATE: Record<StepItem["state"], string> = {
  done: "ผ่านแล้ว",
  active: "กำลังอยู่ขั้นนี้",
  todo: "ยังไม่ถึง",
};

function defaultIcon(state: StepItem["state"]): ReactNode {
  if (state === "done") return <Check className="h-4 w-4" aria-hidden="true" />;
  if (state === "active") return <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />;
  return <Circle className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function StepTracker({ steps }: { steps: StepItem[] }) {
  // ป้ายชื่อขั้นกว้างได้ถึง 6.5rem แต่จอ 375px ที่มี 5 ขั้นเหลือช่องละ ~60px
  // ป้ายจึงล้นไปทับกันจนอ่านไม่ออก (เจอที่หน้าติดตามสาธารณะ /track/[token])
  // แก้แบบเดียวกับ FlowTracker: ตรึงความกว้างขั้นต่ำแล้วเลื่อนแนวนอนแทนการบีบ
  // 5.5rem ต่อขั้น = พอให้ชื่อไทยตัดบรรทัดได้สวยโดยไม่ชนกัน
  const minW = `${Math.max(steps.length * 5.5, 0)}rem`;
  return (
    <div className="-mx-1 overflow-x-auto px-1">
      {/* items-start + เยื้องเส้นเชื่อมลงมาครึ่งความสูงวงกลม (h-9 = 2.25rem → 1.125rem)
          ของเดิมใช้ items-center ซึ่งจัดกึ่งกลางทั้งบล็อก (วงกลม+ป้าย) เส้นเลยลอยต่ำกว่าวงกลม ดูไม่ต่อเนื่องกัน */}
    <ol className="flex items-start" style={{ minWidth: minW }}>
      {steps.map((s, i) => {
        const isLast = i === steps.length - 1;
        return (
          <li key={s.key} className="flex flex-1 items-start last:flex-none" aria-current={s.state === "active" ? "step" : undefined}>
            <div className="flex min-w-0 shrink-0 flex-col items-center gap-1.5 text-center">
              <span className={cn("flex items-center justify-center rounded-full border transition-all", CIRCLE[s.state])} aria-hidden="true">
                {s.icon ?? defaultIcon(s.state)}
              </span>
              <span className={cn("max-w-[6.5rem] break-words text-2xs leading-tight sm:max-w-[8rem] sm:text-xs", LABEL[s.state])}>
                {s.label}
                <span className="sr-only"> — {SR_STATE[s.state]}</span>
              </span>
              {/* ป้ายนี้คือตัวบอก "ถึงไหนแล้ว" ที่ไม่ต้องอาศัยสี — ที่ขาดไปคือสาเหตุที่เดิมดูไม่ออก */}
              {s.state === "active" && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-2xs font-medium text-amber-700 dark:text-amber-300">
                  อยู่ขั้นนี้
                </span>
              )}
              {s.hint && (
                <span className="max-w-[6.5rem] break-words text-2xs leading-tight tabular-nums text-muted-foreground sm:max-w-[8rem]">{s.hint}</span>
              )}
            </div>
            {!isLast && (
              <span
                className={cn("mx-1 mt-[1.125rem] h-0.5 min-w-0 flex-1 rounded-full", s.state === "done" ? "bg-emerald-500/50" : "bg-border")}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
    </div>
  );
}
