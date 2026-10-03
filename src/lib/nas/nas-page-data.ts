import "server-only";
import fixture from "./__fixtures__/rs1221-load-info.json";
import { DEFAULT_LOW_SPACE_GB, mapDsmLoadInfo } from "./dsm-map";
import type { NasViewData } from "@/components/storage/nas-status-view";

/**
 * จุดเดียวที่ป้อนข้อมูลให้หน้า /network/nas
 *
 * ตอนนี้ (ก่อนมีตารางในฐานข้อมูล) คืนข้อมูลตัวอย่างจากผลจริงของ NAS **เฉพาะโหมดพัฒนา** — production คืน null
 * หน้าจึงขึ้น "ยังไม่ได้เชื่อมต่อ" ไม่โชว์ตัวเลขปลอมให้ใครเห็นเด็ดขาด
 * เมื่อมีตาราง NasDevice/NasVolume… แล้วให้แทนที่ฟังก์ชันนี้ด้วย query จริง (รูปแบบผลลัพธ์ NasViewData เดิม ไม่ต้องแก้หน้าตา)
 */
export async function loadNasViewData(): Promise<NasViewData | null> {
  if (process.env.NODE_ENV === "production") return null;
  const r = mapDsmLoadInfo(fixture, { lowSpaceThresholdGb: DEFAULT_LOW_SPACE_GB });
  if (!r.ok) return null;
  const nowMs = Date.now();
  return {
    ...r.value,
    // ตัวอย่างสมมติว่ารายงานมาเมื่อ 5 นาทีก่อน เพื่อให้เห็นหน้าตาตอนข้อมูลสด
    reportedAt: new Date(nowMs - 5 * 60_000).toISOString(),
    nowMs,
    lowSpaceThresholdGb: DEFAULT_LOW_SPACE_GB,
    preview: true,
  };
}
