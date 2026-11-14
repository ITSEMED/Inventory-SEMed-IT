import Link from "@/components/ui/link";
import { ChevronLeft } from "lucide-react";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";

/**
 * ส่วนหัวของหน้าในหมวดบริการ (ธีม nx · nxsf-) — แถวทางออก + ช่องไอคอนสีบริการ + หัวข้อ + ข้อความรอง
 * ไอคอนมาจาก src/lib/public-services.ts เสมอ จึงตรงกับป้ายบน /service
 *
 * เป็น dumb component รับ title/subtitle เป็น prop ล้วน — บางหน้า (report-issue, track) ดึงข้อความจาก
 * getAppSettings() และบางหน้า (design-request) คำนวณข้อความรองแบบสด
 *
 * variant "form": มีลิงก์ "มีรหัสติดตามแล้ว" ด้านขวา (ชี้ /service ที่ค้นได้ทุกประเภทในช่องเดียว)
 * variant "landing": หน้าค้นรหัส/หน้าที่ไม่ใช่ฟอร์ม มีเฉพาะทางกลับ
 * คนที่สแกน QR แล้วกดผิดป้ายต้องกลับได้โดยไม่ต้องสแกนใหม่ — ทางกลับจึงมีทุกหน้า
 */
export function ServiceHero({
  service,
  variant,
  title,
  subtitle,
  backLinkHref = "/service",
  backLinkLabel = "บริการทั้งหมด",
  trackPillLabel = "มีรหัสติดตามแล้ว",
}: {
  service: ServiceKey;
  variant: "form" | "landing";
  title: string;
  subtitle: string;
  backLinkHref?: string;
  backLinkLabel?: string;
  trackPillLabel?: string;
}) {
  const Icon = PUBLIC_SERVICES[service].icon;
  return (
    <>
      <nav className="nxsf-nav" aria-label="ทางออก">
        <Link href={backLinkHref}>
          <ChevronLeft aria-hidden="true" />
          {backLinkLabel}
        </Link>
        {variant === "form" && <Link href="/service">{trackPillLabel}</Link>}
      </nav>
      <header className="nxsf-head">
        <span className="nxsf-ic">
          <Icon strokeWidth={1.9} aria-hidden="true" />
        </span>
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
      </header>
    </>
  );
}
