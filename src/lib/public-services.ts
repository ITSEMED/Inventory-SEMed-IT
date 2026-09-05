import { Wrench, Palette, ShoppingCart, Laptop, KeyRound, type LucideIcon } from "lucide-react";

/**
 * แหล่งความจริงเดียวของ "บริการสาธารณะ" ทั้ง 5 อย่าง (ซ่อม/กราฟิก/เบิก/ยืม/ขอสิทธิ์) — ใช้ร่วมกันโดย
 * หน้าฮับ (/service), หน้าฟอร์มทั้ง 5, และหน้าติดตามสถานะทั้ง 4 เดิมแต่ละหน้า copy ไอคอน/สี/ข้อความ
 * มาเองแล้ว drift กันไปคนละทาง (เช่น /report-issue กับ /loan-request ใช้ไอคอน Cpu ซ้ำกันทั้งที่การ์ด
 * บนฮับเป็นประแจกับโน้ตบุ๊ก) — ดึงมาไว้ที่เดียวแล้วทุกจุด import จากนี่ ไม่มีทางไม่ตรงกันได้อีก
 *
 * ไฟล์นี้เป็น TS ธรรมดา ไม่มี "use client"/"use server" — ทั้ง server page (app/.../page.tsx) และ
 * client form component (*-form.tsx) import ได้พร้อมกัน (แพทเทิร์นเดียวกับ src/lib/alerts/registry.ts
 * ที่เก็บ LucideIcon component ไว้แล้วให้ทั้งสองฝั่งใช้ — client-boundary.test.ts อนุญาต)
 *
 * ⚠️ varRef ต้องเป็นสตริงเต็ม ("var(--warm)") ไม่ใช่ชื่อ key เปล่า ๆ ("warm") — ห้ามให้ผู้เรียกเอาไปต่อ
 * เป็น `var(--${key})` เอง เพราะบางบริการ (เดิม) ตั้งใจอ้างสีที่ไม่มี CSS variable จริง (เช่น "rose"/
 * "emerald" ที่จริงคือ alias ของ --destructive/--primary) ถ้าประกอบสตริงแล้วได้ชื่อ variable ที่ไม่มี
 * จริง ค่า --svc จะกลายเป็น guaranteed-invalid value แล้วเงา/ขอบของการ์ดหายไปเงียบ ๆ (ไม่ fallback
 * เป็นเขียวให้เห็นว่าพลาด) — ดูคอมเมนต์คู่กันที่ .surface:hover ใน globals.css
 *
 * คลาส Tailwind ทุกตัวเขียนเต็ม ๆ ห้ามประกอบสตริง (`` `bg-${x}/10` ``) — Tailwind สแกนชื่อคลาสแบบ
 * static เท่านั้น ประกอบสตริงแล้วคลาสจะไม่ถูก generate เข้าไฟล์ CSS จริง
 */

export type ServiceKey = "repair" | "design" | "procurement" | "loan" | "access";

type ServiceSkin = {
  /** ใส่ลง CSS custom property --svc ผ่าน inline style เท่านั้น (เช่น style={{ "--svc": skin.varRef } as React.CSSProperties}) */
  varRef: string;
  /** หมึกบนพื้นสีบริการ (ปุ่มส่งคำร้อง) — ต้องคู่กับ varRef เสมอ ห้ามใช้ text-white/text-foreground แทน
   *  โหมดมืดสีบริการทุกตัวสว่างจนตัวอักษรขาวตก WCAG AA (ดูค่าที่วัดไว้ใน globals.css) */
  inkRef: string;
  /** ไอคอนชิปวงกลม/สี่เหลี่ยมมน */
  chip: string;
  /** สีตัวอักษร/ไอคอนเดี่ยว ๆ */
  text: string;
  /** ก้อนแสงในวงไอคอนชิป hero (blur-md, alpha เข้มกว่า blob เล็กน้อย) */
  heroGlow: string;
  /** ก้อนแสงมุมการ์ด (blur-3xl) */
  blob: string;
  /** เส้นวิ่ง animate-beam-x บนขอบบนการ์ด */
  beam: string;
  /** แถบสีทึบ (แถบข้างการ์ดบนฮับ, ปุ่ม/ไอคอนที่ต้องพื้นทึบ) */
  rail: string;
  /** ปุ่ม/ลิงก์แบบเม็ดยา (TrackPill, BackLink) */
  pillBorder: string;
  pillBg: string;
  pillHoverBorder: string;
  pillHoverBg: string;
};

export type PublicServiceDef = {
  key: ServiceKey;
  /** เส้นทางฟอร์ม (การ์ดบนฮับกดแล้วไปที่นี่) */
  href: string;
  /** เส้นทางหน้าติดตามสถานะของบริการนี้ (undefined = ยังไม่มีหน้าค้นหาแยก เช่น access) */
  trackHref?: string;
  icon: LucideIcon;
  hubTitle: string;
  hubDesc: string;
  skin: ServiceSkin;
};

export const PUBLIC_SERVICES: Record<ServiceKey, PublicServiceDef> = {
  repair: {
    key: "repair",
    href: "/report-issue",
    trackHref: "/track",
    icon: Wrench,
    hubTitle: "แจ้งปัญหาทั่วไป, HIS, CRM / แจ้งซ่อม",
    hubDesc: "อุปกรณ์ IT เสีย ใช้งานไม่ได้ หรือปัญหาระบบ HIS/CRM ให้ช่าง/ผู้ดูแลระบบเข้าตรวจ",
    skin: {
      varRef: "var(--warm)",
      inkRef: "var(--warm-foreground)",
      chip: "border-warm/25 bg-warm/10 text-warm",
      text: "text-warm",
      heroGlow: "bg-warm/15",
      blob: "bg-warm/10",
      beam: "via-warm",
      rail: "bg-warm",
      pillBorder: "border-warm/30", pillBg: "bg-warm/[0.07]",
      pillHoverBorder: "hover:border-warm/50", pillHoverBg: "hover:bg-warm/[0.12]",
    },
  },
  design: {
    key: "design",
    href: "/design-request",
    trackHref: "/track-design",
    icon: Palette,
    hubTitle: "แจ้งออกแบบสั่งทำงานกราฟิก",
    hubDesc: "ป้ายไวนิล อินโฟกราฟิก สื่อประชาสัมพันธ์ และสิ่งพิมพ์อื่นๆ",
    skin: {
      // สีชมพูมาเจนต้า (--magenta) เพิ่มใหม่เฉพาะรอบนี้ — แยกจาก --destructive (แดง=ผิดพลาดเท่านั้น)
      varRef: "var(--magenta)",
      inkRef: "var(--magenta-foreground)",
      chip: "border-magenta/25 bg-magenta/10 text-magenta",
      text: "text-magenta",
      heroGlow: "bg-magenta/15",
      blob: "bg-magenta/10",
      beam: "via-magenta",
      rail: "bg-magenta",
      pillBorder: "border-magenta/30", pillBg: "bg-magenta/[0.07]",
      pillHoverBorder: "hover:border-magenta/50", pillHoverBg: "hover:bg-magenta/[0.12]",
    },
  },
  procurement: {
    key: "procurement",
    href: "/procurement-request",
    trackHref: "/track-request",
    icon: ShoppingCart,
    hubTitle: "ขอเบิกอุปกรณ์",
    hubDesc: "ขอเบิกของสิ้นเปลืองหรืออุปกรณ์ IT ใหม่",
    skin: {
      varRef: "var(--violet)",
      inkRef: "var(--violet-foreground)",
      chip: "border-violet/25 bg-violet/10 text-violet",
      text: "text-violet",
      heroGlow: "bg-violet/15",
      blob: "bg-violet/10",
      beam: "via-violet",
      rail: "bg-violet",
      pillBorder: "border-violet/30", pillBg: "bg-violet/[0.07]",
      pillHoverBorder: "hover:border-violet/50", pillHoverBg: "hover:bg-violet/[0.12]",
    },
  },
  loan: {
    key: "loan",
    href: "/loan-request",
    trackHref: "/track-loan",
    icon: Laptop,
    hubTitle: "ขอยืมอุปกรณ์",
    hubDesc: "ยืมโน้ตบุ๊ก แท็บเล็ต หรืออุปกรณ์สำรองชั่วคราว",
    skin: {
      varRef: "var(--primary)",
      inkRef: "var(--primary-foreground)",
      chip: "border-primary/25 bg-primary/10 text-primary",
      text: "text-primary",
      heroGlow: "bg-primary/15",
      blob: "bg-primary/10",
      beam: "via-primary",
      rail: "bg-primary",
      pillBorder: "border-primary/30", pillBg: "bg-primary/[0.07]",
      pillHoverBorder: "hover:border-primary/50", pillHoverBg: "hover:bg-primary/[0.12]",
    },
  },
  access: {
    key: "access",
    href: "/access-request",
    // ยังไม่มีหน้าค้นหารหัสแยกของ access (มีแต่ /track-access/[token] รับลิงก์ตรง) — ดู CLAUDE.md
    trackHref: undefined,
    icon: KeyRound,
    hubTitle: "ขอสิทธิ์การใช้งานระบบสารสนเทศ",
    hubDesc: "ขอสิทธิ์เข้าใช้งานระบบสารสนเทศ/แอปพลิเคชัน",
    skin: {
      varRef: "var(--sky)",
      inkRef: "var(--sky-foreground)",
      chip: "border-sky/25 bg-sky/10 text-sky",
      text: "text-sky",
      heroGlow: "bg-sky/15",
      blob: "bg-sky/10",
      beam: "via-sky",
      rail: "bg-sky",
      pillBorder: "border-sky/30", pillBg: "bg-sky/[0.07]",
      pillHoverBorder: "hover:border-sky/50", pillHoverBg: "hover:bg-sky/[0.12]",
    },
  },
};

/** ลำดับการ์ดบนหน้า /service */
export const SERVICE_ORDER: ServiceKey[] = ["repair", "design", "procurement", "loan", "access"];

/** ช่วยตั้ง CSS custom property --svc/--svc-soft ให้ subtree — ต้อง cast เป็น React.CSSProperties
 * เสมอ (TS ไม่มี index signature ให้ property ที่ขึ้นต้นด้วย -- โดยกำเนิด) ใช้ค่าเดียวกันทั้งคู่เพราะ
 * ที่ alpha 0.14-0.35 สีอ่อน/เข้มแทบแยกไม่ออกอยู่แล้ว ไม่คุ้มสร้าง token "-soft" ใหม่ 4 ตัว */
export function serviceCssVars(service: ServiceKey): React.CSSProperties {
  const { varRef, inkRef } = PUBLIC_SERVICES[service].skin;
  return { "--svc": varRef, "--svc-soft": varRef, "--svc-ink": inkRef } as React.CSSProperties;
}
