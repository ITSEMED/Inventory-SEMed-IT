import { NebulaAmbient } from "@/components/layout/nebula-ambient";
import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "./nx-public.css";

/**
 * โครงหน้าสาธารณะ (ไม่ต้องล็อกอิน)
 *
 * มีสองแบบในไฟล์เดียว:
 *  1. **หน้าในหมวดบริการ (ธีม nx · ตัวย่อ nxsf-)** — ฟอร์มทั้ง 6, หน้าค้นรหัส และหน้าผลการติดตาม
 *     ใช้เมื่อส่ง `service` (หรือ `accentVar` ซึ่งเป็นวิธีเดิมของหน้าฟอร์ม — หาบริการจากสีให้เอง)
 *     แบบ: docs/mockups/service-form-nx-minimal.html · CSS: ./nx-public.css
 *     ไม่มีฉากหลัง Nebula: พื้นและแสงด้านบนตั้งที่ .nxsf-root สีประจำบริการแบบหม่นมาจาก data-s
 *     เนื้อในของหน้ายังเขียนด้วยคลาสของธีมเดิมได้ เพราะ .nxsf-root ตั้งค่า token ของธีมเดิมใหม่เป็นสีกลาง
 *  2. **หน้าสาธารณะอื่น (ธีมเดิม)** — /kb/[token], /kb/category/[code], /approve-access/[token]
 *     ไม่ส่ง `service` และไม่ส่ง `accentVar` = หน้าตาเดิมทุกประการ
 *
 * width: md = หน้าเลือกเมนู/ช่องค้นหา, lg = ผลติดตามสั้น, 2xl = ผลติดตามที่มีรายการ, form = ฟอร์มที่มีคอลัมน์ข้าง
 */
const MAX_W = {
  md: "max-w-md",
  lg: "max-w-lg",
  "2xl": "max-w-2xl",
  form: "max-w-2xl",
} as const;

function serviceFromAccent(accentVar: string | undefined): ServiceKey | undefined {
  if (!accentVar) return undefined;
  return Object.values(PUBLIC_SERVICES).find((s) => s.skin.varRef === accentVar)?.key;
}

export function PublicShell({
  width,
  accentVar,
  service,
  children,
}: {
  width: keyof typeof MAX_W;
  accentVar?: string;
  service?: ServiceKey;
  children: React.ReactNode;
}) {
  const svc = service ?? serviceFromAccent(accentVar);
  if (svc) {
    return (
      <div className={nxFontVars}>
        <div className="nasx nxsf-root" data-s={svc}>
          <div className="nxsf">
            <div className={`nxsf-wrap nx-enter w-${width}`}>{children}</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-6 sm:py-10">
      <NebulaAmbient />
      {/* วิเนตต์กลบวงจรตรงคอลัมน์เนื้อหา — หัวข้อ/ท้ายหน้าเป็นข้อความล้วนไม่มีการ์ดรองพื้น ถ้าไม่กลบ
          แพดวงจรจะทะลุทับตัวอักษรพอดี เพราะคอลัมน์เนื้อหาอยู่กึ่งกลางจอเดียวกับฮับของฉาก */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            "radial-gradient(ellipse 62% 72% at 50% 50%, hsl(var(--background) / 0.94) 0%, hsl(var(--background) / 0.6) 55%, transparent 82%)",
        }}
      />
      {/* มือถือ: กลบพื้นหลังทั้งจอเพิ่มอีกชั้นเฉพาะ <sm (audit มือถือ 2569-09-26) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-background/80 sm:hidden" />
      <div className={`relative z-10 w-full ${MAX_W[width]}`}>{children}</div>
    </div>
  );
}
