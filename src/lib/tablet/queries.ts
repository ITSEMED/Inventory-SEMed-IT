import "server-only";
import { prisma } from "@/lib/prisma";
import { todayISOInThailand } from "@/lib/utils";
import { TABLET_CATEGORY_CODE } from "./provision";
import { deriveTabletStatus, naturalCompare, effectiveTabletName, rollupCheckout, tabletDisplayName } from "./status.pure";
import type { TabletCardRow, TabletCheckoutRow } from "./view-types";

/** คอลัมน์ `@db.Date` อ่านกลับมาเป็นเที่ยงคืน UTC ของวันนั้น — ตัดเป็น yyyy-mm-dd ได้ตรง ๆ */
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const ACTIVE = ["requested", "approved", "picked_up"] as const;
/** ประวัติย้อนหลังที่ดึงมาแสดง — กันหน้าหนักเมื่อสะสมนาน (ตารางแบ่งหน้าฝั่ง client) */
const HISTORY_LOANS_LIMIT = 600;

/** เวลาปัจจุบันฝั่ง server (ms) — ส่งลง client เป็น prop แทนการเรียก Date.now() ตอน render */
export function serverNowMs(): number {
  return Date.now();
}

export async function loadTabletCards(): Promise<TabletCardRow[]> {
  const today = todayISOInThailand();
  const assets = await prisma.asset.findMany({
    where: { category: { code: TABLET_CATEGORY_CODE }, status: { notIn: ["retired", "lost", "transferred"] } },
    select: {
      id: true, assetId: true, deviceName: true, brand: true, serialNo: true, status: true,
      mobileDetails: { select: { numberLabel: true } },
      tabletDevice: {
        select: {
          serialNumber: true, fcmToken: true, lastCheckinAt: true, lastLocation: true, batteryLevel: true, agentVersion: true,
          lastCommandResult: true, cameraDisabled: true, wifiDisabled: true, bluetoothDisabled: true,
        },
      },
      loans: { where: { status: { in: [...ACTIVE] } }, select: { borrowerName: true, endDate: true }, orderBy: { endDate: "asc" }, take: 1 },
      problemNotes: { where: { kind: "problem", resolved: false }, select: { rootCause: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  return assets
    .map((a): TabletCardRow => {
      const loan = a.loans[0] ?? null;
      const d = a.tabletDevice;
      return {
        id: a.id, number: a.assetId, name: effectiveTabletName(a.deviceName, a.mobileDetails?.numberLabel), noLabel: a.mobileDetails?.numberLabel?.trim() || null, brand: a.brand,
        serialNumber: d?.serialNumber ?? a.serialNo ?? null,
        status: deriveTabletStatus({ assetStatus: a.status, hasActiveLoan: !!loan }),
        borrower: loan?.borrowerName ?? null,
        dueDate: loan ? dateOnly(loan.endDate) : null,
        overdue: !!loan && dateOnly(loan.endDate) < today,
        problem: a.problemNotes[0]?.rootCause ?? null,
        device: d && {
          hasToken: !!d.fcmToken, // ตัว token ไม่ถูกส่งลง client
          lastCheckinAt: d.lastCheckinAt?.toISOString() ?? null, lastLocation: d.lastLocation, batteryLevel: d.batteryLevel,
          agentVersion: d.agentVersion, lastCommandResult: d.lastCommandResult,
          cameraDisabled: d.cameraDisabled, wifiDisabled: d.wifiDisabled, bluetoothDisabled: d.bluetoothDisabled,
        },
      };
    })
    .sort((x, y) => naturalCompare(tabletDisplayName(x.name, x.number), tabletDisplayName(y.name, y.number)));
}

/** รายการเบิกของแท็บเล็ต — รวมใบยืมที่ใช้ requestGroupToken เดียวกันเป็น 1 รายการ (เบิกหลายเครื่องในคราวเดียว) */
export async function loadTabletCheckouts(): Promise<TabletCheckoutRow[]> {
  const today = todayISOInThailand();
  const loans = await prisma.assetLoan.findMany({
    where: { asset: { category: { code: TABLET_CATEGORY_CODE } } },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LOANS_LIMIT,
    select: {
      id: true, loanNo: true, status: true, requestGroupToken: true, borrowerName: true, note: true, startDate: true, endDate: true,
      createdAt: true, createdByEmail: true, returnedAt: true, returnedByName: true, returnedNote: true, returnedCondition: true, handoverAccessories: true,
      asset: { select: { assetId: true, deviceName: true, mobileDetails: { select: { numberLabel: true } } } },
    },
  });
  const groups = new Map<string, typeof loans>();
  for (const l of loans) {
    const key = l.requestGroupToken ?? `single-${l.id}`;
    const arr = groups.get(key);
    if (arr) arr.push(l); else groups.set(key, [l]);
  }
  const rows: TabletCheckoutRow[] = [];
  for (const [key, ls] of groups) {
    const first = ls[0];
    const rollup = rollupCheckout(ls);
    const acc = Array.isArray(first.handoverAccessories) ? (first.handoverAccessories as { name?: string }[]) : [];
    const chargers = Number(acc.map((a) => a?.name?.match(/ที่ชาร์จ\s+(\d+)/)?.[1]).find(Boolean) ?? 0);
    const returned = ls.filter((l) => l.returnedAt).sort((a, b) => b.returnedAt!.getTime() - a.returnedAt!.getTime())[0];
    rows.push({
      key, groupToken: first.requestGroupToken, company: first.borrowerName, chargers, notes: first.note,
      startDate: dateOnly(first.startDate), endDate: dateOnly(first.endDate),
      createdAt: first.createdAt.toISOString(), createdBy: first.createdByEmail,
      returnedAt: returned?.returnedAt ? dateOnly(returned.returnedAt) : null, returnedBy: returned?.returnedByName ?? null, returnNote: returned?.returnedNote ?? null,
      rollup, overdue: rollup === "PENDING" && dateOnly(first.endDate) < today,
      tablets: ls
        .map((l) => ({ loanId: l.id, loanNo: l.loanNo, assetCode: l.asset.assetId, label: tabletDisplayName(effectiveTabletName(l.asset.deviceName, l.asset.mobileDetails?.numberLabel), l.asset.assetId), status: l.status, hasProblem: l.returnedCondition === "damaged" }))
        .sort((a, b) => naturalCompare(a.label, b.label)),
    });
  }
  return rows;
}
