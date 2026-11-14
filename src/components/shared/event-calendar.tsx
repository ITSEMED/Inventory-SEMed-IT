"use client";

import { CALENDAR_WINDOW, isOutsideCalendarWindow } from "@/lib/calendar-window";
import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/link";
import {
  ChevronLeft, ChevronRight, CalendarDays, List, AlertTriangle, CircleDot, Clock,
  Wrench, HardHat, ClipboardCheck, CalendarRange, FileText, Circle, Paperclip, HardDrive, ShieldOff, KeyRound, CalendarPlus, Palette, FolderKanban, SmartphoneNfc, BatteryCharging, GitPullRequestArrow,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import { useUrlState } from "@/lib/use-url-state";
import { buildIcs } from "@/lib/utils/ics";
import { triggerDownload } from "@/lib/export/csv";
import { buildAgenda, eventTiming, type EventTiming } from "@/lib/utils/calendar-agenda";
import { NX_DLG } from "@/styles/nx-fonts";

/**
 * หนึ่งบรรทัดใน popup
 * `kind` เปลี่ยนวิธีแสดง ไม่ใช่แค่สไตล์:
 * - phone → ลิงก์ tel: กดโทรจากมือถือได้ทันที (งานหน้างานต้องโทรตามช่าง/ร้าน)
 * - long  → ตัด 2 บรรทัด มีปุ่มกางเต็ม (อาการ/วัตถุประสงค์/หมายเหตุ ยาวไม่จำกัด)
 */
export type CalendarDetail = { label: string; value: string; kind?: "text" | "phone" | "long" };

/** โทนป้ายสถานะ — เป็นสตริงเพราะต้องข้าม server→client boundary (ดูหมายเหตุที่ CalendarKindMeta) */
export type CalendarStatusTone = "open" | "warn" | "done" | "dead";

export type CalendarEvent = {
  key: string;
  date: string; // ISO date — วันเริ่ม (event จุดเดียว = date เดียวกับ endDate หรือไม่ระบุ endDate)
  endDate?: string; // ISO date — ถ้ามี แสดง event นี้ซ้ำทุกวันในช่วง [date, endDate] (เช่น ยืมอุปกรณ์ 3 วัน)
  kind: string;
  label: string;
  href: string;
  /**
   * รายละเอียดเพิ่มที่จะโชว์ใน popup ตอนคลิก — optional
   * ช่องในตารางเดือนแคบเกินกว่าจะใส่อะไรได้มากกว่าชื่อที่ถูกตัดคำ ข้อมูลที่เหลือจึงอยู่ในนี้
   * ผู้เรียกที่ไม่ส่งมาก็ยังใช้ได้ปกติ (popup จะมีแค่ชื่อ ชนิดงาน และวันที่)
   */
  detail?: CalendarDetail[];
  /** สถานะจริงของงาน — คนละเรื่องกับ "เลยกำหนด/วันนี้" ที่คำนวณจากวันที่ */
  statusLabel?: string;
  statusTone?: CalendarStatusTone;
  /** ลิงก์ไปหน้าอุปกรณ์ที่เกี่ยวข้อง — งานส่วนใหญ่ผูกกับเครื่องหนึ่งเครื่อง */
  assetHref?: string;
  assetLabel?: string;
  /** จำนวนไฟล์แนบ — นับอย่างเดียว ไม่ sign URL (ต้องเปิดหน้าเต็มถึงจะดูไฟล์ได้) */
  attachmentCount?: number;
  /**
   * เวลา "HH:mm" ของงานนั้นในวัน — ใช้เรียงลำดับภายในช่องวันเท่านั้น
   * งานที่ไม่มีเวลาไปอยู่ท้ายวัน (งานที่นัดเวลาไว้ต้องเห็นก่อน)
   */
  sortTime?: string | null;
};

/**
 * สไตล์ต่อชนิดงาน — ห้ามใส่ React component (เช่นไอคอน lucide) ลงในนี้เด็ดขาด
 * หน้าที่เป็น server component ส่ง object นี้ข้าม boundary มาให้ ซึ่ง serialize function ไม่ได้
 * (เคยทำให้ /repairs/calendar พังทุกครั้งที่เปิด โดย error ถูก error boundary กลืนจนไม่มีใครรู้)
 */
/** วันหยุดองค์กร — ระบายพื้นช่องวัน ไม่ใช่ event (ไม่นับเป็น "รายการ" และไม่มีป๊อปอัป) */
export type CalendarHoliday = { date: string; name: string };

export type CalendarKindMeta = {
  cls: string;
  dotCls: string;
  legendLabel: string;
  /**
   * ชื่อไอคอน (สตริง ไม่ใช่คอมโพเนนต์) — ชนิดงานต้องแยกออกได้โดยไม่พึ่งสี (DESIGN.md §6)
   * ต้องเป็นสตริงเพราะ object นี้ข้าม server→client boundary ซึ่ง serialize ฟังก์ชันไม่ได้
   */
  icon?: KindIconName;
};

export type KindIconName = "repair" | "visit" | "pm" | "loan" | "contract" | "warranty" | "license" | "design" | "project" | "sim" | "battery" | "change";

/** map ชื่อ → คอมโพเนนต์ ทำฝั่ง client เท่านั้น */
export const KIND_ICON: Record<KindIconName, typeof Wrench> = {
  repair: Wrench, visit: HardHat, pm: ClipboardCheck, loan: CalendarRange, contract: FileText,
  warranty: ShieldOff, license: KeyRound, design: Palette, project: FolderKanban, sim: SmartphoneNfc, battery: BatteryCharging, change: GitPullRequestArrow,
};

/** ป้ายสถานะเวลา — เป็นคำเสมอ ไม่ให้ตีความจากสีอย่างเดียว */
const TIMING_META: Record<EventTiming, { label: string; icon: typeof Wrench; cls: string; dot: string }> = {
  overdue: { label: "เลยกำหนด", icon: AlertTriangle, cls: "text-destructive", dot: "bg-destructive" },
  today: { label: "วันนี้", icon: CircleDot, cls: "text-primary", dot: "bg-primary" },
  upcoming: { label: "กำลังจะถึง", icon: Clock, cls: "text-muted-foreground", dot: "bg-muted-foreground/50" },
};

const THAI_MONTHS = [
  "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
  "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
];
const THAI_SHORT_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const WEEKDAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const MS_PER_DAY = 86400000;

type CalView = "month" | "week" | "list";

/** วันอาทิตย์ของสัปดาห์ที่มีวันนั้น (ปฏิทินไทยเริ่มสัปดาห์วันอาทิตย์ เหมือนหัวตารางเดือน) */
function weekStartOf(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
}

function weekRangeLabel(a: Date, b: Date): string {
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const mon = (d: Date) => THAI_SHORT_MONTHS[d.getMonth()];
  return sameMonth
    ? `${a.getDate()}–${b.getDate()} ${mon(b)} ${b.getFullYear() + 543}`
    : `${a.getDate()} ${mon(a)}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear() + 543}` : ""} – ${b.getDate()} ${mon(b)} ${b.getFullYear() + 543}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * ปฏิทินรายเดือนใช้ซ้ำได้ทุกโมดูล — สไตล์ต่อ kind มาจาก prop (ไม่ hardcode ในตัวคอมโพเนนต์) รองรับ event ช่วงวัน (endDate)
 * legend กดเปิด/ปิดชนิดงานได้ (สำคัญเมื่อมีหลายชนิดปนกันเยอะ เช่นปฏิทินรวมงานประจำวัน)
 */
export function EventCalendar(props: { events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta>; maxPerDay?: number; limitedToWindow?: boolean; holidays?: CalendarHoliday[] }) {
  // useSearchParams ต้องมี Suspense ครอบ ไม่งั้น next build ล้มในหน้าที่ยัง prerender ได้
  // ครอบที่นี่ทีเดียว หน้าที่เรียกปฏิทินจึงไม่ต้องรู้เรื่องนี้ (แบบเดียวกับ DataTable)
  return (
    <Suspense fallback={<Card className="p-4"><div className="skeleton h-[28rem] rounded-xl" /></Card>}>
      <EventCalendarInner {...props} />
    </Suspense>
  );
}

function EventCalendarInner({ events, kindMeta, maxPerDay = 3, limitedToWindow = false, holidays = [] }: { events: CalendarEvent[]; kindMeta: Record<string, CalendarKindMeta>; maxPerDay?: number; limitedToWindow?: boolean; holidays?: CalendarHoliday[] }) {
  const { params, set } = useUrlState();
  const today = useMemo(() => new Date(), []);
  const [cursor, setCursor] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));
  /* มุมมองสัปดาห์ (C4): วันอาทิตย์ต้นสัปดาห์ที่ดูอยู่ — แยกจาก cursor (เดือน) เพราะสัปดาห์คร่อมเดือนได้ */
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  /* ชิปที่ปิดไว้เก็บใน URL — รีเฟรชหรือกด Back แล้วไม่รีเซ็ต และส่งลิงก์ "เฉพาะงาน PM" ให้คนอื่นได้
     เก็บเป็น "ชนิดที่ซ่อน" ไม่ใช่ "ชนิดที่แสดง" เพื่อให้ URL เปล่า = แสดงทุกอย่างเสมอ */
  const hiddenKinds = useMemo(() => new Set((params.get("hide") ?? "").split(",").filter(Boolean)), [params]);
  const [expandedDay, setExpandedDay] = useState<number | null>(null);
  const [openEvent, setOpenEvent] = useState<CalendarEvent | null>(null);
  /* วันที่ถูกกดในตารางเดือนแบบย่อ (จอ < lg) — ช่องกว้าง ~50px ใส่ชื่องานไม่ได้เลย
     จึงเก็บแค่ "จุด" ไว้ในช่อง แล้วให้กดเปิดรายการของวันนั้นเต็ม ๆ ในกล่องแทน
     (บน lg ขึ้นไปช่องกว้างพอโชว์ชื่ออยู่แล้ว ปุ่มนี้จึงไม่มีตัวตน — ใช้ expandedDay เหมือนเดิม) */
  const [daySheet, setDaySheet] = useState<number | null>(null);
  /* จอแคบตั้งต้นเป็น "รายการ" — ตารางเดือนที่ min-w 760px บังคับให้เลื่อนแนวนอน ซึ่งใช้งานไม่ได้จริง
     อ่านครั้งเดียวตอน mount (ไม่ผูก resize) พอสำหรับการเลือกค่าตั้งต้น และผู้ใช้สลับเองได้ตลอด

     ห้ามอ่าน window.innerWidth ใน initial state: ฝั่ง server ไม่มี window เลยได้ "month" เสมอ
     แต่ฝั่ง client จอแคบได้ "list" → โครง HTML คนละแบบ = hydration mismatch (React error #418)
     เจอจริงบน prod ที่ 768px ทั้ง /repairs/calendar, /loans/calendar, /calendar
     ต้องเริ่มด้วยค่าเดียวกับ server ก่อน แล้วค่อยสลับหลัง mount */
  /* เก็บมุมมองที่ผู้ใช้เลือกเองไว้ใน URL (?view=) — เดิมเก็บใน state ล้วน กดเลือก "รายการ" แล้ว
     รีเฟรช/กด Back ทีเดียวเด้งกลับเป็นตารางเดือนที่ใช้งานบนมือถือไม่ได้ทุกครั้ง (ผู้ใช้แจ้ง 2569-08-30)
     ถ้ามีค่าใน URL แล้ว server กับ client จะเรนเดอร์ตรงกันตั้งแต่แรก ไม่ต้องรอ effect สลับให้ด้วย */
  const urlView = params.get("view");
  const [view, setView] = useState<CalView>(urlView === "list" || urlView === "month" || urlView === "week" ? urlView : "month");
  useEffect(() => {
    if (!urlView && window.innerWidth < 900) setView("list");
  }, [urlView]);
  function changeView(v: CalView) {
    // เปลี่ยนระหว่างเดือน↔สัปดาห์แล้วต้องไม่เด้งไปที่อื่น: เดือน→สัปดาห์ = สัปดาห์ของวันนี้ (ถ้าดูเดือนปัจจุบันอยู่)
    // ไม่งั้นสัปดาห์แรกของเดือนที่ดู · สัปดาห์→เดือน = เดือนของสัปดาห์ที่ดูอยู่
    if (v === "week" && view !== "week") {
      const inThisMonth = year === today.getFullYear() && month === today.getMonth();
      setWeekStart(weekStartOf(inThisMonth ? today : new Date(year, month, 1)));
    } else if (v === "month" && view === "week") {
      setCursor(new Date(weekStart.getFullYear(), weekStart.getMonth(), 1));
    }
    setView(v);
    set({ view: v }, "replace");
  }
  const year = cursor.getFullYear();
  const month = cursor.getMonth();

  function toggleKind(kind: string) {
    const next = new Set(hiddenKinds);
    next.has(kind) ? next.delete(kind) : next.add(kind);
    set({ hide: next.size ? [...next].join(",") : null }, "replace");
  }

  const visibleEvents = useMemo(() => events.filter((e) => !hiddenKinds.has(e.kind)), [events, hiddenKinds]);

  const byDay = useMemo(() => {
    const map = new Map<number, CalendarEvent[]>();
    for (const e of visibleEvents) {
      const start = startOfDay(new Date(e.date));
      const end = e.endDate ? startOfDay(new Date(e.endDate)) : start;
      for (let t = start.getTime(); t <= end.getTime(); t += MS_PER_DAY) {
        const d = new Date(t);
        if (d.getFullYear() === year && d.getMonth() === month) {
          const arr = map.get(d.getDate()) ?? [];
          arr.push(e);
          map.set(d.getDate(), arr);
        }
      }
    }
    // เรียงตามเวลาในวัน — ช่างนัด 9 โมงต้องอยู่เหนือช่างที่นัดบ่าย 3
    // งานที่ไม่มีเวลา (PM/สัญญา) ไปท้ายวัน เพราะไม่มีคิวที่ต้องไปให้ทัน
    for (const items of map.values()) {
      items.sort((a, b) => (a.sortTime ?? "99:99").localeCompare(b.sortTime ?? "99:99"));
    }
    return map;
  }, [visibleEvents, year, month]);

  /* วันหยุดของเดือนที่ดู: วันที่ → ชื่อ · แปลงจากสตริง "yyyy-mm-dd" ตรง ๆ ไม่ผ่าน Date กันเขตเวลาเลื่อนวัน */
  const holidayByDay = useMemo(() => {
    const m = new Map<number, string>();
    for (const h of holidays) {
      const [y, mo, d] = h.date.slice(0, 10).split("-").map(Number);
      if (y === year && mo - 1 === month) m.set(d, h.name);
    }
    return m;
  }, [holidays, year, month]);

  /* จำนวนรายการต่อชนิดในเดือนที่ดู — นับจาก events ทั้งหมด (ไม่ใช่ visibleEvents) ไม่งั้นปิดชิปแล้วเลขกลายเป็น 0
     ทั้งที่งานยังมีอยู่ · งานช่วงหลายวันนับเป็น 1 รายการ (เหมือน monthTotal) */
  const kindMonthCounts = useMemo(() => {
    // นับตามช่วงที่ดูอยู่: มุมมองสัปดาห์นับเฉพาะสัปดาห์นั้น (ไม่งั้นชิปบอกเลขทั้งเดือนทั้งที่จอโชว์แค่ 7 วัน)
    const monthStart = view === "week" ? weekStart.getTime() : new Date(year, month, 1).getTime();
    const monthEnd = view === "week" ? weekStart.getTime() + 6 * MS_PER_DAY : new Date(year, month + 1, 0).getTime();
    const counts = new Map<string, number>();
    for (const e of events) {
      const start = startOfDay(new Date(e.date)).getTime();
      const end = e.endDate ? startOfDay(new Date(e.endDate)).getTime() : start;
      if (end < monthStart || start > monthEnd) continue;
      counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
    }
    return counts;
  }, [events, year, month, view, weekStart]);

  /* ส่งออก .ics (C5) — ชนิดที่ปิดชิปไว้ไม่ถูกส่งออก (ส่งออกตามที่เห็น) · ทั้งช่วงที่โหลดมา ไม่ใช่เฉพาะเดือนที่ดู
     เพื่อเอาเข้า Outlook/Google Calendar ครั้งเดียวได้หลายเดือน */
  function exportIcs() {
    const ics = buildIcs(
      visibleEvents.map((e) => ({
        key: e.key, date: e.date, endDate: e.endDate,
        label: `[${kindMeta[e.kind]?.legendLabel ?? e.kind}] ${e.label}`,
        href: e.href, statusLabel: e.statusLabel, detail: e.detail,
      })),
      { origin: window.location.origin },
    );
    triggerDownload(new Blob([ics], { type: "text/calendar;charset=utf-8" }), "ปฏิทินงาน.ics");
  }

  const holidayByDate = useMemo(() => new Map(holidays.map((h) => [h.date.slice(0, 10), h.name])), [holidays]);

  const weekEnd = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 6);
  const weekTotal = useMemo(() => {
    const ws = weekStart.getTime(), we = ws + 6 * MS_PER_DAY;
    return visibleEvents.filter((e) => {
      const st = startOfDay(new Date(e.date)).getTime();
      const en = e.endDate ? startOfDay(new Date(e.endDate)).getTime() : st;
      return en >= ws && st <= we;
    }).length;
  }, [visibleEvents, weekStart]);
  const isCurrentWeek = weekStart.getTime() === weekStartOf(today).getTime();

  const agenda = useMemo(() => buildAgenda(visibleEvents, today, year, month), [visibleEvents, today, year, month]);

  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  // นับ "จำนวนรายการ" ไม่ใช่ "จำนวนช่องวันที่ถูกวาง" — event ช่วงหลายวัน (เช่น ยืม 3 วัน) ถูกใส่ใน byDay
  // ซ้ำทุกวันในช่วงนั้นเพื่อให้วาดในทุกช่อง ถ้า sum ความยาว array ต่อวันจะนับ event เดียวเป็นหลายรายการ
  const monthTotal = new Set(Array.from(byDay.values()).flat().map((e) => e.key)).size;
  const legendKinds = Object.entries(kindMeta);
  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

  return (
    <Card className="p-4">
      {/* จอแคบ: ชื่อเดือนยาวจนปุ่ม "เดือนถัดไป" ตกบรรทัดไปกองซ้าย ดูเหมือนวางผิดที่
          มือถือจึงเรียงเป็น ชื่อเดือน / แถวปุ่มก่อน-ถัดไป (ชิดซ้าย-ขวา)
          จอกว้างใช้ sm:contents ให้ปุ่มกลับไปขนาบชื่อเดือนเหมือนเดิม */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="order-2 flex items-center justify-between gap-2 sm:contents">
          <button onClick={() => (view === "week" ? setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() - 7)) : setCursor(new Date(year, month - 1, 1)))} className="flex min-h-[44px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground sm:order-1 sm:min-h-[36px]">
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" /> {view === "week" ? "สัปดาห์ก่อน" : "เดือนก่อน"}
          </button>
          <button onClick={() => (view === "week" ? setWeekStart(new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + 7)) : setCursor(new Date(year, month + 1, 1)))} className="flex min-h-[44px] touch-manipulation items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground sm:order-3 sm:min-h-[36px]">
            {view === "week" ? "สัปดาห์ถัดไป" : "เดือนถัดไป"} <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="order-1 flex items-center gap-2 sm:order-2">
          <p className="font-manrope text-sm font-semibold text-foreground">
            {view === "week" ? `${weekRangeLabel(weekStart, weekEnd)} · ${weekTotal} รายการ` : `${THAI_MONTHS[month]} ${year + 543} · ${monthTotal} รายการ`}
          </p>
          {(view === "week" ? !isCurrentWeek : !isCurrentMonth) && (
            <button
              onClick={() => (view === "week" ? setWeekStart(weekStartOf(today)) : setCursor(new Date(today.getFullYear(), today.getMonth(), 1)))}
              className="rounded-lg border border-primary/30 bg-primary/[0.07] px-2 py-1 text-2xs font-medium text-primary hover:bg-primary/[0.12]"
            >
              วันนี้
            </button>
          )}
        </div>
      </div>

      {/* หน้าที่ดึงข้อมูลเฉพาะช่วงรอบวันนี้ — เลื่อนเลยแล้วต้องบอก ไม่งั้นเดือนว่างเพราะไม่ได้โหลดดูเหมือนไม่มีงาน */}
      {limitedToWindow && (view === "week"
        ? isOutsideCalendarWindow(weekStart.getFullYear(), weekStart.getMonth(), today) || isOutsideCalendarWindow(weekEnd.getFullYear(), weekEnd.getMonth(), today)
        : isOutsideCalendarWindow(year, month, today)) && (
        <p role="status" className="mb-3 rounded-lg border border-warm/30 bg-warm/10 px-3 py-2 text-xs text-foreground">
          {view === "week" ? "สัปดาห์นี้" : "เดือนนี้"}อยู่นอกช่วงที่ปฏิทินดึงข้อมูล (ย้อนหลัง {CALENDAR_WINDOW.back} เดือน – ล่วงหน้า {CALENDAR_WINDOW.ahead} เดือนจากวันนี้) จึงไม่แสดงรายการ — ไม่ได้แปลว่าไม่มีงาน
        </p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {legendKinds.map(([kind, meta]) => {
          const hidden = hiddenKinds.has(kind);
          const n = kindMonthCounts.get(kind) ?? 0;
          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleKind(kind)}
              aria-pressed={!hidden}
              className={cn(
                // py-1 ขาดเกณฑ์ 44px มือถือ (DESIGN.md §6) — บังคับขั้นต่ำเฉพาะจอแคบ
                "flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors sm:min-h-0",
                hidden ? "border-border text-muted-foreground" : "border-border bg-foreground/[0.03] text-muted-foreground",
              )}
            >
              <span className={cn("h-2 w-2 rounded-full", hidden || n === 0 ? "bg-muted-foreground/30" : meta.dotCls)} /> {meta.legendLabel}
              <span className={cn("tabular-nums", n > 0 ? "font-semibold text-foreground" : "text-muted-foreground")}>{n}</span>
            </button>
          );
        })}

        {/* ตารางเดือน = หาที่ทาง · รายการ = ลงมือทำ — คนละคำถาม จึงต้องสลับได้ ไม่ใช่เลือกให้อย่างเดียว */}
        <button
          type="button"
          onClick={exportIcs}
          disabled={visibleEvents.length === 0}
          title="ดาวน์โหลดไฟล์ .ics เพื่อนำเข้า Outlook / Google Calendar (ตามชนิดงานที่เปิดชิปอยู่)"
          className="ml-auto flex min-h-11 items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 sm:min-h-0"
        >
          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" /> ส่งออก .ics
        </button>
        <div className="flex items-center gap-1 rounded-full border border-border p-0.5" role="group" aria-label="มุมมองปฏิทิน">
          {([["month", "เดือน", CalendarDays], ["week", "สัปดาห์", CalendarRange], ["list", "รายการ", List]] as const).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => changeView(v)}
              aria-pressed={view === v}
              className={cn(
                "flex min-h-11 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors sm:min-h-0",
                view === v ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </div>

      {view === "list" ? (
        <AgendaList agenda={agenda} kindMeta={kindMeta} year={year} month={month} onOpen={setOpenEvent} />
      ) : view === "week" ? (
        <WeekView weekStart={weekStart} events={visibleEvents} kindMeta={kindMeta} today={today} holidayByDate={holidayByDate} onOpen={setOpenEvent} />
      ) : (
      <>
      {/* เดือนที่ว่างทั้งเดือน: ตารางเปล่าอย่างเดียวดูเหมือนระบบพัง — บอกว่าปฏิทินนี้ดึงอะไรมาแสดงบ้าง */}
      {monthTotal === 0 && !(limitedToWindow && isOutsideCalendarWindow(year, month, today)) && (
        <p role="status" className="mb-3 rounded-lg border border-border bg-foreground/[0.03] px-3 py-2 text-xs text-muted-foreground">
          เดือนนี้ไม่มีรายการ{hiddenKinds.size > 0 ? " (มีชนิดที่ปิดชิปไว้)" : ""} — ปฏิทินนี้แสดง: {legendKinds.map(([, m]) => m.legendLabel).join(" · ")}
        </p>
      )}
      {/* เลื่อนแนวนอน + เฟดขอบ เปิดเฉพาะ lg ขึ้นไป — ต่ำกว่านั้นตารางย่อให้พอดีจอแล้ว (ดูหมายเหตุ min-w ข้างล่าง)
         ไม่งั้น scroll-fade-x จะจางคอลัมน์ อา./ส. ทิ้งทั้งที่ไม่มีอะไรให้เลื่อนเลย */}
      <div className="lg:scroll-fade-x lg:overflow-x-auto" tabIndex={0} aria-label="ตารางเดือน — จอกว้างเลื่อนแนวนอนดูวันอื่นได้">
        {/* เส้นแบ่งวันต้องเป็นตารางจริง ไม่ใช่การ์ดลอย ๆ ที่มี gap คั่น
            ของเดิมใช้ gap-2 + border-border/60 จาง ๆ ทำให้กวาดสายตาหาขอบเขตของแต่ละวันไม่เจอ
            เทคนิค: กรอบซ้าย-บนอยู่ที่ตัวตาราง ส่วนแต่ละช่องวาดขวา-ล่าง → ได้เส้นเดียวทุกจุด ไม่ซ้อนกัน

            min-w 760px ย้ายไปอยู่ใต้ lg: — เดิมบังคับทุกจอ ทำให้ที่ 412px เห็นแค่ ~3 จาก 7 คอลัมน์
            ต้องเลื่อนซ้ายขวาถึงจะรู้ว่าวันนี้อยู่ตรงไหนของเดือน ซึ่งทำลายเหตุผลเดียวที่มุมมองเดือนมีอยู่
            (ผู้ใช้แจ้ง "ปฏิทินนัดก็ดูยาก" 2569-08-30) ต่ำกว่า lg จึงปล่อยให้ 7 คอลัมน์หดพอดีจอ
            แล้วเปลี่ยนเนื้อในช่องเป็น "เลขวัน + จุดสี" แทนข้อความ (ดูในลูป cells ข้างล่าง) */}
        <div className="overflow-hidden rounded-xl border-l border-t border-border lg:min-w-[760px]">
          <div className="grid grid-cols-7">
            {WEEKDAYS.map((w, i) => (
              <div
                key={w}
                className={cn(
                  "border-b border-r border-border bg-foreground/[0.04] py-1.5 text-center text-xs font-semibold",
                  // เดิมหรี่ /80 → หัวคอลัมน์ อา./ส. ตกเกณฑ์คอนทราสต์ (บนพื้น foreground/[0.04])
                  i === 0 ? "text-destructive" : i === 6 ? "text-primary" : "text-muted-foreground",
                )}
              >
                {w}
              </div>
            ))}
            {cells.map((day, idx) => {
              const col = idx % 7;
              const weekend = col === 0 || col === 6;
              if (day === null) {
                // ช่องนอกเดือน — ต้องยังมีเส้น ไม่งั้นตารางขาดมุม แต่พื้นหลังหม่นลงให้รู้ว่าไม่ใช่ของเดือนนี้
                return <div key={idx} className="min-h-[56px] border-b border-r border-border bg-foreground/[0.025] lg:min-h-[136px]" />;
              }
              const items = byDay.get(day) ?? [];
              const holiday = holidayByDay.get(day);
              const isToday = day === today.getDate() && month === today.getMonth() && year === today.getFullYear();
              const isExpanded = expandedDay === day;
              const shown = isExpanded ? items : items.slice(0, maxPerDay);
              const dayHasOverdue = items.some((e) => eventTiming(e, today) === "overdue");
              /* ป้ายเสียงสำหรับช่องวันบนมือถือ — จุดสีบอกชนิดงานได้เฉพาะคนที่เห็นสี
                 จึงต้องอ่านออกเป็นคำครบทั้ง "วันไหน กี่รายการ ชนิดอะไรอย่างละกี่อัน เลยกำหนดไหม" (DESIGN.md §6) */
              const kindCounts = new Map<string, number>();
              for (const e of items) kindCounts.set(e.kind, (kindCounts.get(e.kind) ?? 0) + 1);
              const dayAriaLabel = `${day} ${THAI_MONTHS[month]}${holiday ? ` (วันหยุด: ${holiday})` : ""} — ${items.length} รายการ: `
                + [...kindCounts].map(([k, n]) => `${kindMeta[k]?.legendLabel ?? k} ${n}`).join(", ")
                + (dayHasOverdue ? " (มีงานเลยกำหนด)" : "");
              const dayNumber = (
                <span className={cn(
                  "flex h-5 w-5 items-center justify-center rounded-full text-xs",
                  isToday ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/75"
                )}>
                  {day}
                </span>
              );
              return (
                <div
                  key={idx}
                  className={cn(
                    // มือถือ 56px (เนื้อที่กดจริง 44px หลังหัก p-1.5) — 112px แบบเดิมทำให้ตารางยาวเกินจอ
                    // ทั้งที่ช่องไม่มีข้อความให้อ่านแล้ว · lg ขึ้นไปคงเดิมเป๊ะ (136px)
                    "min-h-[56px] border-b border-r border-border p-1.5 lg:min-h-[136px]",
                    weekend && !isToday && "bg-foreground/[0.015]",
                    // วันหยุดองค์กร: พื้นแดงจาง + ป้ายข้อความ "หยุด" กำกับ (ไม่พึ่งสีอย่างเดียว)
                    holiday && !isToday && "bg-destructive/[0.07]",
                    // วันนี้เน้นด้วยพื้นหลัง + ขอบใน ไม่ใช่แค่เปลี่ยนสีเส้นซึ่งมองไม่เห็นในตารางที่มีเส้นทุกช่อง
                    isToday && "bg-primary/[0.06] ring-1 ring-inset ring-primary/50",
                  )}
                >
                  {/* ── มือถือ/แท็บเล็ต (< lg): เลขวัน + จุดสี กดทั้งช่องเพื่อเปิดรายการของวันนั้น ──
                      ช่องกว้าง ~50px ใส่ข้อความไม่ได้เลย แต่ "งานกองอยู่ต้นเดือนหรือปลายเดือน" ยังต้องเห็น
                      ซึ่งเป็นคำถามที่มุมมองรายการตอบไม่ได้ — วันที่ว่างจึงไม่ทำเป็นปุ่ม (กดแล้วเจอกล่องเปล่าคือทางตัน) */}
                  <div className="lg:hidden">
                    {items.length === 0 ? (
                      <div className="flex min-h-[44px] flex-col items-center gap-0.5 pt-0.5" title={holiday ? `วันหยุด: ${holiday}` : undefined}>
                        {dayNumber}
                        {holiday && <span className="text-2xs font-medium leading-none text-destructive">หยุด</span>}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDaySheet(day)}
                        aria-label={dayAriaLabel}
                        className="flex min-h-[44px] w-full touch-manipulation flex-col items-center gap-1 rounded pt-0.5 transition-colors hover:bg-foreground/[0.06]"
                      >
                        {dayNumber}
                        {holiday && <span className="text-2xs font-medium leading-none text-destructive" aria-hidden="true">หยุด</span>}
                        <span className="flex flex-wrap items-center justify-center gap-0.5" aria-hidden="true">
                          {items.slice(0, 3).map((e, i) => (
                            <span key={`${e.key}-${i}`} className={cn("h-1.5 w-1.5 rounded-full", kindMeta[e.kind]?.dotCls ?? "bg-muted-foreground")} />
                          ))}
                          {/* เลยกำหนด = ไอคอน ไม่ใช่แค่จุดสีแดง (จุดแดงชนกับสีของ kind ที่อาจแดงอยู่แล้ว) */}
                          {dayHasOverdue && <AlertTriangle className="h-2.5 w-2.5 shrink-0 text-destructive" />}
                        </span>
                        {items.length > 3 && (
                          <span className="text-2xs leading-none tabular-nums text-muted-foreground" aria-hidden="true">+{items.length - 3}</span>
                        )}
                      </button>
                    )}
                  </div>

                  {/* ── lg ขึ้นไป: ของเดิมทั้งดุ้น ไม่แตะ ── */}
                  <div className="hidden lg:block">
                  <p className="mb-1 flex items-center justify-between gap-1">
                    {holiday ? <span className="min-w-0 truncate text-2xs font-medium text-destructive" title={`วันหยุด: ${holiday}`}>หยุด · {holiday}</span> : <span />}
                    {dayNumber}
                  </p>
                  <div className="space-y-1">
                    {shown.map((e, i) => {
                      const meta = kindMeta[e.kind];
                      const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
                      const t = eventTiming(e, today);
                      return (
                        /* เป็นปุ่มเปิด popup ไม่ใช่ลิงก์ตรง — ช่องกว้างไม่พอจะอ่านชื่อเต็ม
                           popup แสดงข้อมูลครบแล้วค่อยมีปุ่มไปหน้าเต็มข้างใน */
                        <button
                          key={`${e.key}-${i}`}
                          type="button"
                          onClick={() => setOpenEvent(e)}
                          aria-label={t === "overdue" ? `ดูรายละเอียด ${e.label} (เกินกำหนด)` : `ดูรายละเอียด ${e.label}`}
                          className={cn(
                            // เดิม 24px — ต่ำกว่าเกณฑ์แตะ 44px บนมือถือ (ปุ่มเล็กในช่องปฏิทินแคบชนกันง่าย)
                            "flex min-h-[28px] w-full items-center gap-1 rounded px-1.5 py-1 text-left text-xs font-medium leading-snug transition-opacity hover:opacity-80",
                            meta?.cls,
                          )}
                          title={e.label}
                        >
                          {/* ไอคอนต่อชนิด — ในช่องแคบ ๆ สีอย่างเดียวแยกไม่ออกว่าอันไหน PM อันไหนซ่อม */}
                          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {/* aria-hidden จริง — ข้อความ "(เกินกำหนด)" ย้ายไป aria-label ของปุ่มทั้งใบแล้ว
                              (เดิมไอคอนนี้เป็นสัญญาณเกินกำหนดจุดเดียวในมุมมองเดือน แต่ aria-hidden ล้วน
                              ไม่มีข้อความกำกับ screen reader เลยไม่รู้เลยว่าเกินกำหนด) */}
                          {t === "overdue" && <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" aria-hidden="true" />}
                          <span className="min-w-0 truncate">{e.label}</span>
                        </button>
                      );
                    })}
                    {!isExpanded && items.length > maxPerDay && (
                      <button
                        type="button"
                        onClick={() => setExpandedDay(day)}
                        className="flex min-h-[24px] w-full items-center rounded px-1.5 text-left text-2xs text-muted-foreground hover:text-foreground"
                      >
                        +{items.length - maxPerDay} เพิ่มเติม
                      </button>
                    )}
                    {isExpanded && items.length > maxPerDay && (
                      <button
                        type="button"
                        onClick={() => setExpandedDay(null)}
                        className="flex min-h-[24px] w-full items-center rounded px-1.5 text-left text-2xs text-muted-foreground hover:text-foreground"
                      >
                        ย่อกลับ
                      </button>
                    )}
                  </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      </>
      )}

      {/* กล่องรายการรายวัน — เปิดจากช่องวันในตารางเดือนแบบย่อเท่านั้น
          กดรายการในนี้แล้วปิดกล่องนี้ก่อนเปิด popup รายละเอียด (ห้ามซ้อน Dialog สองชั้น กับดักโฟกัสจะชนกัน) */}
      <DayEventsDialog
        day={daySheet}
        items={daySheet == null ? [] : byDay.get(daySheet) ?? []}
        kindMeta={kindMeta}
        today={today}
        year={year}
        month={month}
        onClose={() => setDaySheet(null)}
        onOpen={(e) => { setDaySheet(null); setOpenEvent(e); }}
      />

      <EventDetailDialog event={openEvent} kindMeta={kindMeta} today={today} onClose={() => setOpenEvent(null)} />
    </Card>
  );
}

/**
 * รายการงานของ "วันเดียว" — คู่กับตารางเดือนแบบย่อบนจอแคบ
 * ตารางแบบย่อตอบได้แค่ "วันไหนมีงาน/งานกองตรงไหนของเดือน" ส่วน "งานอะไรบ้าง" ต้องมาอ่านที่นี่
 * ตั้งใจไม่ใช้ AgendaList ซ้ำ เพราะอันนั้นรับข้อมูลทั้งเดือนที่ผ่าน buildAgenda มาแล้ว (คนละรูปทรงข้อมูล)
 */
function DayEventsDialog({
  day, items, kindMeta, today, year, month, onClose, onOpen,
}: {
  day: number | null;
  items: CalendarEvent[];
  kindMeta: Record<string, CalendarKindMeta>;
  today: Date;
  year: number;
  month: number;
  onClose: () => void;
  onOpen: (e: CalendarEvent) => void;
}) {
  if (day == null) return null;
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DLG} max-h-[80dvh] max-w-sm overflow-y-auto`}>
        <DialogHeader>
          <DialogTitle className="text-base">
            {formatDate(new Date(year, month, day))} · {items.length} รายการ
          </DialogTitle>
        </DialogHeader>
        <ol className="space-y-1">
          {items.map((e, i) => {
            const meta = kindMeta[e.kind];
            const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
            const tm = TIMING_META[eventTiming(e, today)];
            const TIcon = tm.icon;
            return (
              <li key={`${e.key}-${i}`}>
                <button
                  type="button"
                  onClick={() => onOpen(e)}
                  aria-label={`ดูรายละเอียด ${e.label} (${tm.label})`}
                  className={cn(
                    "flex min-h-11 w-full touch-manipulation items-start gap-2 rounded-lg px-2 py-2 text-left text-sm transition-colors hover:bg-foreground/[0.06]",
                    meta?.cls,
                  )}
                >
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    {/* ชื่อเต็ม ไม่ตัดคำ — เหตุผลเดียวที่กล่องนี้มีอยู่ */}
                    {e.label}
                    {/* ชนิดงาน + สถานะเวลาเป็นคำเสมอ เพราะในช่องตารางมีแต่จุดสีให้ดู */}
                    <span className="mt-0.5 flex flex-wrap items-center gap-2 text-2xs text-muted-foreground">
                      <span>{meta?.legendLabel ?? e.kind}</span>
                      <span className={cn("inline-flex items-center gap-1 font-semibold", tm.cls)}>
                        <TIcon className="h-3 w-3" aria-hidden="true" /> {tm.label}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>ปิด</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * รายละเอียดของรายการหนึ่งใบ — ตอบ "อันนี้คืออะไร" โดยไม่ต้องออกจากปฏิทิน
 * ช่องในตารางเดือนกว้างไม่พอจะใส่อะไรมากกว่าชื่อที่ถูกตัดคำ ผู้ใช้จึงต้องเปิดหน้าเต็มเพื่อดูของง่าย ๆ ทุกครั้ง
 */
// เดิม open/done ใช้คลาสเดียวกันเป๊ะ ("กำลังดำเนินการ"/"เสร็จสิ้น" สีเขียวซ้อนกันแยกไม่ออกในป็อปอัป
// รายละเอียด) — done ควรอ่านว่า "จบแล้ว" ไม่ใช่ "กำลังไปได้ดี" จึงแยกเป็นฟ้า (ผู้ใช้แจ้ง 2569-08-20)
const STATUS_TONE_CLS: Record<CalendarStatusTone, string> = {
  open: "border-primary/30 bg-primary/10 text-primary",
  warn: "border-warm/30 bg-warm/10 text-warm",
  done: "border-sky/30 bg-sky/10 text-sky",
  dead: "border-border bg-muted text-muted-foreground",
};

/** ต่างกันกี่วันแบบวันต่อวัน — ข้อมูลในระบบเป็น DATE ล้วน เทียบด้วย ms ตรง ๆ จะเพี้ยนตามเวลาที่เปิดหน้า */
function dayDiff(from: Date, to: Date): number {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

/** บรรทัดข้อความยาว — ตัด 2 บรรทัด กดกางได้ (popup ต้องไม่ยืดจนหาปุ่มไม่เจอ) */
function LongValue({ value }: { value: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <span className={cn("block whitespace-pre-wrap break-words", !open && "line-clamp-2")}>{value}</span>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="mt-0.5 text-2xs font-medium text-primary hover:underline"
      >
        {open ? "ย่อ" : "ดูทั้งหมด"}
      </button>
    </>
  );
}

export function EventDetailDialog({
  event, kindMeta, today, onClose,
}: {
  event: CalendarEvent | null;
  kindMeta: Record<string, CalendarKindMeta>;
  today: Date;
  onClose: () => void;
}) {
  if (!event) return null;
  const meta = kindMeta[event.kind];
  const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
  const t = eventTiming(event, today);
  const tm = TIMING_META[t];
  const TIcon = tm.icon;
  const start = new Date(event.date);
  const end = event.endDate ? new Date(event.endDate) : null;
  const spansDays = end != null && startOfDay(end).getTime() !== startOfDay(start).getTime();

  // "เลยกำหนด" อย่างเดียวไม่พอ — เลยมา 1 วันกับ 40 วันเป็นคนละเรื่อง เทียบจากวันสิ้นสุดของงาน
  const deadline = end ?? start;
  const diff = dayDiff(deadline, today);
  const dayNote =
    t === "overdue" ? `เลยมาแล้ว ${diff} วัน`
    : t === "today" ? "ครบกำหนดวันนี้"
    : `อีก ${-diff} วัน`;

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className={`${NX_DLG} max-h-[85dvh] max-w-md overflow-y-auto`}>
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 text-base">
            <span className={cn("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border", meta?.cls)}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            {/* ชื่อเต็ม ไม่ตัดคำ — เหตุผลหลักที่ popup นี้มีอยู่ */}
            <span className="min-w-0 flex-1 leading-snug">{event.label}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-border bg-foreground/[0.04] px-2 py-0.5 text-2xs font-medium text-muted-foreground">
              {meta?.legendLabel ?? event.kind}
            </span>
            {/* สถานะจริงของงาน — คนละเรื่องกับป้ายเวลาข้างล่าง (งานเสร็จแล้วแต่เลยวันนัดก็มี) */}
            {event.statusLabel && (
              <span className={cn("rounded-full border px-2 py-0.5 text-2xs font-semibold", STATUS_TONE_CLS[event.statusTone ?? "open"])}>
                {event.statusLabel}
              </span>
            )}
            {/* สถานะเวลาเป็นคำ + ไอคอน ไม่ใช่สีอย่างเดียว */}
            <span className={cn("inline-flex items-center gap-1 text-2xs font-semibold", tm.cls)}>
              <TIcon className="h-3 w-3" aria-hidden="true" /> {tm.label} · {dayNote}
            </span>
          </div>

          <dl className="space-y-1.5 rounded-xl border border-border bg-foreground/[0.02] px-3 py-2.5">
            <div className="flex gap-2 text-xs">
              <dt className="w-24 shrink-0 text-muted-foreground">{spansDays ? "ช่วงวัน" : "วันที่"}</dt>
              <dd className="min-w-0 flex-1 tabular-nums text-foreground">
                {formatDate(start)}{spansDays && end ? ` – ${formatDate(end)}` : ""}
              </dd>
            </div>
            {(event.detail ?? []).map((d, di) => (
              <div key={`${d.label}-${di}`} className="flex gap-2 text-xs">
                <dt className="w-24 shrink-0 text-muted-foreground">{d.label}</dt>
                <dd className="min-w-0 flex-1 break-words text-foreground">
                  {d.kind === "phone" ? (
                    // กดโทรได้จากมือถือ — คนที่เปิดปฏิทินตอนออกหน้างานต้องโทรตามช่าง/ร้าน
                    <a href={`tel:${d.value.replace(/[^\d+]/g, "")}`} className="text-primary hover:underline">{d.value}</a>
                  ) : d.kind === "long" ? (
                    <LongValue value={d.value} />
                  ) : (
                    d.value
                  )}
                </dd>
              </div>
            ))}
            {event.attachmentCount != null && event.attachmentCount > 0 && (
              <div className="flex gap-2 text-xs">
                <dt className="w-24 shrink-0 text-muted-foreground">ไฟล์แนบ</dt>
                {/* บอกแค่จำนวน — sign URL ของทุกไฟล์ในทุก event จะทำให้หน้าปฏิทินอืด */}
                <dd className="min-w-0 flex-1 text-muted-foreground">
                  <Paperclip className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {event.attachmentCount} ไฟล์ — เปิดหน้าเต็มเพื่อดู
                </dd>
              </div>
            )}
          </dl>

          {event.assetHref && (
            <Link
              href={event.assetHref}
              className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <HardDrive className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">ดูประวัติเครื่อง {event.assetLabel ?? ""}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>ปิด</Button>
          <Button asChild variant="primary">
            <Link href={event.href}>เปิดหน้าเต็ม</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * มุมมองรายการ — ตอบ "วันนี้/สัปดาห์นี้ต้องทำอะไร" ได้ทันที
 * ตารางเดือนบังคับให้กวาดสายตา 42 ช่อง และตัดชื่อจนอ่านไม่ออก ที่นี่จึงแสดงชื่อเต็ม
 */
function AgendaList({
  agenda, kindMeta, year, month, onOpen,
}: {
  agenda: ReturnType<typeof buildAgenda>;
  kindMeta: Record<string, CalendarKindMeta>;
  year: number;
  month: number;
  /** เปิด popup ตัวเดียวกับตารางเดือน — สองมุมมองต้องให้ข้อมูลชุดเดียวกัน */
  onOpen: (e: CalendarEvent) => void;
}) {
  if (agenda.length === 0) {
    return <p className="py-10 text-center text-sm text-muted-foreground">เดือนนี้ไม่มีรายการ</p>;
  }
  return (
    <ol className="space-y-3">
      {agenda.map((d) => {
        const tm = TIMING_META[d.timing];
        const TIcon = tm.icon;
        return (
          <li key={d.day} className="rounded-xl border border-border-strong p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className={cn("flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums", d.timing === "today" ? "bg-primary text-primary-foreground" : "bg-foreground/[0.06] text-foreground")}>
                {d.day}
              </span>
              <span className="text-xs text-muted-foreground">{formatDate(new Date(year, month, d.day))}</span>
              {/* สถานะเป็นคำ + ไอคอน ไม่ใช่สีอย่างเดียว */}
              <span className={cn("inline-flex items-center gap-1 text-2xs font-semibold", tm.cls)}>
                <TIcon className="h-3 w-3" aria-hidden="true" /> {tm.label}
              </span>
              <span className="ml-auto text-2xs text-muted-foreground">{d.items.length} รายการ</span>
            </div>
            <div className="space-y-1">
              {d.items.map((e, i) => {
                const meta = kindMeta[e.kind];
                const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
                return (
                  <button
                    key={`${e.key}-${i}`}
                    type="button"
                    onClick={() => onOpen(e)}
                    aria-label={`ดูรายละเอียด ${e.label}`}
                    className={cn("flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-foreground/[0.04]", meta?.cls)}
                  >
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {/* ชื่อเต็ม ไม่ตัดคำ — นี่คือเหตุผลหลักที่มุมมองนี้มีอยู่ */}
                    <span className="min-w-0 flex-1">{e.label}</span>
                    <span className="shrink-0 text-2xs text-muted-foreground">{meta?.legendLabel}</span>
                  </button>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * มุมมองสัปดาห์ (C4) — 7 วัน ไม่ตัดรายการเป็น "+N เพิ่มเติม" (มีที่พอ) · lg ขึ้นไปเป็น 7 คอลัมน์
 * ต่ำกว่านั้นเรียงเป็นรายวันแนวตั้ง (7 คอลัมน์บนมือถือกว้างไม่พอใส่ชื่องาน)
 * ใช้ปุ่มเปิด popup แบบเดียวกับตารางเดือน และสไตล์ต่อชนิดงานจาก kindMeta ชุดเดียวกัน
 */
function WeekView({ weekStart, events, kindMeta, today, holidayByDate, onOpen }: {
  weekStart: Date;
  events: CalendarEvent[];
  kindMeta: Record<string, CalendarKindMeta>;
  today: Date;
  holidayByDate: Map<string, string>;
  onOpen: (e: CalendarEvent) => void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i));
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const todayKey = key(today);

  return (
    <div className="grid grid-cols-1 gap-2 lg:grid-cols-7 lg:gap-0 lg:overflow-hidden lg:rounded-xl lg:border-l lg:border-t lg:border-border">
      {days.map((d, i) => {
        const t = startOfDay(d).getTime();
        const items = events
          .filter((e) => {
            const st = startOfDay(new Date(e.date)).getTime();
            const en = e.endDate ? startOfDay(new Date(e.endDate)).getTime() : st;
            return t >= st && t <= en;
          })
          .sort((a, b) => (a.sortTime ?? "99:99").localeCompare(b.sortTime ?? "99:99"));
        const isToday = key(d) === todayKey;
        const holiday = holidayByDate.get(key(d));
        return (
          <section
            key={key(d)}
            aria-label={`${WEEKDAYS[i]} ${d.getDate()} ${THAI_MONTHS[d.getMonth()]}${holiday ? ` วันหยุด ${holiday}` : ""} — ${items.length} รายการ`}
            className={cn(
              "rounded-xl border border-border p-2 lg:min-h-[260px] lg:rounded-none lg:border-0 lg:border-b lg:border-r",
              (i === 0 || i === 6) && !isToday && "bg-foreground/[0.015]",
              holiday && !isToday && "bg-destructive/[0.07]",
              isToday && "bg-primary/[0.06] ring-1 ring-inset ring-primary/50",
            )}
          >
            <header className="mb-2 flex items-center justify-between gap-2">
              <span className={cn("text-xs font-semibold", i === 0 ? "text-destructive" : i === 6 ? "text-primary" : "text-muted-foreground")}>
                {WEEKDAYS[i]}
              </span>
              <span className={cn("flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs", isToday ? "bg-primary font-semibold text-primary-foreground" : "text-foreground/75")}>
                {d.getDate()}
              </span>
            </header>
            {holiday && <p className="mb-1.5 text-2xs font-medium text-destructive">หยุด · {holiday}</p>}
            {items.length === 0 ? (
              <p className="text-2xs text-muted-foreground/60 lg:hidden">ไม่มีรายการ</p>
            ) : (
              <div className="space-y-1">
                {items.map((e, idx) => {
                  const meta = kindMeta[e.kind];
                  const Icon = meta?.icon ? KIND_ICON[meta.icon] : Circle;
                  const timing = eventTiming(e, today);
                  return (
                    <button
                      key={`${e.key}-${idx}`}
                      type="button"
                      onClick={() => onOpen(e)}
                      aria-label={timing === "overdue" ? `ดูรายละเอียด ${e.label} (เกินกำหนด)` : `ดูรายละเอียด ${e.label}`}
                      className={cn("flex min-h-11 w-full items-start gap-1.5 rounded px-1.5 py-1.5 text-left text-xs font-medium leading-snug transition-opacity hover:opacity-80 lg:min-h-0", meta?.cls)}
                      title={e.label}
                    >
                      <Icon className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                      {timing === "overdue" && <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-destructive" aria-hidden="true" />}
                      <span className="min-w-0 break-words">{e.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
