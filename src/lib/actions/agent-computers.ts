"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";

type Result = { ok: boolean; error?: string };

const SETTINGS_PATH = "/agent-computers/settings";

export async function addBlacklistEntry(keyword: string, category?: string): Promise<Result> {
  try {
    await requireCap("agent:write");
    const clean = keyword.trim().toLowerCase();
    if (!clean) return { ok: false, error: "กรุณาระบุคำค้น" };
    await prisma.softwareBlacklistEntry.upsert({
      where: { keyword: clean },
      update: { isActive: true, category: category?.trim() || undefined },
      create: { keyword: clean, category: category?.trim() || null },
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function toggleBlacklistEntry(id: number, isActive: boolean): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.softwareBlacklistEntry.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeBlacklistEntry(id: number): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.softwareBlacklistEntry.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function addEdrProductName(keyword: string): Promise<Result> {
  try {
    await requireCap("agent:write");
    const clean = keyword.trim().toLowerCase();
    if (!clean) return { ok: false, error: "กรุณาระบุชื่อ EDR" };
    await prisma.edrProductName.upsert({
      where: { keyword: clean },
      update: { isActive: true },
      create: { keyword: clean },
    });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function toggleEdrProductName(id: number, isActive: boolean): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.edrProductName.update({ where: { id }, data: { isActive } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function removeEdrProductName(id: number): Promise<Result> {
  try {
    await requireCap("agent:write");
    await prisma.edrProductName.delete({ where: { id } });
    revalidatePath(SETTINGS_PATH);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
