import { prisma } from "@/lib/prisma";
import { Cpu, ShieldCheck, Search, ArrowRight } from "lucide-react";
import { ReportForm } from "./report-form";
import { getAppSettings } from "@/lib/actions/app-settings";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  form_title: "บริษัท เซเมด จำกัด — แจ้งปัญหา IT",
  form_subtitle: "แจ้งปัญหาอุปกรณ์ / ระบบคอมพิวเตอร์ ให้ฝ่าย IT ดำเนินการแก้ไข",
  form_footer: "ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT",
};

export const metadata = {
  title: "แจ้งปัญหา IT — บริษัท เซเมด จำกัด",
  description: "ระบบแจ้งปัญหา / ขอซ่อมอุปกรณ์ IT สำหรับพนักงาน (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function ReportIssuePage() {
  const [departments, sites, fields, texts] = await Promise.all([
    prisma.department.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
    prisma.site.findMany({ orderBy: { code: "asc" } }),
    prisma.ticketField.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    getAppSettings(["form_title", "form_subtitle", "form_footer"]),
  ]);
  const t = { ...DEFAULTS, ...Object.fromEntries(Object.entries(texts).filter(([, v]) => v)) };

  const fieldDTO = fields.map((f) => ({
    key: f.key, label: f.label, type: f.type, placeholder: f.placeholder,
    options: f.options, source: f.source, mapsTo: f.mapsTo, required: f.required,
  }));

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background grid-bg px-4 py-10">
      {/* Ambient glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/3 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[130px] animate-float-orb" />
        <div className="absolute bottom-1/4 right-1/4 h-64 w-64 rounded-full bg-primary/[0.06] blur-[90px]" />
      </div>

      <div className="relative z-10 w-full max-w-2xl">
        {/* Logo / header */}
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <Cpu className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">{t.form_title}</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">{t.form_subtitle}</p>
          </div>

          {/* ทางเข้าเช็คคำร้องเดิม — ให้คนที่ปิดหน้าไปแล้วกลับมาเช็คได้ */}
          <a
            href="/track"
            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12] hover:shadow-[0_0_20px_-6px_hsl(var(--primary)/0.6)]"
          >
            <Search className="h-3.5 w-3.5" />
            มีเลขคำร้องอยู่แล้ว? ติดตามสถานะที่นี่
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Form card */}
        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <div className="pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent via-primary to-transparent animate-beam-x" />

          <ReportForm departments={departments} sites={sites} fields={fieldDTO} />
        </div>

        {/* Footer */}
        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
            บริษัท เซเมด จำกัด · IT Department
          </div>
          <p>{t.form_footer}</p>
          <a href="/track" className="mt-1 text-primary underline-offset-2 hover:underline">ติดตามสถานะด้วยเลขที่คำร้อง →</a>
        </div>
      </div>
    </div>
  );
}
