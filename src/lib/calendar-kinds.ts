import type { CalendarKindMeta } from "@/components/shared/event-calendar";

/**
 * ชนิดของรายการในปฏิทินงาน (/calendar) — แหล่งเดียว ใช้ทั้งหน้าปฏิทินและลิงก์ "ดูในปฏิทิน" จากหน้าอื่น
 * ไฟล์ธรรมดา (ไม่ใช่ "use client") เพื่อให้หน้า server import ได้
 */
// เดิม visit/pm สีม่วงเหมือนกันเป๊ะ แยกได้แค่ไอคอน — คำอธิบายสัญลักษณ์เห็นจุดม่วง 2 จุดติดกัน
// แยกไม่ออกว่าอันไหนคืออะไรจนกว่าจะจำไอคอนได้ (ผู้ใช้แจ้ง 2569-08-20) ย้าย pm ไปฟ้า (สีเดียวที่ยังว่าง)
export const CALENDAR_KIND_META: Record<string, CalendarKindMeta> = {
  visit: { cls: "border-l-4 border-l-violet bg-violet/5 text-violet", dotCls: "bg-violet", legendLabel: "ช่างเข้าหน้างาน", icon: "visit" },
  pm: { cls: "border-l-4 border-l-sky bg-sky/5 text-sky", dotCls: "bg-sky", legendLabel: "PM ครบกำหนด", icon: "pm" },
  repair: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "คาดว่าจะได้เครื่องคืน", icon: "repair" },
  loan: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "กำหนดคืนอุปกรณ์ยืม", icon: "loan" },
  contract: { cls: "border-l-4 border-l-destructive bg-destructive/5 text-destructive", dotCls: "bg-destructive", legendLabel: "สัญญาหมดอายุ", icon: "contract" },
  // สีธีมใช้ครบ 5 สีแล้ว — ชนิดใหม่ซ้ำสีกับของเดิม แยกด้วยไอคอนเท่านั้น (DESIGN.md §6: ห้ามพึ่งสีอย่างเดียว)
  warranty: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "ประกันอุปกรณ์หมด", icon: "warranty" },
  design: { cls: "border-l-4 border-l-violet bg-violet/5 text-violet", dotCls: "bg-violet", legendLabel: "กำหนดส่งงานกราฟิก", icon: "design" },
  project: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "วันสิ้นสุดโครงการ", icon: "project" },
  sim: { cls: "border-l-4 border-l-destructive bg-destructive/5 text-destructive", dotCls: "bg-destructive", legendLabel: "SIM หมดอายุ", icon: "sim" },
  battery: { cls: "border-l-4 border-l-warm bg-warm/5 text-warm", dotCls: "bg-warm", legendLabel: "เปลี่ยนแบต UPS", icon: "battery" },
  license: { cls: "border-l-4 border-l-sky bg-sky/5 text-sky", dotCls: "bg-sky", legendLabel: "ไลเซนส์หมดอายุ", icon: "license" },
  change: { cls: "border-l-4 border-l-primary bg-primary/5 text-primary", dotCls: "bg-primary", legendLabel: "เปลี่ยนแปลงระบบ", icon: "change" },
};

/** หน้าที่ลิงก์เข้าปฏิทินแบบกรองชนิดเดียวได้ แล้วปฏิทินแสดงปุ่มกลับไปหน้านั้น (?from=) — เพิ่มหน้าใหม่ที่นี่ที่เดียว */
export const CALENDAR_BACK: Record<string, { href: string; label: string }> = {
  changes: { href: "/changes", label: "การเปลี่ยนแปลงระบบ" },
};

/** ลิงก์ปฏิทินที่แสดงเฉพาะชนิด `kind` (ใช้ ?hide= ของปฏิทินเดิม — ผู้ใช้ยังกดเปิดชนิดอื่นเพิ่มเองได้) พร้อมปุ่มกลับ */
export function calendarOnlyHref(kind: string, from: keyof typeof CALENDAR_BACK): string {
  const hide = Object.keys(CALENDAR_KIND_META).filter((k) => k !== kind).join(",");
  return `/calendar?hide=${hide}&from=${from}`;
}
