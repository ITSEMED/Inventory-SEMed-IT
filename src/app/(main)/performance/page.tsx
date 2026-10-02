import "./board.css";
import { requireCap, hasCap } from "@/lib/actions/_session";
import { listBoardData } from "@/lib/actions/performance";
import { getAppSettings } from "@/lib/actions/app-settings";
import { LEAVE_QUOTA_KEY, parseLeaveQuotaConfig, resolveLeaveQuotas } from "@/lib/performance/leave-quota-config";
import { PerformancePageClient } from "@/components/performance/performance-page-client";
import { chakraPetch } from "@/lib/fonts-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "IT Performance Board" };

export default async function PerformancePage() {
  await requireCap("performance:view");

  const year = new Date().getFullYear();
  const [data, canEdit, settings] = await Promise.all([
    listBoardData(year), hasCap("performance:update"), getAppSettings([LEAVE_QUOTA_KEY]),
  ]);
  const leaveQuotas = resolveLeaveQuotas(parseLeaveQuotaConfig(settings[LEAVE_QUOTA_KEY]));

  // เดิม server component เองอ่าน ?employee= แล้ว branch ว่าจะโชว์ CharacterSelect หรือ PerformanceBoard
  // — data (employees/skills) เหมือนกันทั้งสองแบบ ไม่มีอะไรต้อง fetch ใหม่ตามค่า employee เลย ย้าย
  // การตัดสินใจไปเป็นฝั่ง client ทั้งหมด (ดู performance-page-client.tsx) กัน router.push() ที่ทำให้
  // /performance (force-dynamic) รัน Server Component ใหม่ทั้งหน้าเปล่า ๆ ทุกครั้งที่เลือก/เปลี่ยนคน
  // ตัวแปรฟอนต์ Chakra Petch เคยมาจาก layout.tsx ที่โหลดให้ทุกหน้า ย้ายมาผูกเฉพาะหน้านี้แทน
  // (board.css อ้าง --font-chakra ผ่าน --pb-fdisp) — ใช้ display:contents เพื่อไม่ให้เกิดกล่องใหม่
  // ตัวแปร CSS ยังไหลลงลูกหลานตามปกติ ผังหน้าไม่เปลี่ยนแม้แต่พิกเซลเดียว
  return (
    <div className={`${chakraPetch.variable} contents`}>
      <PerformancePageClient
        employees={data.employees}
        skills={data.skills}
        year={year}
        years={[year - 1, year, year + 1]}
        canEdit={canEdit}
        leaveQuotas={leaveQuotas}
      />
    </div>
  );
}
