"use client";

import { useState } from "react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";
import { ScrollRow } from "@/components/ui/scroll-row";
import { ACCENT, type KanbanAccent } from "@/lib/kanban-accent";

/**
 * บอร์ด kanban กลาง — เดิม repairs/requests กับ procurement มีโค้ดคนละชุดที่ก็อปกันมา
 * (คลาส <section>/<header> เหมือนกันทุกตัวอักษร) ทำให้แก้บั๊กที่จุดหนึ่งแล้วไม่ sync ไปอีกจุด
 * (ผู้ใช้แจ้ง 2569-08-20: บอร์ด procurement สีคอลัมน์ผิด + grid 4 คอลัมน์ทั้งที่มี 5 + ไม่มีมือถือ)
 *
 * คอลัมน์ใช้ .surface ตรง ๆ (ไม่ใช่ bg-card/30 + backdrop-blur-sm ที่ทั้งสองบอร์ดเดิมประกอบเอง —
 * ค่าไม่ตรงสูตรธีม §0.3 เลยสักจุด: alpha ผิด, blur ผิด, border ผิด, ไม่มีเงา) การ์ดใช้ .kanban-card
 * (สูตรเดียวกับ .surface แต่ **ไม่มี backdrop-filter** — DESIGN.md §0.5 เตือนไว้ตรง ๆ ว่าลิสต์ยาว/
 * การ์ดซ้ำหลายสิบใบต่อคอลัมน์ให้ตัด blur ทิ้ง คงพื้นโปร่งไว้พอ)
 */

// Tailwind build คลาสจาก template string ไม่ได้ (`lg:grid-cols-${n}`) — ต้องมี literal ครบทุกค่าที่ใช้จริง
// grid-cols-1 ซ้ำกับฐานที่ต่อท้ายตอนใช้งาน (cn("grid grid-cols-1 gap-3", gridClass)) โดยตั้งใจ —
// เทสต์ ui-conventions.test.ts สแกนทีละ string literal แยกกัน ไม่รู้ว่า cn() จะรวมกับฐานให้ทีหลัง
const GRID_COLS: Record<number, string> = {
  2: "grid-cols-1 lg:grid-cols-2",
  3: "grid-cols-1 lg:grid-cols-3",
  4: "grid-cols-1 lg:grid-cols-4",
  5: "grid-cols-1 lg:grid-cols-5",
  6: "grid-cols-1 lg:grid-cols-6",
};

export type KanbanColumn<K extends string> = {
  key: K;
  label: string;
  hint?: string;
  accent: KanbanAccent;
};

export function KanbanColumnTabs<K extends string>({
  columns, value, onChange, counts, labelOf,
}: {
  columns: readonly KanbanColumn<K>[];
  value: K;
  onChange: (k: K) => void;
  counts: Record<K, number>;
  labelOf?: (c: KanbanColumn<K>) => string;
}) {
  return (
    // ScrollRow แทน div overflow-x-auto เปล่า — เดิมแท็บท้ายโดนตัดครึ่งที่ขอบจอโดยไม่มีอะไรบอกว่าปัดดูต่อได้
    // (ไล่ดูหน้างานบริการบนมือถือ 2569-09-29) ตอนนี้มีลูกศรที่ขอบ + เลื่อนแท็บที่เลือกเข้ากลางจอให้เองทุกครั้งที่เปลี่ยน
    <ScrollRow label="คอลัมน์ของกระดาน" activeKey={value} edge="page" className="lg:hidden" innerClassName="gap-1.5 pb-0.5">
      {columns.map((c) => (
        <button key={c.key} onClick={() => onChange(c.key)} aria-pressed={value === c.key}
          className={cn("flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
            value === c.key ? "neb-pill-active" : "neb-pill")}>
          <span className={cn("h-1.5 w-1.5 rounded-full", ACCENT[c.accent].dot)} />
          {labelOf ? labelOf(c) : c.label} <span className="tabular-nums">({counts[c.key] ?? 0})</span>
        </button>
      ))}
    </ScrollRow>
  );
}

export function KanbanBoard<K extends string, R>({
  columns, rows, columnOf, rowKey, renderCard, mobileColumn, onDropCard,
  collapseColumns, initialLimit = 10, labelOf, emptyLabel = "ว่าง",
  bodyMaxHeightClass = "lg:max-h-[calc(100dvh-19rem)]",
}: {
  columns: readonly KanbanColumn<K>[];
  rows: readonly R[];
  columnOf: (row: R) => K;
  rowKey: (row: R) => string | number;
  renderCard: (row: R) => React.ReactNode;
  /** คอลัมน์ที่โชว์บนจอเล็ก (จอเล็กแสดงทีละคอลัมน์ตามแท็บ KanbanColumnTabs) */
  mobileColumn: K;
  /** ปล่อยการ์ดลงคอลัมน์ — ไม่ส่ง = ปิดการลากทั้งบอร์ด (คอลัมน์จะไม่รับ drop) */
  onDropCard?: (id: number, col: K) => void;
  /** คอลัมน์ที่ตัดจำนวนแสดงแล้วมีปุ่ม "ดูเพิ่ม" (เช่นคอลัมน์ "ปิดแล้ว" ที่งานเก่าไม่ต้องเห็นครบ) */
  collapseColumns?: readonly K[];
  initialLimit?: number;
  labelOf?: (c: KanbanColumn<K>) => string;
  emptyLabel?: string;
  bodyMaxHeightClass?: string;
}) {
  const [limits, setLimits] = useState<Partial<Record<K, number>>>({});
  const [overCol, setOverCol] = useState<K | null>(null);
  const draggable = !!onDropCard;

  const byColumn = columns.reduce((acc, c) => { acc[c.key] = []; return acc; }, {} as Record<K, R[]>);
  for (const r of rows) byColumn[columnOf(r)].push(r);

  const gridClass = GRID_COLS[columns.length] ?? "grid-cols-1 lg:grid-cols-4";

  return (
    <div className={cn("grid grid-cols-1 gap-3", gridClass)}>
      {columns.map((col) => {
        const accent = ACCENT[col.accent];
        const all = byColumn[col.key];
        const collapsed = collapseColumns?.includes(col.key);
        const limit = limits[col.key] ?? initialLimit;
        const shown = collapsed ? all.slice(0, limit) : all;
        return (
          <section
            key={col.key}
            aria-label={labelOf ? labelOf(col) : col.label}
            onDragOver={draggable ? (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overCol !== col.key) setOverCol(col.key); } : undefined}
            onDragLeave={draggable ? (e) => { if (e.currentTarget === e.target && overCol === col.key) setOverCol(null); } : undefined}
            onDrop={draggable ? (e) => { e.preventDefault(); const id = Number(e.dataTransfer.getData("text/plain")); setOverCol(null); if (id) onDropCard!(id, col.key); } : undefined}
            className={cn(
              "surface flex min-w-0 flex-col overflow-hidden transition-colors",
              overCol === col.key && "border-primary/60 ring-2 ring-primary/30 bg-primary/[0.04]",
              // มือถือ: แสดงทีละคอลัมน์ตามแท็บที่เลือก
              mobileColumn === col.key ? "flex" : "hidden lg:flex"
            )}
          >
            <header className="sticky top-0 z-10 border-b border-border-strong bg-card/80 px-3 py-2.5 backdrop-blur-md">
              <span className={cn("absolute inset-x-0 top-0 h-0.5", accent.bar)} />
              <div className="flex items-center gap-2">
                <span className={cn("h-2 w-2 shrink-0 rounded-full", accent.dot)} />
                <h2 className="font-manrope text-sm font-semibold tracking-tight text-foreground">{labelOf ? labelOf(col) : col.label}</h2>
                <span className={cn("ml-auto rounded-full px-2 py-0.5 text-2xs font-bold tabular-nums ring-1", accent.ring, accent.text)}>{all.length}</span>
              </div>
              {col.hint && <p className="mt-0.5 text-2xs text-muted-foreground">{col.hint}</p>}
            </header>

            <div className={cn("flex-1 space-y-2 overflow-y-auto p-2", bodyMaxHeightClass)}>
              {shown.length === 0 ? (
                <div className="flex flex-col items-center gap-1 py-8 text-center text-muted-foreground">
                  <Inbox className="h-6 w-6" />
                  <p className="text-xs">{emptyLabel}</p>
                </div>
              ) : (
                shown.map((r) => <div key={rowKey(r)}>{renderCard(r)}</div>)
              )}
              {collapsed && all.length > shown.length && (
                <button
                  onClick={() => setLimits((s) => ({ ...s, [col.key]: limit + 20 }))}
                  className="w-full rounded-xl border border-border-strong py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  ดูเพิ่ม ({all.length - shown.length} รายการ)
                </button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export function KanbanCard({
  dragId, accentBar, topBanner, busy, overdue, dimmed, onOpen, ariaLabel, footer, className, children,
}: {
  /** id ที่ใส่ลง dataTransfer ให้คอลัมน์อ่านตอน drop — undefined = การ์ดนี้ลากไม่ได้ */
  dragId?: number;
  /** class ของแถบซ้ายบอกความเร่งด่วน — undefined = ไม่มีแถบ */
  accentBar?: string;
  /** แถบหัวการ์ดเต็มความกว้าง (ชิดขอบจริง ไม่ถูก padding ของเนื้อการ์ดกิน) — ใช้บอก "หมวดของงาน"
   *  ที่เป็นคนละมิติกับความเร่งด่วน (ซึ่งจองแถบซ้าย accentBar ไว้แล้ว) เช่นประเภทคำร้อง HIS/CRM
   *  บนบอร์ด /repairs/requests · ไม่ส่ง = การ์ดหน้าตาเหมือนเดิมทุกประการ */
  topBanner?: React.ReactNode;
  busy?: boolean;
  overdue?: boolean;
  dimmed?: boolean;
  onOpen?: () => void;
  ariaLabel?: string;
  /** แถบ quick-action ล่าง (เช่น Select เปลี่ยนสถานะ) — ต้องอยู่ "นอก" พื้นที่คลิกเปิดรายละเอียด
   *  ไม่งั้น <Select> จะซ้อนอยู่ใน <button> ซึ่งเป็น invalid HTML และกดไม่ได้จริง
   *  มี footer = พื้นที่คลิกเป็น div ชั้นในต่างหาก · ไม่มี footer = การ์ดทั้งใบเป็นปุ่มเดียว */
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const [dragging, setDragging] = useState(false);
  const canDrag = dragId !== undefined;

  const cardClass = cn(
    "group relative overflow-hidden text-left transition-all kanban-card",
    "hover:border-primary/40 dark:hover:shadow-[0_0_24px_-10px_hsl(var(--primary)/0.7)]",
    overdue ? "border-destructive/35" : "",
    dimmed && "opacity-[0.82] hover:opacity-100",
    canDrag && "lg:cursor-grab lg:active:cursor-grabbing",
    dragging && "opacity-40",
    busy && "pointer-events-none opacity-60",
    className
  );

  const dragProps = canDrag ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData("text/plain", String(dragId)); e.dataTransfer.effectAllowed = "move"; setDragging(true); },
    onDragEnd: () => setDragging(false),
  } : {};

  const body = (
    <>
      {accentBar && <span className={cn("absolute inset-y-0 left-0 w-0.5", accentBar)} aria-hidden="true" />}
      {children}
    </>
  );

  if (footer) {
    return (
      <div {...dragProps} className={cardClass}>
        {topBanner}
        <div
          role="button" tabIndex={0} onClick={onOpen}
          onKeyDown={(e) => { if (onOpen && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(); } }}
          aria-label={ariaLabel}
          className="cursor-pointer space-y-1.5 p-3 pl-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45"
        >
          {body}
        </div>
        <div className="flex items-center gap-1.5 border-t border-border/70 bg-background/30 p-2 pl-3.5">
          {footer}
        </div>
      </div>
    );
  }

  return (
    <div
      {...dragProps}
      role="button" tabIndex={0} onClick={onOpen}
      onKeyDown={(e) => { if (onOpen && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onOpen(); } }}
      aria-label={ariaLabel}
      className={cn(cardClass, "cursor-pointer space-y-1.5 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/45")}
    >
      {/* โหมดไม่มี footer การ์ดทั้งใบเป็นปุ่มและถือ padding เอง — ถอน padding ด้วย margin ติดลบ
          ให้แถบหัวชนขอบจริงเหมือนโหมดมี footer */}
      {topBanner && <div className="-mx-3 -mt-3 mb-1.5">{topBanner}</div>}
      {body}
    </div>
  );
}
