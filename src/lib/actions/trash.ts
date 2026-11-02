"use server";

import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireCap } from "./_session";
import { logAudit } from "./audit";
import { purgeMedia } from "@/lib/storage-cleanup";
import { accessRequestKindLabel } from "@/lib/access-request-flow";
import { expenseNet } from "@/lib/budget-expense-totals";
import { formatCurrency, thTodayDate } from "@/lib/utils";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";
import { LOOKUP_TAGS } from "@/lib/lookups";
import { scheduleRefresh } from "@/lib/realtime/broadcast";
import { docPaths, parseSlideDoc } from "@/lib/signage/slide-doc.pure";

type ActionResult = { ok: boolean; error?: string };

/**
 * แท็ก unstable_cache ของหน้าที่แสดงของแต่ละชนิด — revalidatePath ด้านล่างไม่ล้าง Data Cache ให้
 * (เดิมกู้คืนแล้วรายการไม่โผล่จนแคชหมดอายุเอง) ชุดเดียวกับที่จุดลบของแต่ละโมดูลล้างอยู่แล้ว
 */
const RESTORE_TAGS: Partial<Record<TrashKind, string[]>> = {
  asset: [PAGE_CACHE_TAGS.assets, "dashboard-alerts", "dashboard-counts"],
  employee: [LOOKUP_TAGS.employees, PAGE_CACHE_TAGS.phoneDirectory],
  department: [LOOKUP_TAGS.departments],
  request: [PAGE_CACHE_TAGS.serviceRequests, PAGE_CACHE_TAGS.serviceDeskOverview, "dashboard-alerts"],
  procurement: [PAGE_CACHE_TAGS.procurement, "dashboard-alerts"],
  access_request: [PAGE_CACHE_TAGS.accessRequests],
  design_request: [PAGE_CACHE_TAGS.design],
  idea: [PAGE_CACHE_TAGS.improvementIdeas],
  contract: [PAGE_CACHE_TAGS.contracts, PAGE_CACHE_TAGS.vendors],
  // manifest ของจอประชาสัมพันธ์อยู่ใน unstable_cache (แท็ก signage) — กู้คืนแล้วต้องล้างแท็ก ไม่งั้นจอไม่เห็นของที่กู้
  signage_screen: [PAGE_CACHE_TAGS.signage],
  signage_media: [PAGE_CACHE_TAGS.signage],
  pm_schedule: ["dashboard-alerts"],
  pm_batch: ["dashboard-alerts"],
};

function revalidateRestored(kind: TrashKind) {
  for (const tag of RESTORE_TAGS[kind] ?? []) updateTag(tag);
  // กระดานที่เปิดค้างอยู่บนเครื่องอื่นดึงใหม่เอง (หลัง updateTag เสมอ — lib/realtime/topics.ts)
  if (kind === "request") scheduleRefresh("repair-requests");
  if (kind === "design_request") scheduleRefresh("design-requests");
  if (kind === "signage_screen" || kind === "signage_media") scheduleRefresh("signage");
}
export type TrashKind = "employee" | "department" | "software" | "request" | "procurement" | "asset" | "access_request" | "design_request" | "idea" | "budget_project" | "expense" | "budget_line" | "pm_batch" | "pm_schedule" | "contract" | "rca_case" | "price_comparison" | "signage_screen" | "signage_media" | "purchase_requisition";

const CATEGORY_LABEL: Record<string, string> = {
  "01": "คอมพิวเตอร์", "02": "จอมอนิเตอร์", "03": "คีย์บอร์ด/เมาส์", "04": "อุปกรณ์เสริม", "05": "UPS",
  "06": "โทรศัพท์ตั้งโต๊ะ", "07": "แท็บเล็ต", "08": "โทรทัศน์", "09": "โทรศัพท์มือถือ",
  "10": "ระบบเข้าออก", "11": "Access Point", "12": "กล้องวงจรปิด", "13": "อุปกรณ์เครือข่าย",
  "14": "เครื่องพิมพ์", "15": "Software License",
};

const MK_TRASH = ["m01","m02","m03","m04","m05","m06","m07","m08","m09","m10","m11","m12"] as const;

/** รายการที่ถูกลบ (soft-delete) แยกตามชนิด */
export async function listTrash() {
  await requireCap("masterdata:update");
  // ถังขยะสะสมตลอดอายุองค์กรไม่มีการล้างทิ้ง — ทุก query cap ไว้ที่ 200 แถวล่าสุดเหมือน
  // deletedAssetSnapshot ด้านล่าง (เดิม cap ไว้ตัวเดียว อีก 6 ตัวไม่มี take เลย โตไม่มีขีดจำกัด)
  const TRASH_CAP = 200;
  const [employees, departments, software, requests, procurements, assets, accessRequests, designRequests, ideas, budgetProjects, expenses, budgetLines, pmBatches, pmSchedules, contracts, rcaCases, priceComparisons, signageScreens, signageMedia, purchaseRequisitions] = await Promise.all([
    prisma.employee.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, fullName: true, employeeCode: true, deletedAt: true, _count: { select: { assignedAssets: true } } },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.department.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, code: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.softwareLicense.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, softwareName: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.repairRequest.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, requestNo: true, reporterName: true, description: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.procurementRequest.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, requestNo: true, reporterName: true, itemDescription: true, deletedAt: true, _count: { select: { items: true } } },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    // อุปกรณ์ไม่ได้ soft-delete แบบตารางอื่น (ดูเหตุผลใน delete-guard.ts) — เก็บเป็น snapshot
    // แยกตาราง `id` ที่ได้คือ id ของ snapshot ไม่ใช่ id ของอุปกรณ์เดิม (ต่างจากทุก kind อื่นในไฟล์นี้)
    prisma.deletedAssetSnapshot.findMany({
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.accessRequest.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, requestNo: true, kind: true, firstName: true, lastName: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.designRequest.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, requestNo: true, requesterName: true, title: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.improvementIdea.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, ideaNo: true, reporterName: true, title: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.budgetProject.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, team: true, fiscalYearBE: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.expense.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, docNo: true, title: true, baseAmount: true, vatAmount: true, whtAmount: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.budgetLine.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, plan: { select: { fiscalYearBE: true } }, m01: true, m02: true, m03: true, m04: true, m05: true, m06: true, m07: true, m08: true, m09: true, m10: true, m11: true, m12: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.pmBatch.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, batchNo: true, title: true, fiscalYear: true, deletedAt: true, _count: { select: { tasks: true } } },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.pmSchedule.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, pmNo: true, deviceName: true, batchId: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    // สัญญา (Contract) — ยกเครื่องโมดูล vendor/contract 2569-09-23 ให้สัญญามีหน้าเต็มของตัวเองแล้ว
    // (/contracts/[contractNo]) เดิม soft-delete (deletedAt) มาตั้งแต่แรกแต่ไม่เคยมีทางกู้คืนเลย
    prisma.contract.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, contractNo: true, title: true, vendorName: true, vendor: { select: { name: true } }, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.rcaCase.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, caseNo: true, title: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.priceComparison.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, compareNo: true, title: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.signageScreen.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, location: true, site: { select: { name: true } }, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.signageMedia.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, name: true, kind: true, deletedAt: true },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
    prisma.purchaseRequisition.findMany({
      where: { deletedAt: { not: null } },
      select: { id: true, prNo: true, requestDate: true, deletedAt: true, _count: { select: { items: true } } },
      orderBy: { deletedAt: "desc" },
      take: TRASH_CAP,
    }),
  ]);
  return {
    employees: employees.map((e) => ({ id: e.id, label: e.fullName, sub: [e.employeeCode, e._count.assignedAssets > 0 ? `${e._count.assignedAssets} อุปกรณ์` : null].filter(Boolean).join(" · "), deletedAt: e.deletedAt!.toISOString() })),
    departments: departments.map((d) => ({ id: d.id, label: d.name, sub: d.code, deletedAt: d.deletedAt!.toISOString() })),
    software: software.map((s) => ({ id: s.id, label: s.softwareName ?? `#${s.id}`, sub: "", deletedAt: s.deletedAt!.toISOString() })),
    requests: requests.map((r) => ({
      id: r.id,
      label: r.requestNo,
      sub: [r.reporterName, r.description?.slice(0, 60)].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
    // itemDescription เป็น @deprecated (Phase 8a ย้ายไป ProcurementRequestItem) — ใช้แค่ fallback
    // ให้แถวเก่าก่อน Phase 8a ที่ไม่มี items ไม่โชว์ว่างเปล่า
    procurements: procurements.map((r) => ({
      id: r.id,
      label: r.requestNo,
      sub: [r.reporterName, r._count.items > 0 ? `${r._count.items} รายการ` : r.itemDescription?.slice(0, 60)].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
    assets: assets.map((s) => ({
      id: s.id,
      label: s.assetId,
      sub: [CATEGORY_LABEL[s.categoryCode] ?? s.categoryCode, s.label].filter(Boolean).join(" · "),
      deletedAt: s.deletedAt.toISOString(),
    })),
    accessRequests: accessRequests.map((r) => ({
      id: r.id,
      label: r.requestNo,
      sub: [accessRequestKindLabel(r.kind), `${r.firstName} ${r.lastName}`].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
    designRequests: designRequests.map((r) => ({
      id: r.id,
      label: r.requestNo,
      sub: [r.requesterName, r.title].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
    rcaCases: rcaCases.map((r) => ({
      id: r.id,
      label: r.caseNo,
      sub: r.title,
      deletedAt: r.deletedAt!.toISOString(),
    })),
    signageScreens: signageScreens.map((r) => ({
      id: r.id,
      label: r.name,
      sub: [r.site.name, r.location].filter(Boolean).join(" · "),
      deletedAt: r.deletedAt!.toISOString(),
    })),
    signageMedia: signageMedia.map((r) => ({
      id: r.id,
      label: r.name,
      sub: r.kind === "web" ? "หน้าเว็บ" : "ไฟล์รูป/วิดีโอ",
      deletedAt: r.deletedAt!.toISOString(),
    })),
    priceComparisons: priceComparisons.map((r) => ({
      id: r.id,
      label: r.compareNo,
      sub: r.title,
      deletedAt: r.deletedAt!.toISOString(),
    })),
    ideas: ideas.map((i) => ({
      id: i.id,
      label: i.ideaNo,
      sub: [i.reporterName, i.title].filter(Boolean).join(" · "),
      deletedAt: i.deletedAt!.toISOString(),
    })),
    budgetProjects: budgetProjects.map((p) => ({
      id: p.id,
      label: p.name,
      sub: [p.team, `ปีงบ ${p.fiscalYearBE}`].filter(Boolean).join(" · "),
      deletedAt: p.deletedAt!.toISOString(),
    })),
    purchaseRequisitions: purchaseRequisitions.map((r) => ({
      id: r.id,
      label: r.prNo ?? "ใบ PR ไม่มีเลข",
      sub: `ส่งจัดซื้อ ${r.requestDate.toISOString().slice(0, 10)} · ${r._count.items} รายการ`,
      deletedAt: r.deletedAt!.toISOString(),
    })),
    expenses: expenses.map((e) => ({
      id: e.id,
      label: e.docNo,
      sub: [e.title, formatCurrency(expenseNet(e))].filter(Boolean).join(" · "),
      deletedAt: e.deletedAt!.toISOString(),
    })),
    budgetLines: budgetLines.map((l) => ({
      id: l.id,
      label: l.name,
      sub: [`ปีงบ ${l.plan.fiscalYearBE}`, formatCurrency(MK_TRASH.reduce((s, k) => s + Number(l[k]), 0))].filter(Boolean).join(" · "),
      deletedAt: l.deletedAt!.toISOString(),
    })),
    pmBatches: pmBatches.map((b) => ({
      id: b.id,
      label: b.batchNo,
      sub: [b.title, `ปีงบ ${b.fiscalYear}`, b._count.tasks > 0 ? `${b._count.tasks} เครื่อง` : null].filter(Boolean).join(" · "),
      deletedAt: b.deletedAt!.toISOString(),
    })),
    pmSchedules: pmSchedules.map((s) => ({
      id: s.id,
      label: s.pmNo,
      sub: [s.deviceName, s.batchId ? "อยู่ในรอบ PM" : "PM เดี่ยว"].filter(Boolean).join(" · "),
      deletedAt: s.deletedAt!.toISOString(),
    })),
    contracts: contracts.map((c) => ({
      id: c.id,
      label: c.contractNo,
      sub: [c.title, c.vendor?.name ?? c.vendorName].filter(Boolean).join(" · "),
      deletedAt: c.deletedAt!.toISOString(),
    })),
  };
}

const DETAIL_TABLE = {
  computerSpecs: "assetComputerSpec", upsDetails: "assetUpsDetail", mobileDetails: "assetMobileDetail",
  networkDetails: "assetNetworkDetail", phoneDetails: "assetPhoneDetail", tvDetails: "assetTvDetail",
  printerDetails: "assetPrinterDetail",
} as const;

/**
 * กู้คืนอุปกรณ์จาก snapshot — สร้างแถวใหม่กลับตามข้อมูลเดิม (id ใหม่ รหัสอุปกรณ์เดิม) แล้วลง
 * movement "receive" ใหม่ 1 แถว (แถวเดิมถูกลบไปพร้อมอุปกรณ์ตอนลบจริง — ดู deleteAsset)
 * คืนรหัสอุปกรณ์ที่กู้คืนสำเร็จ, throw ถ้ากู้คืนไม่ได้ (ให้ผู้เรียก catch แล้วคืน error)
 */
async function restoreAssetSnapshot(snapshotId: number, email: string | null): Promise<string> {
  await requireCap("asset:update");
  const snap = await prisma.deletedAssetSnapshot.findUnique({ where: { id: snapshotId } });
  if (!snap) throw new Error("ไม่พบรายการในถังขยะ (อาจถูกกู้คืนหรือลบถาวรไปแล้ว)");

  const payload = snap.payload as unknown as {
    asset: Record<string, unknown> & { assetId: string; departmentId: number | null; siteId: number | null; vendorId: number | null; customData: unknown };
    detail: { kind: keyof typeof DETAIL_TABLE; row: Record<string, unknown> } | null;
  };
  const a = payload.asset;

  const clash = await prisma.asset.findUnique({ where: { assetId: a.assetId }, select: { id: true } });
  if (clash) throw new Error(`รหัสอุปกรณ์ "${a.assetId}" ถูกใช้ไปแล้ว — เปลี่ยนรหัสของแถวที่ใช้อยู่ก่อนแล้วค่อยกู้คืน`);

  const category = await prisma.assetCategory.findUnique({ where: { code: snap.categoryCode }, select: { id: true } });
  if (!category) throw new Error(`ไม่พบหมวด "${snap.categoryCode}" ในระบบแล้ว — กู้คืนไม่ได้`);

  // แผนก/ผู้ขาย/สาขาอาจถูกลบไปตั้งแต่ตอนที่อุปกรณ์นี้ถูกลบ — เช็คว่ายังอยู่จริงก่อนอ้างอิงซ้ำ กันกู้คืนไม่ขึ้นเพราะ FK
  const [dept, vendor, site] = await Promise.all([
    a.departmentId ? prisma.department.findUnique({ where: { id: a.departmentId }, select: { id: true } }) : null,
    a.vendorId ? prisma.vendor.findUnique({ where: { id: a.vendorId }, select: { id: true } }) : null,
    a.siteId ? prisma.site.findUnique({ where: { id: a.siteId }, select: { id: true } }) : null,
  ]);

  const restored = await prisma.$transaction(async (tx) => {
    const created = await tx.asset.create({
      data: {
        assetId: a.assetId, categoryId: category.id,
        // รหัสเดิมจากการเปลี่ยนรหัส — snapshot ก่อนมีคอลัมน์นี้ไม่มีค่า → []
        previousAssetIds: Array.isArray(a.previousAssetIds) ? (a.previousAssetIds as string[]) : [],
        assetCode: (a.assetCode as string | null) ?? null,
        itemType: (a.itemType as string | null) ?? null,
        deviceName: (a.deviceName as string | null) ?? null,
        brand: (a.brand as string | null) ?? null,
        series: (a.series as string | null) ?? null,
        serialNo: (a.serialNo as string | null) ?? null,
        manufacturerBarcode: (a.manufacturerBarcode as string | null) ?? null,
        departmentId: dept?.id ?? null,
        location: (a.location as string | null) ?? null,
        siteId: site?.id ?? null,
        dateAdded: a.dateAdded ? new Date(a.dateAdded as string) : null,
        purchaseYear: typeof a.purchaseYear === "number" ? a.purchaseYear : null,
        // เดิมตกหล่น — assignedTo ต้องว่างก่อนลบได้จริง (guard ยืนยันแล้ว) แต่ assignedDate (ครั้งล่าสุด
        // ที่เคยถูกเบิก) ไม่ได้ถูกเคลียร์คู่กันเสมอไป กู้คืนแล้วเงียบ ๆ หายไปทั้งที่ snapshot มีอยู่จริง
        assignedDate: a.assignedDate ? new Date(a.assignedDate as string) : null,
        acquisitionSource: (a.acquisitionSource as "purchase" | "from_stock" | "donation" | "transfer" | null) ?? null,
        purchasePrice: (a.purchasePrice as string | number | null) ?? null,
        vendorId: vendor?.id ?? null,
        warrantyEnd: a.warrantyEnd ? new Date(a.warrantyEnd as string) : null,
        warrantyAdvice: (a.warrantyAdvice as string | null) ?? null,
        status: (a.status as "active" | "spare" | "repair" | "retired" | "lost") ?? "spare",
        isLoanable: (a.isLoanable as boolean) ?? false,
        loanAccessories: (a.loanAccessories as string[]) ?? [],
        remark: (a.remark as string | null) ?? null,
        screenSize: (a.screenSize as string | null) ?? null,
        color: (a.color as string | null) ?? null,
        labelAttached: (a.labelAttached as boolean) ?? false,
        pmRequired: (a.pmRequired as boolean) ?? false,
        imageUrl: (a.imageUrl as string | null) ?? null,
        customData: (a.customData as Record<string, string> | null) ?? undefined,
        // จงใจไม่กู้คืน: assignedTo/parentAssetId/floorRoomId/pmPublicToken — guard ยืนยันแล้วว่าว่างอยู่
        // ก่อนลบ (หรือเป็นค่าที่ควร reset ใหม่อยู่แล้ว เช่น pmPublicToken สร้างแบบ lazy)
      },
    });
    if (payload.detail) {
      const table = DETAIL_TABLE[payload.detail.kind];
      const { assetId: _oldPk, ...rest } = payload.detail.row;
      await (tx[table] as unknown as { create: (args: { data: Record<string, unknown> }) => Promise<unknown> }).create({
        data: { ...rest, assetId: created.id },
      });
    }
    await tx.assetMovement.create({
      data: { assetId: created.id, movementType: "receive", movementDate: thTodayDate(), performedByEmail: email, notes: "กู้คืนอุปกรณ์จากถังขยะ" },
    });
    await tx.deletedAssetSnapshot.delete({ where: { id: snapshotId } });
    return created;
  });

  return restored.assetId;
}

export async function restoreItem(kind: TrashKind, id: number): Promise<ActionResult> {
  try {
    const { email } = await requireCap("masterdata:update");
    if (kind === "asset") {
      const assetId = await restoreAssetSnapshot(id, email);
      await logAudit({ entity: "asset", entityRef: assetId, action: "update", byEmail: email, summary: "กู้คืนอุปกรณ์จากถังขยะ" });
      revalidatePath("/settings/trash");
      revalidateRestored("asset");
      return { ok: true };
    }
    if (kind === "employee") await prisma.employee.update({ where: { id }, data: { deletedAt: null, isActive: true } });
    else if (kind === "department") await prisma.department.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "request") await prisma.repairRequest.update({ where: { id }, data: { deletedAt: null } });
    // กู้คืนคำขอเบิกไม่ย้อนผลข้างเคียงที่เกิดไปแล้ว — ถ้ามีรายการถูกจ่าย (issued) หรือสร้าง
    // Asset/StockItem จากการจ่ายไปแล้วก่อนลบ กู้คืนจะไม่ลบของที่สร้างไปแล้วหรือเปลี่ยนสถานะ item
    // กลับ แค่ทำให้คำขอกลับมาเห็นได้ (ProcurementRequestItem ไม่มี deletedAt ของตัวเอง ไม่ต้อง sync คืน)
    else if (kind === "procurement") await prisma.procurementRequest.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "access_request") await prisma.accessRequest.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "design_request") await prisma.designRequest.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "rca_case") await prisma.rcaCase.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "price_comparison") await prisma.priceComparison.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "signage_screen") await prisma.signageScreen.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "signage_media") {
      // สื่อหมดอายุ: งานรายวันลบไฟล์/เอกสารทิ้งแล้ว กู้คืนได้แค่ชื่อเปล่า ๆ ซึ่งเล่นไม่ได้
      const m = await prisma.signageMedia.findUnique({ where: { id }, select: { kind: true, landPath: true, portPath: true, doc: true } });
      if (m && ((m.kind === "file" && !m.landPath && !m.portPath) || (m.kind === "text" && m.doc === null))) {
        return { ok: false, error: "สื่อนี้หมดอายุและไฟล์ถูกลบไปแล้ว กู้คืนไม่ได้ — ลงสื่อใหม่แทน" };
      }
      await prisma.signageMedia.update({ where: { id }, data: { deletedAt: null } });
    }
    else if (kind === "idea") await prisma.improvementIdea.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "budget_project") await prisma.budgetProject.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "expense") await prisma.expense.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "purchase_requisition") await prisma.purchaseRequisition.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "budget_line") await prisma.budgetLine.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "pm_schedule") await prisma.pmSchedule.update({ where: { id }, data: { deletedAt: null } });
    else if (kind === "contract") await prisma.contract.update({ where: { id }, data: { deletedAt: null } });
    // กู้คืนทั้งรอบ: ตั้ง batch เป็น null ก่อน แล้วกู้เฉพาะ task ลูกที่ deletedAt ตรงกับของแม่พอดี (แม่นยำ
    // กว่ากู้ทุก task ที่ deletedAt != null เพราะบางงานอาจถูกลบแยกทีละงานไปก่อนหน้าคนละจังหวะ — ดูคอมเมนต์
    // ที่ deletePmBatch)
    else if (kind === "pm_batch") {
      const batch = await prisma.pmBatch.findUnique({ where: { id }, select: { deletedAt: true } });
      if (!batch) return { ok: false, error: "ไม่พบรอบนี้ในถังขยะ" };
      await prisma.$transaction([
        prisma.pmBatch.update({ where: { id }, data: { deletedAt: null } }),
        prisma.pmSchedule.updateMany({ where: { batchId: id, deletedAt: batch.deletedAt }, data: { deletedAt: null } }),
      ]);
    }
    else await prisma.softwareLicense.update({ where: { id }, data: { deletedAt: null } });
    await logAudit({ entity: kind, entityId: id, action: "update", byEmail: email, summary: "กู้คืนจากถังขยะ" });
    revalidateRestored(kind);
    revalidatePath("/settings"); revalidatePath("/settings/trash"); revalidatePath("/software"); revalidatePath("/repairs/requests"); revalidatePath("/procurement"); revalidatePath("/access-requests"); revalidatePath("/design"); revalidatePath("/ideas"); revalidatePath("/rca", "layout"); revalidatePath("/tools/price-compare", "layout"); revalidatePath("/budget", "layout"); revalidatePath("/pm"); revalidatePath("/contracts", "layout"); revalidatePath("/vendors", "layout"); revalidatePath("/signage", "layout");
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

/** ลบถาวร (admin เท่านั้น) — ถ้ามีข้อมูลผูกอยู่จะลบไม่ได้ */
export async function purgeItem(kind: TrashKind, id: number): Promise<ActionResult> {
  try {
    const { email } = await requireAdmin();
    if (kind === "asset") {
      const snap = await prisma.deletedAssetSnapshot.findUnique({ where: { id }, select: { assetId: true, payload: true } });
      if (!snap) return { ok: false, error: "ไม่พบรายการในถังขยะ" };
      await prisma.deletedAssetSnapshot.delete({ where: { id } });
      const imageUrl = (snap.payload as unknown as { asset?: { imageUrl?: string | null } })?.asset?.imageUrl;
      if (imageUrl) await purgeMedia([imageUrl]);
      await logAudit({ entity: "asset", entityRef: snap.assetId, action: "delete", byEmail: email, summary: "ลบถาวรจากถังขยะ" });
      revalidatePath("/settings/trash");
      return { ok: true };
    }
    if (kind === "employee") {
      // เก็บ path รูปก่อนลบ แล้วลบไฟล์ถ้าไม่ถูกใช้ร่วมกับบัญชีผู้ใช้ (กันไฟล์กำพร้า)
      const emp = await prisma.employee.findUnique({ where: { id }, select: { photoPath: true } });
      await prisma.employee.delete({ where: { id } });
      if (emp?.photoPath) {
        const shared = await prisma.appUser.count({ where: { photoPath: emp.photoPath } });
        if (shared === 0) await purgeMedia([emp.photoPath]);
      }
    }
    else if (kind === "department") await prisma.department.delete({ where: { id } });
    else if (kind === "request") {
      // ไฟล์แนบถูกเก็บไว้ตอน soft-delete (เพื่อให้กู้คืนแล้วรูปยังอยู่) — ลบถาวรค่อยเก็บกวาด
      const req = await prisma.repairRequest.findUnique({ where: { id }, select: { attachments: true, requestNo: true } });
      await prisma.repairRequest.delete({ where: { id } });
      await purgeMedia(req?.attachments ?? []);
    }
    else if (kind === "procurement") {
      const req = await prisma.procurementRequest.findUnique({ where: { id }, select: { attachments: true } });
      await prisma.procurementRequest.delete({ where: { id } }); // cascade ลบ ProcurementRequestItem (onDelete: Cascade)
      await purgeMedia(req?.attachments ?? []);
    }
    else if (kind === "access_request") await prisma.accessRequest.delete({ where: { id } }); // cascade ลบ steps/systems/accounts/tokens/tasks
    else if (kind === "design_request") {
      const req = await prisma.designRequest.findUnique({ where: { id }, select: { attachments: true, deliverables: true } });
      await prisma.designRequest.delete({ where: { id } }); // cascade ลบ design_request_pauses (onDelete: Cascade)
      await purgeMedia(req?.attachments ?? []); // deliverables เป็นข้อความอิสระ ไม่ใช่ path ใน storage เสมอไป ไม่ purge
    }
    // ไม่มีไฟล์แนบให้ purge (T-G ตัดช่องแนบไฟล์ออกจากฟอร์มเสนอไอเดีย) — cascade ลบ idea_supporters
    // เอง (onDelete: Cascade) ถ้าไอเดียนี้เคยถูกยกเป็นโครงการแล้ว FK ของ budget_projects.idea_id
    // เป็น ON DELETE SET NULL — โครงการยังอยู่ปกติ แค่ลิงก์ย้อนกลับหายไป
    else if (kind === "idea") await prisma.improvementIdea.delete({ where: { id } });
    // cascade ลบ capa_actions/capa_attachments (แถว) — ไฟล์หลักฐานจริงต้อง purgeMedia เอง · เรื่องที่อ้าง parentCaseId ถึงเคสนี้เป็น SET NULL
    else if (kind === "rca_case") {
      const files = await prisma.capaAttachment.findMany({ where: { action: { rcaCaseId: id } }, select: { filePath: true } });
      await prisma.rcaCase.delete({ where: { id } });
      await purgeMedia(files.map((f) => f.filePath));
    }
    // cascade ลบกิจกรรม/ผลงานรายสัปดาห์/ปัญหา/คำขอแก้ไข/ไฟล์แนบ (onDelete: Cascade ทุกตารางลูก)
    // — ไฟล์แนบยังต้อง purgeMedia เองเพราะ cascade ลบแค่แถวในตาราง ไม่ลบไฟล์จริงใน storage
    else if (kind === "budget_project") {
      const proj = await prisma.budgetProject.findUnique({ where: { id }, select: { attachments: { select: { filePath: true } } } });
      await prisma.budgetProject.delete({ where: { id } });
      await purgeMedia(proj?.attachments.map((a) => a.filePath) ?? []);
    }
    // cascade ลบรายการ/ใบเสนอราคา/บรรทัดราคา/แถวไฟล์แนบ (onDelete: Cascade ทุกตารางลูก) — ไฟล์ใบเสนอราคาจริงต้อง purgeMedia เอง
    else if (kind === "price_comparison") {
      const files = await prisma.priceQuoteAttachment.findMany({ where: { quote: { comparisonId: id } }, select: { filePath: true } });
      await prisma.priceComparison.delete({ where: { id } });
      await purgeMedia(files.map((f) => f.filePath));
    }
    // จอ: ผูกกับ media target (cascade) · รหัสผูกจอ SetNull · ไม่มีไฟล์ใน Storage
    else if (kind === "signage_screen") await prisma.signageScreen.delete({ where: { id } });
    // สื่อ: cascade ลบ target — ไฟล์ภาพ/วิดีโอแนวนอน-แนวตั้งใน Storage ต้อง purgeMedia เอง
    else if (kind === "signage_media") {
      const m = await prisma.signageMedia.findUnique({ where: { id }, select: { landPath: true, portPath: true, thumbPath: true, doc: true } });
      await prisma.signageMedia.delete({ where: { id } });
      await purgeMedia([m?.landPath, m?.portPath, m?.thumbPath, ...docPaths(parseSlideDoc(m?.doc))]);
    }
    // เอกสารการเงิน — ไม่มีไฟล์แนบให้ purge, ลบตรงได้เลย
    else if (kind === "expense") await prisma.expense.delete({ where: { id } });
    else if (kind === "purchase_requisition") await prisma.purchaseRequisition.delete({ where: { id } });
    else if (kind === "budget_line") await prisma.budgetLine.delete({ where: { id } });
    // PM ไม่มีไฟล์แนบให้ purge (checklist/events cascade ลบเอง onDelete: Cascade)
    else if (kind === "pm_schedule") await prisma.pmSchedule.delete({ where: { id } });
    else if (kind === "pm_batch") await prisma.pmBatch.delete({ where: { id } }); // cascade ลบ pm_schedules ลูกทั้งหมด (onDelete: Cascade)
    // ContractAsset/ContractAttachment ลบตาม cascade เอง (onDelete: Cascade ทั้งคู่) — ไฟล์แนบจริง
    // ใน storage ต้อง purgeMedia เองก่อน ไม่งั้นเหลือไฟล์กำพร้าที่ไม่มีแถวไหนอ้างถึงอีกต่อไป
    else if (kind === "contract") {
      const c = await prisma.contract.findUnique({ where: { id }, select: { attachments: { select: { filePath: true } } } });
      await prisma.contract.delete({ where: { id } });
      await purgeMedia(c?.attachments.map((a) => a.filePath) ?? []);
    }
    else await prisma.softwareLicense.delete({ where: { id } });
    await logAudit({ entity: kind, entityId: id, action: "delete", byEmail: email, summary: "ลบถาวรจากถังขยะ" });
    if (kind === "signage_screen" || kind === "signage_media") revalidateRestored(kind); // ล้างแท็ก signage + แจ้งจอ (ลบแถวถาวรแล้ว)
    revalidatePath("/settings/trash"); revalidatePath("/contracts", "layout"); revalidatePath("/vendors", "layout"); revalidatePath("/tools/price-compare", "layout");
    return { ok: true };
  } catch {
    return { ok: false, error: "ลบถาวรไม่ได้ — ยังมีข้อมูล/ประวัติผูกอยู่ (กู้คืนหรือรวมก่อน)" };
  }
}

const BULK_LIMIT = 100;

/** ทำทีละรายการด้วย action เดิม (ตรวจสิทธิ์ + audit ต่อรายการเหมือนกดทีละแถว) — รายการที่ล้มไม่ทำให้รายการอื่นหยุด */
async function runBulk(
  items: { kind: TrashKind; id: number }[],
  one: (kind: TrashKind, id: number) => Promise<ActionResult>,
): Promise<{ ok: boolean; done: number; failed: number; error?: string }> {
  if (!Array.isArray(items) || items.length === 0) return { ok: false, done: 0, failed: 0, error: "ยังไม่ได้เลือกรายการ" };
  if (items.length > BULK_LIMIT) return { ok: false, done: 0, failed: 0, error: `เลือกได้ครั้งละไม่เกิน ${BULK_LIMIT} รายการ` };
  let done = 0, failed = 0, error: string | undefined;
  for (const it of items) {
    const r = await one(it.kind, Number(it.id));
    if (r.ok) done++;
    else { failed++; error ??= r.error; }
  }
  return { ok: failed === 0, done, failed, error };
}

/** กู้คืนหลายรายการที่ติ๊กเลือกในถังขยะ */
export async function restoreItems(items: { kind: TrashKind; id: number }[]) {
  await requireCap("masterdata:update");
  return runBulk(items, restoreItem);
}

/** ลบถาวรหลายรายการที่ติ๊กเลือกในถังขยะ (ผู้ดูแลระบบเท่านั้น) */
export async function purgeItems(items: { kind: TrashKind; id: number }[]) {
  await requireAdmin();
  return runBulk(items, purgeItem);
}
