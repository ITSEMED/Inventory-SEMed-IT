/** แปลง searchParams → ช่วงวันของรายงาน (วันนี้/สัปดาห์/เดือน/ปี/กำหนดเอง) */
export type ReportRange = { from: Date; to: Date; label: string; period: string };

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
function fmt(d: Date): string {
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}

export function resolveRange(sp: { period?: string; from?: string; to?: string }): ReportRange {
  const now = new Date();
  const period = sp.period ?? "month";
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  let from: Date, to: Date;
  switch (period) {
    case "today":
      from = startOfDay(now); to = endOfDay(now); break;
    case "week": {
      const day = (now.getDay() + 6) % 7; // จันทร์ = 0
      from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - day));
      to = endOfDay(now); break;
    }
    case "year":
      from = new Date(now.getFullYear(), 0, 1); to = endOfDay(now); break;
    case "quarter": {
      const qStart = Math.floor(now.getMonth() / 3) * 3;
      from = new Date(now.getFullYear(), qStart, 1); to = endOfDay(now); break;
    }
    case "fiscal": {
      // ปีงบประมาณไทย: 1 ต.ค. – 30 ก.ย. (เริ่มเดือน index 9)
      const fyStartYear = now.getMonth() >= 9 ? now.getFullYear() : now.getFullYear() - 1;
      from = new Date(fyStartYear, 9, 1); to = endOfDay(now); break;
    }
    case "custom":
      from = sp.from ? startOfDay(new Date(sp.from)) : new Date(now.getFullYear(), now.getMonth(), 1);
      to = sp.to ? endOfDay(new Date(sp.to)) : endOfDay(now); break;
    case "month":
    default:
      from = new Date(now.getFullYear(), now.getMonth(), 1); to = endOfDay(now); break;
  }
  const label = from.toDateString() === to.toDateString() ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  return { from, to, label, period };
}

export const PERIOD_LABEL: Record<string, string> = {
  today: "วันนี้", week: "สัปดาห์นี้", month: "เดือนนี้", quarter: "ไตรมาสนี้", year: "ปีนี้", fiscal: "ปีงบประมาณ", custom: "กำหนดเอง",
};
