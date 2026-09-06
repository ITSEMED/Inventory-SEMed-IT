import "server-only";

import type { ComponentType, Prisma } from "@prisma/client";
import type { prisma } from "@/lib/prisma";
import { SPEC_FIELD_BY_COMPONENT_TYPE } from "@/lib/asset-component-spec";

/**
 * รวมสเปคของชิ้นส่วน BOM ประเภทเดียวกันที่ active ทั้งหมด แล้วเติมช่องสเปคเครื่องที่ตรงกันให้อัตโนมัติ
 * (เช่น componentType=cpu → AssetComputerSpec.cpu, componentType=storage → .storage) เรียกทุกครั้งที่
 * ชิ้นส่วนของเครื่องถูกเพิ่ม/แก้/ถอด/ลบ — ใช้กับทุกประเภทที่มีฟิลด์ปลายทางจริง (ดู SPEC_FIELD_BY_COMPONENT_TYPE)
 *
 * ตั้งใจไม่แตะอะไรเลยถ้าเครื่องนั้นไม่มีชิ้นส่วนประเภทนี้ใน BOM สักแถว (status=active) เพราะคอมสำเร็จรูป
 * ส่วนใหญ่ไม่ได้แกะเครื่องมาบันทึกทีละแถวใน BOM — ค่าที่พนักงานกรอกเองในฟอร์มแก้ไขอุปกรณ์ต้องอยู่ครบ
 * ฟังก์ชันนี้เข้ามาแทนที่เฉพาะตอนเริ่มมีการติดตามเป็นชิ้นๆ จริง (custom build) เท่านั้น
 *
 * รับ `db` ได้ทั้ง prisma ตรงๆ หรือ tx จาก $transaction (เหมือน insertAssetTx ใน assets.ts)
 * เพราะ addComponentAndLinkTicket ใน component-repair.ts เรียกจากในทรานแซกชัน
 *
 * ⚠️ เหตุผลที่อยู่ไฟล์นี้ ไม่ใช่ actions/asset-components.ts: ทุก `export` ในไฟล์ `"use server"`
 * กลายเป็น RPC endpoint ที่เบราว์เซอร์เรียกตรงได้ ฟังก์ชันนี้ไม่มี guard ของตัวเอง (ผู้เรียกเป็นคน
 * ตรวจสิทธิ์ และส่ง Prisma client ที่ authorize แล้วเข้ามา) จึงต้องอยู่นอกไฟล์ action —
 * `import "server-only"` กันไม่ให้หลุดไปฝั่ง client ด้วย (แพทเทิร์นเดียวกับ lib/employees/unassign.ts)
 */
export async function syncComponentSpec(
  db: Prisma.TransactionClient | typeof prisma,
  assetId: number,
  componentType: ComponentType,
): Promise<void> {
  const field = SPEC_FIELD_BY_COMPONENT_TYPE[componentType];
  if (!field) return; // monitor หรือประเภทที่ไม่มีฟิลด์ปลายทาง — ไม่ต้องทำอะไร

  const rows = await db.assetComponent.findMany({
    where: { assetId, componentType, status: "active" },
    select: { spec: true },
    orderBy: { installedDate: "asc" },
  });
  const specs = rows.map((r) => (r.spec ?? "").trim()).filter(Boolean);
  if (specs.length === 0) return; // ไม่มีชิ้นส่วนประเภทนี้ใน BOM (หรือมีแต่ไม่มีใครกรอกสเปค) — ไม่แตะค่าเดิม

  let combined: string;
  if (specs.length === 1) {
    combined = specs[0];
  } else {
    // รวมความจุรวมได้ก็ต่อเมื่อทุกแถวขึ้นต้นด้วยตัวเลข+GB ชัดเจน (เช่น RAM/Storage หลายแท่ง/หลายลูก
    // "8GB DDR4 3200MHz", "512GB NVMe") ถ้ามีแถวไหนพิมพ์แบบอื่นหรือเป็นประเภทที่ไม่ใช้หน่วย GB
    // (เช่น cpu/motherboard) ก็แค่ต่อสเปคด้วย " + " ไม่เดาความจุรวมให้ผิดๆ
    const sizes = specs.map((s) => { const m = s.match(/^(\d+(?:\.\d+)?)\s*GB/i); return m ? parseFloat(m[1]) : null; });
    const total = sizes.every((n) => n != null) ? sizes.reduce((a, b) => (a as number) + (b as number), 0) : null;
    combined = (total != null ? `${total}GB รวม — ` : "") + specs.join(" + ");
  }
  // updateMany ไม่ throw ถ้าไม่มีแถว AssetComputerSpec (เช่น ยังไม่เคยกรอกสเปคเครื่องเลย) — ปลอดภัยกว่า update
  await db.assetComputerSpec.updateMany({ where: { assetId }, data: { [field]: combined.slice(0, 100) } });
}
