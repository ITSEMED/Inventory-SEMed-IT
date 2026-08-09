"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Inbox } from "lucide-react";
import { PROC_COLUMNS, PROC_CLOSED, procColumnOf, type ProcColumnKey } from "@/lib/procurement";
import type { ProcRow } from "./procurement-inbox";

const ACCENT: Record<string, { bar: string; dot: string; text: string; ring: string }> = {
  sky: { bar: "bg-sky-500", dot: "bg-sky-500", text: "text-sky-600 dark:text-sky-400", ring: "ring-sky-500/30" },
  amber: { bar: "bg-amber-500", dot: "bg-amber-500", text: "text-amber-600 dark:text-amber-400", ring: "ring-amber-500/30" },
  violet: { bar: "bg-violet-500", dot: "bg-violet-500", text: "text-violet-600 dark:text-violet-400", ring: "ring-violet-500/30" },
  emerald: { bar: "bg-emerald-500", dot: "bg-emerald-500", text: "text-emerald-600 dark:text-emerald-400", ring: "ring-emerald-500/30" },
  rose: { bar: "bg-rose-500", dot: "bg-rose-500", text: "text-rose-600 dark:text-rose-400", ring: "ring-rose-500/30" },
};

const PRIORITY_TH: Record<string, string> = { low: "ไม่เร่ง", medium: "ปกติ", high: "เร่งด่วน" };
const PRIORITY_CLASS: Record<string, string> = {
  low: "bg-muted text-muted-foreground",
  medium: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  high: "bg-red-500/10 text-red-600 dark:text-red-400",
};

const fmtDate = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

interface Props {
  rows: ProcRow[];
  busyIds: ReadonlySet<number>;
  onDropCard: (id: number, col: ProcColumnKey) => void;
}

export function ProcurementBoard({ rows, busyIds, onDropCard }: Props) {
  const [overCol, setOverCol] = useState<ProcColumnKey | null>(null);

  const byColumn = PROC_COLUMNS.reduce((acc, c) => {
    acc[c.key] = [];
    return acc;
  }, {} as Record<ProcColumnKey, ProcRow[]>);
  for (const r of rows) byColumn[procColumnOf(r.status)].push(r);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
      {PROC_COLUMNS.map((col) => {
        const accent = ACCENT[col.accent];
        const list = byColumn[col.key];
        return (
          <section
            key={col.key}
            aria-label={col.label}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (overCol !== col.key) setOverCol(col.key);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget === e.target && overCol === col.key) setOverCol(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = Number(e.dataTransfer.getData("text/plain"));
              setOverCol(null);
              if (id) onDropCard(id, col.key);
            }}
            className={cn(
              "flex min-w-0 flex-col rounded-2xl border bg-card/30 backdrop-blur-sm transition-colors",
              overCol === col.key ? "border-primary/60 ring-2 ring-primary/30 bg-primary/[0.04]" : "border-border-strong"
            )}
          >
            <header className="sticky top-0 z-10 rounded-t-2xl border-b border-border-strong bg-card/80 px-3 py-2.5 backdrop-blur-md">
              <span className={cn("absolute inset-x-0 top-0 h-0.5 rounded-t-2xl", accent.bar)} />
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)} />
                <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">{col.label}</h2>
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums ring-1", accent.ring, accent.text)}>
                  {list.length}
                </span>
              </div>
              <p className="mt-0.5 text-2xs text-muted-foreground">{col.hint}</p>
            </header>

            <div className="flex-1 space-y-2 overflow-y-auto p-2 lg:max-h-[calc(100dvh-19rem)]">
              {list.length === 0 ? (
                <div className="flex flex-col items-center gap-1 py-8 text-center text-muted-foreground/70">
                  <Inbox className="h-6 w-6" />
                  <p className="text-xs">ว่าง</p>
                </div>
              ) : (
                list.map((r) => (
                  <ProcCard key={r.id} row={r} busy={busyIds.has(r.id)} />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** คลิกการ์ด → หน้าเต็มของใบ (ของเดิมเปิดป็อปอัป) · ใช้ router.push ไม่ใช่ <a> เพราะการ์ดต้องลากได้ */
function ProcCard({ row: r, busy }: { row: ProcRow; busy: boolean }) {
  const router = useRouter();
  const [dragging, setDragging] = useState(false);
  // การ์ดที่ปิดงานแล้ว (จ่ายแล้ว/ตีกลับ/ยกเลิก) ลากไม่ได้ — ไม่มีคอลัมน์ให้ย้ายต่อ
  const canDrag = !PROC_CLOSED.includes(r.status);

  return (
    <div
      draggable={canDrag}
      onDragStart={
        canDrag
          ? (e) => {
              e.dataTransfer.setData("text/plain", String(r.id));
              e.dataTransfer.effectAllowed = "move";
              setDragging(true);
            }
          : undefined
      }
      onDragEnd={() => setDragging(false)}
      onClick={() => router.push(`/procurement/${r.requestNo}`)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          router.push(`/procurement/${r.requestNo}`);
        }
      }}
      aria-label={`เปิดรายละเอียดคำขอ ${r.requestNo}`}
      className={cn(
        "group relative cursor-pointer space-y-1.5 overflow-hidden rounded-xl border bg-card/70 p-3 text-left shadow-sm backdrop-blur-sm transition-all",
        "hover:border-primary/40 hover:shadow-[0_0_24px_-10px_hsl(var(--primary)/0.7)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45",
        canDrag && "lg:cursor-grab lg:active:cursor-grabbing",
        dragging && "opacity-40",
        busy && "pointer-events-none opacity-60"
      )}
    >
      <div className="flex items-start gap-2">
        <span className="font-mono text-2xs text-primary">{r.requestNo}</span>
        <span className={cn("ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-2xs font-medium", PRIORITY_CLASS[r.priority])}>
          {PRIORITY_TH[r.priority] ?? r.priority}
        </span>
      </div>

      {/* แยกบรรทัดต่ออุปกรณ์ (สูงสุด 3 บรรทัด) ให้อ่านรายละเอียดได้ชัด */}
      <div className="space-y-0.5 text-xs text-foreground">
        {r.items.slice(0, 3).map((it, i) => (
          <p key={i} className="truncate">• {it.itemDescription} <span className="text-muted-foreground">×{it.quantity}</span></p>
        ))}
        {r.items.length > 3 && <p className="text-2xs text-muted-foreground">+{r.items.length - 3} รายการ</p>}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted-foreground">
        <span className="font-medium text-foreground">{r.reporterName}</span>
        {r.departmentName && <span>{r.departmentName}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
        <span>ยื่น {fmtDate(r.createdAt)}</span>
        {r.neededByDate && <span className="text-amber-600 dark:text-amber-400">ต้องการ {fmtDate(r.neededByDate)}</span>}
      </div>
    </div>
  );
}
