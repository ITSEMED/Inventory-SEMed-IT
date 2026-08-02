"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CreateRackDialog } from "./create-rack-dialog";
import { RackCabinet, RackAisleEmpty, ROOM_BG, type RackCabinetItem } from "./rack-cabinet";
import { deleteRack } from "@/lib/actions/racks";

type SiteOption = { id: number; name: string };
export type RackSummaryItem = RackCabinetItem;

export function RacksView({ racks, sites }: { racks: RackSummaryItem[]; sites: SiteOption[] }) {
  const router = useRouter();
  const [siteFilter, setSiteFilter] = useState("");
  const [toDelete, setToDelete] = useState<RackSummaryItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = siteFilter ? racks.filter((r) => String(r.siteId) === siteFilter) : racks;
  // ตัวเลขนี้คือเหตุผลหลักที่คนเปิดหน้านี้ — ยกขึ้นมาบนสุด แทนที่จะให้ไล่นับเอาเองจากตู้ทีละใบ
  const faultyTotal = filtered.reduce((n, r) => n + r.portSummary.faulty, 0);

  function confirmDelete() {
    const target = toDelete;
    if (!target) return;
    setDeleting(true);
    deleteRack(target.id)
      .then((r) => {
        if (r.success) { toast.success(`ลบตู้ ${target.name} แล้ว`); setToDelete(null); router.refresh(); }
        else toast.error(r.error ?? "ผิดพลาด");
      })
      .finally(() => setDeleting(false));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="w-56" aria-label="กรองตามสาขา">
          <option value="">ทุกสาขา</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <CreateRackDialog sites={sites} defaultSiteId={siteFilter ? Number(siteFilter) : undefined} />
      </div>

      {filtered.length === 0 ? (
        <RackAisleEmpty />
      ) : (
        /* "ทางเดินห้องเซิร์ฟเวอร์" — ห้องมืดที่มีไฟทำงานสีส้มโซเดียมสาดจากมุมซ้ายบน
           และแสงเขียวจาง ๆ จากไฟสถานะอุปกรณ์ฝั่งขวา ตู้เรียงกันเหมือนยืนมองเข้าไปในแถว
           สีคงที่ไม่ผูกกับโหมดสว่าง/มืดโดยตั้งใจ — ห้องเซิร์ฟเวอร์มันมืดของมันแบบนั้น
           และคอนทราสต์ในนี้ถูกคุมให้อ่านได้เองอยู่แล้วทั้งสองโหมดของหน้าแม่ */
        <div className="relative overflow-hidden rounded-2xl border border-[#1b1d23]" style={{ background: ROOM_BG }}>
          <div className="flex flex-wrap items-end justify-between gap-3 px-6 pt-6">
            <div className="min-w-0">
              <h2 className="font-manrope text-base font-bold tracking-tight text-[#f4efe7]">ทางเดินห้องเซิร์ฟเวอร์</h2>
              <p className="mt-0.5 text-2xs text-[#8b8f9c]">
                {filtered.length} ตู้ · {filtered.reduce((n, r) => n + r.deviceCount, 0)} อุปกรณ์ · กดที่ตู้เพื่อดูผัง U และพอร์ต
              </p>
            </div>
            {faultyTotal > 0 && (
              <span className="shrink-0 rounded-full border border-[#ff8a3d]/40 bg-[#ff8a3d]/10 px-2.5 py-1 text-2xs font-medium tabular-nums text-[#ff8a3d]">
                {faultyTotal} พอร์ตต้องตรวจสอบ
              </span>
            )}
          </div>

          <div className="overflow-x-auto px-6 pb-8 pt-5">
            <div className="flex w-max flex-col">
              {/* รางเคเบิลด้านบน — สายแพตช์จากแต่ละตู้ลากขึ้นมาต่อที่นี่ */}
              <div className="mb-5 h-1.5 rounded-full bg-gradient-to-b from-[#3a3d47] to-[#1a1c22] shadow-[0_2px_6px_rgba(0,0,0,0.5)]" />
              <div className="flex items-end gap-8">
                {filtered.map((r) => (
                  <RackCabinet key={r.id} rack={r} onDelete={() => setToDelete(r)} />
                ))}
              </div>
            </div>
          </div>

          {/* เส้นขอบพื้น — แสงจาง ๆ ตรงที่ผนังบรรจบพื้น ทำให้ตู้ดู "ตั้งอยู่บนพื้น" ไม่ใช่ลอย */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(v) => { if (!v) setToDelete(null); }}
        title={`ลบตู้ ${toDelete?.name ?? ""}?`}
        description={
          <>
            <p>{toDelete?.siteName}{toDelete?.location ? ` · ${toDelete.location}` : ""} · {toDelete?.totalU}U</p>
            {(toDelete?.deviceCount ?? 0) > 0 && (
              <p className="mt-2 font-medium text-destructive">
                มีอุปกรณ์วางอยู่ {toDelete?.deviceCount} ชิ้น — จะถูกถอดออกจากตู้ (ตัวอุปกรณ์ยังอยู่ในระบบ)
              </p>
            )}
          </>
        }
        confirmLabel="ลบตู้"
        pending={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
