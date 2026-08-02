import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { currentFiscalYearBE } from "@/lib/utils";
import { pendingRequestAgeDays } from "@/lib/utils/pending-request-age";
import { UNTRACEABLE_ASSET_WHERE, UNTRACEABLE_ASSET_REASON } from "@/lib/untraceable-asset";
import { countRedTier } from "@/lib/alerts/registry";

export type AlertItem = { assetId?: string; name: string; sub: string; href: string; days?: number | null };
/** เครื่องไม่มีผู้ถือครอง — มี id จริงของ Asset เพื่อเรียก issueAsset() มอบหมายเจ้าของได้ทันทีจาก /today */
export type NoOwnerAlertItem = AlertItem & { id: number };
/** ของสิ้นเปลืองหมด/ใกล้หมด — มี id จริงของ StockItem + จำนวนคงเหลือ/หน่วย เพื่อรับเข้าด่วนได้ทันทีจาก /today */
export type StockAlertItem = AlertItem & { id: number; onHand: number; unit: string };
/** ใบแจ้งซ่อมรอรับเข้า — มีจำนวนวันที่ค้างมาแล้ว (คำนวณจาก createdAt จริง) เพื่อเน้นแถวที่ค้างนานผิดปกติ */
export type PendingRequestAlertItem = AlertItem & { ageDays: number };
export type Alerts = {
  warranty: AlertItem[];      // ประกันหมดใน 90 วัน
  warrantyExpired: AlertItem[]; // ประกันหมดแล้ว
  upsBattery: AlertItem[];    // UPS เปลี่ยนแบตใน 30 วัน
  sim: AlertItem[];           // SIM หมดใน 30 วัน
  software: AlertItem[];      // Software license หมดอายุใน 90 วัน
  lowStock: StockAlertItem[];      // ของสิ้นเปลืองต่ำกว่า reorder
  outOfStock: StockAlertItem[];    // ของสิ้นเปลืองหมด (0)
  noOwner: NoOwnerAlertItem[];       // active แต่ไม่มีผู้ถือครอง (ผิดกฎ)
  overdueRepair: AlertItem[]; // ส่งซ่อมเกินกำหนดคืน
  dueTodayRepair: AlertItem[]; // ส่งซ่อมครบกำหนดคืนวันนี้ (ยังไม่เกิน)
  pendingRequests: PendingRequestAlertItem[]; // ใบแจ้งซ่อมรอรับเข้า
  pmOverdue: AlertItem[];     // PM เกินกำหนด
  pmDueToday: AlertItem[];    // PM ครบกำหนดวันนี้ (ยังไม่เกิน)
  ispContract: AlertItem[];   // สัญญา ISP ใกล้หมด (90 วัน)
  contractExpiring: AlertItem[]; // สัญญา/MA ใกล้หมด (60 วัน)
  componentWarranty: AlertItem[]; // ประกันชิ้นส่วนคอม (CPU/GPU/SSD…) ใกล้หมดใน 90 วัน
  overdueLoan: AlertItem[];   // ยืมอุปกรณ์ไปแล้วเลยกำหนดคืน
  notInspected: number;       // ยังไม่ตรวจ PM ปีปัจจุบัน (นับ)
  urgentCount: number;        // สำหรับกระดิ่ง (≤30 วัน + ของหมด)
};

/** วันคงเหลือ (นับจากเที่ยงคืนวันนี้) — ให้ตรงกับ daysUntil ที่ dashboard ใช้ */
function daysTo(d: Date): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((d.getTime() - today.getTime()) / 86400000);
}

export async function getAlerts(): Promise<Alerts> {
  const now = new Date();
  const in90 = new Date(Date.now() + 90 * 86400000);
  const in30 = new Date(Date.now() + 30 * 86400000);
  const currentBE = currentFiscalYearBE(now);
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
  const in60 = new Date(Date.now() + 60 * 86400000);

  const [warrantyRows, warrantyExpiredRows, upsRows, simRows, netSimRows, softwareRows, stockRows, noOwnerRows, overdueRepairRows, dueTodayRepairRows, pendingRequestRows, pmOverdueRows, pmDueTodayRows, ispRows, componentWarrantyRows, contractRows, activeCount, inspectedCount, overdueLoanRows] = await Promise.all([
    prisma.asset.findMany({
      where: { warrantyEnd: { gte: now, lte: in90 }, status: { in: ["active", "spare"] } },
      include: { category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "asc" },
    }),
    prisma.asset.findMany({
      where: { warrantyEnd: { lt: now }, status: { in: ["active", "spare"] } },
      include: { category: { select: { nameTh: true } } },
      orderBy: { warrantyEnd: "desc" }, take: 50,
    }),
    prisma.assetUpsDetail.findMany({
      where: { nextBatteryChangeDate: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, status: true } } },
    }),
    prisma.assetMobileDetail.findMany({
      where: { simExpiry: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
    }),
    // SIM ของอุปกรณ์เครือข่าย (router 4G ฯลฯ) — ใช้ simRenewalDate (category 13)
    prisma.assetNetworkDetail.findMany({
      where: { simRenewalDate: { gte: now, lte: in30 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, status: true } } },
    }),
    prisma.softwareLicense.findMany({
      where: { expiryDate: { gte: now, lte: in90 } },
      select: { id: true, softwareName: true, publisher: true, expiryDate: true },
      orderBy: { expiryDate: "asc" },
    }),
    prisma.stockItem.findMany({ where: { isActive: true }, select: { id: true, name: true, onHand: true, reorderLevel: true, unit: true } }),
    // active แต่ตามหาตัวไม่เจอ — ไม่มีทั้งเจ้าของ แผนก และสถานที่ (Business Rule 2)
    // where อยู่ที่ src/lib/untraceable-asset.ts ที่เดียว ใช้ร่วมกับกฎ /health
    prisma.asset.findMany({
      where: UNTRACEABLE_ASSET_WHERE,
      include: { category: { select: { nameTh: true } } },
      orderBy: { assetId: "asc" }, take: 100,
    }),
    // ส่งซ่อมเกินกำหนดคืน — เทียบกับ "เที่ยงคืนวันนี้" ไม่ใช่ now ตรงๆ เพราะ expectedReturn เป็น @db.Date
    // (เก็บเป็นเที่ยงคืน UTC) ถ้าเทียบกับ now แถวที่ครบกำหนด "วันนี้" จะเข้าเงื่อนไข lt:now ด้วย (เที่ยงคืน < เวลาปัจจุบันเสมอ)
    // กลายเป็นนับซ้ำกับ dueTodayRepair ด้านล่าง
    prisma.repairTicket.findMany({
      where: { status: { in: ["open", "in_progress"] }, expectedReturn: { lt: todayStart }, deletedAt: null },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
    // ส่งซ่อมครบกำหนดคืนวันนี้ (ยังไม่เกิน — เพื่อให้ทีมตามงานก่อนจะกลายเป็นเกินกำหนด)
    prisma.repairTicket.findMany({
      where: { status: { in: ["open", "in_progress"] }, expectedReturn: { gte: todayStart, lte: todayEnd }, deletedAt: null },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true } } },
      orderBy: { expectedReturn: "asc" },
    }),
    // ใบแจ้งซ่อมรอรับเข้า (ยังไม่แปลงเป็นใบงาน)
    prisma.repairRequest.findMany({
      where: { status: "new", deletedAt: null },
      select: { id: true, requestNo: true, reporterName: true, location: true, priority: true, createdAt: true },
      orderBy: { createdAt: "desc" }, take: 50,
    }),
    // PM เกินกำหนด (ยังไม่เสร็จ) — เทียบกับเที่ยงคืนวันนี้ เหตุผลเดียวกับ overdueRepair ด้านบน
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { lt: todayStart } },
      select: { id: true, pmNo: true, deviceName: true, dueDate: true },
      orderBy: { dueDate: "asc" }, take: 50,
    }),
    // PM ครบกำหนดวันนี้ (ยังไม่เกิน)
    prisma.pmSchedule.findMany({
      where: { status: { not: "done" }, dueDate: { gte: todayStart, lte: todayEnd } },
      select: { id: true, pmNo: true, deviceName: true, dueDate: true },
      orderBy: { dueDate: "asc" }, take: 50,
    }),
    // สัญญา ISP (Router) ใกล้หมดใน 90 วัน
    prisma.assetNetworkDetail.findMany({
      where: { ispContractEnd: { gte: now, lte: in90 } },
      include: { asset: { select: { assetId: true, deviceName: true, brand: true, status: true } } },
      orderBy: { ispContractEnd: "asc" },
    }),
    // ประกันชิ้นส่วนคอม — เดิมระบบไม่เคยมองตารางนี้เลย CPU/GPU/SSD หมดประกันจึงไม่มีใครรู้
    // เอาเฉพาะชิ้นที่ยังติดตั้งอยู่ (status active) และเครื่องแม่ยังไม่ถูก retire
    prisma.assetComponent.findMany({
      where: {
        status: "active",
        warrantyEnd: { gte: now, lte: in90 },
        asset: { status: { in: ["active", "spare"] } },
        // ชิ้นที่ส่งซ่อม/เคลมอยู่ตอนนี้ ไม่ต้องเตือนเรื่องประกัน — ของอยู่ที่ร้านแล้ว
        // เตือนไปก็ทำอะไรไม่ได้ กลายเป็น noise บังรายการที่ยังต้องจัดการจริง
        claimTickets: { none: { status: { in: ["open", "in_progress"] }, deletedAt: null } },
      },
      include: { asset: { select: { assetId: true, deviceName: true } } },
      orderBy: { warrantyEnd: "asc" },
    }),
    // สัญญา/MA ใกล้หมด (60 วัน)
    prisma.contract.findMany({
      where: { deletedAt: null, endDate: { gte: now, lte: in60 } },
      select: { id: true, contractNo: true, title: true, endDate: true },
      orderBy: { endDate: "asc" },
    }),
    prisma.asset.count({ where: { status: { in: ["active", "spare"] } } }),
    // นับเฉพาะการตรวจของเครื่องที่ยัง active/spare (กัน undercount จากเครื่องที่ตรวจแล้วภายหลัง retire)
    prisma.assetInspection.count({ where: { fiscalYear: currentBE, asset: { status: { in: ["active", "spare"] } } } }),
    // ยืมอุปกรณ์แล้วเลยกำหนดคืน — เดิมระบบไม่เคยมองตารางนี้เลย ของยืมออกไปแล้วหายเงียบได้
    // เทียบกับเที่ยงคืนวันนี้ (endDate เป็น @db.Date) เหตุผลเดียวกับ overdueRepair ด้านบน
    prisma.assetLoan.findMany({
      where: { status: "picked_up", endDate: { lt: todayStart } },
      include: {
        asset: { select: { assetId: true, deviceName: true, brand: true } },
        department: { select: { name: true } },
      },
      orderBy: { endDate: "asc" }, take: 50,
    }),
  ]);

  const warranty: AlertItem[] = warrantyRows.map((a) => ({
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: `ประกันหมดใน ${daysTo(a.warrantyEnd!)} วัน`, href: `/assets/item/${a.assetId}`, days: daysTo(a.warrantyEnd!),
  }));
  const upsBattery: AlertItem[] = upsRows.filter((u) => u.asset.status !== "retired").map((u) => ({
    assetId: u.asset.assetId, name: `${u.asset.assetId} · ${u.asset.deviceName ?? u.asset.brand ?? "UPS"}`,
    sub: u.nextBatteryChangeDate ? `เปลี่ยนแบตใน ${daysTo(u.nextBatteryChangeDate)} วัน` : "ถึงกำหนดเปลี่ยนแบต",
    href: `/assets/item/${u.asset.assetId}`, days: u.nextBatteryChangeDate ? daysTo(u.nextBatteryChangeDate) : 0,
  }));
  const sim: AlertItem[] = [
    ...simRows.map((m) => ({
      assetId: m.asset.assetId, name: `${m.asset.assetId} · ${m.asset.deviceName ?? m.asset.brand ?? "มือถือ"}`,
      sub: m.simExpiry ? `SIM หมดใน ${daysTo(m.simExpiry)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${m.asset.assetId}`,
      days: m.simExpiry ? daysTo(m.simExpiry) : 0,
    })),
    ...netSimRows.filter((nrow) => nrow.asset.status !== "retired").map((nrow) => ({
      assetId: nrow.asset.assetId, name: `${nrow.asset.assetId} · ${nrow.asset.deviceName ?? nrow.asset.brand ?? "อุปกรณ์เครือข่าย"}`,
      sub: nrow.simRenewalDate ? `SIM หมดใน ${daysTo(nrow.simRenewalDate)} วัน` : "SIM ใกล้หมด", href: `/assets/item/${nrow.asset.assetId}`,
      days: nrow.simRenewalDate ? daysTo(nrow.simRenewalDate) : 0,
    })),
  ];
  const software: AlertItem[] = softwareRows.map((s) => ({
    name: s.softwareName ?? "Software",
    sub: `${s.publisher ? s.publisher + " · " : ""}หมดอายุใน ${daysTo(s.expiryDate!)} วัน`,
    href: `/software`, days: daysTo(s.expiryDate!),
  }));
  const lowStock: StockAlertItem[] = stockRows
    .filter((s) => s.reorderLevel > 0 && s.onHand > 0 && s.onHand <= s.reorderLevel)
    .map((s) => ({ id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `คงเหลือ ${s.onHand}/${s.reorderLevel} ${s.unit}`, href: `/stock/${s.id}`, days: null }));
  const outOfStock: StockAlertItem[] = stockRows
    .filter((s) => s.onHand === 0)
    .map((s) => ({ id: s.id, onHand: s.onHand, unit: s.unit, name: s.name, sub: `หมด (0 ${s.unit})`, href: `/stock/${s.id}`, days: 0 }));

  const warrantyExpired: AlertItem[] = warrantyExpiredRows.map((a) => ({
    assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: `ประกันหมดแล้ว (${daysTo(a.warrantyEnd!)} วัน)`, href: `/assets/item/${a.assetId}`, days: daysTo(a.warrantyEnd!),
  }));
  const noOwner: NoOwnerAlertItem[] = noOwnerRows.map((a) => ({
    id: a.id, assetId: a.assetId, name: `${a.assetId} · ${a.deviceName ?? a.brand ?? a.category.nameTh}`,
    sub: UNTRACEABLE_ASSET_REASON, href: `/assets/item/${a.assetId}`, days: null,
  }));
  const overdueRepair: AlertItem[] = overdueRepairRows.map((t) => ({
    assetId: t.asset.assetId, name: `${t.ticketNo} · ${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    sub: t.expectedReturn ? `เกินกำหนดคืน ${Math.abs(daysTo(t.expectedReturn))} วัน` : "เกินกำหนดคืน",
    href: `/repairs`, days: t.expectedReturn ? daysTo(t.expectedReturn) : 0,
  }));
  const dueTodayRepair: AlertItem[] = dueTodayRepairRows.map((t) => ({
    assetId: t.asset.assetId, name: `${t.ticketNo} · ${t.asset.assetId} ${t.asset.deviceName ?? t.asset.brand ?? ""}`.trim(),
    sub: "ครบกำหนดคืนวันนี้", href: `/repairs`, days: 0,
  }));
  const pendingRequests: PendingRequestAlertItem[] = pendingRequestRows.map((r) => ({
    ageDays: pendingRequestAgeDays(r.createdAt, now),
    name: `${r.requestNo} · ${r.reporterName}`, sub: `${r.location} · รอรับเข้า`, href: `/repairs/requests`, days: null,
  }));
  const pmOverdue: AlertItem[] = pmOverdueRows.map((p) => ({
    name: `${p.pmNo} · ${p.deviceName}`, sub: `เกินกำหนด ${Math.abs(daysTo(p.dueDate))} วัน`, href: `/pm`, days: daysTo(p.dueDate),
  }));
  const pmDueToday: AlertItem[] = pmDueTodayRows.map((p) => ({
    name: `${p.pmNo} · ${p.deviceName}`, sub: "ครบกำหนดวันนี้", href: `/pm`, days: 0,
  }));
  const ispContract: AlertItem[] = ispRows.filter((r) => r.asset.status !== "retired").map((r) => ({
    assetId: r.asset.assetId, name: `${r.asset.assetId} · ${r.asset.deviceName ?? r.asset.brand ?? "Router"}`,
    sub: r.ispContractEnd ? `สัญญา ISP หมดใน ${daysTo(r.ispContractEnd)} วัน` : "สัญญา ISP ใกล้หมด",
    href: `/assets/item/${r.asset.assetId}`, days: r.ispContractEnd ? daysTo(r.ispContractEnd) : 0,
  }));

  const COMPONENT_LABEL: Record<string, string> = {
    cpu: "CPU", ram: "RAM", storage: "Storage", gpu: "การ์ดจอ", motherboard: "เมนบอร์ด",
    psu: "Power Supply", case_chassis: "เคส", cooler: "ชุดระบายความร้อน", monitor: "จอมอนิเตอร์", other: "ชิ้นส่วน",
  };
  const componentWarranty: AlertItem[] = componentWarrantyRows.map((c) => ({
    assetId: c.asset.assetId,
    name: `${c.asset.assetId} · ${COMPONENT_LABEL[c.componentType] ?? c.componentType}${c.brand ? ` ${c.brand}` : ""}${c.model ? ` ${c.model}` : ""}`.trim(),
    sub: `ประกันชิ้นส่วนหมดใน ${daysTo(c.warrantyEnd!)} วัน${c.asset.deviceName ? ` · ${c.asset.deviceName}` : ""}`,
    href: `/assets/item/${c.asset.assetId}`,
    days: daysTo(c.warrantyEnd!),
  }));

  const contractExpiring: AlertItem[] = contractRows.map((c) => ({
    name: `${c.contractNo} · ${c.title}`, sub: `สัญญาหมดใน ${daysTo(c.endDate)} วัน`, href: `/contracts`, days: daysTo(c.endDate),
  }));

  const overdueLoan: AlertItem[] = overdueLoanRows.map((l) => ({
    assetId: l.asset.assetId,
    name: `${l.loanNo} · ${l.asset.assetId} ${l.asset.deviceName ?? l.asset.brand ?? ""}`.trim(),
    sub: `${l.borrowerName}${l.borrowerSurname ? ` ${l.borrowerSurname}` : ""}${l.department ? ` (${l.department.name})` : ""} · เกินกำหนดคืน ${Math.abs(daysTo(l.endDate))} วัน`,
    href: `/loans/${l.loanNo}`, days: daysTo(l.endDate),
  }));

  const notInspected = Math.max(0, activeCount - inspectedCount);
  // เลขแดงบนกระดิ่ง = "ต้องลงมือวันนี้" เท่านั้น — กฎว่าหมวดไหนนับ/ไม่นับอยู่ที่ registry ที่เดียว
  // ของเดิมนับ warrantyExpired (229 รายการ) กับ lowStock เข้ามาด้วย เลขเลยค้างหลักร้อยตลอดจนไม่ได้บอกอะไร
  const urgentCount = countRedTier({
    warranty, warrantyExpired, upsBattery, sim, software, componentWarranty,
    ispContract, contractExpiring, lowStock, outOfStock, noOwner,
    overdueRepair, dueTodayRepair, pendingRequests, pmOverdue, pmDueToday, overdueLoan,
  });

  return { warranty, warrantyExpired, upsBattery, sim, software, lowStock, outOfStock, noOwner, overdueRepair, dueTodayRepair, pendingRequests, pmOverdue, pmDueToday, ispContract, contractExpiring, componentWarranty, overdueLoan, notInspected, urgentCount };
}

/**
 * cached — dashboard/alerts เข้าบ่อย; ยอมช้าได้ ≤2 นาที เพื่อลด ~15 query ต่อการโหลด
 * ["dashboard-alerts"] ที่ผ่านมาเป็นแค่ keyParts ไม่ใช่ tag จริง — revalidatePath("/alerts") จาก action อื่น
 * invalidate ได้แค่ตอนอ่านซ้ำที่ path "/alerts" เอง (ผ่าน implicit soft tag) หน้าอื่นที่เรียก getCachedAlerts
 * (เช่น /dashboard) ไม่โดน invalidate เลย — ใส่ tags จริงเพื่อให้ revalidateTag("dashboard-alerts") ใช้ได้ทุกหน้า
 */
export const getCachedAlerts = unstable_cache(getAlerts, ["dashboard-alerts"], { revalidate: 120, tags: ["dashboard-alerts"] });
