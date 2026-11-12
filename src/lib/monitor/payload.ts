/**
 * ผลตรวจบริการที่ Agent ส่งมา (/api/agent/monitor) — ตรวจรูปแบบก่อนแตะฐานข้อมูล (ค่าจากเครื่องลูกข่ายเชื่อไม่ได้ทั้งหมด)
 * ไฟล์ล้วน ไม่มี server-only — มีเทสต์ใน monitor-payload.test.ts
 */
export const MONITOR_PAYLOAD_LIMITS = { maxBodyBytes: 64 * 1024, maxResults: 60 } as const;

export type MonitorSslIn = { notBefore: Date | null; notAfter: Date | null; issuer: string | null; subject: string | null; errors: string | null };
export type MonitorResultIn = { id: number; ok: boolean; ms: number | null; status: number | null; error: string | null; ssl: MonitorSslIn | null };

const str = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f]/g, " ").trim();
  return t ? t.slice(0, max) : null;
};
const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : null;
const date = (v: unknown): Date | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  // ใบรับรองจริงอยู่ในช่วงนี้แน่นอน — นอกช่วง = ค่าเพี้ยน
  return Number.isFinite(t) && t > Date.UTC(2000, 0, 1) && t < Date.UTC(2100, 0, 1) ? new Date(t) : null;
};

export function parseMonitorPayload(body: Record<string, unknown>, allowedIds: ReadonlySet<number>): { ok: true; value: MonitorResultIn[] } | { ok: false; error: string } {
  const raw = body.results;
  if (!Array.isArray(raw)) return { ok: false, error: "results must be an array" };
  if (raw.length > MONITOR_PAYLOAD_LIMITS.maxResults) return { ok: false, error: "too many results" };
  const seen = new Set<number>();
  const out: MonitorResultIn[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const id = int(o.id, 0, 2 ** 31 - 1);
    // บริการที่ถูกลบ/หยุดตรวจระหว่างรอบ หรือ id ปลอม — ทิ้งเงียบ ๆ
    if (id == null || !allowedIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    const s = o.ssl && typeof o.ssl === "object" ? (o.ssl as Record<string, unknown>) : null;
    const ssl: MonitorSslIn | null = s
      ? { notBefore: date(s.notBefore), notAfter: date(s.notAfter), issuer: str(s.issuer, 200), subject: str(s.subject, 300), errors: str(s.errors, 120) }
      : null;
    out.push({
      id,
      ok: o.ok === true,
      ms: int(o.ms, 0, 600_000),
      status: int(o.status, 0, 999),
      error: str(o.error, 300),
      ssl: ssl && ssl.notAfter ? ssl : null,
    });
  }
  return { ok: true, value: out };
}
