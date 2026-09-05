"use client";

import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { ACCENT } from "@/lib/kanban-accent";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PROGRAMMER_COLUMNS, PROGRAMMER_COLUMN_BY_KEY, programmerColumnOf, type ProgrammerStatus } from "@/lib/programmer-workflow";
import type { Row } from "@/app/(main)/repairs/requests/shared";

// h-11 (44px) บนจอเล็กตามเกณฑ์พื้นที่กดขั้นต่ำ แล้วหดกลับ 34px ตั้งแต่ sm ขึ้นไป — ลอกแพทเทิร์นจาก
// row-selects.tsx (บั๊กพื้นที่กด <44px เคยเจอจริงที่ /repairs/requests ก่อนแก้)
const PILL = "flex h-11 w-full min-w-0 items-center gap-2 rounded-lg border px-2.5 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-50 sm:h-[34px]";

function Dot({ accent }: { accent: { dot: string; text: string } }) {
  return <span className={cn("h-2 w-2 shrink-0 rounded-full shadow-[0_0_8px_currentColor]", accent.dot, accent.text)} />;
}

/** dropdown สถานะของบอร์ดโปรแกรมเมอร์ — ขั้นตอนงานคนละชุดกับ StatusPill ของบอร์ด IT
 *  (row-selects.tsx) จึงแยกไฟล์ ไม่ใช้ EDITABLE_STATUSES/COLUMN_BY_KEY ของบอร์ดนั้น */
export function ProgrammerStatusPill({ row, disabled, onStatus }: { row: Row; disabled: boolean; onStatus: (s: ProgrammerStatus) => void }) {
  const col = programmerColumnOf(row.status);
  const accent = ACCENT[PROGRAMMER_COLUMN_BY_KEY[col].accent];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled || row.status === "closed"} aria-label={`สถานะคำร้อง ${row.requestNo}`}
          className={cn(PILL, accent.tint, "text-foreground")}>
          <Dot accent={accent} />
          <span className="truncate">{PROGRAMMER_COLUMN_BY_KEY[col].label}</span>
          <ChevronDown className="ml-auto h-3 w-3 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {PROGRAMMER_COLUMNS.map((c) => {
          const a = ACCENT[c.accent];
          return (
            <DropdownMenuItem key={c.key} onSelect={() => onStatus(c.key)}>
              <Dot accent={a} /> {c.label}
              {row.status === c.key && <Check className="ml-auto h-3.5 w-3.5 text-primary" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
