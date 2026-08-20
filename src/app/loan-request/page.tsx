import { prisma } from "@/lib/prisma";
import { Cpu } from "lucide-react";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { TrackPill } from "@/components/public/track-pill";
import { BackLink } from "@/components/ui/back-link";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { LoanRequestForm } from "./loan-request-form";
import { getSignedUrls } from "@/lib/media";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "./loan-device-picker";
import { getDepartments } from "@/lib/lookups";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอยืมอุปกรณ์ IT ชั่วคราว (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function LoanRequestPage() {
  const [rawAssets, departments, employeeRows] = await Promise.all([
    getLoanableAssetsWithBookings(),
    getDepartments(),
    // ชื่อ+แผนกเท่านั้น (รูปแบบเดียวกับ procurement-request/page.tsx) — ให้ dropdown "ชื่อผู้ขอ"
    // เลือกจากทะเบียนพนักงานได้เหมือนหน้าอื่น แทนที่จะพิมพ์เองล้วนแบบเดิม
    prisma.employee.findMany({
      where: { deletedAt: null, isActive: true },
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, department: { select: { name: true } } },
    }),
  ]);
  const employees = employeeRows.map((e) => ({ id: e.id, fullName: e.fullName, department: e.department?.name ?? null }));

  // sign เฉพาะรูปของเครื่องที่เปิดให้ยืม — หน้านี้ไม่ต้องล็อกอิน จึงจำกัดขอบเขตให้แคบที่สุด
  const signed = await getSignedUrls(rawAssets.map((a) => a.imagePath).filter((p): p is string => !!p));

  // แปลงเป็นข้อความ/คีย์ไอคอนฝั่ง server แล้วส่งลงไปเป็น string ล้วน
  // (ห้ามส่ง component ของ lucide ข้าม boundary — client เป็นคน map คีย์เป็นไอคอนเอง)
  const assets: LoanableAsset[] = rawAssets.map((a) => ({
    id: a.id,
    assetId: a.assetId,
    label: loanDeviceLabel(a),
    sublabel: a.sublabel,
    iconKey: loanDeviceIconKey(a),
    imageUrl: a.imagePath ? (signed[a.imagePath] ?? null) : null,
    bookedUntil: a.bookedUntil,
    bookedPurpose: a.bookedPurpose,
  }));

  return (
    <PublicShell width="2xl">
      {/* ทางออกกลับพอร์ทัล — คนที่สแกน QR แล้วกดผิดการ์ดต้องกลับได้โดยไม่ต้องสแกนใหม่ */}
      <div className="mb-4">
        <BackLink href="/service" label="กลับหน้าบริการ" />
      </div>

      <div className="mb-8 flex flex-col items-center gap-4">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <Cpu className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div className="text-center">
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ขอยืมอุปกรณ์ IT ชั่วคราว</h1>
          <p className="mt-1 text-xs tracking-wide text-muted-foreground">เลือกเครื่อง ระบุวันที่ใช้-คืน แล้วรอ IT อนุมัติ</p>
        </div>

        {/* ทางเข้าเช็คคำขอเดิม — ฟอร์มนี้ออกรหัสติดตามให้ตอนส่งสำเร็จเหมือนอีก 2 ฟอร์ม จึงต้องมีทางกลับมาเช็ค */}
        <TrackPill label="มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่" />
      </div>

      <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
        <LoanRequestForm assets={assets} departments={departments} employees={employees} />
      </div>

      <PublicFooter note="ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT" />
    </PublicShell>
  );
}
