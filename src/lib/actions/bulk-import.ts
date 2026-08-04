"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma, type AssetStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireCap } from "./_session";
import { logAudit } from "./audit";
import { unassignAndSoftDeleteEmployee } from "./masterdata";
import { STATUS_MOVE, clearsOwner, type StatusValue } from "@/lib/asset-status-rules";
import { computeNextAssetId } from "@/lib/asset-id";
import { parseDateInput } from "@/lib/utils";

// ─── ชนิดข้อมูลแถวที่ parse มาจากไฟล์ (ฝั่ง client ส่งมาแบบนี้) ────────────────────

export type ParsedAssetRow = {
  categoryCode: string; // มาจากชื่อชีต
  sheetName: string;
  assetId: string;      // "" = แถวใหม่
  deviceName: string;
  itemType: string;
  brand: string;
  series: string;
  serialNo: string;
  department: string;
  location: string;
  assignedTo: string;   // ชื่อพนักงาน, "" = ไม่มีผู้ใช้งาน
  vendorName: string;
  dateAdded: string;    // yyyy-mm-dd หรือ ""
  warrantyEnd: string;
  purchasePrice: number | null;
  status: string;
  updatedAtSnapshot: string; // ISO จากคอลัมน์ห้ามแก้ ตอน export, "" ถ้าเป็นแถวใหม่
};

export type ParsedEmployeeRow = {
  id: number | null;   // null = แถวใหม่
  employeeCode: string;
  fullName: string;
  nickname: string;
  email: string;
  phone: string;
  jobTitle: string;
  department: string;
  deleteFlag: string;  // ค่าดิบในคอลัมน์ "ลบ"
  updatedAtSnapshot: string;
};

// ─── ชนิดข้อมูลผลลัพธ์พรีวิว ─────────────────────────────────────────────────────

export type FieldDiff = { label: string; before: string; after: string };
export type RowError = { ref: string; message: string };

export type AssetPreviewRow = { ref: string; sheetName: string; assetId: string; label: string; concurrencyWarning?: string };
export type EmployeePreviewRow = { ref: string; label: string; concurrencyWarning?: string };

export type BulkImportPreview = {
  assets: {
    creates: AssetPreviewRow[];
    updates: (AssetPreviewRow & { diffs: FieldDiff[] })[];
    errors: RowError[];
  };
  employees: {
    creates: EmployeePreviewRow[];
    updates: (EmployeePreviewRow & { diffs: FieldDiff[] })[];
    deletes: EmployeePreviewRow[];
    errors: RowError[];
    warnings: RowError[];
  };
  unknownSheets: string[];
};

function fmt(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  return String(v);
}
function normStr(v: string): string {
  return v.trim();
}
function sameDate(iso: string, dbDate: Date | null): boolean {
  const db = dbDate ? dbDate.toISOString().slice(0, 10) : "";
  return normStr(iso) === db;
}

const STATUS_VALUES = new Set<AssetStatus>(["active", "spare", "repair", "retired", "lost"]);
function parseStatusStrict(s: string): AssetStatus | null {
  const v = s.trim().toLowerCase();
  if (STATUS_VALUES.has(v as AssetStatus)) return v as AssetStatus;
  return null;
}

const emp = (fullName: string) => fullName.trim().toLowerCase();

/**
 * อ่านสถานะปัจจุบันจาก DB แล้วจัดกลุ่มแถวที่ parse มาเป็น สร้าง/แก้/ลบ/error — ใช้ตรรกะเดียวกันทั้ง
 * preview (อ่านอย่างเดียว) และ apply (เขียนจริง) เพื่อกันสองจุดตัดสินใจไม่ตรงกัน
 */
async function classify(db: Prisma.TransactionClient | typeof prisma, assets: ParsedAssetRow[], employees: ParsedEmployeeRow[]) {
  const [cats, depts, vendors, existingAssets, existingEmployees] = await Promise.all([
    db.assetCategory.findMany({ select: { id: true, code: true } }),
    db.department.findMany({ where: { deletedAt: null }, select: { id: true, name: true } }),
    db.vendor.findMany({ select: { id: true, name: true } }),
    db.asset.findMany({
      select: {
        id: true, assetId: true, deviceName: true, itemType: true, brand: true, series: true, serialNo: true,
        location: true, dateAdded: true, warrantyEnd: true, purchasePrice: true, status: true, updatedAt: true,
        departmentId: true, vendorId: true, assignedTo: true,
        department: { select: { name: true } }, vendor: { select: { name: true } }, assignedEmployee: { select: { fullName: true } },
      },
    }),
    db.employee.findMany({
      where: { deletedAt: null },
      select: { id: true, employeeCode: true, fullName: true, nickname: true, email: true, phone: true, jobTitle: true, departmentId: true, updatedAt: true, department: { select: { name: true } } },
    }),
  ]);

  const catByCode = new Map(cats.map((c) => [c.code, c.id]));
  const deptByName = new Map(depts.map((d) => [d.name.trim().toLowerCase(), d]));
  const vendorByName = new Map(vendors.map((v) => [v.name.trim().toLowerCase(), v]));
  const assetById = new Map(existingAssets.map((a) => [a.assetId, a]));
  const empById = new Map(existingEmployees.map((e) => [e.id, e]));

  // ชื่อพนักงาน (lowercase) → รายการ id ที่ตรง — ใช้ตรวจชื่อกำกวม (เช่น "Lab"/"LAB" คนละคน)
  const empIdsByName = new Map<string, number[]>();
  for (const e of existingEmployees) {
    const k = emp(e.fullName);
    empIdsByName.set(k, [...(empIdsByName.get(k) ?? []), e.id]);
  }
  // ชื่อพนักงานที่ถูก "ลบ" ในไฟล์นี้ — กันอ้างอิงคนที่กำลังจะถูกลบในไฟล์เดียวกัน
  const namesBeingDeleted = new Set(
    employees.filter((r) => r.deleteFlag.trim() === "Y" && r.id != null).map((r) => empById.get(r.id!)?.fullName).filter(Boolean).map((n) => emp(n!))
  );
  // ชื่อพนักงานใหม่ที่กำลังจะถูกสร้างในไฟล์เดียวกัน — ยอมให้ asset อ้างถึงได้ (ผูกจริงตอน apply)
  const namesBeingCreated = new Set(employees.filter((r) => r.id == null && r.fullName.trim()).map((r) => emp(r.fullName)));

  function resolveAssignedTo(name: string): { ok: true; id: number | "pending" | null } | { ok: false; error: string } {
    const n = normStr(name);
    if (!n) return { ok: true, id: null };
    const key = emp(n);
    if (namesBeingDeleted.has(key)) return { ok: false, error: `ผู้ใช้งาน "${n}" ถูกทำเครื่องหมายลบในไฟล์นี้ — เลือกคนอื่นหรือเว้นว่าง` };
    const ids = empIdsByName.get(key) ?? [];
    if (ids.length > 1) return { ok: false, error: `ชื่อ "${n}" ตรงกับพนักงานมากกว่า 1 คนในระบบ — แก้จากหน้ารายละเอียดพนักงานแทน` };
    if (ids.length === 1) return { ok: true, id: ids[0] };
    if (namesBeingCreated.has(key)) return { ok: true, id: "pending" };
    return { ok: false, error: `ไม่พบพนักงานชื่อ "${n}" ในระบบ` };
  }

  // ── อุปกรณ์ ──
  const seenAssetIds = new Set<string>();
  const assetErrors: RowError[] = [];
  const assetCreates: { row: ParsedAssetRow; ref: string }[] = [];
  const assetUpdates: { row: ParsedAssetRow; ref: string; existing: NonNullable<ReturnType<typeof assetById.get>> }[] = [];

  for (const row of assets) {
    const ref = `${row.sheetName} · ${row.assetId || row.deviceName || "(แถวใหม่)"}`;

    // หาแถวเดิมก่อนเช็คอย่างอื่น — ถ้าเจอแล้วไม่มีอะไรเปลี่ยนจริง (สำเนาที่ export มาเป๊ะ ๆ) ให้ข้ามเงียบ ๆ
    // ทันที ก่อนไปยุ่งกับ validate/resolve ช่องอื่น — กันแถวที่ไม่ได้แตะเลยแต่บังเอิญมีข้อมูลเดิมที่มีปัญหา
    // อยู่แล้ว (เช่น ชื่อผู้ใช้งานซ้ำกำกวมของเก่า) ถูกฟ้อง error ทั้งที่ไม่ได้ขอแก้อะไรเกี่ยวกับแถวนั้นเลย
    const assetId = row.assetId.trim();
    let existing: (typeof existingAssets)[number] | undefined;
    if (assetId) {
      if (seenAssetIds.has(assetId)) { assetErrors.push({ ref, message: `รหัสอุปกรณ์ "${assetId}" ซ้ำกันในไฟล์นี้` }); continue; }
      seenAssetIds.add(assetId);
      existing = assetById.get(assetId);
      if (!existing) { assetErrors.push({ ref, message: `ไม่พบรหัสอุปกรณ์ "${assetId}" ในระบบ — เว้นว่างช่องรหัสถ้าต้องการเพิ่มใหม่` }); continue; }
      if (assetDiffs(row, existing).length === 0) continue;
    }

    const categoryId = catByCode.get(row.categoryCode);
    if (!categoryId) { assetErrors.push({ ref, message: `ไม่รู้จักหมวด "${row.categoryCode}"` }); continue; }
    if (row.status.trim() && !parseStatusStrict(row.status)) { assetErrors.push({ ref, message: `สถานะ "${row.status}" ไม่ถูกต้อง` }); continue; }
    if (row.department.trim() && !deptByName.has(row.department.trim().toLowerCase())) {
      assetErrors.push({ ref, message: `ไม่พบแผนก "${row.department}"` }); continue;
    }
    const assignedResolved = resolveAssignedTo(row.assignedTo);
    if (!assignedResolved.ok) { assetErrors.push({ ref, message: assignedResolved.error }); continue; }

    // ช่องสถานะว่าง: แถวใหม่ = "spare" (ค่าเริ่มต้น), แถวแก้ = คงสถานะเดิมไว้ — ต่างจากช่องอื่นที่ว่าง = เคลียร์ค่า
    // (สถานะเป็นกรณีพิเศษ เพราะ blank ที่แปลว่า "เคลียร์" ไม่มีความหมาย — ไม่มีสถานะเปล่า)
    const status: StatusValue = row.status.trim() ? parseStatusStrict(row.status)! : existing ? existing.status : "spare";
    // ช่องผู้ใช้งานว่าง = ไม่มีผู้ใช้งาน (เหมือนช่องอื่นทุกช่อง — ทั้งแถวคือค่าที่ต้องการทั้งหมด ไม่ใช่ patch บางส่วน)
    const willHaveOwner = assignedResolved.id != null;
    // เช็ค "active ต้องมีผู้ใช้งาน" เฉพาะตอนที่แถวนี้กำลังแก้สถานะหรือผู้ใช้งานจริง ๆ (แถวใหม่ถือว่าแก้เสมอ)
    // ไม่ย้อนไปเช็คข้อมูลเดิมที่ active-ไม่มีเจ้าของอยู่ก่อนแล้ว (grandfathered) ถ้าไม่ได้แตะสองช่องนี้เลย
    const statusChanging = !existing || status !== existing.status;
    const ownerChanging = !existing || (assignedResolved.id === "pending" ? true : assignedResolved.id !== existing.assignedTo);
    if (status === "active" && !willHaveOwner && (statusChanging || ownerChanging)) {
      assetErrors.push({ ref, message: `ตั้งสถานะ active ไม่ได้เพราะยังไม่มีผู้ใช้งาน` }); continue;
    }

    if (!existing) { assetCreates.push({ row, ref }); continue; }
    assetUpdates.push({ row, ref, existing });
  }

  // ── พนักงาน ──
  const seenEmpIds = new Set<number>();
  const empErrors: RowError[] = [];
  const empWarnings: RowError[] = [];
  const empCreates: { row: ParsedEmployeeRow; ref: string }[] = [];
  const empUpdates: { row: ParsedEmployeeRow; ref: string; existing: NonNullable<ReturnType<typeof empById.get>> }[] = [];
  const empDeletes: { row: ParsedEmployeeRow; ref: string; existing: NonNullable<ReturnType<typeof empById.get>> }[] = [];

  for (const row of employees) {
    const ref = row.fullName || `id ${row.id ?? "?"}`;
    const delFlag = row.deleteFlag.trim();
    const isDelete = delFlag === "Y" || delFlag === "y";
    if (delFlag && !isDelete) empWarnings.push({ ref, message: `ช่อง "ลบ" มีค่า "${delFlag}" ที่ไม่ใช่ Y — ไม่ถูกตีความว่าต้องการลบ` });

    if (row.id == null) {
      if (!row.fullName.trim()) { empErrors.push({ ref, message: "ไม่มีชื่อ-นามสกุล" }); continue; }
      if (isDelete) { empErrors.push({ ref, message: "แถวใหม่ (ไม่มีรหัสอ้างอิงระบบ) ห้ามทำเครื่องหมายลบ" }); continue; }
      if (row.department.trim() && !deptByName.has(row.department.trim().toLowerCase())) {
        empErrors.push({ ref, message: `ไม่พบแผนก "${row.department}"` }); continue;
      }
      empCreates.push({ row, ref });
      continue;
    }
    if (seenEmpIds.has(row.id)) { empErrors.push({ ref, message: `รหัสอ้างอิงระบบ ${row.id} ซ้ำกันในไฟล์นี้` }); continue; }
    seenEmpIds.add(row.id);
    const existing = empById.get(row.id);
    if (!existing) { empErrors.push({ ref, message: `ไม่พบรหัสอ้างอิงระบบ ${row.id} ในระบบ — ห้ามแก้คอลัมน์นี้เอง` }); continue; }
    if (isDelete) { empDeletes.push({ row, ref, existing }); continue; }
    // ไม่มีอะไรเปลี่ยนจริง → ข้ามเงียบ ๆ ก่อนไป validate ช่องอื่น กันข้อมูลเดิมที่มีปัญหาอยู่แล้วแต่ไม่ได้ถูกแก้ถูกฟ้อง error
    if (employeeDiffs(row, existing).length === 0) continue;
    if (!row.fullName.trim()) { empErrors.push({ ref, message: "ไม่มีชื่อ-นามสกุล" }); continue; }
    if (row.department.trim() && !deptByName.has(row.department.trim().toLowerCase())) {
      empErrors.push({ ref, message: `ไม่พบแผนก "${row.department}"` }); continue;
    }
    empUpdates.push({ row, ref, existing });
  }

  return {
    catByCode, deptByName, vendorByName, assetCreates, assetUpdates, assetErrors,
    empCreates, empUpdates, empDeletes, empErrors, empWarnings, resolveAssignedTo,
  };
}

function assetDiffs(row: ParsedAssetRow, existing: Awaited<ReturnType<typeof classify>>["assetUpdates"][number]["existing"]): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  const push = (label: string, before: string, after: string) => { if (normStr(before) !== normStr(after)) diffs.push({ label, before: fmt(before), after: fmt(after) }); };
  push("ชื่ออุปกรณ์", existing.deviceName ?? "", row.deviceName);
  push("ชนิด", existing.itemType ?? "", row.itemType);
  push("ยี่ห้อ", existing.brand ?? "", row.brand);
  push("รุ่น", existing.series ?? "", row.series);
  push("Serial", existing.serialNo ?? "", row.serialNo);
  push("แผนก", existing.department?.name ?? "", row.department);
  push("สถานที่", existing.location ?? "", row.location);
  push("ผู้ใช้งาน", existing.assignedEmployee?.fullName ?? "", row.assignedTo);
  push("ผู้ขาย", existing.vendor?.name ?? "", row.vendorName);
  if (!sameDate(row.dateAdded, existing.dateAdded)) diffs.push({ label: "วันที่ได้มา", before: fmt(existing.dateAdded?.toISOString().slice(0, 10)), after: fmt(row.dateAdded) });
  if (!sameDate(row.warrantyEnd, existing.warrantyEnd)) diffs.push({ label: "วันหมดประกัน", before: fmt(existing.warrantyEnd?.toISOString().slice(0, 10)), after: fmt(row.warrantyEnd) });
  const priceBefore = existing.purchasePrice != null ? Number(existing.purchasePrice) : null;
  if ((priceBefore ?? null) !== (row.purchasePrice ?? null)) diffs.push({ label: "ราคา", before: fmt(priceBefore), after: fmt(row.purchasePrice) });
  push("สถานะ", existing.status, row.status.trim() || existing.status);
  return diffs;
}

function employeeDiffs(row: ParsedEmployeeRow, existing: Awaited<ReturnType<typeof classify>>["empUpdates"][number]["existing"]): FieldDiff[] {
  const diffs: FieldDiff[] = [];
  const push = (label: string, before: string, after: string) => { if (normStr(before) !== normStr(after)) diffs.push({ label, before: fmt(before), after: fmt(after) }); };
  push("รหัสพนักงาน", existing.employeeCode ?? "", row.employeeCode);
  push("ชื่อ-นามสกุล", existing.fullName, row.fullName);
  push("ชื่อเล่น", existing.nickname ?? "", row.nickname);
  push("อีเมล", existing.email ?? "", row.email);
  push("เบอร์โทร", existing.phone ?? "", row.phone);
  push("ตำแหน่ง", existing.jobTitle ?? "", row.jobTitle);
  push("แผนก", existing.department?.name ?? "", row.department);
  return diffs;
}

function concurrencyNote(dbUpdatedAt: Date, snapshot: string): string | undefined {
  if (!snapshot.trim()) return undefined;
  const snap = new Date(snapshot);
  if (isNaN(snap.getTime())) return undefined;
  if (dbUpdatedAt.getTime() > snap.getTime() + 1000) return "มีคนแก้ในเว็บไปแล้วหลัง export ไฟล์นี้ — ตรวจสอบก่อนยืนยัน";
  return undefined;
}

export async function previewBulkImport(input: {
  assets: ParsedAssetRow[]; employees: ParsedEmployeeRow[]; unknownSheets: string[];
}): Promise<BulkImportPreview> {
  await requireCap("import:run");
  const c = await classify(prisma, input.assets, input.employees);

  return {
    assets: {
      creates: c.assetCreates.map(({ row, ref }) => ({ ref, sheetName: row.sheetName, assetId: "", label: row.deviceName || row.brand || "(ไม่มีชื่อ)" })),
      updates: c.assetUpdates.map(({ row, ref, existing }) => ({
        ref, sheetName: row.sheetName, assetId: existing.assetId, label: existing.deviceName ?? existing.assetId,
        diffs: assetDiffs(row, existing), concurrencyWarning: concurrencyNote(existing.updatedAt, row.updatedAtSnapshot),
      })),
      errors: c.assetErrors,
    },
    employees: {
      creates: c.empCreates.map(({ row, ref }) => ({ ref, label: row.fullName })),
      updates: c.empUpdates.map(({ row, ref, existing }) => ({
        ref, label: existing.fullName, diffs: employeeDiffs(row, existing),
        concurrencyWarning: concurrencyNote(existing.updatedAt, row.updatedAtSnapshot),
      })),
      deletes: c.empDeletes.map(({ ref, existing }) => ({ ref, label: `${existing.fullName} (ถืออุปกรณ์อยู่จะถูกคืนอัตโนมัติ)` })),
      errors: c.empErrors,
      warnings: c.empWarnings,
    },
    unknownSheets: input.unknownSheets,
  };
}

export type ApplyResult = { ok: boolean; error?: string; assetsCreated?: number; assetsUpdated?: number; employeesCreated?: number; employeesUpdated?: number; employeesDeleted?: number };

export async function applyBulkImport(input: { assets: ParsedAssetRow[]; employees: ParsedEmployeeRow[] }): Promise<ApplyResult> {
  try {
    const { email } = await requireCap("import:run");

    const result = await prisma.$transaction(async (tx) => {
      const c = await classify(tx, input.assets, input.employees);
      if (c.assetErrors.length || c.empErrors.length) {
        throw new Error("ยังมีแถวที่มีปัญหา — กลับไปแก้ไขไฟล์หรือดูหน้าพรีวิวก่อน");
      }

      // 1) พนักงาน create/update ก่อน
      for (const { row } of c.empCreates) {
        await tx.employee.create({
          data: {
            fullName: row.fullName.trim(),
            employeeCode: row.employeeCode.trim() || null,
            nickname: row.nickname.trim() || null,
            email: row.email.trim() || null,
            phone: row.phone.trim() || null,
            jobTitle: row.jobTitle.trim() || null,
            departmentId: row.department.trim() ? c.deptByName.get(row.department.trim().toLowerCase())?.id ?? null : null,
          },
        });
      }
      for (const { row, existing } of c.empUpdates) {
        await tx.employee.update({
          where: { id: existing.id },
          data: {
            fullName: row.fullName.trim(),
            employeeCode: row.employeeCode.trim() || null,
            nickname: row.nickname.trim() || null,
            email: row.email.trim() || null,
            phone: row.phone.trim() || null,
            jobTitle: row.jobTitle.trim() || null,
            departmentId: row.department.trim() ? c.deptByName.get(row.department.trim().toLowerCase())?.id ?? null : null,
          },
        });
      }
      // 2) พนักงาน delete (คืนอุปกรณ์อัตโนมัติผ่าน helper กลาง — จุดเดียวกับลบเดี่ยวจากหน้าตั้งค่า)
      for (const { existing } of c.empDeletes) {
        await unassignAndSoftDeleteEmployee(tx, existing.id, email);
      }

      // ชื่อพนักงาน (lowercase, ไม่ซ้ำ) → id หลังพนักงานทุกคนถูกสร้าง/แก้/ลบแล้ว — ให้ asset อ้างพนักงานที่เพิ่งสร้างใหม่ในไฟล์เดียวกันได้
      const freshEmployees = await tx.employee.findMany({ where: { deletedAt: null }, select: { id: true, fullName: true } });
      const freshEmpIdByName = new Map<string, number>();
      for (const e of freshEmployees) {
        const k = emp(e.fullName);
        if (!freshEmpIdByName.has(k)) freshEmpIdByName.set(k, e.id);
      }

      // 3) อุปกรณ์ create — คำนวณเลขถัดไปทีละหมวดใน memory กันสองแถวชนกัน
      const nextSeqByCategory = new Map<string, { prefix: string; next: number; width: number }>();
      let assetsCreated = 0;
      for (const { row } of c.assetCreates) {
        const categoryId = c.catByCode.get(row.categoryCode)!;
        const prefix = String(parseInt(row.categoryCode, 10));
        let seq = nextSeqByCategory.get(row.categoryCode);
        if (!seq) {
          const existingIds = await tx.asset.findMany({ where: { categoryId }, select: { assetId: true } });
          const computed = computeNextAssetId(prefix, existingIds.map((a) => a.assetId));
          const width = computed.length - prefix.length;
          seq = { prefix, next: parseInt(computed.slice(prefix.length), 10), width };
        }
        const assetId = `${seq.prefix}${String(seq.next).padStart(seq.width, "0")}`;
        nextSeqByCategory.set(row.categoryCode, { ...seq, next: seq.next + 1 });

        const status: StatusValue = (row.status.trim() ? parseStatusStrict(row.status) : "spare") ?? "spare";
        const assignedResolved = c.resolveAssignedTo(row.assignedTo);
        const resolvedAssignedTo = assignedResolved.ok
          ? (assignedResolved.id === "pending" ? freshEmpIdByName.get(emp(row.assignedTo)) ?? null : assignedResolved.id)
          : null;
        const assignedTo = clearsOwner(status) ? null : resolvedAssignedTo;
        const vendorId = row.vendorName.trim() ? c.vendorByName.get(row.vendorName.trim().toLowerCase())?.id ?? (await tx.vendor.create({ data: { name: row.vendorName.trim() } })).id : null;

        const created = await tx.asset.create({
          data: {
            assetId, categoryId,
            deviceName: row.deviceName.trim() || null,
            itemType: row.itemType.trim() || null,
            brand: row.brand.trim() || null,
            series: row.series.trim() || null,
            serialNo: row.serialNo.trim() || null,
            departmentId: row.department.trim() ? c.deptByName.get(row.department.trim().toLowerCase())?.id ?? null : null,
            location: row.location.trim() || null,
            assignedTo,
            assignedDate: assignedTo ? new Date() : null,
            vendorId,
            dateAdded: parseDateInput(row.dateAdded),
            warrantyEnd: parseDateInput(row.warrantyEnd),
            purchasePrice: row.purchasePrice ?? null,
            status,
          },
        });
        await tx.assetMovement.create({ data: { assetId: created.id, movementType: "receive", movementDate: new Date(), performedByEmail: email, notes: "เพิ่มอุปกรณ์ผ่าน bulk import" } });
        if (assignedTo != null) {
          await tx.assetMovement.create({
            data: {
              assetId: created.id, movementType: STATUS_MOVE[status], toEmployeeId: assignedTo,
              movementDate: new Date(), performedByEmail: email, notes: "เพิ่มอุปกรณ์ผ่าน bulk import",
            },
          });
        }
        if (row.categoryCode === "05") await tx.assetUpsDetail.create({ data: { assetId: created.id } });
        assetsCreated++;
      }

      // 4) อุปกรณ์ update
      let assetsUpdated = 0;
      for (const { row, existing } of c.assetUpdates) {
        const status: StatusValue = (row.status.trim() ? parseStatusStrict(row.status) : existing.status) ?? existing.status;
        const assignedResolved = c.resolveAssignedTo(row.assignedTo);
        const resolvedAssignedTo = assignedResolved.ok
          ? (assignedResolved.id === "pending" ? freshEmpIdByName.get(emp(row.assignedTo)) ?? null : assignedResolved.id)
          : existing.assignedTo;
        const assignedTo = clearsOwner(status) ? null : resolvedAssignedTo;
        const vendorId = row.vendorName.trim()
          ? c.vendorByName.get(row.vendorName.trim().toLowerCase())?.id ?? (await tx.vendor.create({ data: { name: row.vendorName.trim() } })).id
          : null;

        await tx.asset.update({
          where: { id: existing.id },
          data: {
            deviceName: row.deviceName.trim() || null,
            itemType: row.itemType.trim() || null,
            brand: row.brand.trim() || null,
            series: row.series.trim() || null,
            serialNo: row.serialNo.trim() || null,
            departmentId: row.department.trim() ? c.deptByName.get(row.department.trim().toLowerCase())?.id ?? null : null,
            location: row.location.trim() || null,
            assignedTo,
            vendorId,
            dateAdded: parseDateInput(row.dateAdded),
            warrantyEnd: parseDateInput(row.warrantyEnd),
            purchasePrice: row.purchasePrice ?? null,
            status,
          },
        });
        // เปลี่ยนสถานะ → ล็อก movement ตาม STATUS_MOVE (ครอบคลุมการเปลี่ยนผู้ใช้งานในตัวผ่าน to/fromEmployeeId
        // อยู่แล้ว — Business Rule 3 ต้องมี movement ทุกครั้งที่มีการเปลี่ยน แต่ไม่ล็อกซ้ำสองรายการต่อแถว)
        if (status !== existing.status) {
          await tx.assetMovement.create({
            data: {
              assetId: existing.id, movementType: STATUS_MOVE[status],
              fromEmployeeId: existing.assignedTo, toEmployeeId: assignedTo,
              fromDepartmentId: existing.departmentId, fromLocation: existing.location,
              movementDate: new Date(), performedByEmail: email, notes: `เปลี่ยนสถานะเป็น ${status} ผ่าน bulk import`,
            },
          });
        } else if (assignedTo !== existing.assignedTo) {
          await tx.assetMovement.create({
            data: {
              assetId: existing.id,
              movementType: assignedTo == null ? "return" : existing.assignedTo == null ? "assign" : "transfer",
              fromEmployeeId: existing.assignedTo, toEmployeeId: assignedTo,
              fromDepartmentId: existing.departmentId, fromLocation: existing.location,
              movementDate: new Date(), performedByEmail: email, notes: "เปลี่ยนผู้ใช้งานผ่าน bulk import",
            },
          });
        }
        assetsUpdated++;
      }

      await logAudit({ entity: "asset", action: "update", byEmail: email, summary: `bulk import: เพิ่ม ${assetsCreated} แก้ไข ${assetsUpdated} อุปกรณ์` });
      if (c.empCreates.length || c.empUpdates.length || c.empDeletes.length) {
        await logAudit({ entity: "employee", action: "update", byEmail: email, summary: `bulk import: เพิ่ม ${c.empCreates.length} แก้ไข ${c.empUpdates.length} ลบ ${c.empDeletes.length} พนักงาน` });
      }

      return { assetsCreated, assetsUpdated, employeesCreated: c.empCreates.length, employeesUpdated: c.empUpdates.length, employeesDeleted: c.empDeletes.length };
    });

    revalidatePath("/assets");
    revalidatePath("/settings");
    revalidateTag("dashboard-alerts");
    return { ok: true, ...result };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}
