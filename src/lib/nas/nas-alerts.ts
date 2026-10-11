import { NAS_LATE_HOURS, NAS_STALE_HOURS } from "./report-util";

/**
 * รายการแจ้งเตือนของ NAS 3 หมวด (ADR 0026) — ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ใช้ได้ทั้ง alerts.ts และเทสต์
 *
 *   nasLowSpace  วอลุ่มที่พื้นที่เหลือต่ำกว่าเกณฑ์ (ธง NasVolume.isLowSpace คำนวณตอนรับรายงาน)
 *   nasDegraded  เครื่องที่ตัวแปลงตัดสินว่า health = degraded (ดิสก์/RAID/วอลุ่มผิดปกติ)
 *   nasOffline   ไม่มีข้อมูลชุดใหม่จาก NAS เกิน NAS_LATE_HOURS (3 ชม. — เครื่องที่ยังไม่เคยมีข้อมูลใช้ NAS_STALE_HOURS) — นับจาก collectedAt (เวลาที่ NAS เก็บข้อมูล)
 *                ไม่ใช่ lastReportAt เพราะตัวส่งที่ยังติดต่อมาแต่อ่าน NAS ไม่ได้ก็คือ "ไม่รู้สถานะ NAS" เหมือนกัน
 */

export type NasAlertDevice = {
  id: number;
  name: string;
  lowSpaceThresholdGb: number;
  health: string;
  reasons: string[];
  lastReportAt: Date | null;
  collectedAt: Date | null;
  lastCollectorError: string | null;
  createdAt: Date;
  volumes: { id: number; name: string; sizeGb: number; freeGb: number; isLowSpace: boolean }[];
};

export type NasAlertItem = { entityId: number; conditionParts: string; name: string; sub: string; href: string; days: null };

const HOUR_MS = 3_600_000;
/** DSM แสดง GiB/1024 ว่า "TB" — ใช้หน่วยเดียวกับที่ผู้ดูแลเห็นบน NAS */
const tb = (gb: number): string => `${(gb / 1024).toFixed(1)} TB`;
const ymd = (d: Date | null): string => (d ? d.toISOString().slice(0, 10) : "never");

function silentFor(ms: number): string {
  const h = Math.floor(ms / HOUR_MS);
  return h >= 48 ? `${Math.floor(h / 24)} วัน` : `${h} ชั่วโมง`;
}

export function buildNasAlerts(devices: NasAlertDevice[], nowMs: number): { nasLowSpace: NasAlertItem[]; nasDegraded: NasAlertItem[]; nasOffline: NasAlertItem[] } {
  const staleMs = NAS_STALE_HOURS * HOUR_MS, lateMs = NAS_LATE_HOURS * HOUR_MS;
  const nasLowSpace: NasAlertItem[] = [];
  const nasDegraded: NasAlertItem[] = [];
  const nasOffline: NasAlertItem[] = [];

  for (const d of devices) {
    const href = `/network/nas?nas=${d.id}`;

    for (const v of d.volumes) {
      if (!v.isLowSpace) continue;
      nasLowSpace.push({
        // เปลี่ยนเกณฑ์ = ดุลพินิจใหม่ ต้องถามใหม่ (แบบเดียวกับจุดสั่งซื้อของสต็อก)
        entityId: v.id, conditionParts: String(d.lowSpaceThresholdGb),
        name: `${d.name} · ${v.name}`,
        sub: `เหลือ ${tb(v.freeGb)} จาก ${tb(v.sizeGb)} · ต่ำกว่าเกณฑ์ ${tb(d.lowSpaceThresholdGb)}`,
        href, days: null,
      });
    }

    if (d.health === "degraded") {
      const why = d.reasons.join(" · ");
      nasDegraded.push({
        // สาเหตุเปลี่ยน (เช่น ดิสก์เสียเพิ่มอีกลูก) = ปัญหาใหม่ การพักเตือนเดิมหมดผล
        entityId: d.id, conditionParts: why || "degraded",
        name: d.name, sub: why ? why.slice(0, 160) : "ดิสก์หรือ RAID อยู่ในสถานะผิดปกติ",
        href, days: null,
      });
    }

    // เครื่องที่เพิ่งลงทะเบียนและยังไม่เคยมีข้อมูล นับจากเวลาที่ลงทะเบียน (ให้เวลาติดตั้งตัวส่ง 1 รอบ)
    const lastData = (d.collectedAt ?? d.createdAt).getTime();
    if (nowMs - lastData > (d.collectedAt == null ? staleMs : lateMs)) {
      const forwarderAlive = d.lastReportAt != null && nowMs - d.lastReportAt.getTime() <= lateMs;
      const cause = d.collectedAt == null
        ? "ยังไม่เคยได้รับข้อมูลจาก NAS"
        : `ไม่มีข้อมูลใหม่มา ${silentFor(nowMs - lastData)}`;
      const hint = forwarderAlive
        ? d.lastCollectorError
          ? `ตัวส่งยังทำงานแต่อ่าน NAS ไม่ได้ (${d.lastCollectorError.slice(0, 80)})`
          : "ตัวส่งยังทำงาน แต่สคริปต์บน NAS ไม่เขียนไฟล์ใหม่"
        : "เครื่องตัวส่งไม่ติดต่อเข้ามา";
      nasOffline.push({
        // ข้อมูลกลับมาแล้วหายอีกรอบ = เหตุใหม่
        entityId: d.id, conditionParts: ymd(d.collectedAt),
        name: d.name, sub: `${cause} · ${hint}`,
        href, days: null,
      });
    }
  }
  return { nasLowSpace, nasDegraded, nasOffline };
}
