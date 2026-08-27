"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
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
  loading: () => <div className="flex min-h-[60vh] items-center justify-center bg-[hsl(var(--rk-hud-bg))] text-sm text-muted-foreground">กำลังโหลดฉาก 3 มิติ…</div>,
});

export function FloorPlanWorkspace({
  buildings, pickable, canEdit,
}: {
  buildings: BuildingDTO[];
  pickable: PlaceAsset[];
  canEdit: boolean;
}) {
  const firstWithFloors = buildings.find((b) => b.floors.length > 0) ?? buildings[0];
  const defaultView: number | "topology" = buildings.length > 1 ? "topology" : (firstWithFloors?.siteId ?? "topology");

  // จำอาคาร/มุมมองล่าสุดไว้ใน URL — เดิม reload/กลับมาจากหน้ารายละเอียดอุปกรณ์แล้ว view รีเซ็ตกลับ "topology"
  // เสมอ ทั้งที่เพิ่งเจาะเข้าไปดูอาคาร/ชั้นที่ต้องการอยู่ ทำให้ต้องกดไล่ อาคาร→ชั้น ใหม่ทุกครั้งตอนรีบ (เช่นระหว่าง incident)
  const searchParams = useSearchParams();
  const buildingParam = searchParams.get("building");
  const initialView: number | "topology" = buildingParam === "topology"
    ? "topology"
    : buildingParam && buildings.some((b) => String(b.siteId) === buildingParam)
      ? Number(buildingParam)
      : defaultView;
  const [view, setViewState] = useState<number | "topology">(initialView);
  // buildings/pickable โหลดมาเป็น props ครบทุกอาคารตั้งแต่แรกแล้ว สลับอาคารไม่ต้องขอข้อมูลใหม่ — หน้านี้
  // เป็น force-dynamic เดิม router.replace() ทุกครั้งที่สลับอาคารจะสั่ง re-fetch ทั้งหน้าโดยไม่จำเป็น
  // ใช้ history.replaceState sync แค่ URL bar ไว้เผื่อ deep-link แทน
  function setView(v: number | "topology") {
    setViewState(v);
    const params = new URLSearchParams(searchParams.toString());
    params.set("building", String(v));
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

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
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-[hsl(var(--rk-hud-bg))] px-4 py-2.5">
        <span className="mr-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">อาคาร</span>
        {buildings.map((b) => (
          <button
            key={b.siteId}
            onClick={() => setView(b.siteId)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              view === b.siteId ? "border-[hsl(var(--rk-hud-accent)/0.5)] bg-[hsl(var(--rk-hud-accent)/0.15)] text-[hsl(var(--rk-hud-accent))]" : "border-border bg-card text-muted-foreground hover:bg-foreground/[0.04]"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" /> {b.name}
            <span className="rounded bg-foreground/[0.06] px-1.5 py-0.5 text-2xs text-muted-foreground">{b.counts.total}</span>
            {b.floors.length === 0 && <span className="text-2xs text-warm">ยังไม่มีแปลน</span>}
          </button>
        ))}
        {canEdit && (
          <button
            onClick={() => setEditing(true)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-warm/50 bg-warm/15 px-3 py-1.5 text-xs font-semibold text-warm transition-colors hover:bg-warm/25"
          >
            <Pencil className="h-3.5 w-3.5" /> แก้ไขผัง / วาดเอง
          </button>
        )}
        <button
          onClick={() => setView("topology")}
          className={`${canEdit ? "" : "ml-auto"} inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
            view === "topology" ? "border-primary/50 bg-primary/15 text-primary" : "border-border bg-card text-muted-foreground hover:bg-foreground/[0.04]"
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
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-[hsl(var(--rk-hud-bg))] text-center">
          <Layers className="h-12 w-12 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">อาคาร <b className="text-foreground">{active?.name}</b> ยังไม่มีแปลนในระบบ</p>
          <p className="max-w-md text-xs text-muted-foreground">
            วาดผังอาคารนี้เองได้เลย — เพิ่มชั้น แล้วลากเมาส์วาดห้อง/ผนัง บันทึกลงระบบอัตโนมัติ
          </p>
          {canEdit && (
            <button onClick={() => setEditing(true)} className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-warm/50 bg-warm/15 px-4 py-2 text-xs font-semibold text-warm hover:bg-warm/25">
              <Pencil className="h-3.5 w-3.5" /> เริ่มวาดผัง
            </button>
          )}
        </div>
      )}
    </div>
  );
}
