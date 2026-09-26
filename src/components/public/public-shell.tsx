import { NebulaAmbient } from "@/components/layout/nebula-ambient";

/**
 * โครงหน้าสาธารณะ (ไม่ต้องล็อกอิน) — ใช้ร่วมกัน 10 หน้า: /service, 3 ฟอร์ม (แจ้งซ่อม/ขอเบิก/ขอยืม),
 * 3 หน้าค้นหารหัส และ 3 หน้าผลการติดตาม เดิมทุกหน้า copy โครง div+NebulaAmbient ชุดเดียวกันมาเอง
 * ทำให้เวลาปรับ spacing/พื้นหลังต้องไล่แก้ทีละไฟล์และหลุดง่าย
 *
 * width ต่างกันตามเนื้อหา: md = หน้าเลือกเมนู/ช่องค้นหา, lg = ผลติดตามที่มีรายการ, 2xl = ฟอร์มเต็ม
 * (เขียน class เต็มๆ ไม่ประกอบสตริง เพราะ Tailwind สแกนหาชื่อคลาสแบบ static เท่านั้น)
 *
 * accentVar ออปชัน (2569-09-05) — หน้าฟอร์มที่มีสีประจำบริการส่ง service.skin.varRef (เช่น
 * "var(--warm)") มาย้อมพื้นหลังทั้งหน้าให้เป็นโทนของบริการนั้น ไม่ส่ง = พื้นหลังเดิมทุกประการ
 * (ค่านี้เป็น inline style ไม่ใช่ Tailwind class จึงไม่ติดข้อจำกัดการสแกน static ของ Tailwind)
 *
 * ⚠️ ลำดับชั้นสำคัญมาก — สีย้อมหลัก (accent wash) ต้องอยู่ **ใต้** วิเนตต์เสมอ ไม่ใช่ทับ
 * วิเนตต์คือ hsl(--background/0.94) ที่กลบฉากวงจรตรงคอลัมน์เนื้อหาให้ตัวอักษรอ่านออก ถ้าเอาสีย้อม
 * ไปทับมัน สีจะไปลดคอนทราสต์ของหัวข้อ/ข้อความท้ายหน้าที่วางบนพื้นเปล่า ๆ (ไม่มีการ์ดรองพื้น) โดยตรง
 * — วางไว้ใต้วิเนตต์แทน สีจะไปอิ่มตรงขอบบน/ขอบล่างที่ไม่มีตัวอักษร ส่วนคอลัมน์กลางยังเป็นกลางเหมือนเดิม
 * แล้วค่อยแต้มสีบางมาก (0.06) ทับอีกชั้นให้ทั้งจอกลมกลืนเป็นโทนเดียวกัน
 */
const MAX_W = {
  md: "max-w-md",
  lg: "max-w-lg",
  "2xl": "max-w-2xl",
} as const;

export function PublicShell({
  width,
  accentVar,
  children,
}: {
  width: keyof typeof MAX_W;
  accentVar?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen min-h-dvh items-center justify-center overflow-hidden bg-background px-4 py-6 sm:py-10">
      <NebulaAmbient />
      {/* ชั้นย้อมสีบริการ "ใต้วิเนตต์" — อิ่มที่ขอบบน/ขอบล่างซึ่งไม่มีตัวอักษรวางอยู่ */}
      {accentVar && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            background: `radial-gradient(ellipse 110% 55% at 50% 0%, hsl(${accentVar} / 0.20) 0%, transparent 62%), radial-gradient(ellipse 85% 45% at 50% 100%, hsl(${accentVar} / 0.11) 0%, transparent 68%)`,
          }}
        />
      )}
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
      {/* มือถือ: จอสูงแคบ ส่วนหัวอยู่ขอบบนที่วิเนตต์ด้านบนจางแล้ว แพดวงจรจึงทะลุทับหัวข้อ/ข้อความรอง
          (audit มือถือ 2569-09-26) — กลบพื้นหลังทั้งจอเพิ่มอีกชั้นเฉพาะ <sm ฉากยังเห็นจาง ๆ แต่ไม่แย่งตัวอักษร */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1] bg-background/80 sm:hidden" />
      {accentVar && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1]"
          style={{
            background: `radial-gradient(ellipse 78% 60% at 50% 0%, hsl(${accentVar} / 0.06) 0%, transparent 72%)`,
          }}
        />
      )}
      <div className={`relative z-10 w-full ${MAX_W[width]}`}>{children}</div>
    </div>
  );
}
