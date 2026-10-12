import "server-only";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { PAGE_CACHE_TAGS } from "@/lib/page-cache-tags";

/**
 * ดึงรายการไอเดียแบบ cache ได้ — แยกออกมาจาก `actions/improvement-ideas.ts` โดยตั้งใจ (ไฟล์นั้นเป็น
 * "use server" ที่ทุก export กลายเป็น RPC endpoint เบราว์เซอร์เรียกตรงได้เลย) การ export ฟังก์ชันที่
 * ครอบด้วย unstable_cache ตรง ๆ จากไฟล์ "use server" เสี่ยงชนกลไก compile ของ Server Actions — ย้ายมา
 * ไว้ library เฉย ๆ ที่นี่แทน ตามแพทเทิร์นเดียวกับ design-requests-query.ts/repair-parts-cost.ts
 *
 * ไม่มีการกรองตามผู้ใช้ (idea:write ทุกคนเห็นชุดเดียวกัน) — หน้ากระดานเรียก requireCap เองอยู่แล้วก่อน
 * เรียกฟังก์ชันนี้ (defense อยู่ที่ page.tsx ไม่ใช่ที่นี่) revalidate สั้น 20 วิ เหมือนกระดานอื่น
 *
 * ⚠️ unstable_cache ทำ Date กลายเป็น string ตอน cache hit (บั๊กคลาสเดียวกับที่เคยเจอที่ /repairs,
 * /design, /reports/mttr) — ผู้เรียกต้องถือว่า `createdAt`/`rejectedAt`/`promotedAt` (รวมของ supporters) อาจเป็นข้อความ ISO — แปลงด้วย new Date() ก่อนเรียก method
 */
const IDEA_LIST_INCLUDE = {
  reporter: { select: { id: true, fullName: true } },
  department: { select: { id: true, name: true } },
  // หน้า /ideas แสดงใบที่เลือกในแผงขวาโดยไม่โหลดซ้ำ จึงต้องมีชื่อและแผนกของคนที่กด "เจอปัญหาเดียวกัน" มาด้วย
  supporters: { select: { id: true, createdAt: true, employee: { select: { fullName: true, department: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } },
  project: { select: { id: true, name: true } },
} satisfies Prisma.ImprovementIdeaInclude;

export const getCachedIdeas = unstable_cache(
  async () => {
    return prisma.improvementIdea.findMany({
      where: { deletedAt: null },
      include: IDEA_LIST_INCLUDE,
      orderBy: { createdAt: "desc" },
    });
  },
  ["improvement-ideas-list"],
  { revalidate: 20, tags: [PAGE_CACHE_TAGS.improvementIdeas] }
);
