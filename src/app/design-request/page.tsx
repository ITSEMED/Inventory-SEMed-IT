import { DesignRequestForm } from "./design-request-form";
import { getDepartments } from "@/lib/lookups";
import { prisma } from "@/lib/prisma";
import { getDesignWorkTypes } from "@/lib/design/work-types-server";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { AfterSubmit } from "@/components/public/after-submit";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";
import { loadBusinessHours } from "@/lib/business-hours-server";
import { DESIGN_LEAVE_KEY } from "@/lib/business-hours";
import { loadLeaveNotices } from "@/lib/service-leave-server";
import { LeaveNoticeBanner } from "@/components/service/leave-notice";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "แจ้งงานสั่งทำกราฟิก — Nexus",
  description: "ระบบขอผลิตงานกราฟิก (ป้าย/สื่อ/สิ่งพิมพ์) สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.design;

export default async function DesignRequestPage() {
  const [departments, employeeRows, workTypes, bh] = await Promise.all([
    getDepartments(),
    // เหมือน report-issue — allowCreate เปิดไว้ (ยังพิมพ์ชื่อเองได้ถ้าหาไม่เจอในลิสต์)
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
    getDesignWorkTypes(),
    loadBusinessHours(),
  ]);
  // กราฟิกลาวันนี้ (ติ๊กประกาศไว้ที่แท็บวันลา) — บอกผู้ขอล่วงหน้า ส่งคำขอได้ตามปกติ
  const leaveNotices = await loadLeaveNotices(bh.config, [DESIGN_LEAVE_KEY]);
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));
  // ดึงจากตัวเลือกจริงที่แอดมินตั้งไว้ ไม่ hardcode — กันข้อความโปรยหลุด sync กับ dropdown
  // ("อื่นๆ" เป็นตัวเลือกปลายเปิด ไม่ใช่ประเภทงาน จึงไม่เอามาโปรย)
  const subtitle = workTypes.filter((w) => w !== "อื่นๆ").slice(0, 4).join(" · ") || "งานออกแบบและสื่อประชาสัมพันธ์";

  return (
    <PublicShell width="form" accentVar={SERVICE.skin.varRef}>
      <ServiceHero service="design" variant="form" title="แจ้งงานสั่งทำกราฟิก" subtitle={subtitle} />
      <LeaveNoticeBanner notices={leaveNotices} label={() => "ผู้ดูแลงานกราฟิก"} />

      <ServicePanel service="design" bare aside={<AfterSubmit steps={[
        <>ได้ <b>รหัสติดตาม 8 ตัว</b> ทันที ใช้ดูสถานะได้โดยไม่ต้องเข้าสู่ระบบ</>,
        <>ฝ่ายกราฟิกติดต่อกลับเพื่อ <b>ยืนยันวันส่งงาน</b></>,
        <>เปิดดูความคืบหน้าของงานได้ที่หน้าติดตาม</>,
      ]} />}>
        <DesignRequestForm departments={departments} employees={employees} workTypes={workTypes} />
      </ServicePanel>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่ายกราฟิก">
        <a href="/service" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>ติดตามสถานะด้วยรหัสติดตาม →</a>
      </PublicFooter>
    </PublicShell>
  );
}
