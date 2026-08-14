import { TopBar } from "@/components/layout/topbar";

/** route นี้ query หนัก (3 Promise.all, 6 prisma call) — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="แผนผังเครือข่าย 3D" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <span className="skeleton block h-[60vh] rounded-2xl" aria-hidden="true" />
      </div>
    </div>
  );
}
