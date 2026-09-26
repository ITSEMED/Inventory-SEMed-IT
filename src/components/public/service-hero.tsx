import { cn } from "@/lib/utils";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { BackLink } from "@/components/ui/back-link";
import { TrackPill } from "@/components/public/track-pill";

/**
 * ส่วนหัวของหน้าสาธารณะ (ไอคอนชิป + หัวข้อ + ข้อความรอง) — เดิม 9 หน้า (5 ฟอร์ม + 4 ติดตาม) copy
 * บล็อกนี้มาเองแล้ว drift กันไปคนละทาง (ไอคอนไม่ตรงกับการ์ดบนฮับ, สีค้างเป็น primary เขียวทุกหน้า
 * ยกเว้น access-request, ขนาดข้อความรองปนกัน text-sm/text-xs) รวมเป็นจุดเดียวแล้วดึงสี/ไอคอนจาก
 * src/lib/public-services.ts เสมอ — ไม่มีทางไม่ตรงกับการ์ดบนฮับได้อีก
 *
 * เป็น dumb component รับ title/subtitle เป็น prop ล้วน — ไม่ไป fetch อะไรเอง เพราะบางหน้า
 * (report-issue, track) ดึงข้อความจาก getAppSettings() และบางหน้า (design-request) คำนวณข้อความ
 * รองจาก getDesignWorkTypes() แบบสด — คอมโพเนนต์นี้ต้องไม่ผูกกับแหล่งข้อมูลใดแหล่งหนึ่งโดยเฉพาะ
 *
 * variant คุมทั้ง BackLink และ TrackPill พร้อมกัน (ไม่ใช่ boolean 2 ตัวแยก) เพราะของจริงแยกกันเป็น
 * คู่สนิท: หน้าฟอร์มทั้ง 5 มีทั้งสอง, หน้าติดตามทั้ง 4 ไม่มีทั้งคู่ — ไม่เคยมีหน้าไหนมีแค่อย่างเดียว
 *
 * ขนาดข้อความรองเดิมปนกัน (text-sm 3 หน้า / text-xs 6 หน้า) — ตั้งใจเลือก text-sm ให้ทุกหน้าเสมอ
 * (อ่านง่ายกว่าบนมือถือ) เป็นการเปลี่ยนที่ตั้งใจ ไม่ใช่หลุด
 */
export function ServiceHero({
  service,
  variant,
  title,
  subtitle,
  backLinkHref = "/service",
  backLinkLabel = "กลับหน้าบริการ",
  trackPillLabel = "มีรหัสติดตามอยู่แล้ว? ติดตามสถานะที่นี่",
}: {
  service: ServiceKey;
  variant: "form" | "landing";
  title: string;
  subtitle: string;
  backLinkHref?: string;
  backLinkLabel?: string;
  trackPillLabel?: string;
}) {
  const { icon: Icon, skin } = PUBLIC_SERVICES[service];
  return (
    <>
      {variant === "form" && (
        // ทางออกกลับพอร์ทัล — คนที่สแกน QR แล้วกดผิดการ์ดต้องกลับได้โดยไม่ต้องสแกนใหม่
        <div className="mb-3 sm:mb-4">
          <BackLink href={backLinkHref} label={backLinkLabel} skin={skin} />
        </div>
      )}

      {/* มือถือย่อระยะ/ขนาดลง — เดิมส่วนหัวกินจอ ~430px ก่อนถึงช่องกรอกแรก (audit มือถือ 2569-09-26 ที่ 360px) */}
      <div className="mb-5 flex flex-col items-center gap-3 sm:mb-8 sm:gap-4">
        <div className={cn("relative flex h-12 w-12 items-center justify-center rounded-2xl border sm:h-16 sm:w-16", skin.chip)}>
          <div className={cn("absolute inset-0 rounded-2xl blur-md", skin.heroGlow)} />
          <Icon className={cn("relative z-10 h-6 w-6 sm:h-8 sm:w-8", skin.text)} aria-hidden="true" />
        </div>
        <div className="text-center">
          <h1 className="text-balance font-manrope text-xl font-bold tracking-tight text-display sm:text-2xl">{title}</h1>
          <p className="mt-1 text-sm tracking-wide text-muted-foreground">{subtitle}</p>
        </div>

        {variant === "form" && (
          // ทางเข้าเช็คคำร้องเดิม — ชี้ /service ที่ค้นหาได้ทุกประเภทในช่องเดียว ผู้แจ้งไม่ต้องรู้ว่า
          // เรื่องตัวเองเป็นประเภทไหน (ดู CombinedTrackLookup)
          <TrackPill label={trackPillLabel} skin={skin} />
        )}
      </div>
    </>
  );
}
