import "server-only";
import { prisma } from "@/lib/prisma";
import type { RcaStatus } from "@prisma/client";
import { getNameMap } from "@/lib/user-names.server";
import { resolveName } from "@/lib/user-names";
import { loadRcaSettings } from "@/lib/rca-query";
import { fmeaLevel, rpnOf, type FmeaLevel } from "@/lib/rca/fmea.pure";

/**
 * ตัวโหลดแท็บ FMEA ของหน้า /rca — ไม่ใช่ "use server" ไม่ครอบ unstable_cache (ข้อมูลไม่กี่สิบแถว และใช้เกณฑ์จากตั้งค่าสด)
 * หน้าเรียก requireCap("rca:view") เองก่อน · วันที่แปลงเป็น ISO string ก่อนส่ง client
 */
export type FmeaRow = {
  id: number;
  system: string;
  failureMode: string;
  effect: string;
  cause: string | null;
  currentControls: string | null;
  severity: number;
  occurrence: number;
  detection: number;
  rpn: number;
  level: FmeaLevel;
  afterOccurrence: number | null;
  afterDetection: number | null;
  afterRpn: number | null;
  afterLevel: FmeaLevel | null;
  afterNote: string | null;
  reassessedAt: string | null;
  reassessedByName: string | null;
  ownerEmail: string;
  ownerName: string;
  rcaCase: { caseNo: string; status: RcaStatus; capaTotal: number; capaVerified: number } | null;
  /** ความเสี่ยงสูงแต่ยังไม่มีเรื่อง RCA/มาตรการรองรับ */
  needsAction: boolean;
};

export async function loadFmea() {
  const settings = await loadRcaSettings();
  const items = await prisma.fmeaItem.findMany({
    include: { rcaCase: { select: { caseNo: true, status: true, deletedAt: true, actions: { select: { status: true } } } } },
    orderBy: [{ id: "asc" }],
  });
  const names = await getNameMap([...items.map((i) => i.ownerEmail), ...items.map((i) => i.reassessedByEmail)]);
  const threshold = settings.fmeaRpnThreshold;

  const rows: FmeaRow[] = items.map((i) => {
    const rpn = rpnOf(i.severity, i.occurrence, i.detection);
    const afterRpn = i.afterOccurrence != null && i.afterDetection != null ? rpnOf(i.severity, i.afterOccurrence, i.afterDetection) : null;
    // เรื่อง RCA ที่ถูกลบลงถังขยะ = ไม่นับว่าผูกอยู่
    const c = i.rcaCase && !i.rcaCase.deletedAt ? i.rcaCase : null;
    const activeActions = c ? c.actions.filter((a) => a.status !== "cancelled") : [];
    const level = fmeaLevel(rpn, threshold);
    return {
      id: i.id, system: i.system, failureMode: i.failureMode, effect: i.effect, cause: i.cause, currentControls: i.currentControls,
      severity: i.severity, occurrence: i.occurrence, detection: i.detection, rpn, level,
      afterOccurrence: i.afterOccurrence, afterDetection: i.afterDetection, afterRpn,
      afterLevel: afterRpn != null ? fmeaLevel(afterRpn, threshold) : null,
      afterNote: i.afterNote, reassessedAt: i.reassessedAt?.toISOString() ?? null,
      reassessedByName: i.reassessedByEmail ? resolveName(names, i.reassessedByEmail) : null,
      ownerEmail: i.ownerEmail, ownerName: resolveName(names, i.ownerEmail) ?? i.ownerEmail,
      rcaCase: c ? { caseNo: c.caseNo, status: c.status, capaTotal: activeActions.length, capaVerified: activeActions.filter((a) => a.status === "verified").length } : null,
      needsAction: (afterRpn ?? rpn) >= threshold && (!c || activeActions.length === 0),
    };
  });

  return {
    rows,
    threshold,
    stats: {
      total: rows.length,
      high: rows.filter((r) => (r.afterRpn ?? r.rpn) >= threshold).length,
      needsAction: rows.filter((r) => r.needsAction).length,
      reassessed: rows.filter((r) => r.afterRpn != null).length,
    },
  };
}

export type FmeaData = Awaited<ReturnType<typeof loadFmea>>;
