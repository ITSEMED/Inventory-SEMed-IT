"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { decrypt, encrypt } from "@/lib/crypto";
import { parseDateInput, thTodayDate } from "@/lib/utils";
import { ipv4FormatError } from "@/lib/assets/ip-format";
import { LOGIN_DEVICE_CATEGORY_CODES, isWifiSecurity } from "@/lib/network/wifi.pure";
import { requireCap } from "./_session";
import { logAudit } from "./audit";

/**
 * WiFi และรหัสอุปกรณ์ (/network/wifi) — หน้าจอ: components/network/nx-wifi-keys.tsx · ข้อมูลหน้า: lib/network/wifi-load.ts
 * รหัสผ่านไม่เคยถูกส่งลง client ตอนโหลดหน้า — ดึงทีละรายการผ่าน revealWifiPassword (ลง audit ทุกครั้ง)
 * รหัสเข้าอุปกรณ์เก็บในช่องเดิม AssetNetworkDetail.loginUser/loginPassEnc (ดูผ่าน revealNetworkLogin ใน secrets.ts)
 */

type Result = { ok: boolean; error?: string; id?: number };
const PATH = "/network/wifi";
const ENTITY = "wifi_network";

export type WifiInput = {
  siteId: number;
  ssid: string;
  security: string;
  /** undefined = ไม่แก้รหัสเดิม · "" = ล้างรหัส */
  password?: string;
  hidden: boolean;
  isGuest: boolean;
  note: string | null;
  /** yyyy-mm-dd หรือ "" — ถ้ารหัสเปลี่ยนแต่ผู้ใช้ไม่ได้แก้วันที่ ระบบตั้งเป็นวันนี้ให้ */
  passwordChangedAt: string;
};

function validate(i: WifiInput): string | null {
  if (!i.ssid.trim()) return "กรุณากรอกชื่อวง (SSID)";
  if (i.ssid.trim().length > 32) return "ชื่อวง WiFi ยาวได้ไม่เกิน 32 ตัวอักษร";
  if (!isWifiSecurity(i.security)) return "ชนิดความปลอดภัยไม่ถูกต้อง";
  if (i.security !== "OPEN" && i.password !== undefined && i.password.length > 0 && i.password.length < 8) return "รหัส WiFi ต้องยาวอย่างน้อย 8 ตัวอักษร";
  if (i.security !== "OPEN" && i.password !== undefined && i.password.length > 63) return "รหัส WiFi ยาวได้ไม่เกิน 63 ตัวอักษร";
  return null;
}

async function siteIsBranch(siteId: number): Promise<boolean> {
  const s = await prisma.site.findUnique({ where: { id: siteId }, select: { kind: true } });
  return s?.kind === "branch";
}

const dupMessage = (e: unknown) =>
  (e as { code?: string }).code === "P2002" ? "สาขานี้มีวงชื่อนี้อยู่แล้ว" : (e as Error).message;

export async function createWifiNetwork(input: WifiInput): Promise<Result> {
  try {
    const op = await requireCap("network:create");
    const err = validate(input);
    if (err) return { ok: false, error: err };
    if (!(await siteIsBranch(input.siteId))) return { ok: false, error: "กรุณาเลือกสาขา" };
    const open = input.security === "OPEN";
    if (!open && !input.password) return { ok: false, error: "กรุณากรอกรหัส WiFi (หรือเลือก \"ไม่มีรหัส\")" };
    const row = await prisma.wifiNetwork.create({
      data: {
        siteId: input.siteId, ssid: input.ssid.trim(), security: input.security,
        passwordEnc: open ? null : encrypt(input.password ?? ""),
        hidden: input.hidden, isGuest: input.isGuest, note: input.note?.trim() || null,
        passwordChangedAt: parseDateInput(input.passwordChangedAt) ?? thTodayDate(),
      },
    });
    await logAudit({ entity: ENTITY, entityId: row.id, entityRef: row.ssid, action: "create", byEmail: op.email, summary: `เพิ่มวง WiFi ${row.ssid}` });
    revalidatePath(PATH);
    return { ok: true, id: row.id };
  } catch (e) {
    return { ok: false, error: dupMessage(e) };
  }
}

export async function updateWifiNetwork(id: number, input: WifiInput): Promise<Result> {
  try {
    const op = await requireCap("network:update");
    const err = validate(input);
    if (err) return { ok: false, error: err };
    if (!(await siteIsBranch(input.siteId))) return { ok: false, error: "กรุณาเลือกสาขา" };
    const before = await prisma.wifiNetwork.findUnique({ where: { id } });
    if (!before) return { ok: false, error: "ไม่พบวงนี้ (อาจถูกลบไปแล้ว)" };
    const open = input.security === "OPEN";
    const oldPw = decrypt(before.passwordEnc) ?? "";
    const newPw = open ? "" : input.password === undefined ? oldPw : input.password;
    if (!open && !newPw) return { ok: false, error: "กรุณากรอกรหัส WiFi (หรือเลือก \"ไม่มีรหัส\")" };
    const pwChanged = newPw !== oldPw;
    const beforeDate = before.passwordChangedAt?.toISOString().slice(0, 10) ?? "";
    // รหัสเปลี่ยนแต่ไม่ได้แก้ช่องวันที่ = เพิ่งเปลี่ยนวันนี้
    const changedAt = pwChanged && input.passwordChangedAt === beforeDate ? thTodayDate() : parseDateInput(input.passwordChangedAt);
    await prisma.wifiNetwork.update({
      where: { id },
      data: {
        siteId: input.siteId, ssid: input.ssid.trim(), security: input.security,
        passwordEnc: newPw ? encrypt(newPw) : null,
        hidden: input.hidden, isGuest: input.isGuest, note: input.note?.trim() || null, passwordChangedAt: changedAt,
      },
    });
    await logAudit({
      entity: ENTITY, entityId: id, entityRef: input.ssid.trim(), action: "update", byEmail: op.email,
      summary: pwChanged ? `เปลี่ยนรหัสวง WiFi ${input.ssid.trim()}` : `แก้ไขข้อมูลวง WiFi ${input.ssid.trim()}`,
    });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: dupMessage(e) };
  }
}

/** ลบจริง — วงไม่มีอะไรผูกอยู่ ประวัติยังอยู่ใน audit log */
export async function deleteWifiNetwork(id: number): Promise<Result> {
  try {
    const op = await requireCap("network:delete");
    const row = await prisma.wifiNetwork.delete({ where: { id } });
    await logAudit({ entity: ENTITY, entityId: id, entityRef: row.ssid, action: "delete", byEmail: op.email, summary: `ลบวง WiFi ${row.ssid}` });
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const REVEAL_SUMMARY = { view: "ดูรหัส", copy: "คัดลอกรหัส", qr: "เปิด QR ของ" } as const;

/** ถอดรหัส WiFi ทีละวง — ลง audit ทุกครั้งพร้อมบอกว่าดู/คัดลอก/เปิด QR */
export async function revealWifiPassword(id: number, purpose: keyof typeof REVEAL_SUMMARY): Promise<{ ok: boolean; value?: string; error?: string }> {
  try {
    const op = await requireCap("secret:reveal");
    if (!(purpose in REVEAL_SUMMARY)) return { ok: false, error: "คำขอไม่ถูกต้อง" };
    const row = await prisma.wifiNetwork.findUnique({ where: { id }, select: { ssid: true, passwordEnc: true } });
    if (!row) return { ok: false, error: "ไม่พบวงนี้" };
    await logAudit({ entity: ENTITY, entityId: id, entityRef: row.ssid, action: "view", byEmail: op.email, summary: `${REVEAL_SUMMARY[purpose]} วง WiFi ${row.ssid}` });
    return { ok: true, value: decrypt(row.passwordEnc) ?? "" };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type CredentialEvent = { action: string; summary: string; byEmail: string | null; at: string };

/** ประวัติการดู/เปลี่ยนรหัสของรายการเดียว (ล่าสุด 8 รายการ) — อุปกรณ์กรองเฉพาะแถว audit ที่เกี่ยวกับรหัส */
export async function getCredentialHistory(kind: "wifi" | "device", id: number): Promise<{ ok: boolean; events?: CredentialEvent[]; error?: string }> {
  try {
    await requireCap("network:view");
    const rows = await prisma.auditLog.findMany({
      where: kind === "wifi"
        ? { entity: ENTITY, entityId: id }
        : { entity: "asset", entityId: id, OR: [{ summary: { contains: "รหัสล็อกอิน" } }, { summary: { contains: "รหัสเข้าอุปกรณ์" } }] },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { action: true, summary: true, byEmail: true, createdAt: true },
    });
    return { ok: true, events: rows.map((r) => ({ action: r.action, summary: r.summary ?? "", byEmail: r.byEmail, at: r.createdAt.toISOString() })) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * บันทึก user/รหัสเข้าอุปกรณ์ทีละหลายเครื่อง (เช่น AP รุ่นเดียวกันทั้งสาขาที่ตั้งผ่าน controller เดียว)
 * เขียนช่องเดิม AssetNetworkDetail — แก้ที่นี่หรือที่หน้าอุปกรณ์เป็นค่าเดียวกัน · password "" = ใช้รหัสเดิม
 * ipAddress ใช้กับเครื่องแรกเครื่องเดียว และต้องไม่ชนเครื่องอื่น
 */
export async function saveDeviceLogins(input: { assetIds: number[]; loginUser: string; password: string; ipAddress?: string }): Promise<Result & { count?: number }> {
  try {
    const op = await requireCap("asset:update");
    const ids = [...new Set(input.assetIds)].filter((n) => Number.isInteger(n));
    if (!ids.length) return { ok: false, error: "ไม่ได้เลือกอุปกรณ์" };
    if (ids.length > 200) return { ok: false, error: "เลือกอุปกรณ์ได้ครั้งละไม่เกิน 200 เครื่อง" };
    const user = input.loginUser.trim();
    if (!user) return { ok: false, error: "กรุณากรอกชื่อผู้ใช้" };
    if (user.length > 60) return { ok: false, error: "ชื่อผู้ใช้ยาวได้ไม่เกิน 60 ตัวอักษร" };
    const assets = await prisma.asset.findMany({
      where: { id: { in: ids }, category: { code: { in: [...LOGIN_DEVICE_CATEGORY_CODES] } } },
      select: { id: true, assetId: true, networkDetails: { select: { loginPassEnc: true } } },
    });
    if (assets.length !== ids.length) return { ok: false, error: "มีอุปกรณ์ที่ไม่ใช่หมวดเครือข่ายหรือไม่พบในทะเบียน" };
    if (!input.password && assets.some((a) => !a.networkDetails?.loginPassEnc)) return { ok: false, error: "กรุณากรอกรหัสผ่าน (บางเครื่องยังไม่มีรหัสเดิม)" };

    const ip = input.ipAddress?.trim();
    if (ip) {
      const fmt = ipv4FormatError(ip);
      if (fmt) return { ok: false, error: fmt };
      const clash = await prisma.assetNetworkDetail.findFirst({ where: { ipAddress: ip, assetId: { not: ids[0] } }, select: { asset: { select: { assetId: true } } } });
      if (clash) return { ok: false, error: `IP ${ip} ซ้ำกับอุปกรณ์ ${clash.asset.assetId}` };
    }

    const passEnc = input.password ? encrypt(input.password) : undefined;
    await prisma.$transaction(async (tx) => {
      for (const a of assets) {
        const data = { loginUser: user, ...(passEnc ? { loginPassEnc: passEnc } : {}), ...(ip && a.id === ids[0] ? { ipAddress: ip } : {}) };
        await tx.assetNetworkDetail.upsert({ where: { assetId: a.id }, create: { assetId: a.id, ...data }, update: data });
      }
    }, { timeout: 60_000, maxWait: 15_000 });
    for (const a of assets) {
      await logAudit({
        entity: "asset", entityId: a.id, entityRef: a.assetId, action: "update", byEmail: op.email,
        summary: `บันทึกรหัสเข้าอุปกรณ์ (ผู้ใช้ ${user}${passEnc ? "" : " · รหัสเดิม"}${ip && a.id === ids[0] ? ` · IP ${ip}` : ""})${assets.length > 1 ? ` พร้อมกัน ${assets.length} เครื่อง` : ""}`,
      });
    }
    revalidatePath(PATH);
    return { ok: true, count: assets.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
