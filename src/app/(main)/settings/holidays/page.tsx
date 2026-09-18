import { CalendarOff } from "lucide-react";
import { PageShell } from "@/components/layout/page-shell";
import { SectionCard } from "@/components/ui/section-card";
import { BackLink } from "@/components/ui/back-link";
import { prisma } from "@/lib/prisma";
import { requireCap } from "@/lib/actions/_session";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { formatHhMm } from "@/lib/business-hours";
import { todayISOInThailand } from "@/lib/utils";
import { HolidayManager } from "./holiday-manager";

export const dynamic = "force-dynamic";

export default async function HolidaysSettingsPage() {
  // ค่าพวกนี้กระทบเส้นตาย SLA ของคำร้องทุกใบและ KPI ทุกข้อ — ให้เฉพาะคนที่ดูแล KPI แก้ได้
  await requireCap("kpi:admin");

  // ปีปัจจุบันตามปฏิทินไทย — ห้ามใช้ Date.now() ตรง ๆ ใน server component (กฎ react-hooks/purity)
  // และห้ามใช้ getFullYear() ของ runtime เพราะ Vercel รัน UTC (ช่วง 00:00-07:00 น. ไทยจะได้ปีก่อนหน้าตอนปีใหม่)
  const thisYear = Number(todayISOInThailand().slice(0, 4));
  const [holidays, bh] = await Promise.all([
    prisma.orgHoliday.findMany({ orderBy: { date: "asc" } }),
    loadBusinessHours([thisYear]),
  ]);

  return (
    <PageShell
      title="เวลาทำการและวันหยุดองค์กร"
      subtitle="ใช้คิดเส้นตาย SLA ของคำร้องแจ้งปัญหา และการคำนวณ KPI ทุกข้อ"
    >
      <BackLink href="/settings" label="กลับหน้าตั้งค่า" className="w-fit" />

      <SectionCard title="ทำไมต้องตั้งค่านี้" icon={<CalendarOff className="h-4 w-4" />}>
        <p className="text-sm text-muted-foreground">
          นาฬิกา SLA เดินเฉพาะ<strong className="text-foreground">เวลาทำการ</strong>เท่านั้น —
          คำร้องด่วนสูงที่แจ้ง 16:30 น. วันเสาร์จะไม่ &ldquo;เกิน SLA&rdquo; ตอนตี 4 วันอาทิตย์
          ค่าที่ตั้งตรงนี้จึงมีผลกับทั้งแถบ SLA บนบอร์ดคำร้อง และตัวเลขในใบ KPI พร้อมกัน
          <br />
          <span className="text-xs">
            องค์กรนี้เลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป ระบบจึงไม่เดาให้ ต้องกรอกเองปีละ 13 วัน
            (คัดลอกจากปีก่อนแล้วแก้วันที่ได้)
          </span>
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          ค่าปัจจุบัน: วันทำงาน{" "}
          <strong className="text-foreground">
            {bh.config.workdays.map((d) => ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."][d]).join(" ")}
          </strong>{" "}
          เวลา{" "}
          <strong className="text-foreground">
            {formatHhMm(bh.config.startMinute)}–{formatHhMm(bh.config.endMinute)}
          </strong>
          {bh.config.breakStartMinute != null && bh.config.breakEndMinute != null && (
            <>
              {" "}
              (หักช่วงพัก{" "}
              <strong className="text-foreground">
                {formatHhMm(bh.config.breakStartMinute)}–{formatHhMm(bh.config.breakEndMinute)}
              </strong>{" "}
              ออกแล้ว)
            </>
          )}{" "}
          · วันหยุดที่ตั้งไว้ {bh.holidayCount} วัน
        </p>
      </SectionCard>

      <HolidayManager
        thisYear={thisYear}
        workdays={[...bh.config.workdays]}
        start={formatHhMm(bh.config.startMinute)}
        end={formatHhMm(bh.config.endMinute)}
        breakStart={bh.config.breakStartMinute != null ? formatHhMm(bh.config.breakStartMinute) : ""}
        breakEnd={bh.config.breakEndMinute != null ? formatHhMm(bh.config.breakEndMinute) : ""}
        holidays={holidays.map((h) => ({
          id: h.id,
          date: h.date.toISOString().slice(0, 10),
          name: h.name,
        }))}
      />
    </PageShell>
  );
}
