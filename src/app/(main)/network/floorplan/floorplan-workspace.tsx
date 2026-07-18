"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Building2, Network, Layers, Pencil } from "lucide-react";
import { FloorPlanViewer } from "./floorplan-viewer";
import { FloorEditor } from "./floor-editor";
import { TopologyBoard } from "./topology-board";
import type { BuildingDTO } from "./page";
import type { PlaceAsset } from "./page";

// WebGL 3D campus — โหลดฝั่ง client เท่านั้น (three.js)
const Campus3DMap = dynamic(() => import("@/components/network/campus-3d/campus-3d-map"), {
  ssr: false,
  loading: () => <div className="flex min-h-[60vh] items-center justify-center bg-[#04140d] text-sm text-slate-500">กำลังโหลดฉาก 3 มิติ…</div>,
});

export function FloorPlanWorkspace({
  buildings, pickable, canEdit,
}: {
  buildings: BuildingDTO[];
  pickable: PlaceAsset[];
  canEdit: boolean;
}) {
  const firstWithFloors = buildings.find((b) => b.floors.length > 0) ?? buildings[0];
  const [view, setView] = useState<number | "topology">(
    buildings.length > 1 ? "topology" : (firstWithFloors?.siteId ?? "topology")
  );

  const active = typeof view === "number" ? buildings.find((b) => b.siteId === view) ?? null : null;
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <div className="flex min-h-[calc(100vh-8rem)] flex-col">
        <FloorEditor buildings={buildings} onClose={() => setEditing(false)} />
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      {/* แถบเลือกอาคาร */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-[#070b16] px-4 py-2.5">
        <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">อาคาร</span>
        {buildings.map((b) => (
          <button
            key={b.siteId}
            onClick={() => setView(b.siteId)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              view === b.siteId ? "border-cyan-400/50 bg-cyan-400/15 text-cyan-100" : "border-slate-700/60 bg-slate-800/50 text-slate-300 hover:bg-slate-700/50"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" /> {b.name}
            <span className="rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-slate-400">{b.counts.total}</span>
            {b.floors.length === 0 && <span className="text-[10px] text-amber-400/80">ยังไม่มีแปลน</span>}
          </button>
        ))}
        {canEdit && (
          <button
            onClick={() => setEditing(true)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-100 transition-colors hover:bg-amber-400/25"
          >
            <Pencil className="h-3.5 w-3.5" /> แก้ไขผัง / วาดเอง
          </button>
        )}
        <button
          onClick={() => setView("topology")}
          className={`${canEdit ? "" : "ml-auto"} inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            view === "topology" ? "border-blue-400/50 bg-blue-400/15 text-blue-100" : "border-slate-700/60 bg-slate-800/50 text-slate-300 hover:bg-slate-700/50"
          }`}
        >
          <Network className="h-3.5 w-3.5" /> แผนผังรวม (Topology)
        </button>
      </div>

      {view === "topology" ? (
        <Campus3DMap
          buildings={buildings}
          onEdit2D={(siteId) => setView(siteId)}
          fallback={<TopologyBoard buildings={buildings} onOpen={(id) => setView(id)} />}
        />
      ) : active && active.floors.length > 0 ? (
        <FloorPlanViewer key={active.siteId} floors={active.floors} pickable={pickable} canEdit={canEdit} buildingCode={active.code} />
      ) : (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-[#070b16] text-center">
          <Layers className="h-12 w-12 text-slate-700" />
          <p className="text-sm text-slate-400">อาคาร <b className="text-slate-200">{active?.name}</b> ยังไม่มีแปลนในระบบ</p>
          <p className="max-w-md text-xs text-slate-500">
            วาดผังอาคารนี้เองได้เลย — เพิ่มชั้น แล้วลากเมาส์วาดห้อง/ผนัง บันทึกลงระบบอัตโนมัติ
          </p>
          {canEdit && (
            <button onClick={() => setEditing(true)} className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-4 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-400/25">
              <Pencil className="h-3.5 w-3.5" /> เริ่มวาดผัง
            </button>
          )}
        </div>
      )}
    </div>
  );
}
