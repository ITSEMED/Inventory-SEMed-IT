"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, Pencil, Trash2, Check, CircleDot, Circle, Maximize2, Minimize2, Flag, ChevronUp, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { MONTHS_TH, WEEKS_PER_MONTH, SLOTS_PER_YEAR, slotLabel, currentSlot } from "@/lib/utils/project-weeks";
import { projectProgress, type ActivityInput } from "@/lib/budget-project-progress";
import { toggleActivityWeek, moveProjectActivity } from "@/lib/actions/budget-projects";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";

/**
 * ตารางติดตามรายสัปดาห์ W1–W4 × 12 เดือน (48 ช่อง) — หัวใจของหน้าติดตามโครงการ
 *
 * สองแถวต่อกิจกรรม โดยตั้งใจให้ทำหน้าที่ต่างกันคนละอย่าง:
 *   • แถว Plan (เข้ม) = อ่านอย่างเดียว คำนวณสดจาก Start/Target Date ทุกครั้ง แก้ตรง ๆ ไม่ได้
 *   • แถว Actual (อ่อน) = คลิกกรอกเอง ทีละช่อง
 * การแยกแบบนี้คือสิ่งที่กันไม่ให้ "แผน" ถูกขยับย้อนหลังให้ตรงกับผลงานเงียบ ๆ ซึ่งเป็นโรคประจำของ
 * ตารางติดตามงานทั่วไป — ถ้าจะเลื่อนแผน ต้องไปแก้วันที่ของกิจกรรม แล้วแถบจะขยับตามให้เอง
 *
 * `nowMs` รับมาจาก server แทนการเรียก new Date() ตอน render (กัน hydration mismatch — DESIGN.md ข้อ 7)
 */

export type GridActivity = {
  id: number;
  name: string;
  detail: string | null;
  picEmail: string | null;
  startDate: string;
  targetDate: string;
  actualSlots: number[];
  /** ใครติ๊กผลจริงช่องไหนไว้เมื่อไร — key = slot (0-47) เก็บไว้แยกจาก actualSlots เพราะ optimistic
      toggle ในตารางนี้แก้ actualSlots สดได้ แต่ผู้ติ๊ก/เวลาต้องมาจากเซิร์ฟเวอร์เท่านั้น (ยังไม่แสดง
      ค่าจากการติ๊กสด — ช่องที่เพิ่งกดจะไม่มี tooltip ผู้ติ๊กจนกว่าจะ router.refresh) */
  weekMeta?: Record<number, { doneByEmail: string | null; doneAt: string }>;
  isMilestone?: boolean;
  dependsOnActivityId?: number | null;
};

const CELL = "w-6 min-w-[1.5rem] border-l border-border/40";

export function ProjectWeekGrid({
  activities, yearCe, nowMs, canEdit, canMarkByActivity, onEdit, onDelete, onChanged,
}: {
  activities: GridActivity[];
  yearCe: number;
  nowMs: number;
  canEdit: boolean;
  /** สิทธิ์กรอกผลจริง แยกรายกิจกรรม (P.I.C กรอกได้เฉพาะกิจกรรมของตัวเอง) */
  canMarkByActivity: Record<number, boolean>;
  onEdit: (a: GridActivity) => void;
  onDelete: (a: GridActivity) => void;
  onChanged: () => void;
}) {
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const nowSlot = useMemo(() => currentSlot(now, yearCe), [now, yearCe]);
  const [, startTransition] = useTransition();
  const [full, setFull] = useState(false);
  // เก็บผลจริงไว้ใน state เพื่อให้คลิกแล้วเห็นทันที ไม่ต้องรอ round-trip
  //
  // ⚠️ ต้อง sync ใหม่เมื่อ props เปลี่ยนด้วย (แพตเทิร์นเดียวกับ projects-client/expenses-client):
  // initializer ของ useState รันครั้งเดียวตอน mount และ key มีครบทุกกิจกรรมอยู่แล้ว ตัว `?? a.actualSlots`
  // จึงไม่มีวันทำงาน — ถ้าไม่ sync ตารางจะค้างอยู่กับ snapshot ตอน mount ตลอดทั้ง session
  // (คนอื่นกดช่องแล้วเราไม่เห็น และ % ในตารางจะเพี้ยนจาก KPI ด้านบนที่อ่านจาก props สด)
  const [localActual, setLocalActual] = useState<Record<number, number[]>>(() =>
    Object.fromEntries(activities.map((a) => [a.id, a.actualSlots])),
  );
  useEffect(() => {
    setLocalActual(Object.fromEntries(activities.map((a) => [a.id, a.actualSlots])));
  }, [activities]);

  // ใช้ projectProgress() แทน activityProgress() รายตัว — ต้องมองเห็นกิจกรรมพี่น้องทั้งหมดถึงจะเติม
  // คำเตือน dependsOnActivityId ให้แต่ละแถวได้ (ดูคอมเมนต์ใน budget-project-progress.ts)
  const rows = useMemo(() => {
    const inputs: ActivityInput[] = activities.map((a) => ({
      id: a.id, name: a.name, startDate: a.startDate, targetDate: a.targetDate,
      actualSlots: localActual[a.id] ?? a.actualSlots,
      dependsOnActivityId: a.dependsOnActivityId,
    }));
    const progress = projectProgress({ startDate: null, endDate: null, manualProgress: 0, activities: inputs, yearCe, now });
    return activities.map((a, i) => ({ activity: a, progress: progress.activities[i] }));
  }, [activities, localActual, yearCe, now]);

  const flagged = rows.filter((r) => r.progress.needsReview);

  // แถวสรุป % Result ท้ายตาราง — % สะสมถึงสิ้นเดือนนั้น หารด้วยสัปดาห์ตามแผนรวมทั้งหมดชุดเดียวกัน
  // (ตรงกับ monthlyTrend() ที่ใช้วาดกราฟ Trend แต่คำนวณจาก rows/localActual สดในตารางนี้โดยตรง
  // ไม่เรียกซ้ำ เพราะ planSlots/actualSlots ของแต่ละกิจกรรมคำนวณไว้แล้วในตัวแปร rows ด้านบน)
  const monthlyPct = useMemo(() => {
    const planned = rows.flatMap((r) => r.progress.planSlots);
    const actual = rows.flatMap((r) => r.progress.actualSlots);
    const total = planned.length;
    return Array.from({ length: 12 }, (_, m) => {
      const cutoff = m * WEEKS_PER_MONTH + (WEEKS_PER_MONTH - 1);
      return {
        planPct: total > 0 ? Math.round((planned.filter((s) => s <= cutoff).length / total) * 100) : 0,
        actualPct: total > 0 ? Math.round((actual.filter((s) => s <= cutoff).length / total) * 100) : 0,
      };
    });
  }, [rows]);

  /** ตั้งค่าช่องหนึ่งเป็น on/off แบบ functional — ไม่ยึด snapshot เก่า จึงไม่ทับการกดช่องอื่นที่เกิดระหว่างรอ */
  function setSlot(activityId: number, slot: number, on: boolean) {
    setLocalActual((p) => {
      const cur = p[activityId] ?? [];
      if (on) return cur.includes(slot) ? p : { ...p, [activityId]: [...cur, slot] };
      return { ...p, [activityId]: cur.filter((s) => s !== slot) };
    });
  }

  function toggle(activityId: number, slot: number) {
    if (!canMarkByActivity[activityId]) return;
    const optimistic = !(localActual[activityId] ?? []).includes(slot);
    setSlot(activityId, slot, optimistic);
    // ไม่ครอบด้วย startTransition ทั้งก้อน — เดิม pending ค้างยาวถึงตอน router.refresh เสร็จ ทำให้ปุ่มทุกช่อง
    // ในตาราง (48 ช่อง × จำนวนกิจกรรม) ถูก disable พร้อมกัน กดรัวหลายสัปดาห์ติดกันไม่ได้ และโฟกัสคีย์บอร์ดหลุด
    void (async () => {
      const res = await toggleActivityWeek(activityId, slot);
      if (!res.ok) {
        setSlot(activityId, slot, !optimistic); // ย้อนกลับเฉพาะช่องนี้
        toast.error(res.error ?? "บันทึกไม่สำเร็จ");
        return;
      }
      // ยึดค่าที่เซิร์ฟเวอร์ตอบกลับเป็นหลัก — กรณีสองคนกดช่องเดียวกันพร้อมกัน server จะกลืน P2002
      // แล้วตอบ done:true ถ้าเราเดาเองว่า "ปิด" หน้าจอจะค้างไม่ตรงกับ DB
      if (typeof res.done === "boolean" && res.done !== optimistic) setSlot(activityId, slot, res.done);
      startTransition(() => onChanged());
    })();
  }

  function move(id: number, direction: "up" | "down") {
    startTransition(() => {
      void (async () => {
        const res = await moveProjectActivity(id, direction);
        if (res.ok) onChanged(); else toast.error(res.error ?? "ย้ายลำดับไม่สำเร็จ");
      })();
    });
  }

  if (activities.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-xs text-muted-foreground">
        ยังไม่มีกิจกรรมในโครงการนี้ — เพิ่มกิจกรรมเพื่อเริ่มติดตามความคืบหน้ารายสัปดาห์
      </p>
    );
  }

  return (
    <FullscreenPortal active={full}>
    <div className={cn(
      "space-y-3",
      // เต็มจอด้วย CSS ล้วน ไม่ใช้ browser Fullscreen API (requestFullscreen) — คนละเรื่องกับ
      // FullscreenPortal ด้านบน (React portal ไป document.body ธรรมดา ไม่ใช่ browser fullscreen)
      //
      // ต้องห่อด้วย <FullscreenPortal> เพราะ (main)/layout.tsx ห่อทุกหน้าด้วย div ที่มี
      // position:relative + z-index (เพื่อให้เนื้อหาลอยเหนือเอฟเฟกต์แสงพื้นหลัง) ซึ่งสร้าง
      // stacking context ใหม่ — fixed inset-0 ข้างในทรีนั้นจึงสู้กับ <Sidebar> (z-40, อยู่นอกทรีนี้)
      // ไม่ได้เลยไม่ว่า z-index จะสูงแค่ไหน (ยืนยันด้วยภาพจริง: กดเต็มจอแล้ว sidebar ยังทับอยู่
      // ครึ่งจอ) ดูเหตุผลเต็มใน fullscreen-portal.tsx
      //
      // z-40 ไม่ใช่ z-50 โดยตั้งใจ — ต้องต่ำกว่า Dialog (z-50 เสมอ ดู dialog.tsx) แบบตายตัวด้วยกฎ
      // ไม่ใช่แค่ "ชนะเพราะ mount ทีหลัง" (เดิมใช้ z-50 เท่ากัน ใช้ได้เพราะ Dialog mount ทีหลังโดยบังเอิญ
      // — ถ้าสลับลำดับ mount เมื่อไหร่ปุ่มแก้ไข/ลบกิจกรรมในตารางนี้จะเปิด Dialog แล้วโดนตารางบังแทน)
      //
      // flex flex-col overflow-hidden (แทน overflow-auto เดิม): เดิม div นี้ scroll เองทั้งก้อน
      // ในขณะที่ตารางอยู่ใน <div overflow-x-auto> อีกชั้นข้างล่าง — ตามสเปก CSS การตั้ง overflow-x
      // เป็นค่าอื่นที่ไม่ใช่ visible บังคับ overflow-y ของ div นั้นเป็น "auto" ไปด้วยเสมอ ทำให้ div ลูก
      // กลายเป็น scroll container ของตัวเอง thead ที่ sticky top-0 จึงอ้างอิงกับ div ลูก (ที่ไม่เคย
      // scroll จริงเพราะไม่ได้จำกัดความสูงไว้) แทนที่จะอ้างอิงกับ div นอกที่ scroll จริง — หัวตารางเลย
      // ไม่ปักหมุด เลื่อนหายไปพร้อมเนื้อหาทันทีที่ scroll ลง (ยืนยันด้วย repro ภายนอกแล้ว เจอบั๊กเดียวกัน
      // ใน Gantt รวม /budget/projects/gantt — แก้พร้อมกันในคอมมิตนี้) แก้โดยให้ div overflow-x-auto
      // ของตาราง (บรรทัดล่าง) เป็นตัว scroll จริงเองแทน (flex-1 min-h-0 overflow-y-auto)
      full && "fixed inset-0 z-40 flex flex-col overflow-hidden bg-background p-4",
    )}>
      {flagged.length > 0 && (
        <p className={cn("flex items-start gap-2 rounded-lg border border-warm/40 bg-warm/10 px-3 py-2 text-xs text-warm", full && "shrink-0")}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>
            มี <strong className="tabular-nums">{flagged.length}</strong> จาก {rows.length} กิจกรรมที่ชื่อเป็นสีส้ม —
            ยังไม่ได้บันทึกผลจริง หรือผลจริงอยู่นอกช่วงที่วางแผนไว้ · ชี้ที่ชื่อกิจกรรมเพื่อดูเหตุผล
          </span>
        </p>
      )}

      <p className={cn("rounded-lg border border-border bg-muted/30 px-3 py-2 text-2xs leading-relaxed text-muted-foreground", full && "shrink-0")}>
        แถบ <span className="font-semibold text-foreground">Plan</span> สร้างจากวันที่ Start / Target ของกิจกรรม —
        คลิกแก้ตรง ๆ ไม่ได้ ให้กดปุ่มแก้ไขของกิจกรรมนั้นแล้วแถบจะขยับตามให้เอง ·
        แถบ <span className="font-semibold text-foreground">Actual</span> คลิกที่ช่องเพื่อบันทึกผลจริงได้เลย
      </p>

      <div className={cn("flex justify-end", full && "shrink-0 fixed right-4 top-4 z-40")}>
        <button
          type="button"
          onClick={() => setFull((v) => !v)}
          aria-pressed={full}
          // fixed แทนที่จะไหลตามเนื้อหาตอนเต็มจอ — เดิมปุ่มนี้เป็น flow element ธรรมดา เลื่อนตาราง
          // ที่มีหลายกิจกรรมลงไปแล้วปุ่ม "ออกจากเต็มจอ" หายไปกับตา ต้องเลื่อนกลับขึ้นบนสุดถึงจะกดออกได้
          //
          // h-11 sm:h-8 = เกณฑ์เป้ากดเดียวกับ <Button size="sm"> (button.tsx) — เดิม py-1 เล็กกว่า
          // มาตรฐานแตะ ≥44px ของแอปบนมือถือ (audit เชิง touch-target 2569-08-22)
          className={cn(
            "inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-2.5 text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:h-8",
            full && "bg-background shadow-md",
          )}
        >
          {full ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}
          {full ? "ออกจากเต็มจอ" : "ดูเต็มจอ"}
        </button>
      </div>

      <div className={cn("overflow-x-auto rounded-xl border border-border", full && "min-h-0 flex-1 overflow-y-auto")}>
        {/* border-separate ไม่ใช่ border-collapse — เมื่อ collapse เส้นขอบเป็นของ "ตาราง" ไม่ใช่ของเซลล์
            คอลัมน์ชื่อที่ sticky จึงลอยทับโดยเส้นคั่นไม่ติดมาด้วย เห็นแถบสัปดาห์เลื่อนลอดใต้ชื่อกิจกรรม */}
        <table className="w-max border-separate border-spacing-0 text-2xs">
          {/* thead sticky เฉพาะตอนเต็มจอ — นอกเต็มจอตารางไม่ใช่ตัว scroll หลักของหน้า (สโครลตามหน้า
              ปกติ) ถ้า sticky ตลอดเวลาหัวตารางจะไปค้างบนสุดจอทับ PageShell header แทน */}
          <thead className={cn(full && "sticky top-0 z-30")}>
            <tr className={cn("bg-foreground/[0.03]", full && "bg-card")}>
              <th rowSpan={2} scope="col" className="sticky left-0 z-20 w-[240px] min-w-[240px] border-b border-r border-border bg-card px-3 py-2 text-left font-semibold text-foreground">
                กิจกรรม
              </th>
              <th rowSpan={2} scope="col" className="border-b border-r border-border px-2 py-2 text-left font-medium text-muted-foreground">ช่วงเวลา</th>
              <th rowSpan={2} scope="col" className="border-b border-r border-border px-2 py-2 text-center font-medium text-muted-foreground">%</th>
              {MONTHS_TH.map((m, i) => (
                <th key={m} colSpan={WEEKS_PER_MONTH} scope="colgroup"
                  className={cn("border-b border-l border-border px-1 py-1.5 text-center font-medium text-muted-foreground", i % 2 === 1 && "bg-foreground/[0.02]", full && "bg-card")}>
                  {m}
                </th>
              ))}
            </tr>
            <tr className={cn("bg-foreground/[0.03]", full && "bg-card")}>
              {Array.from({ length: SLOTS_PER_YEAR }, (_, s) => (
                <th key={s} scope="col"
                  className={cn(CELL, "border-b border-border px-0 py-1 text-center font-normal text-muted-foreground",
                    s === nowSlot && "bg-destructive/15 text-destructive", full && s !== nowSlot && "bg-card")}>
                  {s % WEEKS_PER_MONTH + 1}
                </th>
              ))}
            </tr>
          </thead>
          {/* หนึ่ง <tbody> ต่อหนึ่งกิจกรรม (ถูกต้องตามสเปก HTML) — จับคู่แถว Plan/Actual ให้อยู่ด้วยกัน
              และได้เส้นคั่นระหว่างกิจกรรมโดยไม่ต้องคำนวณ border รายแถวเอง */}
          {rows.map(({ activity: a, progress: p }, rowIndex) => {
            const actual = new Set(p.actualSlots);
            const plan = new Set(p.planSlots);
            return (
              <tbody key={a.id} className="border-t border-border-strong">
                  <tr>
                    <th rowSpan={2} scope="rowgroup" className="sticky left-0 z-10 border-r border-border bg-card px-3 py-2 text-left align-top font-normal">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={cn("truncate text-xs font-semibold", p.needsReview ? "text-warm" : "text-foreground")}
                            title={p.reviewReason ?? a.detail ?? undefined}>
                            {p.needsReview && <AlertTriangle className="mr-1 inline h-3 w-3" aria-hidden />}
                            {a.isMilestone && <Flag className="mr-1 inline h-3 w-3 text-violet" aria-hidden />}
                            {a.name}
                          </p>
                          {a.detail && <p className="truncate text-2xs text-muted-foreground" title={a.detail}>{a.detail}</p>}
                          {a.picEmail && <p className="truncate text-2xs text-muted-foreground">{a.picEmail}</p>}
                        </div>
                        {canEdit && (
                          <span className="flex shrink-0 gap-0.5">
                            <button type="button" aria-label={`ย้ายกิจกรรม ${a.name} ขึ้น`} title="ย้ายขึ้น" disabled={rowIndex === 0} onClick={() => move(a.id, "up")}
                              className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30">
                              <ChevronUp className="h-3 w-3" aria-hidden />
                            </button>
                            <button type="button" aria-label={`ย้ายกิจกรรม ${a.name} ลง`} title="ย้ายลง" disabled={rowIndex === rows.length - 1} onClick={() => move(a.id, "down")}
                              className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 disabled:opacity-30">
                              <ChevronDown className="h-3 w-3" aria-hidden />
                            </button>
                            <button type="button" aria-label={`แก้ไขกิจกรรม ${a.name}`} title="แก้ไข" onClick={() => onEdit(a)}
                              className="rounded p-1 text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                              <Pencil className="h-3 w-3" aria-hidden />
                            </button>
                            <button type="button" aria-label={`ลบกิจกรรม ${a.name}`} title="ลบ" onClick={() => onDelete(a)}
                              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40">
                              <Trash2 className="h-3 w-3" aria-hidden />
                            </button>
                          </span>
                        )}
                      </div>
                    </th>
                    <td rowSpan={2} className="whitespace-nowrap border-r border-border px-2 py-2 align-top text-muted-foreground">
                      {fmtShort(a.startDate)} – {fmtShort(a.targetDate)}
                      {(p.overflowBefore || p.overflowAfter) && (
                        <span className="ml-1 text-2xs text-warm" title="กิจกรรมนี้คาบเกี่ยวนอกปีที่กำลังดู">
                          {p.overflowBefore ? "←" : ""}{p.overflowAfter ? "→" : ""}
                        </span>
                      )}
                    </td>
                    <td rowSpan={2} className="border-r border-border px-2 py-2 text-center align-top">
                      <span className="tabular-nums font-semibold text-foreground">{p.resultPct}%</span>
                      <span className="block text-2xs text-muted-foreground">แผน {p.planPct}%</span>
                      <StatusDot complete={p.complete} started={p.actualCount > 0} />
                    </td>
                    <th scope="row" className="sr-only">แผน (Plan) — {a.name}</th>
                    {Array.from({ length: SLOTS_PER_YEAR }, (_, s) => {
                      const isMilestoneSlot = a.isMilestone && plan.size > 0 && s === Math.max(...plan);
                      return (
                        <td key={s} className={cn(CELL, "relative h-6 p-0", s === nowSlot && "bg-destructive/10")}>
                          {plan.has(s) && (
                            <span className="block h-5 w-full bg-primary" title={`แผน · ${slotLabel(s)}`}>
                              {/* แถบ Plan เป็นกราฟิกล้วน — ถ้าไม่มีข้อความ screen reader จะอ่านได้แค่ช่องว่าง 48 ช่องติดกัน */}
                              <span className="sr-only">วางแผนไว้ {slotLabel(s)}</span>
                            </span>
                          )}
                          {isMilestoneSlot && (
                            <span className="pointer-events-none absolute -top-0.5 right-0" title={`Milestone · ${slotLabel(s)}`}>
                              <Flag className="h-3 w-3 text-violet" aria-hidden />
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <th scope="row" className="sr-only">ผลจริง (Actual) — {a.name}</th>
                    {Array.from({ length: SLOTS_PER_YEAR }, (_, s) => {
                      const on = actual.has(s);
                      const offPlan = on && !plan.has(s);
                      const editable = !!canMarkByActivity[a.id];
                      const meta = a.weekMeta?.[s];
                      const whoLabel = on && meta ? `${meta.doneByEmail ?? "ไม่ทราบผู้ติ๊ก"} · ${fmtShort(meta.doneAt)}` : null;
                      return (
                        <td key={s} className={cn(CELL, "h-6 p-0", s === nowSlot && "bg-destructive/10")}>
                          <button
                            type="button"
                            disabled={!editable}
                            onClick={() => toggle(a.id, s)}
                            aria-pressed={on}
                            aria-label={`ผลจริง ${slotLabel(s)} — ${a.name}${on ? ` (บันทึกแล้ว${whoLabel ? ` โดย ${whoLabel}` : ""})` : " (ยังไม่บันทึก)"}`}
                            title={`ผลจริง · ${slotLabel(s)}${offPlan ? " (นอกช่วงแผน)" : ""}${whoLabel ? ` · ติ๊กโดย ${whoLabel}` : ""}`}
                            className={cn(
                              "block h-6 w-full transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/60",
                              on ? (offPlan ? "bg-warm" : "bg-primary/45") : editable ? "hover:bg-primary/15" : "",
                              !editable && "cursor-not-allowed",
                            )}
                          />
                        </td>
                      );
                    })}
                  </tr>
              </tbody>
            );
          })}
          {/* แถวสรุป % Result ท้ายตาราง — % สะสมถึงสิ้นเดือนนั้น (ตามต้นแบบ Obeya)
              แถวละป้ายกำกับของตัวเอง ("แผน"/"ผลจริง") ไม่ใช้ป้าย "% Result" ตัวเดียวคร่อมสองแถว —
              เดิมมีแค่สีต่างกันบอกว่าแถวไหนคืออะไร ผู้ใช้ต้องเดา ขณะที่เซลล์รายกิจกรรมข้างบนพิมพ์
              "แผน X%" ตรง ๆ ทุกช่อง (audit เชิง UX 2569-08-22) */}
          <tfoot>
            <tr className="border-t-2 border-border-strong bg-foreground/[0.03]">
              <th scope="row" colSpan={3}
                className="sticky left-0 z-10 border-r border-border bg-card px-3 py-1.5 text-right text-2xs font-semibold text-muted-foreground">
                แผน (% Result)
              </th>
              {monthlyPct.map((m, i) => (
                <td key={i} colSpan={WEEKS_PER_MONTH}
                  className={cn("border-l border-border px-1 py-1 text-center font-semibold text-foreground", i % 2 === 1 && "bg-foreground/[0.02]")}>
                  {m.planPct}%
                </td>
              ))}
            </tr>
            <tr className="bg-foreground/[0.03]">
              <th scope="row" colSpan={3}
                className="sticky left-0 z-10 border-r border-t border-border bg-card px-3 py-1.5 text-right text-2xs font-semibold text-primary">
                ผลจริง (% Result)
              </th>
              {monthlyPct.map((m, i) => (
                <td key={i} colSpan={WEEKS_PER_MONTH}
                  className={cn("border-l border-t border-border px-1 py-1 text-center text-primary", i % 2 === 1 && "bg-foreground/[0.02]")}>
                  {m.actualPct}%
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={cn("text-2xs text-muted-foreground", full && "shrink-0")}>
        แถวบน = แผนสะสมถึงสิ้นเดือนนั้น · แถวล่าง (สีเขียว) = ผลจริงสะสม — ทั้งคู่หารด้วยสัปดาห์ตามแผนรวมทั้งหมดชุดเดียวกัน
      </p>

      <div className={cn("flex flex-wrap items-center gap-3 text-2xs text-muted-foreground", full && "shrink-0")}>
        <Legend className="bg-primary" label="Plan (คำนวณจากวันที่)" />
        <Legend className="bg-primary/45" label="Actual (คลิกกรอก)" />
        <Legend className="bg-warm" label="Actual นอกช่วงแผน" />
        <Legend className="bg-destructive/10" label="สัปดาห์ปัจจุบัน" />
      </div>
    </div>
    </FullscreenPortal>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-2.5 w-4 rounded-sm", className)} aria-hidden />
      {label}
    </span>
  );
}

function StatusDot({ complete, started }: { complete: boolean; started: boolean }) {
  const Icon = complete ? Check : started ? CircleDot : Circle;
  const label = complete ? "เสร็จครบตามแผน" : started ? "กำลังทำ" : "ยังไม่เริ่ม";
  return (
    <span className="mt-0.5 flex justify-center" title={label}>
      <Icon className={cn("h-3 w-3", complete ? "text-primary" : "text-muted-foreground")} aria-label={label} />
    </span>
  );
}

/** 5 ม.ค. — สั้นพอให้อยู่ในคอลัมน์แคบ ๆ ได้ ระบุ timeZone เสมอ (Vercel รัน UTC ผู้ใช้ UTC+7) */
function fmtShort(iso: string): string {
  return new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
}
