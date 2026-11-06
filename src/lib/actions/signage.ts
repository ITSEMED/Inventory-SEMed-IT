"use server";

// หลังบ้านจอประชาสัมพันธ์ (Digital Signage): จอ · สื่อ · เวลาเปิด-ปิด/โลโก้สาขา · ชุดโหมดแขก (preset/override)
// ทุก action: requireCap + logAudit + updateTag(SIGNAGE_TAG) แล้วค่อย scheduleRefresh("signage")
// guard ฝั่ง server ตรวจซ้ำทุกอย่าง (UI ข้ามได้) · ไฟล์สื่ออัปโหลดตรงจากเบราว์เซอร์ผ่านตั๋ว signed upload

import { updateTag } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { thTodayDate } from "@/lib/utils";
import { hasCap, requireCap } from "./_session";
import { logAudit } from "./audit";
import { SIGNAGE_TAG, activeOverrideFilter } from "@/lib/signage/signage-server";
import { resolveHours } from "@/lib/signage/signage-server.pure";
import { describeMediaForHistory, loadHistoryScreens } from "@/lib/signage/signage-history";
import { systemFromUserAgent } from "@/lib/signage/pairing.pure";
import { type Hours, type Orientation, isCrossFit, overrideEndsAt } from "@/lib/signage/signage.pure";
import { type Schedule, parseSchedule } from "@/lib/signage/schedule.pure";
import { docPaths, parseSlideDoc } from "@/lib/signage/slide-doc.pure";
import { type BroadcastInputLike, broadcastOrientationGap, broadcastTargetsScreen, broadcastWindow, validateBroadcastInput } from "@/lib/signage/broadcast.pure";
import {
  type FileMeta, LOGO_MIMES, MEDIA_MIMES, isHttpsUrl, isPosId, isSafeStoragePath, isThumbPath, oldPathsToDelete, validateHours, validateMediaInput,
} from "@/lib/signage/signage-validate";

type Result = { ok: boolean; error?: string; fieldErrors?: Record<string, string>; id?: number };
type ScreenInput = {
  name: string; siteId: number; location?: string; orientation: Orientation;
  hoursOverride?: Hours | null; assetId?: number | null;
  needsBox?: boolean; // ป้าย "ควรใช้กล่อง Android" — ตั้งอัตโนมัติโดยงานรายวัน แก้มือได้ (updateScreen เท่านั้น)
};
type MediaInput = {
  name: string; kind: "file" | "web" | "text";
  landPath?: string; portPath?: string; landMeta?: FileMeta; portMeta?: FileMeta; url?: string;
  /** เอกสารสไลด์ (kind=text) — ตรวจใน validateMediaInput แล้ว parse ซ้ำก่อนเก็บ */
  doc?: unknown;
  durationSec: number | null; repeatCount?: number; thumbPath?: string | null; schedule?: Schedule | null; startsOn: string; endsOn: string | null;
  targetMode: "all" | "sites" | "screens"; siteIds: number[]; screenIds: number[];
  /** ไฟล์แนวเดียว: เล่นบนจออีกแนวแบบมีขอบดำ (มีไฟล์ครบสองแนว = ไม่มีผล เก็บ false) */
  letterbox?: boolean;
  /** วิธีวาดไฟล์อีกแนวเมื่อ letterbox (CROSS_FITS) — ค่าแปลก/ไม่ส่ง = contain */
  crossFit?: string;
};

const MEDIA_PREFIX = "signage/media/";
const ORIENTATIONS: Orientation[] = ["land", "port_right", "port_left"];
const MIME_EXT: Record<string, string[]> = {
  "video/mp4": ["mp4"], "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"],
};
const EXT_FOR_MIME: Record<string, string> = { "video/mp4": "mp4", "image/jpeg": "jpg", "image/png": "png" };

// ─── helpers (ไม่ export — ไฟล์ "use server" export ได้เฉพาะ action) ───────────────
const fail = (error: string, fieldErrors?: Record<string, string>): Result => ({ ok: false, error, fieldErrors });
/** ข้อความที่ส่งกลับเบราว์เซอร์: เฉพาะ error ที่ตั้งใจ (สิทธิ์/UserError) — ที่เหลือ log ฝั่ง server แล้วตอบกลางๆ ไม่รั่วรายละเอียด Prisma */
const userError = (m: string) => Object.assign(new Error(m), { name: "UserError" });
function msg(e: unknown): string {
  if (e instanceof Error && (e.name === "UserError" || e.name === "ForbiddenError")) return e.message;
  console.error("signage action failed:", e);
  return "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง";
}
const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === "P2002";

/** ล้างแคช manifest ก่อน แล้วค่อยแจ้งหน้าที่เปิดอยู่ให้รีเฟรช (ลำดับสำคัญ) */
function publish(): void {
  updateTag(SIGNAGE_TAG);
  scheduleRefresh("signage");
}

async function removeObjects(paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p);
  if (list.length === 0) return;
  await createAdminClient().storage.from(MEDIA_BUCKET).remove(list).catch(() => {});
}

function randId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function fileExt(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i < 0 ? "" : fileName.slice(i + 1).toLowerCase();
}

function isoToDate(s: string): Date {
  return new Date(`${s}T00:00:00.000Z`);
}

async function assertBranchSite(siteId: number): Promise<boolean> {
  if (!isPosId(siteId)) return false;
  const s = await prisma.site.findFirst({ where: { id: siteId, kind: "branch" }, select: { id: true } });
  return !!s;
}

/** ตรวจฟิลด์ของจอ (เฉพาะที่ส่งมา) — คืน fieldErrors */
async function validateScreenFields(input: Partial<ScreenInput>, selfId: number | null): Promise<Record<string, string>> {
  const e: Record<string, string> = {};
  if (input.name !== undefined) {
    const n = input.name.trim();
    if (!n) e.name = "ใส่ชื่อจอ";
    else if (n.length > 80) e.name = "ชื่อยาวเกิน 80 ตัวอักษร";
  }
  if (input.orientation !== undefined && !ORIENTATIONS.includes(input.orientation)) e.orientation = "เลือกแนวจอ";
  if (input.siteId !== undefined && !(await assertBranchSite(input.siteId))) e.siteId = "เลือกสาขา";
  if (input.hoursOverride) {
    const h = validateHours(input.hoursOverride);
    if (Object.keys(h).length) e.hoursOverride = Object.values(h)[0];
  }
  if (input.assetId !== undefined && input.assetId !== null && !isPosId(input.assetId)) e.assetId = "ไม่พบทรัพย์สินนี้";
  else if (input.assetId !== undefined && input.assetId !== null) {
    const asset = await prisma.asset.findUnique({ where: { id: input.assetId }, select: { id: true } });
    if (!asset) e.assetId = "ไม่พบทรัพย์สินนี้";
    else {
      const used = await prisma.signageScreen.findFirst({
        where: { assetId: input.assetId, deletedAt: null, ...(selfId ? { id: { not: selfId } } : {}) },
        select: { name: true },
      });
      if (used) e.assetId = `ทรัพย์สินนี้ผูกกับจอ "${used.name}" อยู่แล้ว`;
    }
  }
  return e;
}

const hoursJson = (h: Hours) => ({ open: h.open, close: h.close, days: [...new Set(h.days)].sort((a, b) => a - b) });

// ─── จอ ────────────────────────────────────────────────────────────────────────
/**
 * ผูกจอด้วยรหัส 6 หลักที่จอแสดง — สร้างจอใหม่ หรือถ้าส่ง screenId มา = ผูกจอเดิมกับอุปกรณ์ใหม่
 * (เช่น ย้ายไปกล่อง Android) โดยไม่แตะชื่อ/สาขา/สื่อของจอนั้น (ฟิลด์อื่นแก้เฉพาะที่ส่งมา)
 * ไม่สร้างโทเค็นที่นี่ — API ผูกจอ (Task 4) ออกโทเค็นเองเมื่อเห็น pairing.screenId
 */
export async function claimPairing(
  input: ScreenInput & { code: string; screenId?: number },
): Promise<Result> {
  try {
    const { email } = await requireCap("signage:create");
    if (input.screenId !== undefined && !isPosId(input.screenId)) return fail("ไม่พบจอที่จะผูกใหม่");
    const code = (input.code ?? "").trim();
    if (!/^\d{6}$/.test(code)) return fail("รหัสไม่ถูกต้องหรือหมดอายุ", { code: "รหัสไม่ถูกต้องหรือหมดอายุ" });

    const relink = input.screenId !== undefined;
    const fe = await validateScreenFields(
      relink ? { ...input, name: input.name || undefined, siteId: input.siteId || undefined, orientation: input.orientation || undefined }
        : input,
      input.screenId ?? null,
    );
    if (!relink) {
      if (input.name === undefined || !input.name.trim()) fe.name = fe.name ?? "ใส่ชื่อจอ";
      if (input.siteId === undefined) fe.siteId = fe.siteId ?? "เลือกสาขา";
      if (input.orientation === undefined) fe.orientation = fe.orientation ?? "เลือกแนวจอ";
    }
    if (Object.keys(fe).length) return fail("ยังกรอกไม่ครบ", fe);

    const now = new Date();
    let oldShot: string | null = null;
    const screen = await prisma.$transaction(async (tx) => {
      const p = await tx.signagePairing.findUnique({ where: { code } });
      if (!p || p.expiresAt <= now || p.screenId !== null || p.claimToken === null) return null;

      let s: { id: number; name: string };
      if (relink) {
        const existing = await tx.signageScreen.findFirst({ where: { id: input.screenId, deletedAt: null }, select: { id: true } });
        if (!existing) throw userError("ไม่พบจอที่จะผูกใหม่");
        const data: Prisma.SignageScreenUpdateInput = { reloadRequestedAt: null }; // เครื่องใหม่ไม่ต้องรีโหลดตามคำสั่งของเครื่องเก่า
        if (input.name?.trim()) data.name = input.name.trim();
        if (input.siteId) data.site = { connect: { id: input.siteId } };
        if (input.location !== undefined) data.location = input.location.trim() || null;
        if (input.orientation) data.orientation = input.orientation;
        if (input.hoursOverride !== undefined) data.hoursOverride = input.hoursOverride ? hoursJson(input.hoursOverride) : Prisma.DbNull;
        if (input.assetId !== undefined) data.asset = input.assetId ? { connect: { id: input.assetId } } : { disconnect: true };
        // ภาพหน้าจอเป็นของทีวีเครื่องเก่า
        oldShot = (await tx.signageScreen.findUnique({ where: { id: existing.id }, select: { shotPath: true } }))?.shotPath ?? null;
        Object.assign(data, { shotAt: null, shotStatus: null, shotPath: null, shotRequestedAt: null });
        s = await tx.signageScreen.update({ where: { id: existing.id }, data, select: { id: true, name: true } });
      } else {
        s = await tx.signageScreen.create({
          data: {
            name: input.name.trim(), siteId: input.siteId, location: input.location?.trim() || null,
            orientation: input.orientation, assetId: input.assetId ?? null,
            hoursOverride: input.hoursOverride ? hoursJson(input.hoursOverride) : Prisma.DbNull,
            createdByEmail: email,
          },
          select: { id: true, name: true },
        });
      }
      // กันสองคนกดรหัสเดียวกันพร้อมกัน: อัปเดตเฉพาะเมื่อ screenId ยังว่าง
      const claimed = await tx.signagePairing.updateMany({ where: { id: p.id, screenId: null }, data: { screenId: s.id } });
      if (claimed.count !== 1) throw new Error("PAIRING_TAKEN");
      return s;
    });
    if (!screen) return fail("รหัสไม่ถูกต้องหรือหมดอายุ", { code: "รหัสไม่ถูกต้องหรือหมดอายุ" });
    await removeObjects([oldShot]);

    await logAudit({
      entity: "signage_screen", entityId: screen.id, entityRef: screen.name, action: relink ? "update" : "create", byEmail: email,
      summary: relink ? `ผูกจอ "${screen.name}" กับอุปกรณ์ใหม่` : `ผูกจอใหม่ "${screen.name}"`,
    });
    publish();
    return { ok: true, id: screen.id };
  } catch (e) {
    if ((e as Error).message === "PAIRING_TAKEN") return fail("รหัสไม่ถูกต้องหรือหมดอายุ", { code: "รหัสไม่ถูกต้องหรือหมดอายุ" });
    if (isUniqueViolation(e)) return fail("ทรัพย์สินนี้ผูกกับจออื่นแล้ว", { assetId: "ทรัพย์สินนี้ผูกกับจออื่นแล้ว" });
    return fail(msg(e));
  }
}

/**
 * ตรวจรหัสผูกจอแบบอ่านอย่างเดียว (หน้าต่างเพิ่มจอขั้น 1 แสดง "พบทีวีแล้ว · ระบบ …") — ไม่แก้ข้อมูล จึงไม่ลง audit
 * ไม่คืน claimToken/ip · claimPairing ยังตรวจซ้ำเองตอนผูกจริง
 */
export async function lookupPairing(code: string): Promise<
  { ok: true; found: { system: string; openedAt: string; expiresAt: string } } | { ok: false; error: string }
> {
  try {
    await requireCap("signage:create");
    const c = typeof code === "string" ? code.trim() : "";
    if (!/^\d{6}$/.test(c)) return { ok: false, error: "รหัสไม่ครบ 6 หลัก" };
    const p = await prisma.signagePairing.findUnique({ where: { code: c }, select: { expiresAt: true, screenId: true, claimToken: true, userAgent: true, createdAt: true } });
    if (!p || p.expiresAt <= new Date() || p.screenId !== null || p.claimToken === null) {
      return { ok: false, error: "ไม่พบรหัสนี้ — รหัสอาจหมดอายุแล้ว ให้กดรีเฟรชบนทีวีเพื่อขอรหัสใหม่" };
    }
    return { ok: true, found: { system: systemFromUserAgent(p.userAgent), openedAt: p.createdAt.toISOString(), expiresAt: p.expiresAt.toISOString() } };
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

export async function updateScreen(id: number, input: Partial<ScreenInput>): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบจอ");
    const cur = await prisma.signageScreen.findFirst({ where: { id, deletedAt: null }, select: { id: true, name: true } });
    if (!cur) return fail("ไม่พบจอ");
    const fe = await validateScreenFields(input, id);
    if (Object.keys(fe).length) return fail("ยังกรอกไม่ครบ", fe);

    const data: Prisma.SignageScreenUpdateInput = {};
    if (input.name !== undefined) data.name = input.name.trim();
    if (input.siteId !== undefined) data.site = { connect: { id: input.siteId } };
    if (input.location !== undefined) data.location = input.location.trim() || null;
    if (input.orientation !== undefined) data.orientation = input.orientation;
    if (input.hoursOverride !== undefined) data.hoursOverride = input.hoursOverride ? hoursJson(input.hoursOverride) : Prisma.DbNull;
    if (input.assetId !== undefined) data.asset = input.assetId ? { connect: { id: input.assetId } } : { disconnect: true };
    if (typeof input.needsBox === "boolean") data.needsBox = input.needsBox;
    const s = await prisma.signageScreen.update({ where: { id }, data, select: { name: true } });

    await logAudit({ entity: "signage_screen", entityId: id, entityRef: s.name, action: "update", byEmail: email, summary: `แก้ไขจอ "${s.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    if (isUniqueViolation(e)) return fail("ทรัพย์สินนี้ผูกกับจออื่นแล้ว", { assetId: "ทรัพย์สินนี้ผูกกับจออื่นแล้ว" });
    return fail(msg(e));
  }
}

/** ยกเลิกการผูก: ล้าง tokenHash → จอได้ 401 แล้วกลับไปหน้าผูกจอเอง */
export async function unpairScreen(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบจอ");
    const cur = await prisma.signageScreen.findFirst({ where: { id, deletedAt: null }, select: { name: true, shotPath: true } });
    if (!cur) return fail("ไม่พบจอ");
    await prisma.signageScreen.update({ where: { id }, data: { tokenHash: null, pairedAt: null, shotAt: null, shotStatus: null, shotPath: null, shotRequestedAt: null } });
    await removeObjects([cur.shotPath]);
    await logAudit({ entity: "signage_screen", entityId: id, entityRef: cur.name, action: "update", byEmail: email, summary: `ยกเลิกการผูกจอ "${cur.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

/** สั่งรีโหลดหน้าเล่น: ตั้งเวลาใหม่ → manifest เปลี่ยน → จอที่ออนไลน์ได้สัญญาณเรียลไทม์แล้วรีโหลดเอง (ไม่ออนไลน์ = รีโหลดตอนกลับมา) */
export async function requestScreenReload(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบจอ");
    const cur = await prisma.signageScreen.findFirst({ where: { id, deletedAt: null }, select: { name: true, tokenHash: true } });
    if (!cur) return fail("ไม่พบจอ");
    if (!cur.tokenHash) return fail("จอนี้ยังไม่ได้ผูกกับทีวี");
    await prisma.signageScreen.update({ where: { id }, data: { reloadRequestedAt: new Date() } });
    await logAudit({ entity: "signage_screen", entityId: id, entityRef: cur.name, action: "update", byEmail: email, summary: `สั่งรีโหลดจอ "${cur.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

/** สั่งถ่ายภาพหน้าจอใหม่: ตั้งเวลาใหม่ → manifest เปลี่ยน → จอที่ออนไลน์ถ่ายแล้วส่งกลับใน ~5 วินาที */
export async function requestScreenShot(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบจอ");
    const cur = await prisma.signageScreen.findFirst({ where: { id, deletedAt: null }, select: { name: true, tokenHash: true } });
    if (!cur) return fail("ไม่พบจอ");
    if (!cur.tokenHash) return fail("จอนี้ยังไม่ได้ผูกกับทีวี");
    await prisma.signageScreen.update({ where: { id }, data: { shotRequestedAt: new Date() } });
    await logAudit({ entity: "signage_screen", entityId: id, entityRef: cur.name, action: "update", byEmail: email, summary: `สั่งถ่ายภาพหน้าจอ "${cur.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

/** ลบจอ (soft) — ล้างโทเค็นและปล่อย assetId (unique) ให้ไปผูกจออื่นได้ */
export async function deleteScreen(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:delete");
    if (!isPosId(id)) return fail("ไม่พบจอ");
    const cur = await prisma.signageScreen.findFirst({ where: { id, deletedAt: null }, select: { name: true, shotPath: true } });
    if (!cur) return fail("ไม่พบจอ");
    await prisma.signageScreen.update({ where: { id }, data: { deletedAt: new Date(), tokenHash: null, assetId: null, shotAt: null, shotStatus: null, shotPath: null, shotRequestedAt: null } });
    await removeObjects([cur.shotPath]);
    await logAudit({ entity: "signage_screen", entityId: id, entityRef: cur.name, action: "delete", byEmail: email, summary: `ลบจอ "${cur.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

// ─── สื่อ ──────────────────────────────────────────────────────────────────────
type Ticket = { ok: true; path: string; token: string } | { ok: false; error: string };

async function signedTicket(path: string): Promise<Ticket> {
  const t = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (t.error || !t.data) return { ok: false, error: t.error?.message ?? "สร้างลิงก์อัปโหลดไม่สำเร็จ" };
  return { ok: true, path: t.data.path, token: t.data.token };
}

/** ตั๋วอัปโหลดไฟล์สื่อ (mp4/jpg/png) — เบราว์เซอร์ยิงตรงเข้า Storage (Vercel จำกัด body ~4.5MB) */
export async function createMediaUploadTicket(slot: "land" | "port", fileName: string, mime: string): Promise<Ticket> {
  try {
    // ลงสื่อใหม่ (create) หรือเปลี่ยนไฟล์ของสื่อเดิม (update) — มีสิทธิ์ใดสิทธิ์หนึ่งก็ขอตั๋วได้ · ไม่มีเลย = requireCap โยน Forbidden
    if (!(await hasCap("signage:create"))) await requireCap("signage:update");
    if (slot !== "land" && slot !== "port") return { ok: false, error: "แนวไม่ถูกต้อง" };
    if (!(MEDIA_MIMES as readonly string[]).includes(mime)) return { ok: false, error: "รองรับเฉพาะ MP4, JPG, PNG" };
    if (!MIME_EXT[mime].includes(fileExt(fileName))) return { ok: false, error: "นามสกุลไฟล์ไม่ตรงกับชนิดไฟล์" };
    return await signedTicket(`${MEDIA_PREFIX}${Date.now()}-${randId()}.${EXT_FOR_MIME[mime]}`);
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

/** ตรวจว่าเว็บยอมให้ฝังในจอ (iframe) ไหม — ดึง header X-Frame-Options/CSP ฝั่ง server (กัน SSRF)
 *  ผลเป็นแค่คำเตือน (unknown = ตรวจไม่ได้ ไม่บล็อก) · เว็บยังเอาไปลงจอได้แม้ขึ้น "blocked" */
export async function checkWebEmbeddable(url: string): Promise<{ ok: boolean; error?: string; status?: "ok" | "blocked" | "unknown"; reason?: string | null }> {
  try {
    if (!(await hasCap("signage:create"))) await requireCap("signage:update");
    const u = (url ?? "").trim();
    if (!isHttpsUrl(u)) return { ok: false, error: "ลิงก์ต้องขึ้นต้นด้วย https://" };
    const { fetchEmbedHeaders } = await import("@/lib/signage/web-embed-fetch");
    const r = await fetchEmbedHeaders(u);
    return { ok: true, status: r.status, reason: r.reason };
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

/** URL เซ็น (1 ชม.) ของไฟล์สื่อทั้งสองแนว — ใช้ดูตัวอย่างจากแผงควบคุม (กดภาพจอ) · อ่านอย่างเดียว ไม่ลง audit */
export async function getMediaPreviewUrls(mediaId: number): Promise<{ ok: boolean; error?: string; land?: string; port?: string }> {
  try {
    await requireCap("signage:view");
    if (!isPosId(mediaId)) return { ok: false, error: "ไม่พบสื่อ" };
    const m = await prisma.signageMedia.findFirst({ where: { id: mediaId, deletedAt: null, kind: "file" }, select: { landPath: true, portPath: true } });
    if (!m) return { ok: false, error: "ไม่พบสื่อ" };
    const { getSignedUrls } = await import("@/lib/media");
    const s = await getSignedUrls([m.landPath ?? "", m.portPath ?? ""]);
    const land = m.landPath ? s[m.landPath] : undefined, port = m.portPath ? s[m.portPath] : undefined;
    if (!land && !port) return { ok: false, error: "เปิดไฟล์ไม่ได้ (ไฟล์หายหรือ Storage สะดุด)" };
    return { ok: true, land, port };
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

/** ตรวจ + แปลงอินพุตสื่อเป็นข้อมูลพร้อมเขียน DB (ใช้ร่วม create/update) */
async function prepareMedia(
  input: MediaInput,
  selfId: number | null,
): Promise<{ error: Result } | { data: {
  name: string; kind: string; landPath: string | null; portPath: string | null;
  landMeta: Prisma.InputJsonValue | typeof Prisma.DbNull; portMeta: Prisma.InputJsonValue | typeof Prisma.DbNull;
  url: string | null; durationSec: number | null; repeatCount: number; thumbPath: string | null; letterbox: boolean; crossFit: string;
  schedule: Prisma.InputJsonValue | typeof Prisma.DbNull; startsOn: Date; endsOn: Date | null; targetMode: string;
  doc: Prisma.InputJsonValue | typeof Prisma.DbNull; docPaths: string[];
  targetRows: { siteId: number | null; screenId: number | null }[];
} }> {
  const fe = validateMediaInput(input);
  // เว็บและสไลด์ข้อความไม่มีไฟล์แนวนอน/แนวตั้ง (สไลด์มีรูปในเอกสารแทน)
  const web = input.kind === "web" || input.kind === "text";
  const doc = input.kind === "text" ? parseSlideDoc(input.doc) : null;
  const bad = (k: string, m: string) => { fe[k] = m; };

  // path ต้องอยู่ใต้ signage/media/ ไม่มี .. หรือ \  และนามสกุลต้องตรงกับชนิดไฟล์ใน meta
  const slots = [["land", input.landPath, input.landMeta], ["port", input.portPath, input.portMeta]] as const;
  if (!web) {
    for (const [slot, path, meta] of slots) {
      if (!path) continue;
      if (!isSafeStoragePath(path, MEDIA_PREFIX)) { bad(slot, "path ไฟล์ไม่ถูกต้อง"); continue; }
      if (meta && !MIME_EXT[meta.mime]?.includes(fileExt(path))) bad(slot, "ชนิดไฟล์ไม่ตรงกับไฟล์ที่อัปโหลด");
      const other = await prisma.signageMedia.findFirst({
        where: { OR: [{ landPath: path }, { portPath: path }], ...(selfId ? { id: { not: selfId } } : {}) }, select: { id: true },
      });
      if (other) bad(slot, "ไฟล์นี้ถูกใช้โดยสื่ออื่นแล้ว");
    }
  }
  if (!web && input.landPath && input.landPath === input.portPath) bad("file", "ไฟล์เดียวกันใส่ได้ช่องเดียว (แนวนอนหรือแนวตั้ง)");
  // ภาพย่อเป็นของประกอบ — path ไม่ถูกต้องแค่ทิ้ง ไม่ทำให้ลงสื่อไม่ได้
  const thumbPath = !web && input.thumbPath && isThumbPath(input.thumbPath, MEDIA_PREFIX) ? input.thumbPath : null;
  if (input.siteIds?.some((x) => !isPosId(x))) bad("targets", "มีสาขาที่ไม่ถูกต้อง");
  if (input.screenIds?.some((x) => !isPosId(x))) bad("targets", "มีจอที่ไม่ถูกต้อง");
  if (Object.keys(fe).length) return { error: fail("ยังกรอกไม่ครบ", fe) };

  // ปลายทาง
  let targetRows: { siteId: number | null; screenId: number | null }[] = [];
  if (input.targetMode === "sites") {
    const ids = [...new Set(input.siteIds)];
    const n = await prisma.site.count({ where: { id: { in: ids }, kind: "branch" } });
    if (n !== ids.length) return { error: fail("ยังกรอกไม่ครบ", { targets: "มีสาขาที่ไม่ถูกต้อง" }) };
    targetRows = ids.map((siteId) => ({ siteId, screenId: null }));
  } else if (input.targetMode === "screens") {
    const ids = [...new Set(input.screenIds)];
    const n = await prisma.signageScreen.count({ where: { id: { in: ids }, deletedAt: null } });
    if (n !== ids.length) return { error: fail("ยังกรอกไม่ครบ", { targets: "มีจอที่ไม่ถูกต้อง" }) };
    targetRows = ids.map((screenId) => ({ screenId, siteId: null }));
  }

  // วิดีโอ: ความยาวมาจาก meta ของไฟล์ (เอาค่ามากสุดของสองแนว); รูป/เว็บ: ตามที่กรอก (null = ค้างไว้)
  let durationSec = input.durationSec;
  let repeatCount = 1; // รูป/เว็บไม่มีรอบ
  if (!web) {
    const vids = [input.landMeta, input.portMeta].flatMap((m, i) => (m && (i === 0 ? input.landPath : input.portPath) && m.mime === "video/mp4" && m.durationSec ? [m.durationSec] : []));
    if (vids.length) {
      durationSec = Math.ceil(Math.max(...vids));
      repeatCount = input.repeatCount ?? 1;
    }
  }
  const metaJson = (m: FileMeta | undefined, path: string | undefined) =>
    path && m ? ({ width: m.width, height: m.height, bytes: m.bytes, durationSec: m.durationSec, mime: m.mime } as Prisma.InputJsonValue) : Prisma.DbNull;

  return {
    data: {
      name: input.name.trim(), kind: input.kind,
      landPath: web ? null : input.landPath || null, portPath: web ? null : input.portPath || null,
      landMeta: web ? Prisma.DbNull : metaJson(input.landMeta, input.landPath),
      portMeta: web ? Prisma.DbNull : metaJson(input.portMeta, input.portPath),
      url: input.kind === "web" ? (input.url ?? "").trim() : null,
      durationSec, repeatCount, thumbPath,
      letterbox: !web && !!input.letterbox && !input.landPath !== !input.portPath,
      crossFit: isCrossFit(input.crossFit) ? input.crossFit : "contain",
      // validateMediaInput ตรวจแล้ว · parse ซ้ำเพื่อเก็บเฉพาะฟิลด์ที่รู้จัก (กันข้อมูลแปลกปลอมจาก client)
      schedule: (parseSchedule(input.schedule) as Prisma.InputJsonValue | null) ?? Prisma.DbNull,
      startsOn: isoToDate(input.startsOn), endsOn: input.endsOn ? isoToDate(input.endsOn) : null,
      targetMode: input.targetMode, targetRows,
      // validateMediaInput ตรวจแล้ว · parse เก็บเฉพาะฟิลด์ที่รู้จัก (ห้ามเก็บค่าดิบจาก client)
      doc: (doc as unknown as Prisma.InputJsonValue | null) ?? Prisma.DbNull, docPaths: docPaths(doc),
    },
  };
}

export async function createMedia(input: MediaInput): Promise<Result> {
  try {
    const { email } = await requireCap("signage:create");
    const prep = await prepareMedia(input, null);
    if ("error" in prep) return prep.error;
    const { targetRows, docPaths: _dp, ...d } = prep.data;
    const max = await prisma.signageMedia.aggregate({ where: { deletedAt: null }, _max: { sortOrder: true } });
    const m = await prisma.signageMedia.create({
      data: { ...d, sortOrder: (max._max.sortOrder ?? 0) + 1, createdByEmail: email, targets: { create: targetRows } },
      select: { id: true, name: true },
    });
    await logAudit({ entity: "signage_media", entityId: m.id, entityRef: m.name, action: "create", byEmail: email, summary: `เพิ่มสื่อ "${m.name}"` });
    publish();
    return { ok: true, id: m.id };
  } catch (e) {
    return fail(msg(e));
  }
}

export async function updateMedia(id: number, input: MediaInput): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบสื่อ");
    const cur = await prisma.signageMedia.findFirst({ where: { id, deletedAt: null }, select: { landPath: true, portPath: true, thumbPath: true, doc: true } });
    if (!cur) return fail("ไม่พบสื่อ");
    const prep = await prepareMedia(input, id);
    if ("error" in prep) return prep.error;
    const { targetRows, docPaths: newDocPaths, ...d } = prep.data;
    await prisma.$transaction([
      prisma.signageMediaTarget.deleteMany({ where: { mediaId: id } }),
      prisma.signageMedia.update({ where: { id }, data: { ...d, targets: { create: targetRows } } }),
    ]);
    // ไฟล์ที่ถูกแทนที่/เอาออก ลบจาก Storage (หลัง DB สำเร็จ)
    // ไฟล์ที่ย้ายข้ามช่องยังถูกใช้อยู่ ห้ามลบ · รูปในสไลด์ที่เอาออกลบด้วย
    await removeObjects(oldPathsToDelete({ ...cur, docPaths: docPaths(parseSlideDoc(cur.doc)) }, { ...d, docPaths: newDocPaths }));
    await logAudit({ entity: "signage_media", entityId: id, entityRef: d.name, action: "update", byEmail: email, summary: `แก้ไขสื่อ "${d.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

export async function reorderMedia(ids: number[]): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!Array.isArray(ids) || ids.some((i) => !isPosId(i)) || new Set(ids).size !== ids.length) return fail("ลำดับไม่ถูกต้อง");
    const rows = await prisma.signageMedia.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true } });
    if (rows.length !== ids.length) return fail("มีสื่อที่ไม่พบ");
    await prisma.$transaction(ids.map((mid, i) => prisma.signageMedia.update({ where: { id: mid }, data: { sortOrder: i + 1 } })));
    await logAudit({ entity: "signage_media", entityId: null, entityRef: "reorder", action: "update", byEmail: email, summary: `จัดลำดับสื่อใหม่ ${ids.length} รายการ` });
    publish();
    return { ok: true };
  } catch (e) {
    return fail(msg(e));
  }
}

/** หยุดสื่อ: endsOn = เมื่อวาน (วันไทย) + เขียนประวัติ — ไฟล์ใน Storage ลบทีหลังโดยงานรายวัน ไม่ลบที่นี่ */
export async function stopMedia(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบสื่อ");
    const m = await prisma.signageMedia.findFirst({ where: { id, deletedAt: null }, include: { targets: true } });
    if (!m) return fail("ไม่พบสื่อ");
    const today = thTodayDate();
    const yesterday = new Date(today.getTime() - 86_400_000);
    if (m.endsOn && m.endsOn < today) return fail("สื่อนี้หยุดไปแล้ว");
    // เริ่มวันนี้หรือยังไม่ถึงวันเริ่ม: ตั้ง endsOn = เมื่อวานจะน้อยกว่า startsOn → ลบถาวรพร้อมไฟล์แทน (เหมือน deleteMedia) และไม่เขียนประวัติ
    if (m.startsOn >= today) {
      await prisma.signageMedia.delete({ where: { id } });
      await removeObjects([m.landPath, m.portPath, m.thumbPath, ...docPaths(parseSlideDoc(m.doc))]);
      await logAudit({ entity: "signage_media", entityId: id, entityRef: m.name, action: "delete", byEmail: email, summary: `หยุดสื่อ "${m.name}" ที่ยังไม่เริ่มแสดง (ลบถาวรพร้อมไฟล์)` });
      publish();
      return { ok: true, id };
    }

    // ป้ายปลายทาง + จำนวนจอที่เคยรับสื่อนี้ — ตรรกะอยู่ที่ signage-history.ts (ใช้ร่วมกับงานรายวัน)
    const { targetsLabel, screenCount } = await describeMediaForHistory(m, await loadHistoryScreens());

    await prisma.$transaction([
      prisma.signageMedia.update({ where: { id }, data: { endsOn: yesterday } }),
      prisma.signageHistory.create({
        data: { name: m.name, kind: m.kind, startsOn: m.startsOn, endsOn: yesterday, targetsLabel, screenCount },
      }),
    ]);
    await logAudit({ entity: "signage_media", entityId: id, entityRef: m.name, action: "update", byEmail: email, summary: `หยุดสื่อ "${m.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

export async function deleteMedia(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:delete");
    if (!isPosId(id)) return fail("ไม่พบสื่อ");
    const m = await prisma.signageMedia.findFirst({ where: { id, deletedAt: null }, select: { name: true, landPath: true, portPath: true, thumbPath: true, doc: true } });
    if (!m) return fail("ไม่พบสื่อ");
    // ลบถาวรทันที ไม่ผ่านถังขยะ (ผู้ใช้สั่ง 2569-11-06 — คลิปขนาดใหญ่ค้างใน Storage จนพื้นที่เต็ม) · เป้าหมายจอลบตาม cascade
    // ประกาศด่วนที่อ้างสื่อนี้: mediaId เป็น null (SetNull) แล้ว buildManifest ข้ามเอง เหมือนตอนสื่อถูก soft delete
    // รายงานการออกอากาศยังนับยอดเดิมได้ แต่ชื่อขึ้นเป็น "สื่อที่ลบแล้ว #id" (missingMediaName ใน play-report.pure.ts)
    // ลบไฟล์หลังลบแถวสำเร็จ — ลบไฟล์พลาดกลายเป็นไฟล์กำพร้า งานรายวันเก็บให้ทีหลัง (signage-daily.ts ข้อ 4)
    await prisma.signageMedia.delete({ where: { id } });
    await removeObjects([m.landPath, m.portPath, m.thumbPath, ...docPaths(parseSlideDoc(m.doc))]);
    await logAudit({ entity: "signage_media", entityId: id, entityRef: m.name, action: "delete", byEmail: email, summary: `ลบสื่อ "${m.name}" ถาวรพร้อมไฟล์` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

// ─── เวลาเปิด-ปิด และโลโก้สาขา ─────────────────────────────────────────────────
export async function saveSiteConfig(siteId: number, input: { open: string; close: string; days: number[] }): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!(await assertBranchSite(siteId))) return fail("ไม่พบสาขา");
    const fe = validateHours(input);
    if (Object.keys(fe).length) return fail("ยังกรอกไม่ครบ", fe);
    const days = [...new Set(input.days)].sort((a, b) => a - b);
    await prisma.signageSiteConfig.upsert({
      where: { siteId },
      create: { siteId, open: input.open, close: input.close, days },
      update: { open: input.open, close: input.close, days },
    });
    await logAudit({ entity: "signage_site", entityId: siteId, entityRef: `site ${siteId}`, action: "update", byEmail: email, summary: `ตั้งเวลาเปิด-ปิดจอ ${input.open}–${input.close}` });
    publish();
    return { ok: true, id: siteId };
  } catch (e) {
    return fail(msg(e));
  }
}

/** ตั๋วอัปโหลดโลโก้สาขา (jpg/png) — mime/fileName ไม่ส่ง = png */
export async function createLogoUploadTicket(siteId: number, fileName?: string, mime?: string): Promise<Ticket> {
  try {
    await requireCap("signage:update");
    if (!(await assertBranchSite(siteId))) return { ok: false, error: "ไม่พบสาขา" };
    const mt = mime ?? "image/png";
    if (!(LOGO_MIMES as readonly string[]).includes(mt)) return { ok: false, error: "โลโก้รองรับเฉพาะ JPG, PNG" };
    if (fileName && !MIME_EXT[mt].includes(fileExt(fileName))) return { ok: false, error: "นามสกุลไฟล์ไม่ตรงกับชนิดไฟล์" };
    return await signedTicket(`signage/logos/${siteId}-${Date.now()}-${randId()}.${EXT_FOR_MIME[mt]}`);
  } catch (e) {
    return { ok: false, error: msg(e) };
  }
}

export async function setSiteLogo(siteId: number, path: string | null): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!(await assertBranchSite(siteId))) return fail("ไม่พบสาขา");
    if (path !== null && (!isSafeStoragePath(path, `signage/logos/${siteId}-`) || !["jpg", "png"].includes(fileExt(path)))) {
      return fail("path โลโก้ไม่ถูกต้อง");
    }
    const cur = await prisma.signageSiteConfig.findUnique({ where: { siteId }, select: { idleLogoPath: true } });
    await prisma.signageSiteConfig.upsert({
      where: { siteId }, create: { siteId, idleLogoPath: path }, update: { idleLogoPath: path },
    });
    if (cur?.idleLogoPath && cur.idleLogoPath !== path) await removeObjects([cur.idleLogoPath]);
    await logAudit({ entity: "signage_site", entityId: siteId, entityRef: `site ${siteId}`, action: "update", byEmail: email, summary: path ? "เปลี่ยนโลโก้จอว่าง" : "ลบโลโก้จอว่าง" });
    publish();
    return { ok: true, id: siteId };
  } catch (e) {
    return fail(msg(e));
  }
}

// ─── โหมดแขก (preset / override) ───────────────────────────────────────────────
export async function savePreset(input: {
  id?: number; name: string; items: { screenId: number; url: string }[]; defaultMinutes: number;
}): Promise<Result> {
  try {
    const { email } = await requireCap(input.id ? "signage:update" : "signage:create");
    if (input.id !== undefined && !isPosId(input.id)) return fail("ไม่พบชุดนี้");
    const fe: Record<string, string> = {};
    const name = (input.name ?? "").trim();
    if (!name) fe.name = "ใส่ชื่อชุด";
    else if (name.length > 80) fe.name = "ชื่อยาวเกิน 80 ตัวอักษร";
    if (!Number.isInteger(input.defaultMinutes) || input.defaultMinutes < 1 || input.defaultMinutes > 1440) {
      fe.defaultMinutes = "ระยะเวลาต้องเป็นนาที 1–1440";
    }
    const items = Array.isArray(input.items) ? input.items : [];
    if (items.length === 0) fe.items = "เลือกจออย่างน้อย 1 จอ";
    else if (items.some((i) => !isPosId(i.screenId))) fe.items = "มีจอที่ไม่ถูกต้อง";
    else if (new Set(items.map((i) => i.screenId)).size !== items.length) fe.items = "เลือกจอซ้ำกัน";
    else if (items.some((i) => !isHttpsUrl((i.url ?? "").trim()))) fe.items = "ลิงก์ทุกจอต้องขึ้นต้นด้วย https://";
    else {
      const n = await prisma.signageScreen.count({ where: { id: { in: items.map((i) => i.screenId) }, deletedAt: null } });
      if (n !== items.length) fe.items = "มีจอที่ไม่ถูกต้อง";
    }
    if (Object.keys(fe).length) return fail("ยังกรอกไม่ครบ", fe);

    const data = { name, items: items.map((i) => ({ screenId: i.screenId, url: i.url.trim() })), defaultMinutes: input.defaultMinutes };
    let id: number;
    if (input.id) {
      const cur = await prisma.signagePreset.findUnique({ where: { id: input.id }, select: { id: true } });
      if (!cur) return fail("ไม่พบชุดนี้");
      await prisma.signagePreset.update({ where: { id: input.id }, data });
      id = input.id;
    } else {
      id = (await prisma.signagePreset.create({ data, select: { id: true } })).id;
    }
    await logAudit({ entity: "signage_preset", entityId: id, entityRef: name, action: input.id ? "update" : "create", byEmail: email, summary: `${input.id ? "แก้ไข" : "สร้าง"}ชุดโหมดแขก "${name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

/**
 * เริ่มโหมดแขก — จบ override ที่ยังมีผลอยู่ก่อน แล้วคำนวณเวลาสิ้นสุดจากเวลาทำการของ "จอแรกในชุด"
 * (hoursOverride ของจอ → ตารางของสาขา → ค่าเริ่มต้น) ใช้กับตัวเลือก "ถึงปิดทำการ"
 */
export async function startOverride(presetId: number, choice: "30" | "120" | "eod" | "manual"): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(presetId)) return fail("ไม่พบชุดนี้");
    if (!["30", "120", "eod", "manual"].includes(choice)) return fail("ตัวเลือกเวลาไม่ถูกต้อง", { choice: "ตัวเลือกเวลาไม่ถูกต้อง" });
    const preset = await prisma.signagePreset.findUnique({ where: { id: presetId } });
    if (!preset) return fail("ไม่พบชุดนี้");

    const items = Array.isArray(preset.items) ? (preset.items as { screenId?: unknown }[]) : [];
    const firstId = Number(items[0]?.screenId);
    const first = Number.isInteger(firstId)
      ? await prisma.signageScreen.findFirst({ where: { id: firstId, deletedAt: null }, select: { siteId: true, hoursOverride: true } })
      : null;
    if (!first) return fail("ชุดนี้ไม่มีจอที่ใช้ได้");
    const cfg = await prisma.signageSiteConfig.findUnique({ where: { siteId: first.siteId } });
    const hours = resolveHours(first.hoursOverride, cfg);

    const now = new Date();
    const endsAt = overrideEndsAt(choice, now, hours);
    if (endsAt && endsAt <= now) return fail("เลยเวลาปิดทำการของวันนี้แล้ว", { choice: "เลยเวลาปิดทำการของวันนี้แล้ว" });

    const o = await prisma.$transaction(async (tx) => {
      await tx.signageOverride.updateMany({ where: activeOverrideFilter(now), data: { endedAt: now } });
      return tx.signageOverride.create({ data: { presetId, startedAt: now, endsAt, startedByEmail: email }, select: { id: true } });
    });
    await logAudit({ entity: "signage_override", entityId: o.id, entityRef: preset.name, action: "create", byEmail: email, summary: `เริ่มโหมดแขก "${preset.name}"` });
    publish();
    return { ok: true, id: o.id };
  } catch (e) {
    return fail(msg(e));
  }
}

export async function endOverride(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบโหมดแขก");
    const o = await prisma.signageOverride.findUnique({ where: { id }, include: { preset: { select: { name: true } } } });
    if (!o) return fail("ไม่พบโหมดแขก");
    if (o.endedAt) return fail("โหมดแขกนี้จบไปแล้ว");
    await prisma.signageOverride.update({ where: { id }, data: { endedAt: new Date() } });
    await logAudit({ entity: "signage_override", entityId: id, entityRef: o.preset.name, action: "update", byEmail: email, summary: `จบโหมดแขก "${o.preset.name}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

// ─── ประกาศด่วน (ชุด B) ─────────────────────────────────────────────────────────
// ตรรกะช่วงเวลา/ปลายทาง/ตรวจอินพุตอยู่ที่ broadcast.pure.ts · หน้าเล่นตัดสินเวลาเอง (manifest ส่งประกาศที่มีผล/จะเริ่ม)

/** ตรวจ + เตรียมข้อมูลประกาศ — "ถึงสิ้นเวลาทำการ" ใช้เวลาปิดช้าสุดของจอในปลายทาง */
async function prepareBroadcast(input: BroadcastInputLike): Promise<{ error: Result } | { data: {
  title: string; doc: Prisma.InputJsonValue | typeof Prisma.DbNull; docPaths: string[]; mediaId: number | null;
  targetMode: string; siteIds: number[]; screenIds: number[]; startsAt: Date; endsAt: Date | null;
} }> {
  const now = new Date();
  const fe = validateBroadcastInput(input, now.getTime());
  if (input.siteIds?.some((x) => !isPosId(x))) fe.targets = "มีสาขาที่ไม่ถูกต้อง";
  if (input.screenIds?.some((x) => !isPosId(x))) fe.targets = "มีจอที่ไม่ถูกต้อง";
  if (Object.keys(fe).length) return { error: fail("ยังกรอกไม่ครบ", fe) };

  const siteIds = input.targetMode === "sites" ? [...new Set(input.siteIds)] : [];
  const screenIds = input.targetMode === "screens" ? [...new Set(input.screenIds)] : [];
  if (siteIds.length && (await prisma.site.count({ where: { id: { in: siteIds }, kind: "branch" } })) !== siteIds.length) {
    return { error: fail("ยังกรอกไม่ครบ", { targets: "มีสาขาที่ไม่ถูกต้อง" }) };
  }
  if (screenIds.length && (await prisma.signageScreen.count({ where: { id: { in: screenIds }, deletedAt: null } })) !== screenIds.length) {
    return { error: fail("ยังกรอกไม่ครบ", { targets: "มีจอที่ไม่ถูกต้อง" }) };
  }
  const mediaId = input.mediaId ?? null;
  const media = mediaId === null ? null : await prisma.signageMedia.findFirst({ where: { id: mediaId, deletedAt: null }, select: { kind: true, landPath: true, portPath: true, letterbox: true } });
  if (mediaId !== null && !media) return { error: fail("ยังกรอกไม่ครบ", { content: "ไม่พบสื่อที่เลือก" }) };
  const doc = mediaId === null ? parseSlideDoc(input.doc) : null;

  // เวลาปิดช้าสุดของจอในปลายทาง (ทับเฉพาะจอ → ของสาขา → ค่าเริ่มต้น)
  const screens = await prisma.signageScreen.findMany({ where: { deletedAt: null }, select: { id: true, siteId: true, hoursOverride: true, orientation: true } });
  // สื่อไฟล์แนวเดียว: จอแนวตรงข้ามในปลายทางจะไม่ขึ้นประกาศ — ไม่ให้ประกาศ "บน N จอ" ทั้งที่บางจอเงียบ
  if (media) {
    const inTarget = screens.filter((s) => broadcastTargetsScreen({ targetMode: input.targetMode, siteIds, screenIds }, s));
    const gap = broadcastOrientationGap({ kind: media.kind, hasLand: !!media.landPath || (media.letterbox && !!media.portPath), hasPort: !!media.portPath || (media.letterbox && !!media.landPath) },
      inTarget.map((s) => ({ orientation: s.orientation as "land" | "port_right" | "port_left" })));
    if (gap > 0) return { error: fail("ยังกรอกไม่ครบ", { content: `สื่อนี้ไม่มีไฟล์แนว${media.landPath ? "ตั้ง" : "นอน"} — ${gap} จอในปลายทางจะไม่ขึ้นประกาศ เลือกสื่ออื่น พิมพ์ข้อความแทน หรือเลือกเฉพาะจอที่ตรงแนว` }) };
  }
  const cfgs = new Map((await prisma.signageSiteConfig.findMany()).map((c) => [c.siteId, c]));
  const hours = screens
    .filter((s) => broadcastTargetsScreen({ targetMode: input.targetMode, siteIds, screenIds }, s))
    .map((s) => resolveHours(s.hoursOverride, cfgs.get(s.siteId)))
    .reduce<Hours | null>((best, h) => (!best || h.close > best.close ? h : best), null) ?? resolveHours(null, null);
  const win = broadcastWindow(input.when, now, hours, input.when === "custom" ? { startsAt: input.startsAt!, endsAt: input.endsAt || null } : undefined);

  return {
    data: {
      title: input.title.trim(), mediaId, targetMode: input.targetMode, siteIds, screenIds,
      doc: (doc as unknown as Prisma.InputJsonValue | null) ?? Prisma.DbNull, docPaths: docPaths(doc),
      startsAt: win.startsAt, endsAt: win.endsAt,
    },
  };
}

export async function createBroadcast(input: BroadcastInputLike): Promise<Result> {
  try {
    const { email } = await requireCap("signage:create");
    const prep = await prepareBroadcast(input);
    if ("error" in prep) return prep.error;
    const { docPaths: _dp, ...d } = prep.data;
    const b = await prisma.signageBroadcast.create({ data: { ...d, createdByEmail: email }, select: { id: true, title: true } });
    await logAudit({ entity: "signage_broadcast", entityId: b.id, entityRef: b.title, action: "create", byEmail: email, summary: `ประกาศด่วน "${b.title}"` });
    publish();
    return { ok: true, id: b.id };
  } catch (e) {
    return fail(msg(e));
  }
}

export async function updateBroadcast(id: number, input: BroadcastInputLike): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบประกาศ");
    const cur = await prisma.signageBroadcast.findUnique({ where: { id }, select: { doc: true, endedAt: true, endsAt: true } });
    if (!cur) return fail("ไม่พบประกาศ");
    if (cur.endedAt || (cur.endsAt && cur.endsAt <= new Date())) return fail("ประกาศนี้จบไปแล้ว");
    const prep = await prepareBroadcast(input);
    if ("error" in prep) return prep.error;
    const { docPaths: newPaths, ...d } = prep.data;
    await prisma.signageBroadcast.update({ where: { id }, data: d });
    const keep = new Set(newPaths);
    await removeObjects(docPaths(parseSlideDoc(cur.doc)).filter((p) => !keep.has(p)));
    await logAudit({ entity: "signage_broadcast", entityId: id, entityRef: d.title, action: "update", byEmail: email, summary: `แก้ไขประกาศด่วน "${d.title}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}

/** ปิดประกาศ (จอกลับไปทำตามเดิม) — ประกาศที่ยังไม่เริ่มก็ปิดได้ (ยกเลิก) */
export async function endBroadcast(id: number): Promise<Result> {
  try {
    const { email } = await requireCap("signage:update");
    if (!isPosId(id)) return fail("ไม่พบประกาศ");
    const b = await prisma.signageBroadcast.findUnique({ where: { id }, select: { title: true, endedAt: true, endsAt: true } });
    if (!b) return fail("ไม่พบประกาศ");
    const now = new Date();
    if (b.endedAt || (b.endsAt && b.endsAt <= now)) return fail("ประกาศนี้จบไปแล้ว");
    await prisma.signageBroadcast.update({ where: { id }, data: { endedAt: now } });
    await logAudit({ entity: "signage_broadcast", entityId: id, entityRef: b.title, action: "update", byEmail: email, summary: `ปิดประกาศด่วน "${b.title}"` });
    publish();
    return { ok: true, id };
  } catch (e) {
    return fail(msg(e));
  }
}
