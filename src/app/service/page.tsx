import Link from "next/link";
import { ShieldCheck, ChevronRight, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/public/public-shell";
import { PublicFooter } from "@/components/public/public-footer";
import { PUBLIC_SERVICES, SERVICE_ORDER, serviceCssVars } from "@/lib/public-services";
import { applyServiceHubOverride } from "@/lib/public-service-overrides";
import { getServiceHubOverrides } from "@/lib/public-service-overrides-server";
import { CombinedTrackLookup } from "./combined-track-lookup";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "SEMed IT Services — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
  description: "แจ้งปัญหา แจ้งงานกราฟิก ขอเบิกอุปกรณ์ ขอยืมอุปกรณ์ ขอสิทธิ์ใช้งานระบบ หรือติดตามสถานะเรื่องที่แจ้งไว้ — ไม่ต้องเข้าสู่ระบบ",
};

/**
 * ทางเข้าเดียวสำหรับพนักงาน — เดิมมี 6 ลิงก์แยกกัน (report-issue / procurement-request / loan-request /
 * track / track-request / track-loan) ต้องปริ้น QR แยกและอธิบายว่าอันไหนใช้ตอนไหน รวมเป็นหน้าเดียวแปะ QR
 * อันเดียวได้ เพิ่มบริการใหม่ทีหลังก็แค่เพิ่มการ์ด ไม่ต้องปริ้น QR ใหม่ — ลิงก์เดิมทั้งหมดยังเข้าตรงได้เหมือนเดิม
 *
 * การ์ด "ติดตามสถานะ" เดิมมี 3 อันแยกตามประเภท (ซ่อม/เบิก/ยืม) ผู้แจ้งต้องรู้ก่อนว่าเรื่องของตัวเองเป็น
 * ประเภทไหนถึงจะกดถูกการ์ด ทั้งที่รหัสหน้าตาเหมือนกันหมด — รวมเป็นช่องค้นหาเดียว (CombinedTrackLookup)
 * ให้ resolveTrackToken() เดาประเภทให้แทน ดูรายละเอียดที่ src/lib/actions/track-lookup.ts
 *
 * สีการ์ด (2569-09-05) — เดิมลงสีแค่ไอคอนชิป 48px กดเข้าไปแล้วทุกหน้ากลับเป็นเขียว primary เหมือนกัน
 * หมด (ยกเว้น access-request) ผู้ใช้เจอว่ากดแล้วรู้สึกเหมือนเป็นหน้าเดียวกันหมด — ตอนนี้ดึงสี/ไอคอน
 * จาก src/lib/public-services.ts จุดเดียว (ใช้ร่วมกับหน้าฟอร์ม/หน้าติดตามปลายทางของบริการนั้นเป๊ะ) และ
 * เสริมแถบสีเต็มความสูงชิดขอบซ้าย + ตั้ง --svc ต่อการ์ดให้ hover เรืองเป็นสีตัวเอง (ดู
 * .surface-interactive:hover ใน globals.css) — สีบนการ์ดคือ "คำสัญญา" ว่าปลายทางหน้าตาเป็นแบบนั้นจริง
 */
export default async function ServicePortalPage() {
  // ข้อความ (ชื่อ/คำอธิบาย) การ์ดแก้เองได้ที่ /settings/service-hub โดยไม่ต้อง deploy — ค่าที่ยังไม่มี
  // ใครแก้ (override) ยังเป็นค่าเริ่มต้นใน public-services.ts เป๊ะ (ดูเหตุผลใน public-service-overrides.ts)
  const overrides = await getServiceHubOverrides();

  return (
    <PublicShell width="md">
      <div className="mb-8 flex flex-col items-center gap-4 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
          <div className="absolute inset-0 rounded-2xl bg-primary/15 blur-md" />
          <ShieldCheck className="relative z-10 h-8 w-8 text-primary" />
        </div>
        <div>
          <h1 className="font-manrope text-2xl font-bold tracking-tight text-display">SEMed IT Services</h1>
          <p className="mt-1 text-sm tracking-wide text-muted-foreground">โรงพยาบาลซีเมดลีฟวิ่งแคร์ · วันนี้ต้องการทำอะไร?</p>
        </div>
      </div>

      <div className="space-y-3">
        {SERVICE_ORDER.map((key, i) => {
          const s = applyServiceHubOverride(PUBLIC_SERVICES[key], overrides[key]);
          const Icon = s.icon;
          return (
            <Link
              key={s.key}
              href={s.href}
              className="surface surface-interactive surface-opaque relative flex min-h-[76px] animate-in fade-in slide-in-from-bottom-2 items-center gap-4 overflow-hidden rounded-2xl p-4 pl-5 duration-500"
              style={{ animationDelay: `${i * 80}ms`, animationFillMode: "both", ...serviceCssVars(key) }}
            >
              {/* แถบสีเต็มความสูงชิดขอบซ้าย — เห็นสีทั้ง 5 บริการเรียงกันตั้งแต่แวบแรก ก่อนอ่านหัวข้อ */}
              <span className={cn("absolute inset-y-0 left-0 w-1", s.skin.rail)} aria-hidden="true" />
              <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border", s.skin.chip)}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-manrope text-sm font-semibold text-foreground">{s.hubTitle}</span>
                <span className="block text-sm text-muted-foreground">{s.hubDesc}</span>
              </span>
              <ChevronRight className={cn("h-4 w-4 shrink-0", s.skin.text)} aria-hidden="true" />
            </Link>
          );
        })}
      </div>

      {/* การ์ด "ติดตามสถานะ" คงเขียว primary เสมอ — เป็นบริการกลางที่ค้นข้ามได้ทุกประเภท ไม่ใช่ของ
          บริการใดบริการหนึ่งโดยเฉพาะ จึงไม่ใช้สีของบริการไหน */}
      <div className="surface surface-opaque mt-4 animate-in fade-in slide-in-from-bottom-2 rounded-2xl p-5 duration-500"
        style={{ animationDelay: `${SERVICE_ORDER.length * 80}ms`, animationFillMode: "both" }}>
        <div className="mb-3 flex items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
            <Search className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="font-manrope text-sm font-semibold text-foreground">ติดตามสถานะ</p>
            {/* เดิมท่องรายการ 5(+) ประเภทซ้ำกับ hint ใต้ช่องกรอกใน CombinedTrackLookup — รายการเดียวกัน
                พอ ไม่ต้องพิมพ์ซ้ำสองรอบในบล็อกเดียวกัน (ยิ่งเพิ่มการ์ดใหม่ ยิ่งต้องแก้สองที่ให้ตรงกันเอง) */}
            <p className="text-sm text-muted-foreground">มีรหัสติดตามอยู่แล้ว? ค้นได้ทุกประเภทในช่องเดียว</p>
          </div>
        </div>
        <CombinedTrackLookup />
      </div>

        <PublicFooter />
    </PublicShell>
  );
}
