import { prisma } from "@/lib/prisma";
import { ReportForm } from "./report-form";
import { getAppSettings } from "@/lib/actions/app-settings";
import { getTicketConfig } from "@/lib/ticket-config";
import { getRequestStreams } from "@/lib/stream-config";
import { getDepartments } from "@/lib/lookups";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { ServiceHero } from "@/components/public/service-hero";
import { ServicePanel } from "@/components/public/service-panel";
import { PUBLIC_SERVICES } from "@/lib/public-services";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  form_title: "โรงพยาบาลซีเมดลีฟวิ่งแคร์ — แจ้งปัญหา IT",
  form_subtitle: "แจ้งปัญหาอุปกรณ์ / ระบบคอมพิวเตอร์ ให้ฝ่าย IT ดำเนินการแก้ไข",
  form_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT",
};

export const metadata = {
  title: "แจ้งปัญหา IT — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "ระบบแจ้งปัญหา / ขอซ่อมอุปกรณ์ IT สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

const SERVICE = PUBLIC_SERVICES.repair;

export default async function ReportIssuePage({ searchParams }: { searchParams: Promise<{ stream?: string }> }) {
  const sp = await searchParams;
  const [departments, sites, texts, cfg, employeeRows] = await Promise.all([
    getDepartments(),
    prisma.site.findMany({ orderBy: { code: "asc" } }),
    getAppSettings(["form_title", "form_subtitle", "form_footer"]),
    getTicketConfig(),
    // ส่งเฉพาะ ชื่อ+แผนก (ไม่เผยข้อมูลอื่น) ให้ Combobox ค้นหา/เลือกชื่อผู้แจ้งแล้วดึงแผนกอัตโนมัติ
    // เหมือน procurement-request/loan-request (ผู้ใช้ขอ 2569-09-02) — allowCreate ยังเปิดอยู่ (ต่างจาก
    // procurement-request ที่ปิด) เพราะหน้านี้เปิดให้ใครก็แจ้งได้ ไม่ใช่แค่พนักงานในทะเบียน
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
  ]);

  // เลือก stream ปลายทาง — จาก ?stream=<code> ถ้ามีและเปิดใช้งานอยู่จริง ไม่งั้น fallback เป็น IT
  // support เสมอ (ค่าเริ่มต้นของทั้งระบบ ก่อนเฟส 2 จะมีแค่ it_support ที่ active=true อยู่แล้ว)
  const streams = await getRequestStreams(cfg);
  const activeStreams = streams.filter((s) => s.active);
  const stream =
    activeStreams.find((s) => s.code === sp.stream) ??
    activeStreams.find((s) => s.code === "it_support") ??
    activeStreams[0];
  if (!stream) {
    // ไม่ควรเกิดจริง (it_support เป็น isSystem ลบไม่ได้) — กันพังเงียบถ้าฐานข้อมูลถูกแก้มือผิดปกติ
    throw new Error("ไม่พบประเภทคำร้องที่เปิดใช้งานอยู่");
  }

  // ฟิลด์ของฟอร์ม: streamCode=null (ใช้ร่วมทุก stream) หรือของ stream นี้โดยตรง
  const fields = await prisma.ticketField.findMany({
    where: { active: true, OR: [{ streamCode: null }, { streamCode: stream.code }] },
    orderBy: { sortOrder: "asc" },
  });

  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  const fieldDTO = fields.map((f) => ({
    key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
    options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required,
  }));

  return (
    <PublicShell width="2xl" accentVar={SERVICE.skin.varRef}>
      <ServiceHero service="repair" variant="form" title={t.form_title} subtitle={t.form_subtitle} />

      <ServicePanel service="repair">
        <ReportForm
          departments={departments} sites={sites} fields={fieldDTO} maxFiles={cfg.maxFiles}
          priorityLabels={cfg.priorityLabels} slaResponseHours={cfg.slaResponseHours} employees={employees}
          streamCode={stream.code}
          streamOptions={activeStreams.length > 1 ? activeStreams.map((s) => ({ code: s.code, name: s.name })) : undefined}
        />
      </ServicePanel>

      <PublicFooter note={t.form_footer}>
        <a href="/service" className={`mt-1 inline-flex min-h-[44px] items-center underline-offset-2 hover:underline sm:min-h-0 ${SERVICE.skin.text}`}>ติดตามสถานะด้วยรหัสติดตาม →</a>
      </PublicFooter>
    </PublicShell>
  );
}
