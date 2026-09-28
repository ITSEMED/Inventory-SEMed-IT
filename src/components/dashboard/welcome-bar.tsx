"use client";

import { useEffect, useState } from "react";
import { Cpu, CalendarClock } from "lucide-react";
import { TH_TIME_ZONE } from "@/lib/utils";

/** แถบต้อนรับบน dashboard — ชื่อผู้ใช้ + วันที่/เวลาแบบเรียลไทม์ (กัน hydration mismatch ด้วยการ render เวลาเฉพาะฝั่ง client) */
export function WelcomeBar({ name }: { name: string | null }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const hour = now?.getHours() ?? 9;
  // ตี 0-5 = ดึกแล้ว ไม่ใช่ "อรุณสวัสดิ์" — ระบบนี้มีช่างเข้าเวรดึก/on-call จริง (24 ชม.) ทักผิดช่วงเวลาดูแปลก
  const greet = hour < 5 ? "ดึกแล้ว" : hour < 12 ? "อรุณสวัสดิ์" : hour < 17 ? "สวัสดีตอนบ่าย" : "สวัสดีตอนเย็น";
  const dateStr = now ? now.toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TH_TIME_ZONE }) : "—";
  const timeStr = now ? now.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: TH_TIME_ZONE }) : "--:--:--";

  return (
    <div className="surface relative flex flex-col gap-3 overflow-hidden p-4 sm:flex-row sm:p-5 sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
      {/* accent glow */}
      <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-primary/15 blur-3xl" aria-hidden />
      {/* min-w-0 ต้องอยู่ที่ flex item ชั้นนี้ด้วย ไม่ใช่แค่ชั้นใน — ไม่งั้น truncate ของชื่อไม่ทำงาน
          (ชื่อไทยไม่มีจุดตัดคำ กล่องเลยกว้างเท่าชื่อแล้วทะลุขอบการ์ดออกไป)
          จอแคบ (&lt;sm) วางเป็นคอลัมน์แทน flex-wrap เฉย ๆ — เพราะ min-w-0 ทำให้ browser หดกล่องชื่อ
          จนสุดแทนที่จะขึ้นบรรทัดใหม่ (min-w-0 คือสิ่งที่ปิด min-content คุมการ wrap ไปในตัว) ผลคือ
          ชื่อยาวโดนตัดเหลือ "ยิ..." บนมือถือทั้งที่มีที่ว่างเต็มบรรทัดถ้าให้ชื่อขึ้นบรรทัดเดี่ยว
          ⚠️ ห้ามใส่ items-start บน container นี้ (เคยพลาดมาแล้ว, re-critique 2569-08-20 จับได้) —
          align-items ควบคุมแกนขวางด้วย ตอน flex-col แกนขวาง=แนวนอน items-start เลยทำให้แถวนี้ไม่ถูก
          stretch เต็มความกว้างการ์ด min-w-0/truncate ข้างในเลยไม่มีความกว้างให้ตัดชื่อจริง ๆ ปล่อย
          default (stretch) ไว้เฉย ๆ แล้วค่อย sm:items-center ทับตอนเป็นแถวแนวนอน */}
      <div className="relative flex min-w-0 flex-1 items-center gap-3">
        {/* ไอคอนซีพียู — echo ภาษาภาพเดียวกับโลโก้ sidebar และฉากวงจรในหน้า login (critique 2569-08-19:
            ความเฉพาะเจาะจงของ login จางไปทันทีหลังเข้าระบบ) จุดนี้เป็นสิ่งแรกที่เห็นทุกวันเหมือนกับ
            login — จุดเดียวที่ตั้งใจให้ภาษาภาพนี้กลับมา ไม่ใช่ทุกที่ในหน้านี้ */}
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-gradient-to-br from-primary/25 to-violet/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
          <Cpu className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{greet}</p>
          <p className="truncate font-manrope text-lg font-bold tracking-tight text-foreground">
            ยินดีต้อนรับ, <span className="text-gradient">คุณ{name || "ผู้ใช้งาน"}</span>
          </p>
        </div>
      </div>
      {/* มือถือซ่อนนาฬิกา — โทรศัพท์มีนาฬิกาอยู่แล้ว เดิมการ์ดนี้กินจอแรก ~170px (audit มือถือ 2569-09-28) */}
      <div className="relative hidden shrink-0 items-center gap-2.5 sm:flex">
        <CalendarClock className="h-5 w-5 shrink-0 text-primary/80" aria-hidden />
        <div className="text-right">
          <p className="text-xs font-medium tracking-tight text-muted-foreground">{dateStr}</p>
          <p className="font-manrope text-2xl font-bold tabular-nums tracking-tight text-foreground">
            {timeStr} <span className="text-sm font-medium text-muted-foreground">น.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
