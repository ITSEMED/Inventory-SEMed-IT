import "server-only";
import { prisma } from "@/lib/prisma";
import { EXTERNAL_API_CALL_RETENTION_DAYS } from "@/lib/external-api-auth";
import { createAdminClient, MEDIA_BUCKET } from "@/lib/supabase/admin";

/** เก็บ audit log ย้อนหลังกี่เดือนก่อนลบอัตโนมัติ (คุมขนาด DB) */
const AUDIT_RETENTION_MONTHS = 24;
const AUDIT_CLIENT_RETENTION_MONTHS = 12; // audit_logs.client (อุปกรณ์ผู้เข้าชม) — ข้อมูลส่วนบุคคล เก็บสั้นกว่าตัวแถว
/** ลบรูปแจ้งปัญหาที่ค้าง (อัปแล้วไม่กดส่ง) ที่เก่ากว่ากี่วัน */
const ORPHAN_TICKET_UPLOAD_DAYS = 7;

type GcResult = {
  orphanTicketFilesRemoved: number;
  auditLogsPruned: number;
  /** แถวที่ล้างข้อมูลอุปกรณ์ผู้เข้าชม (audit_logs.client) เพราะเก่ากว่า 12 เดือน — PDPA */
  auditClientCleared: number;
  externalApiCallsPruned: number;
  ranAt: string;
};

/** list ทุกไฟล์ใต้ prefix (paginate เพราะ .list() cap 1000 ต่อครั้ง, ไม่ recursive) */
async function listAllUnder(prefix: string): Promise<{ name: string; created_at?: string | null }[]> {
  const admin = createAdminClient();
  const out: { name: string; created_at?: string | null }[] = [];
  // tickets/ มีโครงสร้าง tickets/YYYY-MM-DD/<file> → ต้อง list โฟลเดอร์วันที่ก่อน
  const { data: days } = await admin.storage.from(MEDIA_BUCKET).list(prefix, { limit: 1000 });
  for (const d of days ?? []) {
    // โฟลเดอร์ย่อย (ไม่มี metadata) → ไล่ list ข้างใน
    if (!d.metadata) {
      let offset = 0;
      for (;;) {
        const { data: files } = await admin.storage
          .from(MEDIA_BUCKET)
          .list(`${prefix}${d.name}`, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
        if (!files || files.length === 0) break;
        for (const f of files) if (f.metadata) out.push({ name: `${prefix}${d.name}/${f.name}`, created_at: f.created_at });
        if (files.length < 1000) break;
        offset += files.length;
      }
    } else {
      out.push({ name: `${prefix}${d.name}`, created_at: d.created_at });
    }
  }
  return out;
}

/**
 * เก็บกวาดพื้นที่ (เรียกจาก cron รายสัปดาห์):
 *  1) ลบรูป tickets/ ที่ค้าง >7 วัน และไม่ถูกอ้างใน RepairRequest.attachments (อัปแล้วไม่กดส่ง)
 *  2) prune audit log ที่เก่ากว่า 24 เดือน
 * ไม่แตะ record ticket/request/log ปัจจุบัน — เก็บไว้เพื่อ KPI
 */
export async function runStorageGc(nowMs: number): Promise<GcResult> {
  const admin = createAdminClient();

  // ── 1) รูปแจ้งปัญหาที่ค้าง ──
  const files = await listAllUnder("tickets/");
  const cutoff = nowMs - ORPHAN_TICKET_UPLOAD_DAYS * 24 * 60 * 60 * 1000;
  const oldFiles = files.filter((f) => f.created_at && new Date(f.created_at).getTime() < cutoff);

  let orphanTicketFilesRemoved = 0;
  if (oldFiles.length > 0) {
    // path ที่ถูกอ้างจริงในคำร้อง (ยังไม่ลบทิ้ง)
    const referenced = new Set<string>();
    const reqs = await prisma.repairRequest.findMany({ select: { attachments: true } });
    for (const r of reqs) for (const p of r.attachments) referenced.add(p);

    const toRemove = oldFiles.map((f) => f.name).filter((p) => !referenced.has(p));
    // ลบเป็นก้อนละ ≤1000
    for (let i = 0; i < toRemove.length; i += 1000) {
      const chunk = toRemove.slice(i, i + 1000);
      const { error } = await admin.storage.from(MEDIA_BUCKET).remove(chunk);
      if (!error) orphanTicketFilesRemoved += chunk.length;
    }
  }

  // ── 2) prune audit log > 24 เดือน ──
  const auditCutoff = new Date(nowMs);
  auditCutoff.setMonth(auditCutoff.getMonth() - AUDIT_RETENTION_MONTHS);
  const { count: auditLogsPruned } = await prisma.auditLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } });

  // ── 2b) ข้อมูลอุปกรณ์ของผู้เข้าชม (User-Agent + เมืองโดยประมาณ) เก็บแค่ 12 เดือน แถวยังอยู่จนครบ 24 เดือนตามข้อ 2 ──
  const clientCutoff = new Date(nowMs);
  clientCutoff.setMonth(clientCutoff.getMonth() - AUDIT_CLIENT_RETENTION_MONTHS);
  const { count: auditClientCleared } = await prisma.auditLog.updateMany({ where: { createdAt: { lt: clientCutoff }, client: { not: null } }, data: { client: null } });

  // ── 3) log การเรียก API ภายนอกเก่ากว่า 90 วัน (AK3) — งานนี้ piggyback บน GC รายสัปดาห์เดิม ห้ามเพิ่ม cron ตัวที่ 3 ──
  const apiCallCutoff = new Date(nowMs - EXTERNAL_API_CALL_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const { count: externalApiCallsPruned } = await prisma.externalApiCall.deleteMany({ where: { createdAt: { lt: apiCallCutoff } } });

  return { orphanTicketFilesRemoved, auditLogsPruned, auditClientCleared, externalApiCallsPruned, ranAt: new Date(nowMs).toISOString() };
}
