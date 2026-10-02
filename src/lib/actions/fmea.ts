"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { createRcaCase } from "./rca";
import { parseScore, validateFmeaDraft } from "@/lib/rca/fmea.pure";
import { resolveRcaOwner } from "@/lib/rca/resolve-owner";

/**
 * FMEA (RCA เฟส 2) — server actions ใช้สิทธิ์ชุดเดียวกับ RCA (rca:create/update/delete) ไม่เพิ่ม capability ใหม่
 * ทุก export เป็น RPC endpoint → requireCap ก่อนแตะข้อมูลทุกตัว + logAudit ทุก mutation (entity "rca_fmea" — /logs กรอง `rca*` ได้)
 * ตรรกะตรวจ/คำนวณอยู่ที่ src/lib/rca/fmea.pure.ts · ไฟล์ "use server" export ได้เฉพาะ async function
 */

type ActionResult<T extends object = object> = ({ ok: true } & T) | { ok: false; error: string };

export type FmeaInput = {
  system: string;
  failureMode: string;
  effect: string;
  cause?: string | null;
  currentControls?: string | null;
  severity: number;
  occurrence: number;
  detection: number;
  ownerEmail: string;
};

const clean = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);
const revalidateFmea = () => revalidatePath("/rca");

export async function saveFmeaItem(input: FmeaInput, id?: number): Promise<ActionResult<{ id: number }>> {
  try {
    const op = await requireCap(id ? "rca:update" : "rca:create");
    const errors = validateFmeaDraft(input);
    if (Object.keys(errors).length > 0) return { ok: false, error: Object.values(errors)[0] };
    const owner = await resolveRcaOwner(input.ownerEmail);
    if (!owner) return { ok: false, error: "ผู้รับผิดชอบต้องเป็นผู้ใช้ระบบ (เจ้าหน้าที่/แอดมิน) ที่ยังใช้งานอยู่" };
    const data = {
      system: input.system.trim(), failureMode: input.failureMode.trim(), effect: input.effect.trim(),
      cause: clean(input.cause), currentControls: clean(input.currentControls),
      severity: parseScore(input.severity)!, occurrence: parseScore(input.occurrence)!, detection: parseScore(input.detection)!,
      ownerEmail: owner.email,
    };
    if (id) {
      const cur = await prisma.fmeaItem.findUnique({ where: { id }, select: { severity: true, occurrence: true, detection: true } });
      if (!cur) return { ok: false, error: "ไม่พบรายการ FMEA" };
      // คะแนนเดิมเปลี่ยน = การประเมินใหม่เดิมไม่ตรงกับฐานแล้ว → ล้างทิ้ง ไม่ให้โชว์ RPN หลังแก้ที่อ้างฐานเก่า
      const scoresChanged = cur.severity !== data.severity || cur.occurrence !== data.occurrence || cur.detection !== data.detection;
      await prisma.fmeaItem.update({
        where: { id },
        data: { ...data, ...(scoresChanged ? { afterOccurrence: null, afterDetection: null, afterNote: null, reassessedAt: null, reassessedByEmail: null } : {}) },
      });
      await logAudit({ entity: "rca_fmea", entityId: id, entityRef: data.failureMode.slice(0, 80), action: "update", byEmail: op.email, summary: `แก้รายการ FMEA: ${data.failureMode}` });
      revalidateFmea();
      return { ok: true, id };
    }
    const created = await prisma.fmeaItem.create({ data: { ...data, createdByEmail: op.email } });
    await logAudit({ entity: "rca_fmea", entityId: created.id, entityRef: data.failureMode.slice(0, 80), action: "create", byEmail: op.email, summary: `เพิ่มรายการ FMEA: ${data.failureMode} (RPN ${data.severity * data.occurrence * data.detection})` });
    revalidateFmea();
    return { ok: true, id: created.id };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function deleteFmeaItem(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:delete");
    const cur = await prisma.fmeaItem.findUnique({ where: { id }, select: { failureMode: true } });
    if (!cur) return { ok: false, error: "ไม่พบรายการ FMEA" };
    await prisma.fmeaItem.delete({ where: { id } });
    await logAudit({ entity: "rca_fmea", entityId: id, entityRef: cur.failureMode.slice(0, 80), action: "delete", byEmail: op.email, summary: `ลบรายการ FMEA: ${cur.failureMode}` });
    revalidateFmea();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** เปิดเรื่อง RCA จากรายการ FMEA (ใช้ createRcaCase ตัวเดิม) แล้วผูกกลับ — มาตรการ CAPA ของเรื่องนั้นกลายเป็นมาตรการของความเสี่ยงนี้ */
export async function openRcaFromFmea(id: number): Promise<ActionResult<{ caseNo: string }>> {
  try {
    const op = await requireCap("rca:create");
    const item = await prisma.fmeaItem.findUnique({ where: { id } });
    if (!item) return { ok: false, error: "ไม่พบรายการ FMEA" };
    if (item.rcaCaseId) {
      const linked = await prisma.rcaCase.findFirst({ where: { id: item.rcaCaseId, deletedAt: null }, select: { caseNo: true } });
      if (linked) return { ok: false, error: `รายการนี้ผูกกับเรื่อง ${linked.caseNo} แล้ว` };
    }
    const problem = [`ความเสี่ยงจาก FMEA — ระบบ/พื้นที่: ${item.system}`, `โหมดล้มเหลว: ${item.failureMode}`, `ผลกระทบ: ${item.effect}`, item.cause ? `สาเหตุที่คาด: ${item.cause}` : null, `RPN ${item.severity * item.occurrence * item.detection} (S${item.severity} × O${item.occurrence} × D${item.detection})`]
      .filter(Boolean).join("\n");
    const created = await createRcaCase({ title: `FMEA: ${item.failureMode}`.slice(0, 200), problem, ownerEmail: item.ownerEmail });
    if (!created.ok) return created;
    await prisma.fmeaItem.update({ where: { id }, data: { rcaCaseId: created.id } });
    await logAudit({ entity: "rca_fmea", entityId: id, entityRef: item.failureMode.slice(0, 80), action: "update", byEmail: op.email, summary: `เปิดเรื่อง RCA ${created.caseNo} จากรายการ FMEA` });
    revalidateFmea();
    return { ok: true, caseNo: created.caseNo };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** ถอดการผูกกับเรื่อง RCA (กรณีผูกผิดเรื่อง) — ไม่ลบเรื่อง RCA และคะแนนประเมินใหม่ถูกล้าง (อ้างมาตรการของเรื่องเดิม) */
export async function unlinkFmeaRca(id: number): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:update");
    const cur = await prisma.fmeaItem.findUnique({ where: { id }, select: { failureMode: true, rcaCaseId: true } });
    if (!cur) return { ok: false, error: "ไม่พบรายการ FMEA" };
    if (!cur.rcaCaseId) return { ok: true };
    await prisma.fmeaItem.update({ where: { id }, data: { rcaCaseId: null, afterOccurrence: null, afterDetection: null, afterNote: null, reassessedAt: null, reassessedByEmail: null } });
    await logAudit({ entity: "rca_fmea", entityId: id, entityRef: cur.failureMode.slice(0, 80), action: "update", byEmail: op.email, summary: "ถอดการผูกเรื่อง RCA ออกจากรายการ FMEA" });
    revalidateFmea();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * ประเมินใหม่หลังมาตรการ (O และ D ใหม่ — Severity คงเดิม) — ต้องมีมาตรการ CAPA ของเรื่องที่ผูกไว้อย่างน้อย 1 ข้อที่ "ตรวจผลแล้ว"
 * ไม่งั้นจะกรอกคะแนนใหม่ลอย ๆ ให้ RPN ดูดีขึ้นโดยไม่มีหลักฐานว่าทำอะไรไป
 */
export async function reassessFmeaItem(id: number, input: { afterOccurrence: number; afterDetection: number; note?: string | null }): Promise<ActionResult> {
  try {
    const op = await requireCap("rca:update");
    const item = await prisma.fmeaItem.findUnique({ where: { id }, select: { failureMode: true, system: true, effect: true, severity: true, occurrence: true, detection: true, rcaCaseId: true } });
    if (!item) return { ok: false, error: "ไม่พบรายการ FMEA" };
    const errors = validateFmeaDraft({ ...item, afterOccurrence: input.afterOccurrence, afterDetection: input.afterDetection });
    if (errors.afterOccurrence || errors.afterDetection) return { ok: false, error: errors.afterOccurrence ?? errors.afterDetection };
    if (!item.rcaCaseId) return { ok: false, error: "ต้องเปิดเรื่อง RCA และมีมาตรการที่ตรวจผลแล้วก่อนจึงประเมินใหม่ได้" };
    const verified = await prisma.capaAction.count({ where: { rcaCaseId: item.rcaCaseId, status: "verified", rcaCase: { deletedAt: null } } });
    if (verified === 0) return { ok: false, error: "ต้องมีมาตรการ CAPA ของเรื่องที่ผูกไว้อย่างน้อย 1 ข้อที่ตรวจผลแล้ว จึงประเมินใหม่ได้" };
    await prisma.fmeaItem.update({
      where: { id },
      data: { afterOccurrence: input.afterOccurrence, afterDetection: input.afterDetection, afterNote: clean(input.note), reassessedAt: new Date(), reassessedByEmail: op.email },
    });
    const after = item.severity * input.afterOccurrence * input.afterDetection;
    await logAudit({ entity: "rca_fmea", entityId: id, entityRef: item.failureMode.slice(0, 80), action: "update", byEmail: op.email, summary: `ประเมิน FMEA ใหม่หลังมาตรการ: RPN ${item.severity * item.occurrence * item.detection} → ${after}` });
    revalidateFmea();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
