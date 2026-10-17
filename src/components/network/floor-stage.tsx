"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import type { CampusProp } from "@/lib/floorplan/campus-props.pure";
import type { FloorSceneEvents, FloorSceneHandle, SceneAtmos, SceneBuilding, SceneDesk, SceneLoad, ScenePin, SceneProp, SceneTour, SceneView } from "@/lib/floorplan/scene/floor-scene";

export interface FloorStageHandle { snapshot(): Promise<Blob | null>; /** ถ่ายภาพสวย (Ultra คุณภาพสูงสุด) */ photo(size: "screen" | "4k"): Promise<Blob | null>; zoomBy(factor: number): void; panBy(dx: number, dy: number): void; resetView(): void; setQuality(maxRatio: number): void; /** มุมกล้องรอบแกนตั้งของฉาก (เรเดียน) */ yaw(): number }

const isDark = () => document.documentElement.classList.contains("dark");
const LOAD_START: SceneLoad = { pct: 4, step: "เปิดโปรแกรมวาดภาพ 3 มิติ", done: false };

/**
 * เวทีของแผนผังอาคาร 3 มิติ — ครอบฉาก three.js ใน src/lib/floorplan/scene/floor-scene.ts
 * ฉากโหลดด้วย dynamic import หลัง mount (three ไม่เข้า bundle ของหน้าอื่น) · หน้าจอแม่ถือสถานะทั้งหมดแล้วส่งลงมาเป็น view / pins
 * children = ปุ่มและป้ายที่ลอยทับฉาก (แต่ละตัวบอกตำแหน่งด้วย data-at ฉากเป็นผู้ย้ายให้ทุกเฟรม) · extra = ของที่อยู่กับที่ในกรอบเวที
 * โครงอาคารเปลี่ยน (เพิ่มชั้น วาดห้อง) = สร้างฉากใหม่ทั้งฉาก · หมุดหรือโต๊ะเปลี่ยน = สร้างเฉพาะเนื้อฉากใหม่ กล้องอยู่ที่เดิม
 * เบราว์เซอร์เปิด WebGL ไม่ได้ = เรียก onUnsupported
 */
export const FloorStage = forwardRef<FloorStageHandle, {
  buildings: SceneBuilding[]; pins: ScenePin[]; desks: SceneDesk[]; props: SceneProp[]; tours: SceneTour[]; /** ของวางระดับแคมปัส — เปลี่ยนแล้วสร้างเฉพาะกลุ่มนี้ใหม่ (ไม่อยู่ในโครงของฉาก) */ campusProps: CampusProp[]; selectedProp: number | null; view: SceneView; events: FloorSceneEvents; label: string;
  /** บังคับโหมดสีของฉาก (true = กลางคืน) — null/ไม่ใส่ = ตามโหมดสีของแอป */
  sceneDark?: boolean | null;
  /** ไฟในอาคารเปิดอยู่ไหม (ภายในชั้นสว่างแม้ฉากเป็นกลางคืน) */
  lights?: boolean;
  /** โมเดลละเอียด (false = poly ทั้งหมด — ระดับภาพ "ต่ำ") · ค่าเริ่ม true */
  detail?: boolean;
  /** ชิ้นส่วนติดอาคารที่ผู้ใช้เอาออกจากผัง */
  hiddenParts?: string[];
  /** ชนิดของในฉากที่ผู้ใช้ซ่อนจากเมนู "มุมมอง" (tree · house · car · people) */
  hideKinds?: string[];
  /** ป้าย FPS มุมล่างซ้ายของเวที */
  showFps?: boolean;
  /** แสงและอากาศของฉาก (ไม่ใส่ = ค่ามาตรฐาน) */
  atmos?: SceneAtmos;
  /**
   * โหมด Ultra (scene/ultra.ts): 0 = ปิด · 1–3 = ระดับ A/B/C · 4 = Extreme (ทดลอง) · ระหว่างโหลดไฟล์ครั้งแรกฉากเป็นภาพปกติ
   * onUltra = สถานะ (loading → on หรือ fail) · onUltraSlow = วาดได้ต่ำกว่า 45 fps ต่อเนื่อง 5 วินาที (หน้าเว็บลดระดับลงหนึ่งขั้น)
   */
  ultra?: 0 | 1 | 2 | 3 | 4;
  /** เพดานของ devicePixelRatio (คุณภาพภาพ: 2 สูง · 1.25 สมดุล · 0.75 ต่ำ · Ultra ใช้ 1.5) — ใส่ซ้ำหลังฉากถูกสร้างใหม่ให้เอง */
  pixelCap?: number;
  onUltra?: (state: "loading" | "on" | "fail") => void;
  onUltraSlow?: () => void;
  /** โหมดนำเสนอ: ดัชนีอาคารที่กล้องหมุนรอบ · null/ไม่ใส่ = ปกติ */
  showcase?: number | null;
  onUnsupported: () => void; children: ReactNode; extra?: ReactNode;
}>(function FloorStage({ buildings, pins, desks, props, tours, campusProps, selectedProp, sceneDark, lights, detail = true, hiddenParts, hideKinds, showFps, atmos, ultra = 0, pixelCap = 2, onUltra, onUltraSlow, showcase = null, view, events, label, onUnsupported, children, extra }, ref) {
  const viewRef = useRef<HTMLDivElement>(null), canvasRef = useRef<HTMLCanvasElement>(null), overlayRef = useRef<HTMLDivElement>(null);
  const handle = useRef<FloorSceneHandle | null>(null);
  const [ready, setReady] = useState(0);
  /** ภาพโหลดแบบ B (ผู้ใช้เปลี่ยนจาก A เป็น B 2569-10-17, docs/mockups/floorplan-loading-nx.src.html): ฉากใช้ได้ทันที
   *  แถบบางขอบบน + ป้ายเล็กมุมล่างซ้าย ไม่บังการกด · หายเองเมื่อครบ · null = ไม่แสดง */
  const [load, setLoad] = useState<SceneLoad | null>(LOAD_START);
  const signature = useMemo(() => JSON.stringify(buildings), [buildings]);
  // โครง = จำนวนอาคาร ชั้นต่ออาคาร และตำแหน่ง/ผิวนอก — เปลี่ยนแล้วต้องสร้างฉากใหม่ทั้งฉาก · อย่างอื่น (ห้อง ผนัง ประตู) อัปเดตในฉากเดิม กล้องไม่ขยับ
  const frame = useMemo(() => JSON.stringify(buildings.map((x) => [x.pos, x.rot ?? 0, x.skin ?? null, x.cut, x.core, x.floors.length])), [buildings]);
  const builtSig = useRef("");
  const pinSignature = useMemo(() => JSON.stringify([pins, desks, props, tours]), [pins, desks, props, tours]);
  const viewSignature = JSON.stringify(view);
  const campusSignature = useMemo(() => JSON.stringify(campusProps), [campusProps]);
  const live = useRef({ buildings, pins, desks, props, tours, campusProps, selectedProp, sceneDark, lights, detail, view, events, onUnsupported, onUltra, onUltraSlow });
  useEffect(() => { live.current = { buildings, pins, desks, props, tours, campusProps, selectedProp, sceneDark, lights, detail, view, events, onUnsupported, onUltra, onUltraSlow }; });
  const darkNow = () => live.current.sceneDark ?? isDark();
  const builtPins = useRef(""), builtCampus = useRef("");

  useEffect(() => {
    const el = viewRef.current, canvas = canvasRef.current, overlay = overlayRef.current;
    if (!el || !canvas || !overlay) return;
    let dead = false, mounted: FloorSceneHandle | null = null, fade: number | undefined;
    setLoad(LOAD_START);
    // ครบแล้วการ์ดจางหาย 0.45 วิ (data-done) ก่อนเอาออก
    const onLoad = (p: SceneLoad) => { if (dead) return; setLoad(p); if (p.done) fade = window.setTimeout(() => { if (!dead) setLoad(null); }, 450); };
    import("@/lib/floorplan/scene/floor-scene").then((m) => {
      if (dead) return;
      builtPins.current = JSON.stringify([live.current.pins, live.current.desks, live.current.props, live.current.tours]);
      builtSig.current = JSON.stringify(live.current.buildings); builtCampus.current = JSON.stringify(live.current.campusProps);
      mounted = m.mountFloorScene({ view: el, canvas, overlay }, live.current.buildings, live.current.pins, live.current.desks, {
        onBuilding: (b) => live.current.events.onBuilding(b), onFloor: (b, f) => live.current.events.onFloor(b, f),
        onPlace: (x, y) => live.current.events.onPlace(x, y), onMove: (pid, x, y) => live.current.events.onMove(pid, x, y), onDesk: (id) => live.current.events.onDesk(id), onProp: (id) => live.current.events.onProp?.(id),
        onOpening: (room, side, pos) => live.current.events.onOpening?.(room, side, pos), onOpeningPick: (room, i) => live.current.events.onOpeningPick?.(room, i),
        onCampusPlace: (x, z) => live.current.events.onCampusPlace?.(x, z), onCampusProp: (id) => live.current.events.onCampusProp?.(id), onBuildingPick: (b) => live.current.events.onBuildingPick?.(b), onPartPick: (part) => live.current.events.onPartPick?.(part), onCampusMove: (id, x, z) => live.current.events.onCampusMove?.(id, x, z), onPropMove: (id, x, y) => live.current.events.onPropMove?.(id, x, y), onDeskMove: (id, x, y) => live.current.events.onDeskMove?.(id, x, y),
      }, { reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches, dark: darkNow(), lights: !!live.current.lights, detail: live.current.detail, props: live.current.props, tours: live.current.tours, campusProps: live.current.campusProps, onLoad });
      if (!mounted) { live.current.onUnsupported(); return; }
      handle.current = mounted; mounted.setView(live.current.view); mounted.setSelected(live.current.selectedProp); setReady((n) => n + 1);
    }).catch(() => { if (!dead) live.current.onUnsupported(); });
    return () => { dead = true; window.clearTimeout(fade); mounted?.dispose(); handle.current = null; };
  }, [frame]);

  useEffect(() => {
    if (!handle.current || builtSig.current === signature) return;
    builtSig.current = signature; handle.current.setBuildings(live.current.buildings); handle.current.setSelected(live.current.selectedProp); handle.current.setView(live.current.view);
  }, [signature, ready]);

  useEffect(() => {
    if (!handle.current || builtPins.current === pinSignature) return;
    builtPins.current = pinSignature; handle.current.setContent(live.current.pins, live.current.desks, live.current.props, live.current.tours); handle.current.setSelected(live.current.selectedProp);
  }, [pinSignature, ready]);
  useEffect(() => {
    if (!handle.current || builtCampus.current === campusSignature) return;
    builtCampus.current = campusSignature; handle.current.setCampusProps(live.current.campusProps);
  }, [campusSignature, ready]);
  useEffect(() => { handle.current?.setSelected(selectedProp); }, [selectedProp, ready]);
  useEffect(() => { handle.current?.setView(live.current.view); }, [viewSignature, ready]);
  // โหมดมืด/สว่างของแอปเปลี่ยน (.dark บน html) → ฉากเปลี่ยนสีตาม
  useEffect(() => {
    const mo = new MutationObserver(() => handle.current?.setDark(darkNow()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  useEffect(() => { handle.current?.setDark(sceneDark ?? isDark()); }, [sceneDark, ready]);
  useEffect(() => { handle.current?.setLights(!!lights); }, [lights, ready]);
  useEffect(() => { handle.current?.setDetail(detail); }, [detail, ready]);
  const atmosKey = atmos ? JSON.stringify(atmos) : "";
  useEffect(() => { if (atmosKey) handle.current?.setAtmos(JSON.parse(atmosKey) as SceneAtmos); }, [atmosKey, ready]);
  const hiddenKey = (hiddenParts ?? []).join("|");
  useEffect(() => { handle.current?.setHiddenParts(hiddenKey ? hiddenKey.split("|") : []); }, [hiddenKey, ready]);
  const hideKey = (hideKinds ?? []).join("|");
  useEffect(() => { handle.current?.setHideKinds(hideKey ? hideKey.split("|") : []); }, [hideKey, ready]);
  useEffect(() => { handle.current?.setQuality(pixelCap); }, [pixelCap, ready]);
  useEffect(() => { handle.current?.setShowcase(showcase); }, [showcase, ready]);
  // โหมด Ultra: ฉากใหม่ (frame เปลี่ยน) ก็ต้องเปิดซ้ำ — ready เปลี่ยนทุกครั้งที่ฉากถูกสร้าง
  useEffect(() => {
    const h = handle.current; if (!h) return;
    let dead = false;
    if (ultra) live.current.onUltra?.("loading");
    void h.setUltra(ultra).then((ok) => { if (!dead && ultra) live.current.onUltra?.(ok ? "on" : "fail"); });
    if (!ultra) return () => { dead = true; };
    // ลดระดับเอง: นับวินาทีที่วาดได้ต่ำกว่า 45 fps ติดกัน (0 = ไม่ได้วาด เช่น แท็บเบื้องหลัง — ไม่นับ) · ครบ 5 วินาทีแจ้งหน้าเว็บหนึ่งครั้ง
    // 6 วินาทีแรกหลังเปิด/เปลี่ยนระดับไม่นับ (โหลดไฟล์ คอมไพล์ shader)
    let slow = 0, grace = 6;
    const id = window.setInterval(() => {
      if (grace > 0) { grace--; return; }
      // แท็บเบื้องหลัง: เบราว์เซอร์ชะลอการวาดเอง ไม่ใช่เครื่องช้า — ไม่นับ
      if (document.visibilityState !== "visible") { slow = 0; return; }
      const v = h.fps(); if (!v) return;
      slow = v < 45 ? slow + 1 : 0;
      if (slow >= 5) { slow = 0; grace = 6; live.current.onUltraSlow?.(); }
    }, 1000);
    return () => { dead = true; window.clearInterval(id); };
  }, [ultra, ready]);
  // ป้าย FPS: อ่านค่าจากฉากทุกครึ่งวินาทีแล้วเขียนลง DOM ตรง ๆ (ไม่ผ่าน state — ไม่ให้หน้าทั้งหน้า render ซ้ำทุกครึ่งวินาที)
  // จุดสี: เขียว ≥50 · ส้ม 30–49 · แดง <30 (แบบ C ที่ผู้ใช้เลือก 2569-10-14, docs/mockups/floorplan-fps-hud-nx.src.html)
  const fpsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showFps) return;
    const tick = () => {
      const el = fpsRef.current; if (!el) return;
      const v = Math.round(handle.current?.fps() ?? 0);
      // 0 = ไม่ได้วาด (แท็บอยู่เบื้องหลัง ฉากพ้นจอ ยังโหลดไม่เสร็จ) — จุดสีเทา ไม่ใช่แดง
      el.dataset.lv = !v ? "none" : v >= 50 ? "ok" : v >= 30 ? "mid" : "bad";
      const t = el.lastElementChild; if (t) t.textContent = v ? `${v} fps` : "– fps";
    };
    tick(); const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [showFps, ready]);
  useImperativeHandle(ref, () => ({
    snapshot: () => handle.current?.snapshot() ?? Promise.resolve(null), photo: (s) => handle.current?.photo(s) ?? Promise.resolve(null),
    zoomBy: (k) => handle.current?.zoomBy(k), panBy: (dx, dy) => handle.current?.panBy(dx, dy), resetView: () => handle.current?.resetView(), setQuality: (q) => handle.current?.setQuality(q), yaw: () => handle.current?.yaw() ?? 0,
  }), []);

  return (
    <div className={`nxfb-view${view.armed || view.campusGhost ? " arm" : view.pan ? " pan" : ""}`} ref={viewRef} role="group" aria-label={label}>
      <canvas key={frame} ref={canvasRef} aria-hidden="true" />
      {view.f !== null && <i className="nxfb-scan go" key={`${view.b}-${view.f}`} aria-hidden="true" />}
      <div className="nxfb-ov" ref={overlayRef}>{children}</div>
      {extra}
      {showFps && <div className="nxfb-fps" ref={fpsRef} aria-hidden="true"><i /><span>– fps</span></div>}
      {load && (
        <div className="nxfb-ld" data-done={load.done || undefined}>
          <div className="nxfb-ld-top" aria-hidden="true"><i style={{ width: `${load.pct}%` }} /></div>
          <div className="nxfb-ld-pill" role="status" aria-live="polite">
            <span className="nxfb-ld-spin" aria-hidden="true" />
            <span>{load.step}</span>
            <b>{load.pct}%</b>
          </div>
        </div>
      )}
    </div>
  );
});
