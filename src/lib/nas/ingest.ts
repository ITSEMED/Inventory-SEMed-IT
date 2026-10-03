import "server-only";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { mapDsmLoadInfo, type MappedNas } from "./dsm-map";
import { thaiDayUtc } from "./report-util";

/** token ของ NAS — โชว์ค่าจริงครั้งเดียวตอนออก เก็บเฉพาะ sha256 ใน NasDevice.tokenHash */
export function generateNasToken(): string {
  return `nas_${crypto.randomBytes(32).toString("base64url")}`;
}
export function hashNasToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

const cut = (s: string | null, n: number): string | null => (s == null ? null : s.slice(0, n));
const int = (n: number | null): number | null => (n == null ? null : Math.round(n));

/**
 * แปลง payload ดิบ แล้วเขียนสถานะลงตาราง — ใช้ทั้งตอนรับรายงานใหม่ และตอน "แปลงซ้ำ"/เปลี่ยนเกณฑ์เตือน
 *
 * แปลงไม่ผ่าน (รวมกรณีได้ดิสก์/วอลุ่ม 0 รายการ) → เก็บ lastMapError อย่างเดียว **ไม่ลบข้อมูลเดิม**
 * ไม่งั้นหน้าจะว่างและการเตือนที่ค้างอยู่จะหายไปเอง
 */
export async function applyNasPayload(
  nasId: number,
  payload: unknown,
  opts: { lowSpaceThresholdGb: number; /** ใช้เมื่อ payload ไม่มี collectedAt ที่เชื่อได้ */ collectedAt: Date },
): Promise<{ ok: true; value: MappedNas } | { ok: false; error: string }> {
  const r = mapDsmLoadInfo(payload, { lowSpaceThresholdGb: opts.lowSpaceThresholdGb });
  if (!r.ok) {
    await prisma.nasDevice.update({ where: { id: nasId }, data: { lastMapError: r.error.slice(0, 500) } });
    return r;
  }
  const m = r.value;
  const day = thaiDayUtc(opts.collectedAt);

  await prisma.$transaction(
    async (tx) => {
      await tx.nasDisk.deleteMany({ where: { nasId } });
      await tx.nasPool.deleteMany({ where: { nasId } });
      if (m.disks.length > 0) {
        await tx.nasDisk.createMany({
          data: m.disks.map((d) => ({
            nasId,
            slot: d.slot,
            deviceId: cut(d.deviceId, 40),
            vendor: cut(d.vendor, 80),
            model: cut(d.model, 120),
            serial: cut(d.serial, 80),
            sizeGb: d.sizeGb,
            nominalTb: d.nominalTb,
            diskType: cut(d.diskType, 20),
            isSsd: d.isSsd,
            health: d.health,
            status: d.status.slice(0, 40),
            smartStatus: cut(d.smartStatus, 40),
            temperatureC: int(d.temperatureC),
            powerOnHours: d.powerOnHours,
            remainLifePct: int(d.remainLifePct),
            poolKey: cut(d.poolKey, 60),
            note: cut(d.note, 200),
          })),
        });
      }
      if (m.pools.length > 0) {
        await tx.nasPool.createMany({
          data: m.pools.map((p) => ({
            nasId,
            key: p.key.slice(0, 60),
            name: p.name.slice(0, 120),
            raidType: p.raidType.slice(0, 40),
            deviceType: p.deviceType.slice(0, 40),
            status: p.status.slice(0, 40),
            ok: p.ok,
            rebuilding: p.rebuilding,
            faultTolerance: p.faultTolerance,
            diskSlots: p.diskSlots,
            sizeGb: p.sizeGb,
            usedGb: p.usedGb,
          })),
        });
      }
      const keys: string[] = [];
      for (const v of m.volumes) {
        const key = v.key.slice(0, 60);
        keys.push(key);
        const data = {
          name: v.name.slice(0, 120),
          poolKey: cut(v.poolKey, 60),
          fsType: cut(v.fsType, 20),
          status: v.status.slice(0, 40),
          ok: v.ok,
          readOnly: v.readOnly,
          sizeGb: v.sizeGb,
          usedGb: v.usedGb,
          freeGb: v.freeGb,
          isLowSpace: v.isLowSpace,
        };
        // upsert ด้วย key เพื่อรักษา id — ประวัติรายวัน (และการเตือนในเฟสถัดไป) ผูกกับ id นี้
        const row = await tx.nasVolume.upsert({ where: { nasId_key: { nasId, key } }, create: { nasId, key, ...data }, update: data, select: { id: true } });
        await tx.nasVolumeSnapshot.upsert({
          where: { volumeId_day: { volumeId: row.id, day } },
          create: { volumeId: row.id, day, sizeGb: v.sizeGb, usedGb: v.usedGb },
          update: { sizeGb: v.sizeGb, usedGb: v.usedGb },
        });
      }
      // วอลุ่มที่หายไปจากรายงาน: ลบเฉพาะเมื่อตัวแปลงอ่านได้ครบทุกรายการ (ไม่มีคำเตือน) — ถ้าแค่อ่านขนาดไม่ได้ชั่วคราว
      // การลบจะพาประวัติรายวันที่เติมกลับไม่ได้หายไปด้วย
      if (m.warnings.length === 0) await tx.nasVolume.deleteMany({ where: { nasId, key: { notIn: keys } } });
      await tx.nasDevice.update({
        where: { id: nasId },
        data: {
          model: m.model.slice(0, 80),
          hostname: cut(m.name, 120),
          dsmVersion: cut(m.dsmVersion, 40),
          bayCount: m.bayCount,
          collectedAt: opts.collectedAt,
          health: m.health,
          abnormal: m.abnormal,
          reasons: m.reasons.map((x) => x.slice(0, 300)),
          lastMapError: null,
        },
      });
    },
    { timeout: 15_000, maxWait: 5_000 },
  );
  return r;
}
