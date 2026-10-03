"use client";

import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ACCENT, type Row, type Staff } from "./shared";
import { columnByKey, useRequestWorkflow } from "./workflow";
import { useTicketLabels } from "./ticket-labels";
import { avatarTone, initials } from "./list-logic";

// h-11 (44px) บนจอเล็กตามเกณฑ์พื้นที่กดขั้นต่ำ แล้วหดกลับเป็น 34px ตั้งแต่ sm ขึ้นไป — ตารางเดสก์ท็อป
// เรนเดอร์ที่ >=1280px เท่านั้นจึงได้ความสูงเดิมเป๊ะ ส่วนการ์ดบนมือถือ (ที่ต้องกดด้วยนิ้วจริง) ได้ 44px
const PILL = "flex h-11 w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 sm:h-[34px]";

/** จุดสถานะเรืองแสง — currentColor มาจากคลาสสีข้อความที่ใส่คู่กัน */
function Dot({ accent }: { accent: { dot: string; text: string } }) {
  return <span className={cn("h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]", accent.dot, accent.text)} />;
}

export function StatusPill({ row, disabled, onStatus }: { row: Row; disabled: boolean; onStatus: (s: string) => void }) {
  const { status: labels } = useTicketLabels();
  const wf = useRequestWorkflow();
  const col = wf.columnOf(row);
  const accent = ACCENT[columnByKey(wf, col)?.accent ?? "neutral"];
  const label = (k: string) => labels[k] ?? columnByKey(wf, k)?.label ?? k;
  const locked = wf.lockedStatus;

  // สถานะที่เกิดเองจากเหตุการณ์อื่น (IT: แปลงเป็นใบซ่อมแล้ว) → แก้จากที่นี่ไม่ได้
  if (locked && row.status === locked) {
    return (
      <span title="แปลงเป็นใบซ่อมแล้ว — เปลี่ยนสถานะจากหน้ารายละเอียด"
        data-pill className={cn(PILL, accent.tint, "cursor-default text-foreground/80")}>
        <Dot accent={accent} />
        <span className="truncate">{label(col)}</span>
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {/* ปิด (closed) ด้วย เหมือน AssigneePill ด้านล่าง — เคสที่ปิดแล้วต้องเปิดใหม่ผ่านหน้ารายละเอียด
            (ปุ่ม "เปิดเคสใหม่" โดยเฉพาะ) ไม่ใช่เลือกสถานะจากเมนูนี้ตรงๆ */}
        <button type="button" disabled={disabled || row.status === "closed"} aria-label={`สถานะคำร้อง ${row.requestNo}`}
          data-pill className={cn(PILL, accent.tint, "text-foreground")}>
          <Dot accent={accent} />
          <span className="truncate">{label(row.status)}</span>
          <ChevronDown className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {wf.editableStatuses.map((k) => {
          const a = ACCENT[columnByKey(wf, k)?.accent ?? "neutral"];
          return (
            <DropdownMenuItem key={k} onSelect={() => onStatus(k)}>
              <Dot accent={a} />
              {label(k)}
              {row.status === k && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
          );
        })}
        {/* "ส่งซ่อมอยู่" ตั้งเองไม่ได้ — ต้องเลือกอุปกรณ์เพื่อเปิดใบซ่อมก่อน
            แต่ต้องเห็นในลิสต์ ไม่งั้นคนจะงงว่าทำไมบอร์ดมีขั้นนี้แต่เมนูไม่มี */}
        {locked && (
          <div className="mt-1 flex items-start gap-2 border-t border-border px-2 pb-1 pt-2 text-2xs text-muted-foreground">
            <Dot accent={ACCENT[columnByKey(wf, locked)?.accent ?? "neutral"]} />
            <span className="min-w-0">
              <span className="text-foreground/70">{label(locked)}</span>
              <br />ตั้งเองไม่ได้ — เกิดขึ้นเมื่อเปิดใบซ่อม และปิดเองเมื่อรับคืนของ
            </span>
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Avatar({ name, email }: { name: string | null; email: string | null }) {
  return (
    <span className={cn("flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
      avatarTone(email), !name && "border border-dashed border-muted-foreground/40")}>
      {initials(name)}
    </span>
  );
}

export function AssigneePill({ row, staff, nameOf, disabled, onAssign }: { row: Row; staff: Staff[]; nameOf: (email: string | null) => string | null; disabled: boolean; onAssign: (email: string | null) => void }) {
  const current = nameOf(row.assignedToEmail);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled || row.status === "closed"} aria-label={`ผู้รับผิดชอบคำร้อง ${row.requestNo}`}
          data-pill data-empty={!current} className={cn(PILL, "border-border bg-card/50 hover:border-primary/35")}>
          <Avatar name={current} email={row.assignedToEmail} />
          <span className={cn("truncate", current ? "text-foreground" : "text-muted-foreground")}>{current ?? "มอบหมาย"}</span>
          <ChevronDown className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
        <DropdownMenuItem onSelect={() => onAssign(null)}>
          <Avatar name={null} email={null} />
          ยังไม่มอบหมาย
          {!row.assignedToEmail && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
        </DropdownMenuItem>
        {staff.map((s) =>
          s.email ? (
            <DropdownMenuItem key={s.email} onSelect={() => onAssign(s.email)}>
              <Avatar name={s.fullName ?? s.email} email={s.email} />
              <span className="min-w-0 flex-1 truncate">
                {s.fullName ?? s.email}
                {(s.team || s.level) && <span className="ml-1 text-muted-foreground">· {[s.team, s.level].filter(Boolean).join(" ")}</span>}
              </span>
              {row.assignedToEmail === s.email && <Check className="ml-auto h-3.5 w-3.5 shrink-0 text-primary" />}
            </DropdownMenuItem>
          ) : null
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
