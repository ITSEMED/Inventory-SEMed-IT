import { prisma } from "@/lib/prisma";
import { Cpu } from "lucide-react";
import { ReportForm } from "./report-form";
import { getAppSettings } from "@/lib/actions/app-settings";
import { getTicketConfig } from "@/lib/ticket-config";
import { getRequestStreams } from "@/lib/stream-config";
import { getDepartments } from "@/lib/lookups";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { BackLink } from "@/components/ui/back-link";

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
    <PublicShell width="2xl">
      {/* ทางออกกลับพอร์ทัล — คนที่สแกน QR แล้วกดผิดการ์ดต้องกลับได้โดยไม่ต้องสแกนใหม่ */}
      <div className="mb-4">
        <BackLink href="/service" label="กลับหน้าบริการ" />
      </div>

      {/* Logo / header */}
      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Cpu className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">{t.form_title}</h1>
          <p className="mt-1 text-sm tracking-wide text-muted-foreground">{t.form_subtitle}</p>
        </div>

        {/* ทางเข้าเช็คคำร้องเดิม — ชี้ /service ที่ค้นหาได้ทั้งซ่อม/เบิก/ยืมในช่องเดียว ผู้แจ้งไม่ต้องรู้ว่าเรื่องตัวเองประเภทไหน */}
        <TrackPill label="มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่" />
      </div>

      {/* Form card */}
      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />

        <ReportForm
          departments={departments} sites={sites} fields={fieldDTO} maxFiles={cfg.maxFiles}
          priorityLabels={cfg.priorityLabels} slaResponseHours={cfg.slaResponseHours} employees={employees}
          streamCode={stream.code}
          streamOptions={activeStreams.length > 1 ? activeStreams.map((s) => ({ code: s.code, name: s.name })) : undefined}
        />
      </div>

      {/* Footer */}
      <PublicFooter note={t.form_footer}>
        <a href="/service" className="mt-1 inline-flex min-h-[44px] items-center text-primary underline-offset-2 hover:underline sm:min-h-0">ติดตามสถานะด้วยรหัสติดตาม →</a>
      </PublicFooter>
    </PublicShell>
  );
}
