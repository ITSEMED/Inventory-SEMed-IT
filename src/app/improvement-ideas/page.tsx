import { ImprovementIdeaForm } from "./improvement-idea-form";
import { ImprovementIdeaListing, type PublicIdeaRow } from "./improvement-idea-listing";
import { prisma } from "@/lib/prisma";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "เสนอไอเดียปรับปรุงพัฒนาระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "คลังไอเดียปรับปรุงพัฒนาระบบสำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ) — เสนอไอเดียใหม่ หรือกดสนับสนุนไอเดียที่มีคนเสนอไว้แล้ว",
};

const SERVICE = PUBLIC_SERVICES.idea;

export default async function ImprovementIdeasPage() {
  const [employeeRows, ideaRows] = await Promise.all([
    // ไม่ cache — เปลี่ยนบ่อยกว่าจะคุ้ม cache 60 วิของ getDepartments (แผนกไม่ต้องดึงแยกเลย เพราะฟอร์ม
    // ไม่ส่ง departmentId เอง server derive จาก reporterEmployeeId ตรง ไม่ไว้ใจค่าจาก client)
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
    // เปิดเผยเฉพาะที่ IT เปิดไว้ (published=true) — rejected กันไว้ซ้ำอีกชั้นแม้ธุรกิจกฎบอกว่า
    // rejected ไม่ควรถูก publish อยู่แล้ว (T-E) ไม่ต้องใส่ department name ของผู้เสนอ/ชื่อคน — เอาแค่
    // แผนก (T-E: โชว์แผนกไม่โชว์ชื่อคน)
    prisma.improvementIdea.findMany({
      where: { published: true, deletedAt: null, status: { not: "rejected" } },
      select: {
        id: true,
        ideaNo: true,
        title: true,
        description: true,
        systemTag: true,
        status: true,
        createdAt: true,
        department: { select: { name: true } },
        _count: { select: { supporters: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    }),
  ]);

  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  const ideas: PublicIdeaRow[] = ideaRows.map((r) => ({
    id: r.id,
    ideaNo: r.ideaNo,
    title: r.title,
    description: r.description,
    systemTag: r.systemTag,
    status: r.status,
    department: r.department?.name ?? null,
    supporterCount: r._count.supporters,
    createdAtIso: r.createdAt.toISOString(),
  }));

  return (
    <PublicShell width="2xl" accentVar={SERVICE.skin.varRef}>
      <ServiceHero
        service="idea"
        variant="form"
        title="เสนอไอเดียปรับปรุงพัฒนาระบบ"
        subtitle="อยากให้ระบบไหนทำอะไรเพิ่ม เก็บไว้พิจารณาตามลำดับความจำเป็นจริง — ไม่มีกำหนดตอบ"
      />

      <ServicePanel service="idea">
        <ImprovementIdeaListing ideas={ideas} employees={employees} />

        <div className="my-8 flex items-center gap-3 text-xs font-semibold tracking-wide text-muted-foreground">
          <span className="h-px flex-1 bg-border" />
          หรือเสนอไอเดียใหม่
          <span className="h-px flex-1 bg-border" />
        </div>

        <ImprovementIdeaForm employees={employees} />
      </ServicePanel>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ — ไอเดียของท่านจะถูกส่งตรงถึงฝ่าย IT">
        <a href="/service" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>
          กลับหน้าบริการ →
        </a>
      </PublicFooter>
    </PublicShell>
  );
}
