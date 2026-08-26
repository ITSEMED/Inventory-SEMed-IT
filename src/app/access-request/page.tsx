import { prisma } from "@/lib/prisma";
import { KeyRound } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { BackLink } from "@/components/ui/back-link";
import { AccessRequestForm } from "./access-request-form";
import { getDepartments } from "@/lib/lookups";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอ/แก้ไขสิทธิ์ใช้งานระบบ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอสิทธิ์ (FM-IT-01) หรือแก้ไขสิทธิ์ (FM-IT-09) การใช้งานระบบสารสนเทศและแอปพลิเคชัน — ไม่ต้องเข้าสู่ระบบ",
};

export default async function AccessRequestPage() {
  const [departments, systemOptions, positions] = await Promise.all([
    getDepartments(),
    prisma.accessSystemOption.findMany({
      where: { isActive: true, OR: [{ forGrant: true }, { forModify: true }] },
      orderBy: { sortOrder: "asc" },
      select: { id: true, nameTh: true, isOther: true, forGrant: true, forModify: true },
    }),
    // แค่ชื่อ ไม่ผูก id — ใช้เป็น datalist กันพิมพ์ตำแหน่งผิดจากที่มีอยู่แล้วในระบบเฉยๆ ยังพิมพ์ใหม่ได้เสมอ
    // (Position เป็นทะเบียนอิสระ ไม่ผูก FK กับ jobTitle ที่เก็บเป็น string — ดู schema.prisma บรรทัด 307)
    prisma.position.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
  ]);

  return (
    <PublicShell width="2xl">
      <div className="mb-4">
        <BackLink href="/service" label="กลับหน้าบริการ" />
      </div>

      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-sky/25 bg-sky/10">
          <div className="absolute inset-0 rounded-2xl bg-sky/15 blur-md" />
          <KeyRound className="relative z-10 h-8 w-8 text-sky" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">แบบฟอร์มขอ/แก้ไขสิทธิ์การใช้งานระบบสารสนเทศ</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">FM-IT-01 / FM-IT-09 · ส่งให้ฝ่าย IT ตรวจสอบและดำเนินสายอนุมัติต่อ</p>
        </div>

        <TrackPill label="มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-sky/10 blur-3xl" />
        <AccessRequestForm departments={departments} systemOptions={systemOptions} jobTitleOptions={positions.map((p) => p.name)} />
      </div>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" />
    </PublicShell>
  );
}
