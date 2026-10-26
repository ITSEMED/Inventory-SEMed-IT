import "server-only";
import { prisma } from "@/lib/prisma";
import { planVlanUpdate } from "./plan";
import type { ParsedScan } from "./payload";
import type { ScanVlan } from "./vlans";

/**
 * เขียนผลสแกน 1 รอบลงตาราง (เรียกจาก POST /api/agent/ip-scan) — ทั้งรอบใน transaction เดียว
 * วงที่เครื่องสแกนดึงข้อมูลไม่ได้ (เช่น FortiGate ล่ม/token หมดอายุ) อัปเดตแค่สถานะของวง ไม่แตะรายการเครื่อง
 * เพื่อไม่ให้ทั้งวงขึ้น "ไม่ตอบ" เพราะปัญหาฝั่งเครื่องสแกน
 */
export async function ingestScan(deviceId: number, scan: ParsedScan, nets: readonly ScanVlan[], now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const applied: number[] = [];
    const failed: number[] = [];
    let created = 0;
    for (const v of scan.vlans) {
      const def = nets.find((x) => x.id === v.vlan)!;
      if (!v.ok) {
        await tx.ipScanVlanState.upsert({
          where: { vlanId: v.vlan },
          create: { vlanId: v.vlan, lastAttemptAt: now, lastError: v.error },
          update: { lastAttemptAt: now, lastError: v.error },
        });
        failed.push(v.vlan);
        continue;
      }
      const existing = await tx.ipScanHost.findMany({
        where: { vlanId: v.vlan },
        select: { id: true, mac: true, ip: true, hostname: true, openPorts: true, sources: true, alive: true, missedScans: true },
      });
      const prev = await tx.ipScanVlanState.findUnique({ where: { vlanId: v.vlan }, select: { suspectLow: true } });
      const plan = planVlanUpdate(existing, v.hosts, now, { local: def.source === "local", prevSuspect: prev?.suspectLow ?? false });
      if (plan.create.length) {
        await tx.ipScanHost.createMany({ data: plan.create.map((c) => ({ ...c, vlanId: v.vlan, firstSeenAt: now, lastSeenAt: now })), skipDuplicates: true });
      }
      if (plan.seenIds.length) {
        await tx.ipScanHost.updateMany({ where: { id: { in: plan.seenIds } }, data: { lastSeenAt: now, missedScans: 0, seenCount: { increment: 1 } } });
      }
      for (const c of plan.changed) await tx.ipScanHost.update({ where: { id: c.id }, data: c.data });
      // แถวที่ไม่เห็นรอบนี้ — lastSeenAt < now กันแถวที่เพิ่งสร้างข้างบน (ไม่อยู่ใน seenIds) ไม่ให้โดนนับด้วย
      if (!plan.suspectLow) {
        await tx.ipScanHost.updateMany({ where: { vlanId: v.vlan, id: { notIn: plan.seenIds }, lastSeenAt: { lt: now } }, data: { missedScans: { increment: 1 } } });
      }
      const state = { lastAttemptAt: now, lastSuccessAt: now, lastError: null, lastHostCount: v.hosts.length, lastDurationMs: scan.durationMs, suspectLow: plan.suspectLow };
      await tx.ipScanVlanState.upsert({
        where: { vlanId: v.vlan },
        create: { vlanId: v.vlan, ...state, successCount: 1 },
        update: { ...state, successCount: { increment: 1 } },
      });
      applied.push(v.vlan);
      created += plan.create.length;
    }
    // ผลเข้าแล้ว = ปุ่ม "สแกนตอนนี้" กลับมากดได้ (ดู requestIpScanNow)
    await tx.agentDevice.update({ where: { id: deviceId }, data: { scanDispatchedAt: null } });
    return { applied, failed, created };
  }, { timeout: 60_000, maxWait: 15_000 });
}
