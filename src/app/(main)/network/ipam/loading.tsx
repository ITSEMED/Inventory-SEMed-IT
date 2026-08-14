import { TopBar } from "@/components/layout/topbar";

/** route นี้ query หนัก (1 Promise.all, 2 prisma call รวม IP ทุกวง) — กันจอว่างระหว่างรอ (DESIGN.md §12) */
export default function Loading() {
  return (
    <div className="flex flex-col">
      <TopBar title="IPAM — แผนผัง IP Address" subtitle="กำลังโหลด…" />
      <div className="flex-1 p-6">
        <span className="skeleton block h-[60vh] rounded-2xl" aria-hidden="true" />
      </div>
    </div>
  );
}
