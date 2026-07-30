"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { CreateRackDialog } from "./create-rack-dialog";
import { RackCabinet, RackAisleEmpty, type RackCabinetItem } from "./rack-cabinet";
import { deleteRack } from "@/lib/actions/racks";

type SiteOption = { id: number; name: string };
export type RackSummaryItem = RackCabinetItem;

export function RacksView({ racks, sites }: { racks: RackSummaryItem[]; sites: SiteOption[] }) {
  const router = useRouter();
  const [siteFilter, setSiteFilter] = useState("");

  const filtered = siteFilter ? racks.filter((r) => String(r.siteId) === siteFilter) : racks;

  function onDeleteRack(e: React.MouseEvent, id: number) {
    e.preventDefault();
    e.stopPropagation();
    if (!confirm("ลบตู้ Rack นี้? (อุปกรณ์ที่วางอยู่จะถูกถอดออกด้วย)")) return;
    deleteRack(id).then((r) => {
      if (r.success) { toast.success("ลบตู้แล้ว"); router.refresh(); } else toast.error(r.error ?? "ผิดพลาด");
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-56">
          <option value="">ทุกสาขา</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <CreateRackDialog sites={sites} defaultSiteId={siteFilter ? Number(siteFilter) : undefined} />
      </div>

      {filtered.length === 0 ? (
        <RackAisleEmpty />
      ) : (
        // "ทางเดินห้องเซิร์ฟเวอร์" — พื้นไล่เฉดจำลองพื้นกระเบื้อง ตู้เรียงกันเป็นแถวเหมือนยืนมองเข้าไป
        <div className="relative overflow-x-auto rounded-2xl border border-zinc-800 bg-[radial-gradient(ellipse_at_top,rgba(63,63,70,0.35),rgba(9,9,11,0.9)_70%)] px-6 pb-8 pt-10">
          <div className="flex w-max flex-col">
            {/* รางเคเบิลด้านบน — สายแพตช์จากแต่ละตู้ลากขึ้นมาต่อที่นี่ */}
            <div className="mb-5 h-1.5 rounded-full bg-gradient-to-b from-zinc-600 to-zinc-800 shadow-[0_2px_6px_rgba(0,0,0,0.5)]" />
            <div className="flex items-end gap-8">
              {filtered.map((r) => (
                <RackCabinet key={r.id} rack={r} onDelete={(e) => onDeleteRack(e, r.id)} />
              ))}
            </div>
          </div>
          {/* พื้นห้อง */}
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 border-t border-zinc-700/60"
            style={{
              background:
                "repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 1px, transparent 1px, transparent 40px)," +
                "linear-gradient(to bottom, rgba(24,24,27,0.4), rgba(9,9,11,0.9))",
            }}
          />
        </div>
      )}
    </div>
  );
}
