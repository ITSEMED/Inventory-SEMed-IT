import type { ReactNode } from "react";
import { Check, Clock } from "lucide-react";

// stepper แนวนอนใช้ร่วมกันระหว่างหน้าติดตามคำขอเบิก (PR) และแจ้งซ่อม (RQ)
export type StepItem = { key: string; label: string; state: "done" | "active" | "todo"; icon?: ReactNode };

export function StepTracker({ steps }: { steps: StepItem[] }) {
  return (
    <div className="flex items-center">
      {steps.map((s, i) => {
        const isLast = i === steps.length - 1;
        return (
          <div key={s.key} className="flex flex-1 items-center last:flex-none">
            <Step state={s.state} label={s.label} icon={s.icon ?? (s.state === "done" ? <Check className="h-4 w-4" /> : <Clock className="h-4 w-4" />)} />
            {!isLast && <div className={`mx-1 h-0.5 flex-1 ${s.state === "done" ? "bg-emerald-500/50" : "bg-border"}`} />}
          </div>
        );
      })}
    </div>
  );
}

function Step({ state, label, icon }: { state: "done" | "active" | "todo"; label: string; icon: ReactNode }) {
  const cls = state === "done" ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-500"
    : state === "active" ? "border-amber-500/50 bg-amber-500/15 text-amber-500 ring-2 ring-amber-500/20"
    : "border-border bg-muted/30 text-muted-foreground/50";
  return (
    <div className="flex shrink-0 flex-col items-center gap-1 text-center">
      <span className={`flex h-9 w-9 items-center justify-center rounded-full border ${cls}`}>{icon}</span>
      <span className={`max-w-[74px] text-2xs ${state === "todo" ? "text-muted-foreground/50" : "text-muted-foreground"}`}>{label}</span>
    </div>
  );
}
