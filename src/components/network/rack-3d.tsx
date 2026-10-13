"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RackSceneHandle, SceneDevice } from "@/lib/racks/scene/rack-scene";

const loadScene = () => import("@/lib/racks/scene/rack-scene");
/** เริ่มดาวน์โหลดฉาก (three) ล่วงหน้า — เรียกซ้ำได้ เบราว์เซอร์โหลดครั้งเดียว */
export const preloadRackScene = () => { void loadScene().catch(() => {}); };

/**
 * เวทีของตู้ Rack 3 มิติ (แบบ E — docs/mockups/racks-live-3d.html) — ครอบฉาก three.js ใน src/lib/racks/scene/rack-scene.ts
 * ฉากโหลดด้วย dynamic import หลัง mount (three ไม่เข้า bundle ของหน้าอื่น) · หน้าจอแม่ถือสถานะทั้งหมด: view = เครื่องที่ซูม port = พอร์ตที่เลือก bay = ช่องดิสก์ที่เปิด
 * ข้อมูลของตู้เปลี่ยน (เพิ่ม/ย้ายอุปกรณ์ บันทึกพอร์ต) = สร้างฉากใหม่ทั้งฉาก · เบราว์เซอร์เปิด WebGL ไม่ได้ = เรียก onUnsupported ให้หน้าจอแม่กลับไปใช้ผัง 2 มิติ
 */
export function Rack3D({
  totalU, devices, view, port, bay, label, onDevice, onPort, onBay, onUnsupported,
}: {
  totalU: number; devices: SceneDevice[]; view: number | null; port: number | null; bay: number | null; label: string;
  onDevice: (assetPk: number) => void; onPort: (assetPk: number, portNumber: number) => void; onBay: (assetPk: number, slot: number) => void; onUnsupported: () => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null), overlayRef = useRef<HTMLDivElement>(null);
  const handle = useRef<RackSceneHandle | null>(null);
  const [ready, setReady] = useState(0);
  const signature = useMemo(() => JSON.stringify([totalU, devices]), [totalU, devices]);
  const live = useRef({ totalU, devices, onDevice, onPort, onBay, onUnsupported });
  useEffect(() => { live.current = { totalU, devices, onDevice, onPort, onBay, onUnsupported }; });

  useEffect(() => {
    const stage = stageRef.current, canvas = canvasRef.current, overlay = overlayRef.current;
    if (!stage || !canvas || !overlay) return;
    let dead = false, mounted: RackSceneHandle | null = null;
    loadScene().then((m) => {
      if (dead) return;
      mounted = m.mountRackScene({ stage, canvas, overlay }, { totalU: live.current.totalU, devices: live.current.devices }, {
        onDevice: (key) => live.current.onDevice(key), onPort: (key, n) => live.current.onPort(key, n), onBay: (key, slot) => live.current.onBay(key, slot),
      }, { reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches });
      if (!mounted) { live.current.onUnsupported(); return; }
      handle.current = mounted; setReady((n) => n + 1);
    }).catch(() => { if (!dead) live.current.onUnsupported(); });
    return () => { dead = true; mounted?.dispose(); handle.current = null; };
  }, [signature]);

  useEffect(() => {
    const h = handle.current;
    if (!h) return;
    h.setView(view); h.setPort(port); h.setBay(bay);
  }, [view, port, bay, ready]);

  // ซูมเข้าเครื่องแล้วเวทีกว้างกว่ากรอบ: เลื่อนให้กลางเครื่องอยู่กลางกรอบ และเลื่อนพอร์ตที่เลือกเข้ามาในกรอบ
  const panRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const pan = panRef.current; if (pan) pan.scrollLeft = (pan.scrollWidth - pan.clientWidth) / 2; }, [view, ready]);
  useEffect(() => {
    const pan = panRef.current, on = overlayRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
    if (!pan || !on || port == null) return;
    if (on.offsetLeft < pan.scrollLeft + 24 || on.offsetLeft + on.offsetWidth > pan.scrollLeft + pan.clientWidth - 24) pan.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - pan.clientWidth / 2;
  }, [port]);

  // หน้าเครื่องที่มีพอร์ตต้องกว้างพอให้ปุ่มพอร์ตไม่เล็กกว่า 44px (ระยะพอร์ต ~14 มม.) — จอแคบกว่านั้นเลื่อนซ้าย-ขวาในกรอบ
  const zoomed = devices.find((d) => d.key === view) ?? null;
  const tall = zoomed ? (zoomed.model === "synology-rs1221" ? 2 : zoomed.heightU) * 44.45 : totalU * 44.45;
  // ความกว้างของภาพทั้งตู้รวมอุปกรณ์ที่วางข้างตู้ (ตรงกับ refit ในฉาก)
  const beside = devices.filter((d) => d.beside).length, wide = beside ? 915 + (beside - 1) * 250 : 700;
  const ratio = !zoomed ? Math.min(1.6, Math.max(0.6, wide / (tall + 104))) : zoomed.beside ? 2.6 : bay != null ? 520 / (tall + 150) : 500 / (tall + 96);
  return (
    <div className={`nxrk-3dpan${zoomed ? " dev" : ""}`} ref={panRef}>
      <div className="nxrk-3dstage" ref={stageRef} role="group" aria-label={label} style={{ aspectRatio: String(ratio), minWidth: zoomed && !zoomed.beside ? (zoomed.ports.length ? 1600 : 720) : undefined, minHeight: zoomed?.beside ? 420 : undefined }}>
        <canvas key={signature} ref={canvasRef} aria-hidden="true" />
        <div className="nxrk-3dov" ref={overlayRef} />
        {ready === 0 && <p className="nxrk-3dwait">กำลังประกอบตู้…</p>}
      </div>
    </div>
  );
}
