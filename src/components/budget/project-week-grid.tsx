"use client";

import { Fragment, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Flag, Maximize2, Minimize2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import "./nx-budget-project.extra.css";
import { nxFontVars } from "@/styles/nx-fonts";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MONTHS_TH, WEEKS_PER_MONTH, SLOTS_PER_YEAR, slotLabel, currentSlot } from "@/lib/utils/project-weeks";
import { projectProgress, type ActivityInput } from "@/lib/budget-project-progress";
import { toggleActivityWeek, moveProjectActivity } from "@/lib/actions/budget-projects";
import { FullscreenPortal } from "@/components/ui/fullscreen-portal";

/**
 * ตารางติดตามรายสัปดาห์ W1–W4 × 12 เดือน (48 ช่อง) — หัวใจของหน้าติดตามโครงการ · ธีม nx (.nxpj-wk)
 *
 * หนึ่งแถวต่อกิจกรรม หนึ่งช่องต่อสัปดาห์ (ผู้ใช้เลือกแบบแถวเดียว 2569-10-12 — เดิมสองแถว Plan/Actual):
 *   • ขีดบนของช่อง (.p) = แผน อ่านอย่างเดียว คำนวณสดจาก Start/Target Date ทุกครั้ง แก้ตรง ๆ ไม่ได้
 *   • พื้นของช่อง (aria-pressed) = ผลจริง กดติ๊กเองทีละช่อง · .off = ผลจริงนอกช่วงแผน
 * การแยกแบบนี้คือสิ่งที่กันไม่ให้ "แผน" ถูกขยับย้อนหลังให้ตรงกับผลงานเงียบ ๆ ซึ่งเป็นโรคประจำของ
 * ตารางติดตามงานทั่วไป — ถ้าจะเลื่อนแผน ต้องไปแก้วันที่ของกิจกรรม แล้วแถบจะขยับตามให้เอง
 *
 * .nxpj-wk เป็น CSS grid (คอลัมน์ชื่อ + 48 ช่อง + ช่องว่างท้าย) ลูกจึงต้องแบน ไม่มีตัวห่อแถว
 * — ทุกช่องมี aria-label เต็ม (สัปดาห์ + ชื่อกิจกรรม + สถานะ + อยู่ในแผนหรือไม่) แทนหัวแถว/หัวคอลัมน์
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

const SLOTS = Array.from({ length: SLOTS_PER_YEAR }, (_, s) => s);
const OFF_PLAN_SWATCH = { background: "repeating-linear-gradient(135deg, var(--nx-warn) 0 3px, transparent 3px 6px)", border: "1px solid var(--nx-warn)" };
const NOW_SWATCH = { background: "color-mix(in srgb, var(--nx-info) 30%, transparent)" };

export function ProjectWeekGrid({
  activities, yearCe, nowMs, canEdit, canMarkByActivity, onEdit, onDelete, onChanged, locked = false, headActions,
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
  /** โครงการอนุมัติแล้ว — ใช้แค่ต่อท้ายข้อความช่วย (สิทธิ์ติ๊กจริงมาจาก canMarkByActivity) */
  locked?: boolean;
  /** ปุ่มในหัวการ์ดถัดจากปุ่มเต็มจอ (เพิ่มกิจกรรม) — อยู่ในการ์ดเดียวกันเพื่อให้ไปเต็มจอพร้อมกัน */
  headActions?: ReactNode;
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

  // แถวสรุปท้ายตาราง — % สะสมถึงสิ้นเดือนนั้น หารด้วยสัปดาห์ตามแผนรวมทั้งหมดชุดเดียวกัน
  // (ตรงกับ monthlyTrend() ที่ใช้วาดกราฟ Trend แต่คำนวณจาก rows/localActual สดในตารางนี้โดยตรง
  // ไม่เรียกซ้ำ เพราะ planSlots/actualSlots ของแต่ละกิจกรรมคำนวณไว้แล้วในตัวแปร rows ด้านบน)
  const cumulative = useMemo(() => {
    const planned = rows.flatMap((r) => r.progress.planSlots);
    const actual = rows.flatMap((r) => r.progress.actualSlots);
    const total = planned.length;
    return {
      total,
      months: Array.from({ length: 12 }, (_, m) => {
        const cutoff = m * WEEKS_PER_MONTH + (WEEKS_PER_MONTH - 1);
        return {
          planPct: total > 0 ? Math.round((planned.filter((s) => s <= cutoff).length / total) * 100) : 0,
          actualPct: total > 0 ? Math.round((actual.filter((s) => s <= cutoff).length / total) * 100) : 0,
        };
      }),
    };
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

  const nowMonth = nowSlot === null ? -1 : Math.floor(nowSlot / WEEKS_PER_MONTH);

  const section = (
    <section className={`nx-card nxpj-grid nx-still${full ? " fs" : ""}`}>
      <div className="nxbg-head nxpj-gh">
        <h2>ผลจริงรายสัปดาห์ของกิจกรรม <small>W1–W4 × 12 เดือน</small></h2>
        <span className="nxgt-ctl">
          {/* ตอนเต็มจอปุ่มนี้ย้ายไปลอยมุมจอ (.nxpj-exit ด้านล่าง) — อยู่ในหัวการ์ดแล้วเลื่อนหายไปกับตาราง */}
          {activities.length > 0 && !full && (
            <button type="button" className="nxbg-btn" aria-pressed={false} onClick={() => setFull(true)}>
              <Maximize2 aria-hidden /> ดูเต็มจอ
            </button>
          )}
          {headActions}
        </span>
      </div>

      {activities.length === 0 ? (
        <p className="nxbg-empty" style={{ paddingInline: 22 }}>
          ยังไม่มีกิจกรรมในโครงการนี้ — เพิ่มกิจกรรมเพื่อเริ่มติดตามความคืบหน้ารายสัปดาห์
        </p>
      ) : (
        <>
          {flagged.length > 0 && (
            <div className="nxbg-banner" style={{ margin: "0 22px 4px" }}>
              <span className="nxbg-tone warn">มี {flagged.length} จาก {rows.length} กิจกรรมที่ต้องตรวจสอบ</span>
              <span>ยังไม่ได้บันทึกผลจริง หรือผลจริงอยู่นอกช่วงที่วางแผนไว้ · เหตุผลอยู่ใต้ชื่อกิจกรรมที่เป็นสีส้ม</span>
            </div>
          )}
          <p className="nxpj-help">
            แถบ <b>แผน</b> (ขีดบนของช่อง) สร้างจากวันเริ่ม–วันเป้าหมายของกิจกรรม — คลิกแก้ตรง ๆ ไม่ได้ แก้ได้จากเมนู “…” ของกิจกรรม แล้วแถบจะขยับตามให้เอง ·{" "}
            <b>ผลจริง</b> กดที่ช่องของสัปดาห์นั้นเพื่อติ๊กหรือเอาออก
            {locked && <> · <b>โครงการอนุมัติแล้ว</b> ติ๊กได้เฉพาะผู้มีสิทธิ์อนุมัติ</>}
          </p>

          <div className="nxpj-scroll" tabIndex={0} role="group" aria-label="ตารางผลจริงรายสัปดาห์ เลื่อนแนวนอนได้">
            <div className="nxpj-wk">
              <span className="nm hd" style={{ gridRow: "span 2", alignContent: "end" }}>กิจกรรม</span>
              {MONTHS_TH.map((m, i) => <span key={m} className={`mh hd${i === nowMonth ? " now" : ""}`}>{m}</span>)}
              <span className="hd" aria-hidden />
              {SLOTS.map((s) => (
                <span key={s} aria-hidden className={`wh hd${s % WEEKS_PER_MONTH === 0 ? " m1" : ""}${s === nowSlot ? " now" : ""}`}>
                  {(s % WEEKS_PER_MONTH) + 1}
                </span>
              ))}
              <span className="wh hd" aria-hidden />

              {rows.map(({ activity: a, progress: p }, rowIndex) => {
                const actual = new Set(p.actualSlots);
                const plan = new Set(p.planSlots);
                const lastPlan = plan.size > 0 ? Math.max(...p.planSlots) : -1;
                const editable = !!canMarkByActivity[a.id];
                const word = p.complete ? "เสร็จครบตามแผน" : p.actualCount > 0 ? "กำลังทำ" : "ยังไม่เริ่ม";
                return (
                  <Fragment key={a.id}>
                    <span className={`nm${p.needsReview ? " rev" : ""}`}>
                      <b title={p.reviewReason ?? a.detail ?? undefined}>{a.name}</b>
                      <small className="x">
                        {fmtShort(a.startDate)} – {fmtShort(a.targetDate)}
                        {(p.overflowBefore || p.overflowAfter) && (
                          <span className="nxbg-warn" title="กิจกรรมนี้คาบเกี่ยวนอกปีที่กำลังดู">
                            {" "}{p.overflowBefore ? "←" : ""}{p.overflowAfter ? "→" : ""}
                            <span className="sr-only"> คาบเกี่ยวนอกปีที่กำลังดู</span>
                          </span>
                        )}
                        {a.picEmail && <> · {a.picEmail}</>}
                        {a.isMilestone && <> · <span className="nxbg-flag"><Flag aria-hidden />Milestone</span></>}
                      </small>
                      {a.detail && <small className="x" title={a.detail}>{a.detail}</small>}
                      <small>
                        <b style={{ fontSize: 14, color: "var(--nx-text)" }}>{p.resultPct}%</b> แผน {p.planPct}% · {word}
                      </small>
                      {p.needsReview && p.reviewReason && <small className="why">{p.reviewReason}</small>}
                      {canEdit && (
                        <span className="nxbg-rm">
                          {/* หน้าต่างแก้ไข/ลบที่เปิดจากเมนูนี้วาดอยู่ที่ ProjectBoard นอกเมนู — วางใต้ DropdownMenuContent แล้วเปิดไม่ขึ้น */}
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" className="nxbg-ib" aria-label={`การกระทำของกิจกรรม ${a.name}`}><MoreHorizontal aria-hidden /></button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => onEdit(a)}><Pencil className="h-4 w-4" aria-hidden /> แก้ไขกิจกรรม</DropdownMenuItem>
                              <DropdownMenuItem disabled={rowIndex === 0} onSelect={() => move(a.id, "up")}><ChevronUp className="h-4 w-4" aria-hidden /> ย้ายขึ้น</DropdownMenuItem>
                              <DropdownMenuItem disabled={rowIndex === rows.length - 1} onSelect={() => move(a.id, "down")}><ChevronDown className="h-4 w-4" aria-hidden /> ย้ายลง</DropdownMenuItem>
                              <DropdownMenuItem className="text-destructive" onSelect={() => onDelete(a)}><Trash2 className="h-4 w-4" aria-hidden /> ลบกิจกรรม</DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </span>
                      )}
                    </span>
                    {SLOTS.map((s) => {
                      const on = actual.has(s);
                      const inPlan = plan.has(s);
                      const offPlan = on && !inPlan;
                      const isMilestoneSlot = !!a.isMilestone && s === lastPlan;
                      const meta = a.weekMeta?.[s];
                      const whoLabel = on && meta ? `${meta.doneByEmail ?? "ไม่ทราบผู้ติ๊ก"} · ${fmtShort(meta.doneAt)}` : null;
                      // แถว Plan เดิมถูกยุบเข้าช่องนี้ — ข้อมูลแผน/milestone ที่เคยอยู่ในแถวนั้นจึงต่อท้าย title และ aria-label ที่นี่
                      const planNote = `${inPlan ? " · อยู่ในแผน" : ""}${isMilestoneSlot ? " · Milestone" : ""}`;
                      const cls = `nxpj-c${inPlan ? " p" : ""}${inPlan && !plan.has(s - 1) ? " ps" : ""}${inPlan && !plan.has(s + 1) ? " pe" : ""}`
                        + `${s % WEEKS_PER_MONTH === 0 ? " m1" : ""}${s === nowSlot ? " now" : ""}${offPlan ? " off" : ""}`;
                      return (
                        <button
                          key={s}
                          type="button"
                          className={cls}
                          disabled={!editable}
                          onClick={() => toggle(a.id, s)}
                          aria-pressed={on}
                          aria-label={`ผลจริง ${slotLabel(s)} — ${a.name}${on ? ` (บันทึกแล้ว${whoLabel ? ` โดย ${whoLabel}` : ""})` : " (ยังไม่บันทึก)"}${offPlan ? " (นอกช่วงแผน)" : ""}${planNote}`}
                          title={`ผลจริง · ${slotLabel(s)}${offPlan ? " (นอกช่วงแผน)" : ""}${whoLabel ? ` · ติ๊กโดย ${whoLabel}` : ""}${planNote}`}
                        >
                          {isMilestoneSlot && <i className="ms" />}
                        </button>
                      );
                    })}
                    <span aria-hidden />
                  </Fragment>
                );
              })}

              {/* แถวสรุปสะสมท้ายตาราง — แถวละป้ายกำกับของตัวเอง ไม่ใช้ป้ายเดียวคร่อมสองแถว (audit เชิง UX 2569-08-22) */}
              <span className="ftl">แผนสะสมถึงสิ้นเดือน</span>
              {cumulative.months.map((m, i) => (
                <span key={i} className="ft"><span className="sr-only">แผนสะสมถึงสิ้น {MONTHS_TH[i]} </span>{m.planPct}%</span>
              ))}
              <span aria-hidden />
              <span className="ftl a">ผลจริงสะสมถึงสิ้นเดือน</span>
              {cumulative.months.map((m, i) => (
                <span key={i} className="ft a"><span className="sr-only">ผลจริงสะสมถึงสิ้น {MONTHS_TH[i]} </span>{m.actualPct}%</span>
              ))}
              <span aria-hidden />
            </div>
          </div>

          <div className="nx-lgd" style={{ padding: "0 22px" }}>
            <span><i className="nxbg-lg-p" />แผน (คำนวณจากวันที่)</span>
            <span><i className="nxbg-lg-a" />ผลจริง (กดติ๊ก)</span>
            <span><i style={OFF_PLAN_SWATCH} />ผลจริงนอกช่วงแผน</span>
            <span><i style={NOW_SWATCH} />สัปดาห์ปัจจุบัน</span>
            <span className="nxbg-flag"><Flag aria-hidden />Milestone</span>
          </div>
          <p className="nx-note" style={{ padding: "0 22px" }}>
            แถวสะสมทั้งสองหารด้วยสัปดาห์ตามแผนรวมทั้งหมดชุดเดียวกัน ({cumulative.total} สัปดาห์)
          </p>
        </>
      )}
    </section>
  );

  // เต็มจอด้วย CSS ล้วน ไม่ใช้ browser Fullscreen API — ต้องห่อด้วย <FullscreenPortal> เพราะ (main)/layout.tsx
  // สร้าง stacking context ที่สู้ <Sidebar> ไม่ได้ (ดู fullscreen-portal.tsx) และเพราะ .nxbg เป็น container
  // ที่ทำให้ position: fixed ข้างในอ้างอิงกล่องของมันแทนจอ · ปลายทางของ portal อยู่นอก .nasx จึงต้องห่อ
  // .nasx > .nxbg (พร้อมตัวแปรฟอนต์) ใหม่ให้ token และ container query ยังใช้ได้ — กฎของกล่องนี้อยู่ใน
  // nx-budget-project.extra.css (z-index 40 ต่ำกว่า Dialog ที่ 50 เสมอ)
  return (
    <FullscreenPortal active={full}>
      {full ? (
        <div className={`${nxFontVars} nasx nxpj-fs`}>
          <div className="nxbg">
            {section}
            <button type="button" className="nxbg-btn nxpj-exit" aria-pressed onClick={() => setFull(false)}>
              <Minimize2 aria-hidden /> ออกจากเต็มจอ
            </button>
          </div>
        </div>
      ) : section}
    </FullscreenPortal>
  );
}

/** 5 ม.ค. — สั้นพอให้อยู่ในคอลัมน์แคบ ๆ ได้ ระบุ timeZone เสมอ (Vercel รัน UTC ผู้ใช้ UTC+7) */
function fmtShort(iso: string): string {
  return new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
}
