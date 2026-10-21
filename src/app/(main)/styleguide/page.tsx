export const dynamic = "force-dynamic";

import { Anuphan } from "next/font/google";
import { TopBar } from "@/components/layout/topbar";
import { getOperator } from "@/lib/actions/_session";
import { StyleguideClient } from "./styleguide-client";

/**
 * /styleguide — หน้ารวมชิ้นส่วน UI ทุกชิ้นในที่เดียว (Phase 2 ของงานเปลี่ยนธีม Verdant Console)
 *
 * เหตุผลที่มีหน้านี้: โปรเจกต์ไม่มี Storybook และไม่มีหน้ารวม component เลย มี 133 หน้าทั่วระบบ
 * ถ้าไม่มีที่เดียวที่เห็นชิ้นส่วนทุกชิ้นพร้อมกัน ต้องไล่เปิดทีละหน้าเพื่อตรวจว่าธีมลงครบหรือยัง —
 * หน้านี้จึงกลายเป็น mockup ฉบับมีชีวิตที่ใช้ตรวจสอบระหว่างกวาดสี hardcode ทั้ง 198 ไฟล์
 * (ดู PALETTE_PENDING ใน src/lib/ui-conventions.test.ts)
 *
 * จำกัดเฉพาะ admin — ไม่ใช่หน้าที่ staff ทั่วไปต้องเห็น ตามแพตเทิร์นเดียวกับ
 * src/app/(main)/settings/permissions/page.tsx
 */
// font-display (tailwind.config.ts) — ใช้ที่หน้านี้หน้าเดียวแล้ว จึงโหลดที่นี่แทน root layout
const anuphan = Anuphan({ variable: "--font-anuphan", subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"] });

export default async function StyleguidePage() {
  const op = await getOperator();
  if (!op.isSystemAdmin) {
    return (
      <div className="flex flex-col">
        <TopBar title="Style Guide" subtitle="ชิ้นส่วน UI และ token สีของธีม" />
        <div className="flex-1 p-6"><p className="text-sm text-muted-foreground">เฉพาะผู้ดูแลระบบเท่านั้น</p></div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${anuphan.variable}`}>
      <TopBar title="Style Guide" subtitle="Verdant Console — token สีและชิ้นส่วน UI ทุกชิ้นในที่เดียว" />
      <StyleguideClient />
    </div>
  );
}
