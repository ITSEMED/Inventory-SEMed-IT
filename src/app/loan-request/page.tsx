import { prisma } from "@/lib/prisma";
import { Cpu, ShieldCheck, Search, ArrowRight } from "lucide-react";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { BackLink } from "@/components/ui/back-link";
import { getLoanableAssetsWithBookings } from "@/lib/queries/loan-conflicts";
import { LoanRequestForm } from "./loan-request-form";
import { getSignedUrls } from "@/lib/media";
import { loanDeviceLabel, loanDeviceIconKey } from "@/lib/utils/loan-device-label";
import type { LoanableAsset } from "./loan-device-picker";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ขอยืมอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แบบฟอร์มขอยืมอุปกรณ์ IT ชั่วคราว (ไม่ต้องเข้าสู่ระบบ)",
};

export default async function LoanRequestPage() {
  const [rawAssets, departments] = await Promise.all([
    getLoanableAssetsWithBookings(),
    prisma.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-2xl">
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
          <a
            href="/service"
            className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.07] px-4 py-2 text-xs font-medium text-primary backdrop-blur-sm transition-all hover:border-primary/50 hover:bg-primary/[0.12]"
          >
            <Search className="h-3.5 w-3.5" />
            มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <div className="pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full bg-primary/10 blur-3xl" />
          <LoanRequestForm assets={assets} departments={departments} />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary/70" />
            โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department
          </div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ ข้อมูลจะถูกส่งตรงถึงฝ่าย IT</p>
        </div>
      </div>
    </div>
  );
}
