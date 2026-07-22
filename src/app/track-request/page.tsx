import { ShoppingCart, ShieldCheck } from "lucide-react";
import { TrackRequestLookup } from "./track-request-lookup";
import { NebulaAmbient } from "@/components/layout/nebula-ambient";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "ติดตามคำขอเบิกอุปกรณ์ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "กรอกรหัสติดตามเพื่อดูสถานะคำขอเบิกอุปกรณ์ IT (ไม่ต้องเข้าสู่ระบบ)",
};

export default function TrackRequestLandingPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center gap-4">
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
            <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
            <ShoppingCart className="relative z-10 h-8 w-8 text-primary" />
          </div>
          <div className="text-center">
            <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">ติดตามคำขอเบิกอุปกรณ์</h1>
            <p className="mt-1 text-xs tracking-wide text-muted-foreground">ตรวจสอบสถานะคำขอเบิกอุปกรณ์ IT ด้วยรหัสติดตาม 8 ตัว</p>
          </div>
        </div>

        <div className="surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8">
          <TrackRequestLookup />
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center text-xs tracking-tight text-muted-foreground">
          <div className="flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-primary/70" /> โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
          <p>ระบบนี้ไม่ต้องเข้าสู่ระบบ</p>
          <a href="/procurement-request" className="mt-1 text-primary underline-offset-2 hover:underline">ขอเบิกอุปกรณ์ใหม่ →</a>
        </div>
      </div>
    </div>
  );
}
