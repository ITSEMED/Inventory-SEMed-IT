import { Palette } from "lucide-react";
import { DesignRequestForm } from "./design-request-form";
import { getDepartments } from "@/lib/lookups";
import { prisma } from "@/lib/prisma";
import { getDesignWorkTypes } from "@/lib/design/work-types-server";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { BackLink } from "@/components/ui/back-link";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "แจ้งงานสั่งทำกราฟิก — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ระบบขอผลิตงานกราฟิก (ป้าย/สื่อ/สิ่งพิมพ์) สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function DesignRequestPage() {
  const [departments, employeeRows, workTypes] = await Promise.all([
    getDepartments(),
    // เหมือน report-issue — allowCreate เปิดไว้ (ยังพิมพ์ชื่อเองได้ถ้าหาไม่เจอในลิสต์)
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
    getDesignWorkTypes(),
  ]);
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  return (
    <PublicShell width="2xl">
      <div className="mb-4">
        <BackLink href="/service" label="กลับหน้าบริการ" />
      </div>

      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Palette className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">แจ้งงานสั่งทำกราฟิก</h1>
          {/* ดึงจากตัวเลือกจริงที่แอดมินตั้งไว้ ไม่ hardcode — กันข้อความโปรยหลุด sync กับ dropdown
              ("อื่นๆ" เป็นตัวเลือกปลายเปิด ไม่ใช่ประเภทงาน จึงไม่เอามาโปรย) */}
          <p className="mt-1 text-sm tracking-wide text-muted-foreground">
            {workTypes.filter((w) => w !== "อื่นๆ").slice(0, 4).join(" · ") || "งานออกแบบและสื่อประชาสัมพันธ์"}
          </p>
        </div>
        <TrackPill label="มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />
        <DesignRequestForm departments={departments} employees={employees} workTypes={workTypes} />
      </div>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่ายกราฟิก">
        <a href="/service" className="mt-1 inline-flex min-h-[44px] items-center text-primary underline-offset-2 hover:underline sm:min-h-0">ติดตามสถานะด้วยรหัสติดตาม →</a>
      </PublicFooter>
    </PublicShell>
  );
}
