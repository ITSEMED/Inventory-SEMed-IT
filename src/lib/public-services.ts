import { Wrench, Stethoscope, Contact, Building2, Palette, ShoppingCart, Laptop, KeyRound, Lightbulb, type LucideIcon } from "lucide-react";

/**
 * แหล่งความจริงเดียวของ "บริการสาธารณะ" — ใช้ร่วมกันโดยหน้าฮับ (/service), หน้าฟอร์มทั้งหมด, และหน้า
 * ติดตามสถานะ เดิมแต่ละหน้า copy ไอคอน/สี/ข้อความมาเองแล้ว drift กันไปคนละทาง (เช่น /report-issue กับ
 * /loan-request ใช้ไอคอน Cpu ซ้ำกันทั้งที่การ์ดบนฮับเป็นประแจกับโน้ตบุ๊ก) — ดึงมาไว้ที่เดียวแล้วทุกจุด
 * import จากนี่ ไม่มีทางไม่ตรงกันได้อีก
 *
 * ⚠️ 2569-09-05 (critique /service): เดิมการ์ด "repair" ยัด 3 stream (IT ทั่วไป/HIS/CRM) ลงหัวข้อ
 * เดียว ("แจ้งปัญหาทั่วไป, HIS, CRM / แจ้งซ่อม") แล้วให้ dropdown ในฟอร์มถัดไปเป็นคนตัดสินจริง —
 * ปัญหาคือ dropdown นั้น default เป็น IT เสมอ พลาดกดข้ามไป = เรื่อง HIS/CRM หลุดเข้าคิว IT แบบเงียบ
 * สนิท (กระทบ KPI P1 ของโปรแกรมเมอร์ด้วย ไม่ใช่แค่ UX) แยกเป็น 3 การ์ด ("repair"/"his"/"crm") แต่ละ
 * ใบลิงก์ `?stream=` ของตัวเองตรงๆ แทน — dropdown ในฟอร์มเหลือบทบาทเป็น safety net สำหรับคนกดผิด
 * การ์ดเท่านั้น ซึ่งเป็นบทบาทที่ถูกต้องของมัน
 *
 * ⚠️ 2569-09-07: เดิมทั้ง 3 ใบนี้ใช้สี "warm" ร่วมกันทั้งหมด (ตั้งใจให้เป็น "ตระกูลเดียวกัน" — ทุกใบไป
 * จบที่ /report-issue เหมือนกัน) แต่ผู้ใช้เจอว่าเรียงกัน 3 การ์ดสีเดียวกันเป๊ะดูเหมือนการ์ดซ้ำ — แยกให้
 * HIS/CRM คนละสี (--teal/--lime ใหม่ ดู globals.css) เหลือ "repair" (IT ทั่วไป) ไว้ที่ warm เดิมเพราะ
 * เป็นบริการที่ใช้บ่อยที่สุด/เป็นค่าเริ่มต้นของ dropdown ในฟอร์มถัดไป ยังคงไอคอนแยกกันของแต่ละใบไว้ด้วย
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

export type ServiceKey = "repair" | "his" | "crm" | "facility" | "design" | "procurement" | "loan" | "access" | "idea";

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

/** IT ทั่วไป — สีเดิม (warm) ดูเหตุผลในคอมเมนต์หัวไฟล์ */
const REPAIR_SKIN: ServiceSkin = {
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
};

/** ปัญหาระบบ HIS — สีเขียวอมฟ้า (teal) แยกจาก repair/crm ดูเหตุผลในคอมเมนต์หัวไฟล์ */
const HIS_SKIN: ServiceSkin = {
  varRef: "var(--teal)",
  inkRef: "var(--teal-foreground)",
  chip: "border-teal/25 bg-teal/10 text-teal",
  text: "text-teal",
  heroGlow: "bg-teal/15",
  blob: "bg-teal/10",
  beam: "via-teal",
  rail: "bg-teal",
  pillBorder: "border-teal/30", pillBg: "bg-teal/[0.07]",
  pillHoverBorder: "hover:border-teal/50", pillHoverBg: "hover:bg-teal/[0.12]",
};

/** ปัญหาระบบ CRM — สีเขียวมะนาว (lime) แยกจาก repair/his ดูเหตุผลในคอมเมนต์หัวไฟล์ */
const CRM_SKIN: ServiceSkin = {
  varRef: "var(--lime)",
  inkRef: "var(--lime-foreground)",
  chip: "border-lime/25 bg-lime/10 text-lime",
  text: "text-lime",
  heroGlow: "bg-lime/15",
  blob: "bg-lime/10",
  beam: "via-lime",
  rail: "bg-lime",
  pillBorder: "border-lime/30", pillBg: "bg-lime/[0.07]",
  pillHoverBorder: "hover:border-lime/50", pillHoverBg: "hover:bg-lime/[0.12]",
};

/** ปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ (stream facility, 2569-10-19) — เทาน้ำเงิน (steel) ดูเหตุผลใน globals.css */
const FACILITY_SKIN: ServiceSkin = {
  varRef: "var(--steel)",
  inkRef: "var(--steel-foreground)",
  chip: "border-steel/25 bg-steel/10 text-steel",
  text: "text-steel",
  heroGlow: "bg-steel/15",
  blob: "bg-steel/10",
  beam: "via-steel",
  rail: "bg-steel",
  pillBorder: "border-steel/30", pillBg: "bg-steel/[0.07]",
  pillHoverBorder: "hover:border-steel/50", pillHoverBg: "hover:bg-steel/[0.12]",
};

export const PUBLIC_SERVICES: Record<ServiceKey, PublicServiceDef> = {
  repair: {
    key: "repair",
    href: "/report-issue?stream=it_support",
    trackHref: "/track",
    icon: Wrench,
    hubTitle: "แจ้งซ่อม / ปัญหาคอมพิวเตอร์",
    // "ลืมรหัสผ่าน บัญชีถูกล็อก" อยู่ที่นี่ ไม่ใช่ป้ายขอสิทธิ์ — เคยมีพนักงานยื่นลืมรหัส M365 เป็นคำขอสิทธิ์ (2569-10-24)
    hubDesc: "เครื่องเสีย ปริ้นเตอร์ไม่ทำงาน เน็ตหลุด ลืมรหัสผ่าน บัญชีถูกล็อก เข้าโปรแกรมไม่ได้",
    skin: REPAIR_SKIN,
  },
  his: {
    key: "his",
    href: "/report-issue?stream=his",
    // ยังไม่มีหน้าค้นหารหัสแยกของ HIS/CRM — ใช้ช่องติดตามรวมที่ /service แทน (resolveTrackToken
    // เดาประเภทให้จากรหัสเอง ไม่ต้องรู้ว่าเป็น HIS/CRM/IT — ดู CombinedTrackLookup)
    trackHref: undefined,
    icon: Stethoscope,
    hubTitle: "ปัญหาระบบ HIS",
    // ใส่คำว่า "โปรแกรมโรงพยาบาล" ไว้ด้วยเสมอ — พนักงานหลายคนเรียกระบบด้วยคำนี้ ไม่ใช่ตัวย่อ HIS
    hubDesc: "โปรแกรมโรงพยาบาล (HIS) — เข้าไม่ได้ ค้าง บันทึกข้อมูลไม่ได้",
    skin: HIS_SKIN,
  },
  crm: {
    key: "crm",
    href: "/report-issue?stream=crm",
    trackHref: undefined,
    icon: Contact,
    hubTitle: "ปัญหาระบบ CRM",
    hubDesc: "ระบบลูกค้าสัมพันธ์ (CRM) — เข้าไม่ได้ ค้าง ข้อมูลผิดพลาด",
    skin: CRM_SKIN,
  },
  facility: {
    key: "facility",
    href: "/report-issue?stream=facility",
    trackHref: undefined,
    icon: Building2,
    hubTitle: "ปัญหาระบบ รปภ/แม่บ้าน/ยานพาหนะ",
    hubDesc: "ระบบงาน รปภ. แม่บ้าน ยานพาหนะ — เข้าไม่ได้ ค้าง ข้อมูลผิดพลาด",
    skin: FACILITY_SKIN,
  },
  design: {
    key: "design",
    href: "/design-request",
    trackHref: "/track-design",
    icon: Palette,
    hubTitle: "ขอออกแบบงานกราฟิก",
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
    hubTitle: "ขอสิทธิ์เข้าใช้งานโปรแกรม",
    // เดิมคำอธิบายพูดซ้ำหัวข้อแบบไม่เพิ่มข้อมูลอะไรเลย ("ขอสิทธิ์การใช้งานระบบสารสนเทศ" → "ขอสิทธิ์
    // เข้าใช้งานระบบสารสนเทศ/แอปพลิเคชัน") เปลี่ยนเป็นบอกว่า "ขอสิทธิ์" แปลว่าอะไรจริงๆ แทน
    // ห้ามมีคำว่า "รหัสผ่าน" — เดิม "ขอ user/รหัสผ่าน …" ทำให้คนลืมรหัสเลือกป้ายนี้ (ต้องผ่านสายอนุมัติโดยไม่จำเป็น)
    hubDesc: "ขอ user ใหม่ เพิ่ม/ลดสิทธิ์ในโปรแกรม — ต้องผ่านการอนุมัติ (ลืมรหัสผ่านแจ้งที่แจ้งซ่อม)",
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
  /** เสนอไอเดียปรับปรุงพัฒนาระบบ — สีทองใหม่ (--gold) เพิ่มเข้ามาเฉพาะรอบนี้ (T-I) ตัดสินใจแล้วว่า
   * ไม่ยืมสีบริการอื่น เพราะช่องสีเดิม 7 สีเต็มหมดแล้ว และ "ทอง/หลอดไฟ" เข้ากับธีมไอเดียโดยไม่ต้อง
   * แย่งความหมายจากบริการอื่น */
  idea: {
    key: "idea",
    href: "/improvement-ideas",
    trackHref: "/track-idea",
    icon: Lightbulb,
    hubTitle: "เสนอไอเดียปรับปรุงพัฒนาระบบ",
    hubDesc: "อยากให้ระบบไหนทำอะไรเพิ่ม เสนอได้ที่นี่ — เก็บไว้พิจารณา ไม่มีกำหนดตอบ",
    skin: {
      varRef: "var(--gold)",
      inkRef: "var(--gold-foreground)",
      chip: "border-gold/25 bg-gold/10 text-gold",
      text: "text-gold",
      heroGlow: "bg-gold/15",
      blob: "bg-gold/10",
      beam: "via-gold",
      rail: "bg-gold",
      pillBorder: "border-gold/30", pillBg: "bg-gold/[0.07]",
      pillHoverBorder: "hover:border-gold/50", pillHoverBg: "hover:bg-gold/[0.12]",
    },
  },
};

/** ลำดับการ์ดบนหน้า /service — repair/his/crm เรียงติดกันเพราะเป็นตระกูล "แจ้งปัญหา" เดียวกัน
 *  "idea" อยู่ท้ายสุด (การ์ดใบที่ 8, T-I) — เป็นการ "เสนอ" ไม่ใช่ "แจ้ง/ขอ" แบบ 7 ใบข้างหน้า */
export const SERVICE_ORDER: ServiceKey[] = ["repair", "his", "crm", "facility", "design", "procurement", "loan", "access", "idea"];

/** กลุ่มของป้ายบริการบนหน้า /service (ธีม nx แบบ B) — จัดตามสิ่งที่ผู้แจ้งจะทำ ไม่ใช่ตามทีมที่รับเรื่อง
 *  ต้องครอบคลุมทุกบริการและเรียงตรงกับ SERVICE_ORDER (มีเทสต์บังคับใน service-hub-hours.pure.test.ts) */
export const SERVICE_GROUPS: { key: string; title: string; hint: string; services: ServiceKey[] }[] = [
  { key: "report", title: "แจ้งปัญหา", hint: "มีอะไรเสีย หรือใช้งานไม่ได้", services: ["repair", "his", "crm", "facility"] },
  { key: "request", title: "ขอใช้บริการ", hint: "ขอของ ขอสิทธิ์ หรือขอให้ทำงานให้", services: ["design", "procurement", "loan", "access"] },
  { key: "suggest", title: "เสนอแนะ", hint: "อยากให้ระบบดีขึ้นตรงไหน", services: ["idea"] },
];

/** ช่วยตั้ง CSS custom property --svc/--svc-soft ให้ subtree — ต้อง cast เป็น React.CSSProperties
 * เสมอ (TS ไม่มี index signature ให้ property ที่ขึ้นต้นด้วย -- โดยกำเนิด) ใช้ค่าเดียวกันทั้งคู่เพราะ
 * ที่ alpha 0.14-0.35 สีอ่อน/เข้มแทบแยกไม่ออกอยู่แล้ว ไม่คุ้มสร้าง token "-soft" ใหม่ 4 ตัว */
export function serviceCssVars(service: ServiceKey): React.CSSProperties {
  const { varRef, inkRef } = PUBLIC_SERVICES[service].skin;
  return { "--svc": varRef, "--svc-soft": varRef, "--svc-ink": inkRef } as React.CSSProperties;
}
