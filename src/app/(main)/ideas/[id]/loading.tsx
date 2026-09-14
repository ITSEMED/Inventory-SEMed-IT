import { TopBar } from "@/components/layout/topbar";

/** หน้ารายละเอียดไอเดีย — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="ไอเดียปรับปรุงพัฒนาระบบ" subtitle="กำลังโหลด…" />
      <div className="flex-1 grid grid-cols-1 gap-4 p-4 md:p-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-1 lg:order-2">
          <span className="skeleton block h-48 rounded-2xl" aria-hidden="true" />
          <span className="skeleton block h-32 rounded-2xl" aria-hidden="true" />
          <span className="skeleton block h-24 rounded-2xl" aria-hidden="true" />
        </div>
        <div className="space-y-4 lg:col-span-2 lg:order-1">
          <span className="skeleton block h-40 rounded-2xl" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
