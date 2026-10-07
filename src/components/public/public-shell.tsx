import { PUBLIC_SERVICES, type ServiceKey } from "@/lib/public-services";
import { nxFontVars } from "@/styles/nx-fonts";
import "@/styles/nx-theme.css";
import "./nx-public.css";

/**
 * โครงหน้าสาธารณะ (ไม่ต้องล็อกอิน) — ธีม nx · ตัวย่อ nxsf- · CSS: ./nx-public.css
 * ใช้กับฟอร์มทั้ง 6, หน้าค้นรหัส, หน้าผลการติดตาม, /approve-access/[token], /kb/[token] และ /kb/category/[code]
 * แบบ: docs/mockups/service-form-nx-minimal.html
 *
 * ไม่มีฉากหลัง: พื้นและแสงด้านบนตั้งที่ .nxsf-root · สีประจำบริการแบบหม่นมาจาก data-s
 * ส่ง `service` (หรือ `accentVar` ซึ่งเป็นวิธีเดิมของหน้าฟอร์ม — หาบริการจากสีให้เอง) = ได้สีของบริการนั้น
 * ไม่ส่งทั้งสองค่า = สีกลาง (หน้าคลังความรู้ ซึ่งไม่ใช่บริการ)
 * เนื้อในของหน้ายังเขียนด้วยคลาสของธีมเดิมได้ เพราะ .nxsf-root ตั้งค่า token ของธีมเดิมใหม่เป็นสีกลาง
 *
 * width: md = หน้าเลือกเมนู/ช่องค้นหา, lg = ผลติดตามสั้น, 2xl = ผลติดตามที่มีรายการ, form = ฟอร์มที่มีคอลัมน์ข้าง
 * (ความกว้างจริงอยู่ที่ .nxsf-wrap.w-* ใน nx-public.css)
 */
type ShellWidth = "md" | "lg" | "2xl" | "form";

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
  width: ShellWidth;
  accentVar?: string;
  service?: ServiceKey;
  children: React.ReactNode;
}) {
  const svc = service ?? serviceFromAccent(accentVar);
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
