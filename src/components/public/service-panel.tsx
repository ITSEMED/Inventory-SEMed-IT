import { cn } from "@/lib/utils";
import { PUBLIC_SERVICES, serviceCssVars, type ServiceKey } from "@/lib/public-services";

/**
 * กล่อง "surface hairline-top" ที่ครอบฟอร์ม/ช่องค้นหาของหน้าสาธารณะ — เดิมมีแค่ 2 ใน 9 หน้า
 * (report-issue, design-request) ที่มีทั้งก้อนแสงมุมขวาบนกับเส้น animate-beam-x บนขอบบน ที่เหลือ
 * มีแค่กล่องเปล่า ๆ ตอนนี้รวมเป็นจุดเดียวแล้วให้ทุกหน้ามีทั้งสองอย่างเป็นสีบริการ — เส้นบนขอบบน
 * (มาจาก .hairline-top::before ใน globals.css) คือสัญญาณ "คนละหน้า" ที่แรงที่สุดเพราะเห็นก่อน
 * อ่านอะไรทั้งนั้น
 *
 * ตั้ง --svc/--svc-soft ให้ subtree ทั้งก้อนผ่าน serviceCssVars() — CSS custom property นี้ inherit
 * ลงไปหา .surface/.surface-interactive ที่ซ้อนอยู่ข้างในด้วย (ดู globals.css .hairline-top::before,
 * .surface:hover, .surface-interactive:hover) แต่ฟอร์มทั้ง 5 ไม่มี .surface ซ้อนอยู่ข้างในเลย
 * (ตรวจแล้ว) จึงไม่มีผลข้างเคียงที่ไม่ตั้งใจ
 */
export function ServicePanel({
  service,
  className,
  children,
}: {
  service: ServiceKey;
  className?: string;
  children: React.ReactNode;
}) {
  const { skin } = PUBLIC_SERVICES[service];
  return (
    <div
      className={cn("surface hairline-top relative overflow-hidden rounded-2xl p-6 sm:p-8", className)}
      style={serviceCssVars(service)}
    >
      <div className={cn("pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full blur-3xl", skin.blob)} aria-hidden="true" />
      <div
        className={cn("pointer-events-none absolute top-0 left-0 h-px w-1/2 bg-gradient-to-r from-transparent to-transparent animate-beam-x", skin.beam)}
        aria-hidden="true"
      />
      {children}
    </div>
  );
}
