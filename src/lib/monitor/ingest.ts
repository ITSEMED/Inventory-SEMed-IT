import "server-only";
import { prisma } from "@/lib/prisma";
import { postDiscord, discordFields } from "@/lib/notify";
import { MONITOR_DOWN_AFTER, MONITOR_INTERVAL_MIN, classifyResult, nextMonitorState } from "./monitor.pure";
import type { MonitorResultIn } from "./payload";

/** ข้อความ Discord ที่ต้องยิงหลังบันทึกผล — route ห่อด้วย after() (Vercel ตัดงานที่ค้างหลังส่ง response) */
export type MonitorNotice = { kind: "down" | "recovered"; name: string; target: string; detail: string | null; minutes: number | null };

const SITE = () => process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "";

/**
 * บันทึกผลตรวจหนึ่งรอบ: แถวผลดิบ + สถานะล่าสุดของบริการ + เปิด/ปิดเหตุล่ม/ช้า (กติกาที่ nextMonitorState)
 * แต่ละบริการเขียนในธุรกรรมของตัวเอง — บริการหนึ่งพังไม่ทำให้ผลของบริการอื่นหาย
 */
export async function ingestMonitorResults(results: MonitorResultIn[], at: Date): Promise<{ saved: number; changed: number; notices: MonitorNotice[] }> {
  if (!results.length) return { saved: 0, changed: 0, notices: [] };
  const services = await prisma.monitorService.findMany({
    where: { id: { in: results.map((r) => r.id) } },
    select: { id: true, name: true, target: true, slowMs: true, status: true, failStreak: true, failSince: true },
  });
  const byId = new Map(services.map((s) => [s.id, s]));
  const notices: MonitorNotice[] = [];
  let saved = 0, changed = 0;
  for (const r of results) {
    const s = byId.get(r.id);
    if (!s) continue;
    const raw = classifyResult(r.ok, r.ms, s.slowMs);
    const tr = nextMonitorState(s, raw, at);
    const error = r.ok ? null : (r.error ?? (r.status ? `HTTP ${r.status}` : "ไม่ตอบ"));
    await prisma.$transaction(async (tx) => {
      await tx.monitorCheck.create({ data: { serviceId: s.id, at, result: raw, ms: r.ms, httpStatus: r.status, error } });
      if (tr.close) {
        await tx.monitorIncident.updateMany({ where: { serviceId: s.id, kind: tr.close, endedAt: null }, data: { endedAt: at } });
      }
      if (tr.open) {
        await tx.monitorIncident.create({ data: { serviceId: s.id, kind: tr.open.kind, startedAt: tr.open.startedAt, detail: tr.open.kind === "down" ? error : r.ms != null ? `ตอบ ${r.ms} ms` : null } });
      }
      await tx.monitorService.update({
        where: { id: s.id },
        data: {
          status: tr.status, failStreak: tr.failStreak, failSince: tr.failSince,
          ...(tr.status !== s.status ? { statusSince: tr.open?.startedAt ?? at } : {}),
          lastCheckedAt: at, lastMs: r.ms, lastHttpStatus: r.status, lastError: error,
          ...(r.ssl ? {
            sslNotBefore: r.ssl.notBefore, sslNotAfter: r.ssl.notAfter, sslIssuer: r.ssl.issuer,
            sslSubject: r.ssl.subject, sslErrors: r.ssl.errors, sslCheckedAt: at,
          } : {}),
        },
      });
    });
    saved++;
    if (tr.status !== s.status) changed++;
    if (tr.open?.kind === "down") {
      notices.push({ kind: "down", name: s.name, target: s.target, detail: error, minutes: Math.round((at.getTime() - tr.open.startedAt.getTime()) / 60_000) || MONITOR_DOWN_AFTER * MONITOR_INTERVAL_MIN });
    } else if (tr.close === "down") {
      const since = s.failSince;
      // ช่วงล่มจริง = ตั้งแต่เหตุเปิด (failSince ล้างไปแล้วในแถว จึงอ่านจากเหตุที่เพิ่งปิด)
      const inc = await prisma.monitorIncident.findFirst({ where: { serviceId: s.id, kind: "down", endedAt: at }, orderBy: { id: "desc" }, select: { startedAt: true } });
      const start = inc?.startedAt ?? since;
      notices.push({ kind: "recovered", name: s.name, target: s.target, detail: null, minutes: start ? Math.round((at.getTime() - start.getTime()) / 60_000) : null });
    }
  }
  return { saved, changed, notices };
}

/** ยิง Discord ของเหตุล่ม/กลับมา — ข้อความเดียวต่อรอบ (หลายบริการล่มพร้อมกันไม่ท่วมห้อง) */
export async function sendMonitorNotices(notices: MonitorNotice[]): Promise<void> {
  if (!notices.length) return;
  const link = SITE() ? `${SITE()}/network/monitor` : undefined;
  await postDiscord({
    embeds: notices.slice(0, 10).map((n) => ({
      title: n.kind === "down" ? `🔴 ${n.name} ล่ม` : `🟢 ${n.name} กลับมาใช้ได้แล้ว`,
      url: link,
      color: n.kind === "down" ? 0xdc2626 : 0x16a34a,
      fields: discordFields([
        ["ที่อยู่", n.target],
        [n.kind === "down" ? "อาการ" : "ล่มไปนาน", n.kind === "down" ? n.detail : n.minutes != null ? `${n.minutes} นาที` : null],
        ["ตรวจจาก", "เครื่องสแกนของโรงพยาบาล (ทุก 5 นาที ตลอด 24 ชม.)"],
      ]),
      timestamp: new Date().toISOString(),
    })),
  });
}
