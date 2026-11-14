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
 *
 * รอบปกติ (ไม่มีบริการไหนเปลี่ยนสถานะ) เขียน 2 คำสั่งรวดเดียว: createMany ผลดิบ + UPDATE … FROM UNNEST ทุกบริการ
 * (ลด CPU ของ Vercel 2569-11-14 — เดิมธุรกรรมแยกต่อบริการ ~4 คำสั่ง × 8 บริการ ทุก ~5 นาที ตลอด 24 ชม.
 * ≈ 0.2 วิ CPU ต่อรอบ) · บริการที่เปิด/ปิดเหตุยังเขียนในธุรกรรมของตัวเองแบบเดิม (นาน ๆ ครั้ง)
 */
export async function ingestMonitorResults(results: MonitorResultIn[], at: Date): Promise<{ saved: number; changed: number; notices: MonitorNotice[] }> {
  if (!results.length) return { saved: 0, changed: 0, notices: [] };
  const services = await prisma.monitorService.findMany({
    where: { id: { in: results.map((r) => r.id) } },
    select: { id: true, name: true, target: true, slowMs: true, status: true, failStreak: true, failSince: true },
  });
  const byId = new Map(services.map((s) => [s.id, s]));
  const notices: MonitorNotice[] = [];
  let changed = 0;

  type Row = { s: (typeof services)[number]; r: MonitorResultIn; raw: ReturnType<typeof classifyResult>; tr: ReturnType<typeof nextMonitorState>; error: string | null };
  const rows: Row[] = [];
  const seen = new Set<number>();
  for (const r of results) {
    const s = byId.get(r.id);
    if (!s || seen.has(s.id)) continue; // id ซ้ำในรอบเดียว = ใช้ผลแรก (UPDATE … FROM แถวซ้ำจะได้ค่าไม่แน่นอน)
    seen.add(s.id);
    const raw = classifyResult(r.ok, r.ms, s.slowMs);
    rows.push({ s, r, raw, tr: nextMonitorState(s, raw, at), error: r.ok ? null : (r.error ?? (r.status ? `HTTP ${r.status}` : "ไม่ตอบ")) });
  }
  if (!rows.length) return { saved: 0, changed: 0, notices: [] };

  await prisma.monitorCheck.createMany({
    data: rows.map(({ s, r, raw, error }) => ({ serviceId: s.id, at, result: raw, ms: r.ms, httpStatus: r.status, error })),
  });

  const steady = rows.filter(({ s, tr }) => !tr.open && !tr.close && tr.status === s.status);
  const moving = rows.filter((x) => !steady.includes(x));

  if (steady.length) {
    // ส่งทุกช่องเป็นข้อความแล้วแปลงชนิดใน SQL — ไม่ต้องพึ่งการเดาชนิดของ array ที่มี null ของ Prisma
    const col = <T,>(f: (x: Row) => T) => steady.map(f);
    const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
    const str = (n: number | null | undefined) => (n == null ? null : String(n));
    await prisma.$executeRaw`
      UPDATE monitor_services AS m SET
        status = v.status,
        fail_streak = v.fail_streak::int,
        fail_since = v.fail_since::timestamp(3),
        last_checked_at = ${at},
        last_ms = v.last_ms::int,
        last_http_status = v.last_http_status::int,
        last_error = v.last_error,
        ssl_not_before = CASE WHEN v.has_ssl = '1' THEN v.ssl_not_before::timestamp(3) ELSE m.ssl_not_before END,
        ssl_not_after = CASE WHEN v.has_ssl = '1' THEN v.ssl_not_after::timestamp(3) ELSE m.ssl_not_after END,
        ssl_issuer = CASE WHEN v.has_ssl = '1' THEN v.ssl_issuer ELSE m.ssl_issuer END,
        ssl_subject = CASE WHEN v.has_ssl = '1' THEN v.ssl_subject ELSE m.ssl_subject END,
        ssl_errors = CASE WHEN v.has_ssl = '1' THEN v.ssl_errors ELSE m.ssl_errors END,
        ssl_checked_at = CASE WHEN v.has_ssl = '1' THEN ${at} ELSE m.ssl_checked_at END,
        updated_at = ${at}
      FROM UNNEST(
        ${col((x) => String(x.s.id))}::text[], ${col((x) => x.tr.status)}::text[], ${col((x) => String(x.tr.failStreak))}::text[],
        ${col((x) => iso(x.tr.failSince))}::text[], ${col((x) => str(x.r.ms))}::text[], ${col((x) => str(x.r.status))}::text[],
        ${col((x) => x.error)}::text[], ${col((x) => (x.r.ssl ? "1" : "0"))}::text[],
        ${col((x) => iso(x.r.ssl?.notBefore))}::text[], ${col((x) => iso(x.r.ssl?.notAfter))}::text[],
        ${col((x) => x.r.ssl?.issuer ?? null)}::text[], ${col((x) => x.r.ssl?.subject ?? null)}::text[], ${col((x) => x.r.ssl?.errors ?? null)}::text[]
      ) AS v(id, status, fail_streak, fail_since, last_ms, last_http_status, last_error, has_ssl, ssl_not_before, ssl_not_after, ssl_issuer, ssl_subject, ssl_errors)
      WHERE m.id = v.id::int`;
  }

  for (const { s, r, tr, error } of moving) {
    await prisma.$transaction(async (tx) => {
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
  return { saved: rows.length, changed, notices };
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
