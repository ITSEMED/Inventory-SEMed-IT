import Link from "next/link";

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
    <div className="overflow-x-auto rounded-xl border border-border">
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
  );
}
