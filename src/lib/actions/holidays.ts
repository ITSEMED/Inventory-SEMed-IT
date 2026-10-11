"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { logAudit } from "./audit";

type ActionResult = { success: boolean; error?: string };

/**
 * วันหยุดขององค์กร — **ใช้ทั้งระบบ ไม่ใช่เฉพาะ KPI**
 * มีผลกับนาฬิกาเวลาทำการที่ใช้คิดเส้นตาย SLA ของคำร้องแจ้งปัญหา และการคำนวณ KPI ทุกข้อ
 *
 * ทำไมต้องกรอกเอง: องค์กรนี้เลื่อนวันหยุดเองได้ ไม่ตรงปฏิทินราชการเสมอไป (ยืน 13 วัน/ปีตามกฎหมาย)
 * ถ้า hardcode ปฏิทินราชการไว้ในโค้ด จะผิดทุกปีที่มีการเลื่อน — ห้ามทำ
 */

/** "YYYY-MM-DD" → Date ที่ตรงกับวันนั้นตามปฏิทินไทย (คอลัมน์เป็น date ล้วน ไม่มีเวลา) */
function parseDateOnly(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return Number.isFinite(d.getTime()) ? d : null;
}

export async function addHoliday(input: { date: string; name: string }): Promise<ActionResult> {
  const op = await requireAdmin();
  const date = parseDateOnly(input.date);
  const name = input.name?.trim();
  if (!date) return { success: false, error: "รูปแบบวันที่ไม่ถูกต้อง" };
  if (!name) return { success: false, error: "ต้องระบุชื่อวันหยุด" };
  try {
    await prisma.orgHoliday.upsert({
      where: { date },
      create: { date, name },
      update: { name },
    });
    await logAudit({
      entity: "org_holiday",
      entityRef: input.date,
      action: "create",
      summary: `เพิ่มวันหยุด ${input.date} — ${name}`,
      byEmail: op.email,
    });
    // วันหยุดกระทบเส้นตาย SLA ของคำร้องด้วย ไม่ใช่แค่ KPI
    revalidatePath("/settings/service-desk");
    // กระดานคำร้อง (/repairs/requests, /his, /crm) ครอบ unstable_cache — เส้นตาย SLA ขึ้นกับวันหยุด/เวลาทำการ จึงต้องล้างแคชด้วย
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/kpi");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

/** แก้วันที่หรือชื่อของวันหยุดที่มีอยู่ — ไม่ต้องลบแล้วเพิ่มใหม่ (องค์กรเลื่อนวันหยุดเองทุกปี คัดลอกมาแล้วต้องแก้วันที่) */
export async function updateHoliday(id: number, input: { date: string; name: string }): Promise<ActionResult> {
  const op = await requireAdmin();
  const date = parseDateOnly(input.date);
  const name = input.name?.trim();
  if (!date) return { success: false, error: "รูปแบบวันที่ไม่ถูกต้อง" };
  if (!name) return { success: false, error: "ต้องระบุชื่อวันหยุด" };
  try {
    const before = await prisma.orgHoliday.findUnique({ where: { id } });
    if (!before) return { success: false, error: "ไม่พบวันหยุดนี้ อาจถูกลบไปแล้ว" };
    const clash = await prisma.orgHoliday.findUnique({ where: { date } });
    if (clash && clash.id !== id) return { success: false, error: `วันที่นี้มีวันหยุด "${clash.name}" อยู่แล้ว` };
    await prisma.orgHoliday.update({ where: { id }, data: { date, name } });
    const from = before.date.toISOString().slice(0, 10);
    await logAudit({
      entity: "org_holiday",
      entityRef: input.date,
      action: "update",
      summary: from === input.date ? `แก้ชื่อวันหยุด ${input.date} เป็น ${name}` : `ย้ายวันหยุด ${before.name} จาก ${from} เป็น ${input.date}${before.name === name ? "" : ` (${name})`}`,
      byEmail: op.email,
    });
    revalidatePath("/settings/service-desk");
    // กระดานคำร้องครอบ unstable_cache — เส้นตาย SLA ขึ้นกับวันหยุด จึงต้องล้างแคชด้วย
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/kpi");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}

export async function removeHoliday(id: number): Promise<ActionResult> {
  const op = await requireAdmin();
  try {
    const row = await prisma.orgHoliday.delete({ where: { id } });
    await logAudit({
      entity: "org_holiday",
      entityRef: row.date.toISOString().slice(0, 10),
      action: "delete",
      summary: `ลบวันหยุด ${row.date.toISOString().slice(0, 10)} — ${row.name}`,
      byEmail: op.email,
    });
    revalidatePath("/settings/service-desk");
    // กระดานคำร้อง (/repairs/requests, /his, /crm) ครอบ unstable_cache — เส้นตาย SLA ขึ้นกับวันหยุด/เวลาทำการ จึงต้องล้างแคชด้วย
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/kpi");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "ลบไม่สำเร็จ" };
  }
}

/**
 * คัดลอกวันหยุดจากปีก่อนมาเป็นปีนี้ (วัน/เดือนเดิม)
 * องค์กรเลื่อนวันหยุดเองทุกปี — คัดลอกมาแล้วแก้ทีละวันเร็วกว่าพิมพ์ใหม่ 13 แถว
 * ข้ามวันที่มีอยู่แล้วเสมอ ไม่เขียนทับของที่ตั้งใจแก้ไปแล้ว
 */
export async function copyHolidaysFromYear(input: { fromYear: number; toYear: number }): Promise<
  ActionResult & { copied?: number }
> {
  const op = await requireAdmin();
  try {
    const source = await prisma.orgHoliday.findMany({
      where: {
        date: {
          gte: new Date(Date.UTC(input.fromYear, 0, 1)),
          lte: new Date(Date.UTC(input.fromYear, 11, 31)),
        },
      },
      orderBy: { date: "asc" },
    });
    if (source.length === 0) return { success: false, error: `ปี ${input.fromYear + 543} ยังไม่มีวันหยุดให้คัดลอก` };

    let copied = 0;
    for (const h of source) {
      const d = new Date(Date.UTC(input.toYear, h.date.getUTCMonth(), h.date.getUTCDate()));
      const exists = await prisma.orgHoliday.findUnique({ where: { date: d } });
      if (exists) continue;
      await prisma.orgHoliday.create({ data: { date: d, name: h.name } });
      copied++;
    }
    await logAudit({
      entity: "org_holiday",
      entityRef: String(input.toYear),
      action: "create",
      summary: `คัดลอกวันหยุดจากปี ${input.fromYear + 543} มาปี ${input.toYear + 543} จำนวน ${copied} วัน`,
      byEmail: op.email,
    });
    revalidatePath("/settings/service-desk");
    // กระดานคำร้อง (/repairs/requests, /his, /crm) ครอบ unstable_cache — เส้นตาย SLA ขึ้นกับวันหยุด/เวลาทำการ จึงต้องล้างแคชด้วย
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/kpi");
    revalidatePath("/repairs/requests");
    return { success: true, copied };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "คัดลอกไม่สำเร็จ" };
  }
}

/**
 * เวลาทำการ (เก็บใน AppSetting) — มีผลกับทั้งแถบ SLA และ KPI พร้อมกัน
 *
 * `breakStart`/`breakEnd` (เช่น "12:00"/"13:00") เป็นออปชัน — ส่งเป็นสตริงว่างทั้งคู่ = ไม่มีช่วงพัก
 * (เขียนค่าว่างทับลง AppSetting ตรง ๆ, `parseHhMm("")` คืน null ตอนโหลดกลับมา = "ไม่มีช่วงพัก"
 * เหมือนกับตอนที่ยังไม่เคยตั้งค่านี้เลย — ไม่ต้องมี flag เปิด/ปิดแยกต่างหาก)
 */
export async function saveBusinessHours(input: {
  workdays: number[];
  start: string;
  end: string;
  breakStart?: string;
  breakEnd?: string;
}): Promise<ActionResult> {
  const op = await requireAdmin();
  const hhmm = /^\d{1,2}:\d{2}$/;
  if (!hhmm.test(input.start) || !hhmm.test(input.end)) {
    return { success: false, error: "รูปแบบเวลาต้องเป็น HH:MM" };
  }
  const days = [...new Set(input.workdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  if (days.length === 0) return { success: false, error: "ต้องเลือกวันทำงานอย่างน้อย 1 วัน" };
  const [sh, sm] = input.start.split(":").map(Number);
  const [eh, em] = input.end.split(":").map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  if (endMin <= startMin) return { success: false, error: "เวลาปิดต้องหลังเวลาเปิด" };

  const breakStart = (input.breakStart ?? "").trim();
  const breakEnd = (input.breakEnd ?? "").trim();
  const hasBreak = breakStart !== "" || breakEnd !== "";
  if (hasBreak) {
    if (!hhmm.test(breakStart) || !hhmm.test(breakEnd)) {
      return { success: false, error: "รูปแบบเวลาพักต้องเป็น HH:MM ทั้งเวลาเริ่มและเวลาเลิกพัก" };
    }
    const [bsh, bsm] = breakStart.split(":").map(Number);
    const [beh, bem] = breakEnd.split(":").map(Number);
    const breakStartMin = bsh * 60 + bsm;
    const breakEndMin = beh * 60 + bem;
    if (breakEndMin <= breakStartMin) return { success: false, error: "เวลาเลิกพักต้องหลังเวลาเริ่มพัก" };
    if (breakStartMin < startMin || breakEndMin > endMin) {
      return { success: false, error: "ช่วงพักต้องอยู่ในเวลาทำการ" };
    }
  }

  try {
    const rows = [
      { key: "business_hours_workdays", value: days.join(",") },
      { key: "business_hours_start", value: input.start },
      { key: "business_hours_end", value: input.end },
      { key: "business_hours_break_start", value: breakStart },
      { key: "business_hours_break_end", value: breakEnd },
    ];
    for (const r of rows) {
      await prisma.appSetting.upsert({
        where: { key: r.key },
        create: { key: r.key, value: r.value },
        update: { value: r.value },
      });
    }
    await logAudit({
      entity: "app_setting",
      entityRef: "business_hours",
      action: "update",
      summary: `ตั้งเวลาทำการ: วัน ${days.join(",")} เวลา ${input.start}-${input.end}${
        hasBreak ? ` (พัก ${breakStart}-${breakEnd})` : ""
      }`,
      byEmail: op.email,
    });
    revalidatePath("/settings/service-desk");
    // กระดานคำร้อง (/repairs/requests, /his, /crm) ครอบ unstable_cache — เส้นตาย SLA ขึ้นกับวันหยุด/เวลาทำการ จึงต้องล้างแคชด้วย
    updateTag(PAGE_CACHE_TAGS.serviceRequests);
    revalidatePath("/kpi");
    revalidatePath("/repairs/requests");
    return { success: true };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" };
  }
}
