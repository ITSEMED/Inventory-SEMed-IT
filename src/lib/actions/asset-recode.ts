"use server";

/**
 * เปลี่ยนรหัสทรัพย์สิน (Asset.assetId) — ทีละเครื่องจากหน้ารายละเอียด และหลายเครื่องจากแถบเลือกในทะเบียน
 * ผู้ใช้ขอ 2569-10-20: บางแผนกถูกยุบรวม ต้องย้ายรหัสให้เรียงต่อแผนกใหม่ · เฉพาะผู้ดูแลระบบ
 *
 * รหัสเดิมเก็บใน Asset.previousAssetIds (ค้นหา/สแกน/ลิงก์เก่ายังเจอ) และทุกครั้งลงทั้ง AssetMovement
 * ("recode" — ไทม์ไลน์ของเครื่อง) กับ AssetRecode (หน้าสรุป /assets/recodes) · ตรรกะออกเลข: lib/assets/recode-plan.ts
 */
import { revalidatePath, updateTag } from "next/cache";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "./_session";
import { logAudit } from "./audit";
import { thTodayDate } from "@/lib/utils";
import { deptAssetIdPrefix, usesDeptAssetId } from "@/lib/asset-id";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import {
  buildRecodePlan, codePrefix, departmentOfPrefix, validAssetCode,
  type RecodePlanAsset, type RecodePlanRow,
} from "@/lib/assets/recode-plan";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
type Db = Prisma.TransactionClient | typeof prisma;

const MAX_BULK = 500;

async function loadCodeIndex(db: Db) {
  const rows = await db.asset.findMany({ select: { id: true, assetId: true, previousAssetIds: true, departmentId: true } });
  const used = new Set<string>();
  const byDept = new Map<number, string[]>();
  for (const r of rows) {
    used.add(r.assetId);
    for (const p of r.previousAssetIds) used.add(p);
    if (r.departmentId != null) {
      const list = byDept.get(r.departmentId) ?? [];
      list.push(r.assetId);
      byDept.set(r.departmentId, list);
    }
  }
  return { rows, used, byDept };
}

/** แผนกที่ "รหัสเดิม" เป็นของ (ตามชุดเลข) — ไม่รู้ → แผนกในทะเบียน ณ ตอนนี้ */
function fromDepartmentOf(code: string, currentDept: number | null, byDept: Map<number, string[]>): number | null {
  const p = codePrefix(code);
  return (p ? departmentOfPrefix(p, byDept) : null) ?? currentDept;
}

/** รหัสสูงสุดที่ใช้อยู่ของชุดเลข+หมวด — โชว์ข้างช่องรหัสใหม่ ("ล่าสุด 15001043") */
function latestOf(prefix: string | null, categoryCode: string, used: Set<string>): string | null {
  if (!prefix) return null;
  const head = `${prefix}${parseInt(categoryCode, 10)}`;
  const own = [...used].filter((c) => /^\d{8}$/.test(c) && c.startsWith(head)).sort();
  return own.at(-1) ?? null;
}

function revalidateAssets(codes: string[]) {
  for (const c of codes) revalidatePath(`/assets/item/${c}`);
  revalidatePath("/assets", "layout");
  updateTag(PAGE_CACHE_TAGS.assets);
}

// ─── ทีละเครื่อง ────────────────────────────────────────────────────────────────

export type RecodeSuggestion = {
  newAssetId: string;
  latest: string | null;
  prefix: string | null;
  deptScheme: boolean;
  note: string | null;
};

/** เลขที่เสนอเมื่อย้ายเครื่องนี้ไปแผนก targetDepartmentId */
export async function suggestRecode(input: { assetId: number; targetDepartmentId: number }): Promise<Result<{ suggestion: RecodeSuggestion }>> {
  try {
    await requireAdmin();
    const asset = await prisma.asset.findUniqueOrThrow({
      where: { id: input.assetId },
      select: { id: true, assetId: true, deviceName: true, status: true, departmentId: true, category: { select: { code: true } } },
    });
    const { used, byDept } = await loadCodeIndex(prisma);
    const prefix = deptAssetIdPrefix(byDept.get(input.targetDepartmentId) ?? []);
    const [row] = buildRecodePlan({
      assets: [{ ...asset, categoryCode: asset.category.code }],
      targetDepartmentId: input.targetDepartmentId, targetPrefix: prefix, usedCodes: used, skipInactive: false,
    });
    return {
      ok: true,
      suggestion: {
        newAssetId: row.action === "recode" ? row.newAssetId! : "",
        latest: latestOf(prefix, asset.category.code, used),
        prefix,
        deptScheme: usesDeptAssetId(asset.category.code),
        note: row.action === "recode" ? null : row.note,
      },
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function recodeAsset(input: {
  assetId: number;
  newAssetId: string;
  targetDepartmentId: number;
  newDeviceName?: string | null;
  reason: string;
}): Promise<Result<{ newAssetId: string }>> {
  try {
    const op = await requireAdmin();
    const code = input.newAssetId.trim();
    const reason = input.reason.trim();
    const newName = input.newDeviceName?.trim() || null;
    if (!reason) return { ok: false, error: "กรอกเหตุผลที่เปลี่ยนรหัส" };
    if (!validAssetCode(code)) return { ok: false, error: "รหัสใหม่ใช้ได้เฉพาะตัวอักษร ตัวเลข และขีด ไม่เกิน 20 ตัว" };
    if (newName && newName.length > 100) return { ok: false, error: "ชื่อเครื่องยาวเกิน 100 ตัวอักษร" };
    const dept = await prisma.department.findUnique({ where: { id: input.targetDepartmentId }, select: { id: true, name: true } });
    if (!dept) return { ok: false, error: "ไม่พบแผนกที่เลือก" };

    const done = await prisma.$transaction(async (tx) => {
      const asset = await tx.asset.findUniqueOrThrow({
        where: { id: input.assetId },
        select: { id: true, assetId: true, previousAssetIds: true, deviceName: true, departmentId: true, assignedTo: true, location: true },
      });
      if (asset.assetId === code) throw new Error("รหัสใหม่ต้องไม่ซ้ำกับรหัสปัจจุบัน");
      const clash = await tx.asset.findFirst({
        where: { id: { not: asset.id }, OR: [{ assetId: code }, { previousAssetIds: { has: code } }] },
        select: { assetId: true, deviceName: true, previousAssetIds: true },
      });
      if (clash) {
        throw new Error(clash.assetId === code
          ? `รหัส ${code} มีเครื่องอื่นใช้อยู่แล้ว (${clash.deviceName ?? clash.assetId})`
          : `รหัส ${code} เคยเป็นรหัสเดิมของ ${clash.assetId} — ห้ามนำมาใช้ซ้ำ เพื่อไม่ให้ค้นหาป้ายเก่าแล้วเจอสองเครื่อง`);
      }
      const { byDept } = await loadCodeIndex(tx);
      const fromDept = fromDepartmentOf(asset.assetId, asset.departmentId, byDept);
      const nameChanged = newName != null && newName !== asset.deviceName;
      await tx.asset.update({
        where: { id: asset.id },
        data: {
          assetId: code,
          previousAssetIds: [...asset.previousAssetIds.filter((c) => c !== code), asset.assetId],
          departmentId: dept.id,
          ...(nameChanged ? { deviceName: newName } : {}),
        },
      });
      await tx.assetMovement.create({
        data: {
          assetId: asset.id, movementType: "recode",
          fromEmployeeId: asset.assignedTo, toEmployeeId: asset.assignedTo,
          fromDepartmentId: asset.departmentId, toDepartmentId: dept.id,
          fromLocation: asset.location, toLocation: asset.location,
          movementDate: thTodayDate(), performedByEmail: op.email,
          notes: `${asset.assetId} → ${code}${nameChanged ? ` · ชื่อเครื่อง ${asset.deviceName ?? "-"} → ${newName}` : ""} · ${reason}`,
        },
      });
      await tx.assetRecode.create({
        data: {
          assetId: asset.id, oldAssetId: asset.assetId, newAssetId: code,
          oldDeviceName: asset.deviceName, newDeviceName: nameChanged ? newName : asset.deviceName,
          fromDepartmentId: fromDept, toDepartmentId: dept.id, reason, byEmail: op.email,
        },
      });
      return { old: asset.assetId, nameChanged, oldName: asset.deviceName };
    });

    await logAudit({
      entity: "asset", entityId: input.assetId, entityRef: code, action: "update", byEmail: op.email,
      summary: `เปลี่ยนรหัส ${done.old} → ${code} · แผนก ${dept.name}${done.nameChanged ? ` · ชื่อเครื่อง ${done.oldName ?? "-"} → ${newName}` : ""} · ${reason}`,
    });
    revalidateAssets([done.old, code]);
    return { ok: true, newAssetId: code };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

// ─── หลายเครื่อง (แผนกถูกยุบรวม) ─────────────────────────────────────────────────

export type BulkRecodeRow = Pick<RecodePlanRow, "id" | "assetId" | "deviceName" | "status" | "action" | "newAssetId" | "note"> & {
  departmentName: string | null;
};

async function planBulk(db: Db, assetIds: number[], targetDepartmentId: number, skipInactive: boolean) {
  const ids = [...new Set(assetIds)];
  if (ids.length === 0) throw new Error("ยังไม่ได้เลือกเครื่อง");
  if (ids.length > MAX_BULK) throw new Error(`เลือกได้ครั้งละไม่เกิน ${MAX_BULK} เครื่อง`);
  const assets = await db.asset.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, assetId: true, deviceName: true, status: true, departmentId: true, previousAssetIds: true,
      assignedTo: true, location: true, category: { select: { code: true } }, department: { select: { name: true } },
    },
  });
  const index = await loadCodeIndex(db);
  const prefix = deptAssetIdPrefix(index.byDept.get(targetDepartmentId) ?? []);
  const planInput: RecodePlanAsset[] = assets.map((a) => ({
    id: a.id, assetId: a.assetId, deviceName: a.deviceName, categoryCode: a.category.code, status: a.status, departmentId: a.departmentId,
  }));
  const plan = buildRecodePlan({ assets: planInput, targetDepartmentId, targetPrefix: prefix, usedCodes: index.used, skipInactive });
  const byId = new Map(assets.map((a) => [a.id, a]));
  return { plan, byId, index };
}

export async function previewBulkRecode(input: {
  assetIds: number[];
  targetDepartmentId: number;
  skipInactive: boolean;
}): Promise<Result<{ rows: BulkRecodeRow[] }>> {
  try {
    await requireAdmin();
    const { plan, byId } = await planBulk(prisma, input.assetIds, input.targetDepartmentId, input.skipInactive);
    return {
      ok: true,
      rows: plan.map((r) => ({
        id: r.id, assetId: r.assetId, deviceName: r.deviceName, status: r.status, action: r.action, newAssetId: r.newAssetId, note: r.note,
        departmentName: byId.get(r.id)?.department?.name ?? null,
      })),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function applyBulkRecode(input: {
  assetIds: number[];
  targetDepartmentId: number;
  skipInactive: boolean;
  reason: string;
  /** ผลที่ผู้ใช้เห็นในตารางตัวอย่าง — ถ้าเลขเปลี่ยนไประหว่างนั้น (มีคนเพิ่มเครื่องพอดี) ไม่บันทึก ให้เปิดดูใหม่ */
  expected: { id: number; newAssetId: string | null }[];
}): Promise<Result<{ recoded: number; moved: number; skipped: number }>> {
  try {
    const op = await requireAdmin();
    const reason = input.reason.trim();
    if (!reason) return { ok: false, error: "กรอกเหตุผลที่เปลี่ยนรหัส" };
    const dept = await prisma.department.findUnique({ where: { id: input.targetDepartmentId }, select: { id: true, name: true } });
    if (!dept) return { ok: false, error: "ไม่พบแผนกที่เลือก" };
    const batchId = randomUUID();
    const today = thTodayDate();

    const res = await prisma.$transaction(async (tx) => {
      const { plan, byId, index } = await planBulk(tx, input.assetIds, dept.id, input.skipInactive);
      const want = new Map(input.expected.map((e) => [e.id, e.newAssetId]));
      for (const r of plan) {
        if ((want.get(r.id) ?? null) !== r.newAssetId) throw new Error("เลขรหัสเปลี่ยนไประหว่างที่เปิดหน้าต่างอยู่ (อาจมีคนเพิ่มเครื่องพอดี) — ปิดแล้วเปิดใหม่เพื่อดูเลขล่าสุด");
      }
      let recoded = 0, moved = 0;
      const changed: { old: string; now: string }[] = [];
      for (const r of plan) {
        if (r.action === "skip") continue;
        const a = byId.get(r.id)!;
        const fromDept = fromDepartmentOf(a.assetId, a.departmentId, index.byDept);
        const code = r.action === "recode" ? r.newAssetId! : a.assetId;
        await tx.asset.update({
          where: { id: a.id },
          data: r.action === "recode"
            ? { assetId: code, previousAssetIds: [...a.previousAssetIds, a.assetId], departmentId: dept.id }
            : { departmentId: dept.id },
        });
        await tx.assetMovement.create({
          data: {
            assetId: a.id, movementType: r.action === "recode" ? "recode" : "transfer",
            fromEmployeeId: a.assignedTo, toEmployeeId: a.assignedTo,
            fromDepartmentId: a.departmentId, toDepartmentId: dept.id,
            fromLocation: a.location, toLocation: a.location,
            movementDate: today, performedByEmail: op.email,
            notes: r.action === "recode" ? `${a.assetId} → ${code} · ${reason}` : `ย้ายแผนกพร้อมชุดเปลี่ยนรหัส (คงรหัส) · ${reason}`,
          },
        });
        await tx.assetRecode.create({
          data: {
            assetId: a.id, oldAssetId: a.assetId, newAssetId: code, oldDeviceName: a.deviceName, newDeviceName: a.deviceName,
            fromDepartmentId: fromDept, toDepartmentId: dept.id, reason, batchId, byEmail: op.email,
          },
        });
        if (r.action === "recode") recoded++; else moved++;
        changed.push({ old: a.assetId, now: code });
      }
      return { recoded, moved, skipped: plan.length - recoded - moved, changed };
    }, { timeout: 60_000, maxWait: 15_000 });

    await logAudit({
      entity: "asset", entityRef: `recode ${res.recoded}+${res.moved}`.slice(0, 60), action: "update", byEmail: op.email,
      summary: `เปลี่ยนรหัสหลายเครื่องไปแผนก ${dept.name}: เปลี่ยนรหัส ${res.recoded} · ย้ายแผนกอย่างเดียว ${res.moved} · ข้าม ${res.skipped} · ชุด ${batchId} · ${reason}`,
    });
    revalidateAssets(res.changed.flatMap((c) => [c.old, c.now]));
    return { ok: true, recoded: res.recoded, moved: res.moved, skipped: res.skipped };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
