import { NebulaAmbient } from "@/components/layout/nebula-ambient";

/**
 * โครงหน้าสาธารณะ (ไม่ต้องล็อกอิน) — ใช้ร่วมกัน 10 หน้า: /service, 3 ฟอร์ม (แจ้งซ่อม/ขอเบิก/ขอยืม),
 * 3 หน้าค้นหารหัส และ 3 หน้าผลการติดตาม เดิมทุกหน้า copy โครง div+NebulaAmbient ชุดเดียวกันมาเอง
 * ทำให้เวลาปรับ spacing/พื้นหลังต้องไล่แก้ทีละไฟล์และหลุดง่าย
 *
 * width ต่างกันตามเนื้อหา: md = หน้าเลือกเมนู/ช่องค้นหา, lg = ผลติดตามที่มีรายการ, 2xl = ฟอร์มเต็ม
 * (เขียน class เต็มๆ ไม่ประกอบสตริง เพราะ Tailwind สแกนหาชื่อคลาสแบบ static เท่านั้น)
 */
const MAX_W = {
  md: "max-w-md",
  lg: "max-w-lg",
  "2xl": "max-w-2xl",
} as const;

export function PublicShell({
  width,
  children,
}: {
  width: keyof typeof MAX_W;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-10">
      <NebulaAmbient />
      {/* วิเนตต์กลบวงจรตรงคอลัมน์เนื้อหา — หัวข้อ/ท้ายหน้าเป็นข้อความล้วนไม่มีการ์ดรองพื้น
          (ต่างจากปุ่มบริการที่มี surface-opaque ของตัวเอง) ถ้าไม่กลบ แพดวงจรจะทะลุทับตัวอักษรพอดี
          เพราะคอลัมน์เนื้อหาอยู่กึ่งกลางจอเดียวกับฮับของฉาก */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            "radial-gradient(ellipse 62% 72% at 50% 50%, hsl(var(--background) / 0.94) 0%, hsl(var(--background) / 0.6) 55%, transparent 82%)",
        }}
      />
      <div className={`relative z-10 w-full ${MAX_W[width]}`}>{children}</div>
    </div>
  );
}
