"use client";

import "./storage-fx.css";
import { useRef } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ภาพหน้าเครื่อง NAS แบบ rack 2 มิติที่ "มีชีวิต" — ใช้ร่วมกันทั้งหน้าสถานะ NAS จริง (/network/nas)
 * และเครื่องคำนวณ RAID (/tools/raid-calculator)
 *
 * ความสมจริง: หูยึด rack + สกรู · ช่องระบายอากาศ · ไฟ LED (กะพริบตามสถานะ) · ถาดดิสก์มีด้ามจับ
 * · เอียงตามเมาส์เล็กน้อย (3 มิติเทียม ด้วย CSS ล้วน) · ชี้ถาดแล้วถาดยกขึ้นพร้อมป้ายรายละเอียด
 * · ใส่ดิสก์ใหม่แล้วถาดเลื่อนเข้า · ดิสก์พังแล้วถาดสั่นและไฟแดงกะพริบ · rebuild มีแสงกวาด
 * เอฟเฟกต์ทั้งหมดอยู่ใน storage-fx.css และปิดเองเมื่อผู้ใช้ตั้งลดการเคลื่อนไหว
 *
 * ทุกสถานะยังสื่อด้วย "ไอคอน + ข้อความ" (DESIGN.md §6) สี/แสงเป็นแค่ความสมจริง — บนมือถือ 360px ซ่อนข้อความ
 * เหลือไอคอน (รูปทรงต่างกันทุกสถานะ + aria-label บอกสถานะเต็ม)
 */

export type BayStatus = "ok" | "warn" | "fail" | "rebuild";

export type BayDisk = {
  /** ขนาดที่แสดงบนช่อง เช่น "16 TB" */
  sizeLabel: string;
  status: BayStatus;
  /** บรรทัดรายละเอียดในป้ายตอนชี้ (เช่น รุ่น, อุณหภูมิ) — แสดงเฉพาะอุปกรณ์ที่มีเมาส์ */
  detail?: string[];
};

export type Bay = { slot: number; disk: BayDisk | null };

export const BAY_STATUS_META: Record<BayStatus, { label: string; short: string; icon: typeof CheckCircle2; cls: string }> = {
  ok: { label: "ปกติ", short: "ปกติ", icon: CheckCircle2, cls: "border-primary/30 bg-primary/10 text-primary" },
  warn: { label: "เตือน", short: "เตือน", icon: AlertTriangle, cls: "border-warm/40 bg-warm/10 text-warm" },
  fail: { label: "เสีย", short: "เสีย", icon: XCircle, cls: "border-destructive/40 bg-destructive/10 text-destructive" },
  rebuild: { label: "กำลังสร้างข้อมูลใหม่ (rebuild)", short: "rebuild", icon: RefreshCw, cls: "border-violet/40 bg-violet/10 text-violet" },
};

const STATE_CLASS: Record<BayStatus, string> = { ok: "bayx-ok", warn: "bayx-warn", fail: "bayx-fail", rebuild: "bayx-rebuild" };
const LED_CLASS: Record<"ok" | "warn" | "fail", string> = { ok: "", warn: "bayx-led-warn", fail: "bayx-led-fail" };

/** จำนวนคอลัมน์ที่เหมาะกับตัวเครื่อง: rack 2U ทั่วไปเรียง 4 ช่องต่อแถว */
export function defaultColumns(bayCount: number): number {
  if (bayCount <= 4) return Math.max(1, bayCount);
  if (bayCount <= 8) return 4;
  if (bayCount <= 12) return 6;
  return 8;
}

type CssVars = React.CSSProperties & { [k: `--${string}`]: string | number };

export function BayPanel({
  bays,
  columns,
  selectedSlot,
  onSelect,
  className,
  title,
  health = "ok",
}: {
  bays: Bay[];
  columns?: number;
  selectedSlot?: number | null;
  /** ส่งมา = ช่องกดได้ (ปุ่ม) ไม่ส่ง = แสดงอย่างเดียว */
  onSelect?: (slot: number) => void;
  className?: string;
  /** ป้ายรุ่นสลักบนหัวเครื่อง เช่น "RS1221RP+" */
  title?: string;
  /** สีไฟสถานะรวมบนหัวเครื่อง */
  health?: "ok" | "warn" | "fail";
}) {
  const cols = columns ?? defaultColumns(bays.length);
  const ref = useRef<HTMLDivElement>(null);

  // เอียงตามเมาส์ (เฉพาะเมาส์จริง — นิ้วบนมือถือไม่เอียง) แก้ CSS variable ตรง ๆ ไม่ผ่าน state กัน re-render ทุกการขยับ
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--tilt-y", `${(x * 7).toFixed(2)}deg`);
    el.style.setProperty("--tilt-x", `${(-y * 5).toFixed(2)}deg`);
    el.style.setProperty("--glow-x", `${((x + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--glow-y", `${((y + 0.5) * 100).toFixed(1)}%`);
  }
  function onLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--glow-x", "50%");
    el.style.setProperty("--glow-y", "0%");
  }

  return (
    <div ref={ref} className={cn("bayx-chassis", className)} onPointerMove={onMove} onPointerLeave={onLeave}>
      <span className="bayx-ear bayx-ear-l" aria-hidden />
      <span className="bayx-ear bayx-ear-r" aria-hidden />
      <div className="bayx-top">
        <span className="bayx-vents" aria-hidden />
        {title && (
          <span className="bayx-plate" translate="no">
            {title}
          </span>
        )}
        <span className="bayx-leds" aria-hidden>
          <i className="bayx-led" />
          <i className={cn("bayx-led", LED_CLASS[health])} />
          <i className="bayx-led bayx-led-lan" />
        </span>
      </div>
      {/* minmax(0,1fr): 1fr เปล่าให้พื้นล่างเป็น min-content ช่องที่ข้อความยาวจะดันคอลัมน์ล้นขอบจอ */}
      <div className="bayx-grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {bays.map((b, i) => (
          // key รวม "มี/ไม่มีดิสก์" ไว้ — ใส่ดิสก์ลงช่องว่างแล้วถาด mount ใหม่ จึงเล่นอนิเมชันเลื่อนเข้าให้เอง
          <BaySlot key={`${b.slot}-${b.disk ? "d" : "e"}`} bay={b} index={i} selected={selectedSlot === b.slot} onSelect={onSelect} />
        ))}
      </div>
    </div>
  );
}

function BaySlot({ bay, index, selected, onSelect }: { bay: Bay; index: number; selected: boolean; onSelect?: (slot: number) => void }) {
  const d = bay.disk;
  const meta = d ? BAY_STATUS_META[d.status] : null;
  const Icon = meta?.icon;
  const aria = d ? `ช่อง ${bay.slot}: ${d.sizeLabel} ${meta!.label}` : `ช่อง ${bay.slot}: ว่าง`;

  const cls = cn("bayx-tray", d ? STATE_CLASS[d.status] : "bayx-empty", onSelect && "bayx-clickable", selected && "bayx-selected");
  const style: CssVars = { "--i": index, "--d": `${((bay.slot * 0.37) % 1.9).toFixed(2)}s` };

  const body = (
    <>
      <span className="bayx-handle" aria-hidden />
      <span className="bayx-body">
        <span className="bayx-sweep" aria-hidden />
        <span className="relative text-2xs font-medium tabular-nums">
          <span className="hidden sm:inline">ช่อง </span>
          {bay.slot}
        </span>
        {d ? (
          <>
            <span className="relative min-w-0 truncate text-xs font-semibold tabular-nums sm:text-sm">{d.sizeLabel}</span>
            <span className="relative flex min-w-0 items-center gap-1 text-2xs font-medium">
              {Icon && <Icon className={cn("h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3", d.status === "rebuild" && "motion-safe:animate-spin")} aria-hidden />}
              <span className="hidden min-w-0 truncate sm:inline">{meta!.short}</span>
            </span>
          </>
        ) : (
          <span className="relative text-2xs">ว่าง</span>
        )}
      </span>
      {d && (
        <span className="bayx-dots" aria-hidden>
          <i className="bayx-dot bayx-act" />
          <i className="bayx-dot bayx-stat" />
        </span>
      )}
      {d?.detail && d.detail.length > 0 && (
        <span className="bayx-tip" aria-hidden>
          {d.detail.map((line, i) => (
            <span key={i} className="block">
              {line}
            </span>
          ))}
        </span>
      )}
    </>
  );

  return onSelect ? (
    <button type="button" className={cls} style={style} aria-label={aria} aria-pressed={selected} onClick={() => onSelect(bay.slot)}>
      {body}
    </button>
  ) : (
    <div className={cls} style={style} role="group" aria-label={aria}>
      {body}
    </div>
  );
}
