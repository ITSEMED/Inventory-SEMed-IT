"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { writeAppSettings, TICKET_FORM_TEXT_KEYS, TICKET_NUMBER_RANGE, TICKET_LABEL_KEY_RE } from "@/lib/app-settings-write";
import { logAudit } from "./audit";

type ActionResult = { ok: boolean; error?: string };

/**
 * อ่านค่าตั้งค่าตาม key ที่ขอ → คืน Record (key→value|null)
 * ไม่คุมสิทธิ์ตรงนี้โดยตั้งใจ — ฟังก์ชันนี้ไม่เคยถูก import จากไฟล์ "use client" เลย (ตรวจแล้ว)
 * จึงไม่ถูก bundle เป็น server-action endpoint ที่เรียกจากเบราว์เซอร์ได้ตรงๆ ผู้เรียกทั้งหมดคือ:
 * (1) หน้าสาธารณะที่ hardcode เฉพาะ key ข้อความ (track/report-issue) (2) หน้า/lib ภายในที่มี auth
 * ของตัวเองอยู่แล้วที่ชั้น page (3) cron (/api/cron/notify) ที่ไม่มี session ผู้ใช้เลย — ถ้าใส่ requireAuth
 * ตรงนี้จะทำให้ cron แจ้งเตือนรายวันพังทันที ต้องแก้ที่ผู้เรียกแต่ละจุดแทนถ้าจะคุมสิทธิ์เพิ่ม
 */
export async function getAppSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } } });
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(keys.map((k) => [k, map[k] ?? null]));
}

/**
 * บันทึกข้อความของฟอร์มแจ้งปัญหา/หน้าติดตาม (หน้า /settings/ticket-form)
 * รับเฉพาะคีย์ใน TICKET_FORM_TEXT_KEYS — action นี้เป็น endpoint ที่เรียกตรงได้ เดิมไม่จำกัดคีย์ คนที่มีแค่
 * `repair:update` จึงเขียนทับเวลาทำการ คีย์ SLA หรือค่าตั้งอื่นได้ทั้งหมด · ค่าตั้งอื่นให้ action ของตัวเองเรียก writeAppSettings
 */
export async function setAppSettings(values: Record<string, string>): Promise<ActionResult> {
  try {
    const op = await requireCap("repair:update");
    const allowed = new Set<string>(TICKET_FORM_TEXT_KEYS);
    const bad = Object.keys(values).find((k) => !allowed.has(k));
    if (bad) return { ok: false, error: `ไม่รู้จักค่าตั้งค่า "${bad}"` };
    if (Object.values(values).some((v) => typeof v !== "string" || v.length > 500)) {
      return { ok: false, error: "ข้อความยาวเกิน 500 ตัวอักษร" };
    }
    await writeAppSettings(values);
    await logAudit({ entity: "app_setting", entityRef: "ticket_form_texts", action: "update", byEmail: op.email, summary: `แก้ข้อความฟอร์มแจ้งปัญหา/หน้าติดตาม: ${Object.keys(values).join(", ")}` });
    revalidatePath("/report-issue");
    revalidatePath("/track", "layout");
    revalidatePath("/settings/ticket-form");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** บันทึกค่าตั้งค่าระบบ Ticket (SLA/ไฟล์/retention/discord/ป้าย) แล้ว revalidate หน้าที่ใช้ค่า */
export async function saveTicketConfig(values: Record<string, string>): Promise<ActionResult> {
  try {
    const op = await requireAdmin();
    // รับเฉพาะคีย์ที่แท็บ "ทั่วไป" ส่งมาจริง — action นี้เป็น RPC ที่เรียกตรงได้ ห้ามเขียน AppSetting key อื่นผ่านทางนี้
    // (เดิมตรวจแค่ prefix `ticket_` จึงเขียนคีย์ SLA กลาง `ticket_sla_*` ได้ด้วย ทั้งที่หน้านี้ไม่ได้ตั้ง SLA แล้ว)
    for (const [k, raw] of Object.entries(values)) {
      if (typeof raw !== "string") return { ok: false, error: `ค่าของ "${k}" ไม่ถูกต้อง` };
      const v = raw.trim();
      // วงเงินอนุมัติค่าซ่อมย้ายไป saveRepairApprovalThreshold (หน้า /settings/repair-approval) — ไม่รับผ่านทางนี้แล้ว
      const range = k === "repair_approval_threshold" ? undefined : TICKET_NUMBER_RANGE[k];
      if (range) {
        // ค่าว่าง = กลับไปใช้ค่าเริ่มต้น · มีค่าต้องเป็นจำนวนเต็มในช่วง (เดิมเก็บตามที่พิมพ์ แล้วตอนอ่านตกไปใช้ค่าเริ่มต้นเงียบ ๆ)
        if (v && (!/^\d+$/.test(v) || Number(v) < range.min || Number(v) > range.max)) {
          return { ok: false, error: `${range.label} ต้องเป็นจำนวนเต็ม ${range.min.toLocaleString()}–${range.max.toLocaleString()}` };
        }
      } else if (k === "ticket_discord_enabled") {
        if (v !== "0" && v !== "1") return { ok: false, error: "ค่าเปิด/ปิดแจ้งเตือน Discord ไม่ถูกต้อง" };
      } else if (TICKET_LABEL_KEY_RE.test(k)) {
        if (v.length > 40) return { ok: false, error: "ป้ายชื่อยาวได้ไม่เกิน 40 ตัวอักษร" };
      } else {
        return { ok: false, error: `ไม่รู้จักค่าตั้งค่า "${k}"` };
      }
    }
    await writeAppSettings(values);
    await logAudit({
      entity: "app_setting", entityRef: "ticket_config", action: "update", byEmail: op.email,
      summary: `ตั้งค่าทั่วไปของ Service Desk: ไฟล์แนบ ${values.ticket_max_files ?? "-"} · ย้อนหลัง ${values.ticket_retention_days ?? "-"} วัน · Discord ${values.ticket_discord_enabled === "1" ? "เปิด" : values.ticket_discord_enabled === "0" ? "ปิด" : "-"}`,
    });
    revalidatePath("/settings/service-desk");
    revalidatePath("/repairs/requests");
    updateTag(PAGE_CACHE_TAGS.serviceRequests); // กระดานคำร้องครอบ unstable_cache — เส้นตาย SLA เปลี่ยนต้องล้างด้วย
    revalidatePath("/report-issue");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
