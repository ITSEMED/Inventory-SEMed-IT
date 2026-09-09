import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

/**
 * ดึงรายการงานกราฟิกแบบ cache ได้ — แยกออกมาจาก `actions/design-requests.ts` โดยตั้งใจ (ไฟล์นั้น
 * เป็น "use server" ที่ทุก export กลายเป็น RPC endpoint เบราว์เซอร์เรียกตรงได้เลย ดูคอมเมนต์หัวไฟล์
 * นั้น) การ export ฟังก์ชันที่ครอบด้วย unstable_cache ตรง ๆ จากไฟล์ "use server" เสี่ยงชนกลไก
 * compile ของ Server Actions (ต้องมี export pattern ที่ตรวจจับได้เป็น async function ธรรมดา) — ย้าย
 * มาไว้ library เฉย ๆ ที่นี่แทน ตามแพทเทิร์นเดียวกับ repair-parts-cost.ts (ดู CONTEXT.md/ui-conventions.test.ts)
 *
 * ไม่มีการกรองตามผู้ใช้ (design:write ทุกคนเห็นชุดเดียวกัน) — หน้า /design เรียก requireCap เองอยู่แล้ว
 * ก่อนเรียกฟังก์ชันนี้ (defense อยู่ที่ page.tsx ไม่ใช่ที่นี่) revalidate สั้น 20 วิ เหมือนกระดานอื่น
 */
const DESIGN_LIST_INCLUDE = {
  department: { select: { id: true, name: true } },
  pauses: { orderBy: { startedAt: "asc" as const } },
} satisfies Prisma.DesignRequestInclude;

export const getCachedDesignRequests = unstable_cache(
  async () => {
    return prisma.designRequest.findMany({
      where: { deletedAt: null },
      include: DESIGN_LIST_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
  },
  ["design-requests-list"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.design] }
);
