import Link from "@/components/ui/link";
import { ChevronDown } from "lucide-react";

export type RosterRow = {
  assetId: string;
  deviceName: string | null;
  brand: string | null;
  serialNo: string | null;
  categoryName: string;
  departmentName: string | null;
  ownerName: string | null;
  location: string | null;
  status: string;
};

const STATUS_TH: Record<string, string> = {
  active: "ใช้งาน", spare: "สำรอง", repair: "ส่งซ่อม", retired: "ชำรุด", lost: "สูญหาย",
};

/** ตารางรายการอุปกรณ์ในห้อง — ออกแบบให้พิมพ์ไปเดินตรวจนับได้ (มีช่องติ๊ก) */
export function RoomRosterTable({ rows }: { rows: RosterRow[] }) {
  return (
    <>
    {/* ตาราง (≥sm) — จอแคบสลับไปการ์ดข้างล่างแทน (Group B); ช่องติ๊กไว้พิมพ์เดินตรวจ ใช้กับกระดาษ
        ไม่มีประโยชน์บนจอมือถือที่ติ๊กด้วยปากกาไม่ได้ การ์ดจึงตัดคอลัมน์นี้ออก */}
    <div className="hidden overflow-x-auto rounded-xl border border-border sm:block print:block">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border bg-foreground/[0.03] text-left text-2xs uppercase tracking-wider text-muted-foreground">
            <th className="w-10 px-3 py-2 text-center">ตรวจ</th>
            <th className="px-3 py-2">Asset ID</th>
            <th className="px-3 py-2">อุปกรณ์</th>
            <th className="px-3 py-2">หมวด</th>
            <th className="px-3 py-2">Serial</th>
            <th className="px-3 py-2">แผนก</th>
            <th className="px-3 py-2">ผู้ถือครอง</th>
            <th className="px-3 py-2">สถานะ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr key={r.assetId} className={idx % 2 ? "bg-foreground/[0.015]" : ""}>
              <td className="px-3 py-2 text-center">
                <span className="inline-block h-3.5 w-3.5 rounded border border-muted-foreground/50" />
              </td>
              <td className="px-3 py-2 font-mono">
                <Link href={`/assets/item/${r.assetId}`} className="text-primary hover:underline">{r.assetId}</Link>
              </td>
              <td className="px-3 py-2 font-medium">
                {r.deviceName ?? r.brand ?? "-"}
                {r.location && <span className="ml-1.5 text-muted-foreground">({r.location})</span>}
              </td>
              <td className="px-3 py-2 text-muted-foreground">{r.categoryName}</td>
              <td className="px-3 py-2 font-mono text-muted-foreground">{r.serialNo ?? "-"}</td>
              <td className="px-3 py-2 text-muted-foreground">{r.departmentName ?? "-"}</td>
              <td className="px-3 py-2">{r.ownerName ?? "-"}</td>
              <td className="px-3 py-2">{STATUS_TH[r.status] ?? r.status}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-muted-foreground">ไม่มีอุปกรณ์ในห้องนี้</td></tr>}
        </tbody>
      </table>
    </div>

    {/* การ์ด (<sm) — ตัดคอลัมน์ "ตรวจ" ออก ไม่มีประโยชน์บนจอ ไม่พิมพ์ (มีตารางให้พิมพ์แล้วด้านบน)
        รายการยาว (เช่น /rooms/unassigned ~800 เครื่อง = หน้ายาว 122,000px บนมือถือ วัดจริง 2569-09-26)
        จัดกลุ่มตามแผนกเป็นหัวข้อพับได้ เปิดทีละแผนก — ห้องเดี่ยวที่มีไม่กี่เครื่องยังแสดงเรียงตรง ๆ เหมือนเดิม */}
    <div className="no-print space-y-2 sm:hidden">
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border py-6 text-center text-xs text-muted-foreground">ไม่มีอุปกรณ์ในห้องนี้</p>
      ) : rows.length <= GROUP_THRESHOLD ? (
        rows.map((r) => <RosterCard key={r.assetId} r={r} />)
      ) : (
        groupByDepartment(rows).map(([dept, items]) => (
          <details key={dept} className="group rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-foreground [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 truncate">{dept}</span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                {items.length} เครื่อง
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
              </span>
            </summary>
            <div className="space-y-2 border-t border-border p-2">
              {items.map((r) => <RosterCard key={r.assetId} r={r} hideDepartment />)}
            </div>
          </details>
        ))
      )}
    </div>
    </>
  );
}

/** เกินจำนวนนี้ การ์ดบนมือถือจะจัดกลุ่มตามแผนกแบบพับได้ */
const GROUP_THRESHOLD = 30;

function groupByDepartment(rows: RosterRow[]): [string, RosterRow[]][] {
  const map = new Map<string, RosterRow[]>();
  for (const r of rows) {
    const k = r.departmentName ?? "ไม่ระบุแผนก";
    const list = map.get(k);
    if (list) list.push(r); else map.set(k, [r]);
  }
  return [...map.entries()];
}

/** การ์ดทั้งใบเป็นลิงก์เดียว — เดิมกดได้แค่รหัสอุปกรณ์ตัวเล็ก (สูง 18–22px เล็กกว่ามาตรฐานนิ้วกด 44px) */
function RosterCard({ r, hideDepartment }: { r: RosterRow; hideDepartment?: boolean }) {
  const deptLine = [hideDepartment ? null : r.departmentName ?? "-", r.ownerName].filter(Boolean).join(" · ");
  return (
    <Link href={`/assets/item/${r.assetId}`}
      className="block space-y-1.5 rounded-xl border border-border p-3 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-xs text-primary">{r.assetId}</span>
        <span className="shrink-0 text-2xs text-muted-foreground">{STATUS_TH[r.status] ?? r.status}</span>
      </div>
      <p className="text-sm font-medium text-foreground">
        {r.deviceName ?? r.brand ?? "-"}
        {r.location && <span className="ml-1.5 text-2xs font-normal text-muted-foreground">({r.location})</span>}
      </p>
      <p className="text-2xs text-muted-foreground">{r.categoryName} · {r.serialNo ?? "-"}</p>
      {deptLine && <p className="text-2xs text-muted-foreground">{deptLine}</p>}
    </Link>
  );
}
