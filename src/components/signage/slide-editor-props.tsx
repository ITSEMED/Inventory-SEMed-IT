"use client";

import { Select } from "@/components/ui/select";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type ImageFx, type ImageLayer, type LayerAnim, type LedLayer, type Ori, type ShapeLayer, type SlideDoc, type SlideLayer, type TextLayer, ENTER_ANIMS, EXIT_ANIMS, MAX_LED_TEXT, fontWeights, IMAGE_ADJUST_KEYS, IMAGE_FX_DEFAULT, MAX_DEPTH, SLIDE_FONTS } from "@/lib/signage/slide-doc.pure";
import { TEMPLATES } from "@/lib/signage/slide-templates.pure";
import { type Hsv, hexToHsv, hsvToHex, parseNumInput } from "@/lib/signage/slide-edit.pure";
import { fontFamily } from "@/lib/signage/slide-render.pure";

// แผงคุณสมบัติ + ถาดสี ของตัวแก้ไขสไลด์ — ยกจาก renderProps/drawCp ใน docs/mockups/signage-editor.src.html
// ค่าเปลี่ยนระหว่างลาก/พิมพ์ = live (ไม่ลงประวัติ) · ปล่อยเมาส์/ออกจากช่อง = commit (ลงประวัติเลิกทำ 1 ขั้น)

export type ColorKey = "color" | "stroke.color" | "shadow.color" | "box.color" | "box.bc" | "box.d3c" | "d3.color" | "fill" | "pen" | "led.0" | "led.1" | "led.2" | "led.bg" | "bg.c1" | "bg.c2";
export const BRAND_COLORS = ["#2f7d4a", "#3e5122", "#6aa431", "#e2b84a", "#e0902a", "#b3121b", "#1d3a6b", "#141414", "#ffffff", "#f4f1e6", "#5b5b5b", "#0f9d58", "#1d4ed8", "#ffcc1a", "#dff3ea", "#00000000"];
const FONT_LABEL: Record<string, string> = { "Noto Serif Thai": "Noto Serif Thai (มีเชิง)" };
const WEIGHTS: [number, string][] = [[300, "บาง"], [400, "ปกติ"], [500, "กลาง"], [600, "กึ่งหนา"], [700, "หนา"], [800, "หนามาก"], [900, "ดำ"]];

type Patch = (fn: (l: SlideLayer) => SlideLayer) => void;

function Sec({ k, title, open, onToggle, children }: { k: string; title: string; open: boolean; onToggle: (k: string) => void; children: ReactNode }) {
  return (
    <section className={`nxsle-pp${open ? "" : " closed"}`}>
      <button type="button" className="ph" aria-expanded={open} onClick={() => onToggle(k)}>{title}<span className="chev" aria-hidden="true">▾</span></button>
      {open && <div className="pb">{children}</div>}
    </section>
  );
}

function Num({ label, value, min, max, step = 1, unit, onLive, onCommit }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onLive: (v: number) => void; onCommit: () => void;
}) {
  // ช่องตัวเลข: เก็บข้อความที่กำลังพิมพ์ไว้เอง เปลี่ยนค่าจริงเมื่ออยู่ในช่วง · ออกจากช่องแล้วค่อยบังคับให้อยู่ในช่วง
  const [text, setText] = useState<string | null>(null);
  const set = (s: string) => { const v = parseNumInput(s, min, max); if (v !== null) onLive(v); };
  const blur = () => {
    if (text !== null) { const v = Number(text); if (Number.isFinite(v) && text.trim() !== "") onLive(Math.min(max, Math.max(min, v))); }
    setText(null);
    onCommit();
  };
  return (
    <div className="nxsle-f">
      <span>{label}</span>
      <div className="nxsle-num">
        <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
          onChange={(e) => set(e.target.value)} onPointerUp={onCommit} onKeyUp={onCommit} />
        <input type="number" className="nxsle-inp" min={min} max={max} step={step} value={text ?? value} aria-label={unit ? `${label} (${unit})` : label}
          onChange={(e) => { setText(e.target.value); set(e.target.value); }} onBlur={blur} />
      </div>
    </div>
  );
}

function Tgl({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="nxsle-tgl">
      <span>{label}</span>
      <button type="button" className="nxsle-sw" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

function Chip({ label, value, onOpen }: { label: string; value: string; onOpen: (btn: HTMLElement) => void }) {
  return (
    <div className="nxsle-f">
      <span>{label}</span>
      <button type="button" className="nxsle-chip" style={{ "--c": value } as React.CSSProperties} onClick={(e) => onOpen(e.currentTarget)}>
        <i aria-hidden="true" />{value.toUpperCase()}
      </button>
    </div>
  );
}

const ENTER_LABEL: Record<LayerAnim["enter"], string> = { none: "ไม่มี", fade: "ค่อย ๆ ปรากฏ", up: "ลอยขึ้น", left: "เลื่อนจากขวา", zoom: "ขยายเข้า", pop: "เด้ง" };
const EXIT_LABEL: Record<LayerAnim["exit"], string> = { none: "ไม่มี", fade: "ค่อย ๆ จาง", down: "เลื่อนลง", zoom: "ย่อหาย" };

/** แท็บการเคลื่อนไหว: ตอนเข้า/ออกของชั้น + ตัวอักษรวิ่ง */
export function MotionPanel({ sel, live, commit }: { sel: SlideLayer | null; live: Patch; commit: () => void }) {
  if (!sel) return <p className="nxsle-empty">เลือกชิ้นงานบนผืนงานหรือในรายการชั้นเพื่อตั้งการเคลื่อนไหว</p>;
  const a = sel.anim;
  const set = (p: Partial<LayerAnim>) => live((l) => ({ ...l, anim: { ...l.anim, ...p } }));
  return (
    <>
      <section className="nxsle-pp"><div className="pb" style={{ paddingTop: 14 }}>
        <div className="nxsle-f"><span>ตอนเข้า</span>
          <Select className="nxsle-inp" aria-label="ตอนเข้า" value={a.enter} onChange={(e) => { set({ enter: e.target.value as LayerAnim["enter"] }); commit(); }}>
            {ENTER_ANIMS.map((k) => <option key={k} value={k}>{ENTER_LABEL[k]}</option>)}
          </Select>
        </div>
        <Num label="เริ่มหลัง" unit="วินาที" value={a.delay} min={0} max={10} step={0.1} onLive={(v) => set({ delay: v })} onCommit={commit} />
        <Num label="นาน" unit="วินาที" value={a.dur} min={0.1} max={5} step={0.1} onLive={(v) => set({ dur: v })} onCommit={commit} />
        <div className="nxsle-f"><span>ตอนออก</span>
          <Select className="nxsle-inp" aria-label="ตอนออก" value={a.exit} onChange={(e) => { set({ exit: e.target.value as LayerAnim["exit"] }); commit(); }}>
            {EXIT_ANIMS.map((k) => <option key={k} value={k}>{EXIT_LABEL[k]}</option>)}
          </Select>
        </div>
        <p className="nxsle-note">ตอนออกเล่นก่อนสไลด์นี้จบ — สไลด์ &quot;ค้างไว้&quot; ไม่มีตอนออก</p>
      </div></section>
      {sel.type === "text" && (
        <section className="nxsle-pp"><div className="pb" style={{ paddingTop: 14 }}>
          <Tgl label="ตัวอักษรวิ่งแบบป้ายไฟ" on={sel.mq.on} onChange={(v) => { live((l) => ({ ...(l as TextLayer), mq: { ...(l as TextLayer).mq, on: v } })); commit(); }} />
          {sel.mq.on && <Num label="รอบละ" unit="วินาที" value={sel.mq.sec} min={3} max={60} onLive={(v) => live((l) => ({ ...(l as TextLayer), mq: { ...(l as TextLayer).mq, sec: v } }))} onCommit={commit} />}
        </div></section>
      )}
      {sel.type === "led" && (
        <section className="nxsle-pp"><div className="pb" style={{ paddingTop: 14 }}>
          <Tgl label="วิ่งวนตลอดเวลา" on={sel.scroll} onChange={(v) => { live((l) => ({ ...(l as LedLayer), scroll: v })); commit(); }} />
          <Num label="ความเร็ว" unit="เม็ด/วินาที" value={sel.speed} min={2} max={60} onLive={(v) => live((l) => ({ ...(l as LedLayer), speed: v }))} onCommit={commit} />
          <p className="nxsle-note">วนเองไม่มีสิ้นสุดจนกว่าสไลด์จะจบ — สไลด์ค้างไว้ก็วนตลอด · ปิด = ข้อความนิ่งกลางป้าย</p>
        </div></section>
      )}
    </>
  );
}

/** แผงของปากกา/ยางลบ — แทนแผงคุณสมบัติตอนเลือกเครื่องมือวาด */
export function InkPanel({ tool, pen, eraseW, setPen, setEraseW, openColor }: {
  tool: "pen" | "erase"; pen: { w: number; c: string }; eraseW: number;
  setPen: (fn: (p: { w: number; c: string }) => { w: number; c: string }) => void; setEraseW: (v: number) => void; openColor: (btn: HTMLElement) => void;
}) {
  return (
    <section className="nxsle-pp">
      <div className="pb" style={{ paddingTop: 14 }}>
        {tool === "pen" ? <>
          <Num label="ความหนา" unit="px" value={pen.w} min={1} max={120} onLive={(v) => setPen((p) => ({ ...p, w: v }))} onCommit={() => {}} />
          <Chip label="สี" value={pen.c} onOpen={openColor} />
          <p className="nxsle-note">ลายเส้นแยกกันต่อแนวจอ เหมือนตำแหน่งของชิ้นอื่น · ซ่อนหรือลบทั้งชั้นได้จากรายการชั้น</p>
        </> : <>
          <Num label="ความหนา" unit="px" value={eraseW} min={8} max={200} onLive={setEraseW} onCommit={() => {}} />
          <p className="nxsle-note">ลบเฉพาะลายเส้นจากปากกา ไม่ลบข้อความ รูป หรือรูปทรง</p>
        </>}
      </div>
    </section>
  );
}

export function PropsPanel({
  doc, ori, sel, live, commit, change, patchLayer, openColor, onDelete, onDuplicate, onAlign, onUploadImage, onUploadBg, uploading,
}: {
  doc: SlideDoc; ori: Ori; sel: SlideLayer | null;
  live: (fn: (d: SlideDoc) => SlideDoc) => void; commit: () => void; change: (fn: (d: SlideDoc) => SlideDoc) => void;
  patchLayer: (live: boolean) => Patch;
  openColor: (key: ColorKey, btn: HTMLElement) => void;
  onDelete: () => void; onDuplicate: () => void; onAlign: (how: "l" | "cx" | "r" | "t" | "cy" | "b") => void;
  onUploadImage: () => void; onUploadBg: () => void; uploading: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({ pos: true, txt: true, fill: true, stroke: true, shadow: true, d3: false, box: false, bg: true, img: true, adj: true, crop: false });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const S = (k: string, title: string, children: ReactNode) => <Sec k={k} title={title} open={!!open[k]} onToggle={toggle}>{children}</Sec>;

  if (!sel) {
    const bg = doc.bg;
    return (
      <>
        <p className="nxsle-empty">ยังไม่ได้เลือกชิ้นงาน — คลิกบนผืนงานหรือในรายการชั้น · ตอนนี้แก้ <b>พื้นหลัง</b></p>
        {S("bg", "พื้นหลัง", <>
          <div className="nxsle-tb" role="group" aria-label="ชนิดพื้นหลัง">
            {([["tpl", "ตามแบบ"], ["solid", "สีเดียว"], ["grad", "ไล่สี"]] as const).map(([k, n]) => (
              <button key={k} type="button" aria-pressed={bg.kind === k} onClick={() => change((d) => ({
                ...d, bg: k === "tpl" ? { kind: "tpl" } : k === "solid" ? { kind: "solid", c1: "#f4f1e6" } : { kind: "grad", c1: "#fdfdf8", c2: "#d4d7b9", angle: 180 },
              }))}>{n}</button>
            ))}
            <button type="button" aria-pressed={bg.kind === "img"} onClick={onUploadBg} disabled={uploading}>{uploading ? "กำลังอัปโหลด…" : "รูป…"}</button>
          </div>
          {bg.kind === "solid" && <Chip label="สี" value={bg.c1} onOpen={(b) => openColor("bg.c1", b)} />}
          {bg.kind === "grad" && <>
            <Chip label="สีเริ่ม" value={bg.c1} onOpen={(b) => openColor("bg.c1", b)} />
            <Chip label="สีปลาย" value={bg.c2} onOpen={(b) => openColor("bg.c2", b)} />
            <Num label="มุม" unit="องศา" value={bg.angle} min={0} max={360} onLive={(v) => live((d) => (d.bg.kind === "grad" ? { ...d, bg: { ...d.bg, angle: v } } : d))} onCommit={commit} />
          </>}
          {bg.kind === "tpl" && <p className="nxsle-note">ใช้พื้นหลังของแบบ &quot;{TEMPLATES[doc.tpl].name}&quot;</p>}
          {bg.kind === "img" && <p className="nxsle-note">รูปพื้นหลังเต็มจอ (ตัดขอบให้พอดีจอ) — กด &quot;รูป…&quot; เพื่อเปลี่ยน</p>}
        </>)}
      </>
    );
  }

  const p = sel[ori];
  const pl = patchLayer(true);
  const pc = patchLayer(false);
  const setPos = (k: "x" | "y" | "w" | "r" | "h", v: number) => pl((l) => ({ ...l, [ori]: { ...l[ori], [k]: v } }));
  const posInput = (k: "x" | "y" | "w" | "r" | "h", lbl: string, min?: number, max?: number) => (
    <label>{lbl}<input className="nxsle-inp" type="number" value={Math.round(p[k] ?? 0)} min={min} max={max}
      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) setPos(k, v); }} onBlur={commit} aria-label={lbl === "⟲" ? "มุมหมุน" : lbl} /></label>
  );
  const pos = S("pos", "ตำแหน่งและขนาด", <>
    <div className="nxsle-xy">{posInput("x", "X")}{posInput("y", "Y")}{posInput("w", "W", 20)}{p.h !== undefined && posInput("h", "H", 20)}{posInput("r", "⟲", -180, 180)}</div>
    {p.h !== undefined && (
      <button type="button" className="nxsle-ib" onClick={() => pc((l) => { const { h: _h, ...rest } = l[ori]; return { ...l, [ori]: rest }; })}>ใช้ความสูงอัตโนมัติ</button>
    )}
    <div className="nxsle-f full"><span>จัดวางเทียบกับจอ</span>
      <div className="nxsle-tb" role="group" aria-label="จัดวางเทียบกับจอ">
        {([["l", "⇤", "ชิดซ้ายของจอ"], ["cx", "↔", "กึ่งกลางแนวนอน"], ["r", "⇥", "ชิดขวาของจอ"], ["t", "⤒", "ชิดบน"], ["cy", "↕", "กึ่งกลางแนวตั้ง"], ["b", "⤓", "ชิดล่าง"]] as const).map(([k, ic, t]) => (
          <button key={k} type="button" title={t} aria-label={t} onClick={() => onAlign(k)}>{ic}</button>
        ))}
      </div>
    </div>
    <Num label="ความโปร่ง" unit="%" value={sel.opacity} min={0} max={100} onLive={(v) => pl((l) => ({ ...l, opacity: v }))} onCommit={commit} />
    <div className="nxsle-row2">
      <button type="button" className="nxsle-ib" onClick={onDuplicate}>⧉ ทำซ้ำ</button>
      <button type="button" className="nxsle-ib danger" onClick={onDelete} disabled={sel.locked}>✕ ลบชั้นนี้</button>
    </div>
  </>);

  const strokeSec = (max: number, title: string) => S("stroke", title, <>
    <Tgl label="เปิดเส้นขอบ" on={sel.stroke.on} onChange={(v) => pc((l) => ({ ...l, stroke: { ...l.stroke, on: v } }))} />
    <Num label="ความหนา" unit="px" value={sel.stroke.w} min={1} max={max} onLive={(v) => pl((l) => ({ ...l, stroke: { ...l.stroke, w: v } }))} onCommit={commit} />
    <Chip label="สีเส้น" value={sel.stroke.color} onOpen={(b) => openColor("stroke.color", b)} />
  </>);
  const shadowSec = S("shadow", "เงา", <>
    <Tgl label="เปิดเงา" on={sel.shadow.on} onChange={(v) => pc((l) => ({ ...l, shadow: { ...l.shadow, on: v } }))} />
    {(["x", "y"] as const).map((k) => (
      <Num key={k} label={`ระยะ ${k.toUpperCase()}`} unit="px" value={sel.shadow[k]} min={-80} max={80} onLive={(v) => pl((l) => ({ ...l, shadow: { ...l.shadow, [k]: v } }))} onCommit={commit} />
    ))}
    <Num label="ความฟุ้ง" unit="px" value={sel.shadow.blur} min={0} max={120} onLive={(v) => pl((l) => ({ ...l, shadow: { ...l.shadow, blur: v } }))} onCommit={commit} />
    <Num label="ความเข้ม" unit="%" value={sel.shadow.alpha} min={0} max={100} onLive={(v) => pl((l) => ({ ...l, shadow: { ...l.shadow, alpha: v } }))} onCommit={commit} />
    <Chip label="สีเงา" value={sel.shadow.color} onOpen={(b) => openColor("shadow.color", b)} />
  </>);

  if (sel.type === "image") {
    const m = sel.img;
    const setImg = (patch: Partial<ImageFx>, isLive = true) => (isLive ? pl : pc)((l) => ({ ...(l as ImageLayer), img: { ...(l as ImageLayer).img, ...patch } }));
    const fx = (label: string, k: keyof ImageFx, min: number, max: number, unit?: string) => (
      <Num key={k} label={label} unit={unit} value={m[k] as number} min={min} max={max} onLive={(v) => setImg({ [k]: v })} onCommit={commit} />
    );
    const adjusted = IMAGE_ADJUST_KEYS.some((k) => m[k] !== IMAGE_FX_DEFAULT[k]);
    return (
      <>
        {pos}
        {S("img", "รูป / โลโก้", <>
          <div className="nxsle-row2">
            <button type="button" className="nxsle-ib" onClick={onUploadImage} disabled={uploading}>{uploading ? "กำลังอัปโหลด…" : "อัปโหลดรูป…"}</button>
            <button type="button" className="nxsle-ib" onClick={() => pc((l) => ({ ...l, src: { builtin: "semed-logo" } }) as SlideLayer)}>โลโก้ รพ.</button>
          </div>
          <p className="nxsle-note">PNG หรือ JPG ไม่เกิน 50 MB · PNG พื้นโปร่งใสดูดีที่สุดกับโลโก้</p>
        </>)}
        {S("adj", "ปรับแสงและสี", <>
          {fx("ความสว่าง", "bright", 0, 200, "%")}{fx("ความเปรียบต่าง", "contrast", 0, 200, "%")}{fx("ความสดของสี", "satur", 0, 200, "%")}
          {fx("เฉดสี", "hue", -180, 180, "องศา")}{fx("โทนอุ่น", "warm", 0, 100, "%")}{fx("ขาวดำ", "gray", 0, 100, "%")}{fx("ความคมชัด", "sharp", 0, 100)}{fx("เบลอ", "blur", 0, 40, "px")}
          <div className="nxsle-row2">
            <button type="button" className="nxsle-ib" aria-pressed={m.flipX} onClick={() => setImg({ flipX: !m.flipX }, false)}>⇋ พลิกซ้าย-ขวา</button>
            <button type="button" className="nxsle-ib" aria-pressed={m.flipY} onClick={() => setImg({ flipY: !m.flipY }, false)}>⇅ พลิกบน-ล่าง</button>
          </div>
          <button type="button" className="nxsle-ib" disabled={!adjusted} onClick={() => setImg(Object.fromEntries(IMAGE_ADJUST_KEYS.map((k) => [k, IMAGE_FX_DEFAULT[k]])), false)}>ล้างค่าปรับแต่ง</button>
        </>)}
        {S("crop", "กรอบและครอป", <>
          {fx("มุมโค้ง", "radius", 0, 400, "px")}{fx("ซูม", "zoom", 100, 400, "%")}{fx("เลื่อนแนวนอน", "ox", 0, 100, "%")}{fx("เลื่อนแนวตั้ง", "oy", 0, 100, "%")}
          <p className="nxsle-note">ยืดกรอบรูปด้วยมือจับบนผืนงาน รูปจะเต็มกรอบและตัดส่วนเกิน</p>
        </>)}
        {strokeSec(30, "เส้นขอบรูป")}
        {shadowSec}
      </>
    );
  }

  if (sel.type === "led") {
    const m = sel as LedLayer;
    const pm = (fn: (l: LedLayer) => LedLayer, isLive = true) => (isLive ? pl : pc)((l) => fn(l as LedLayer));
    return (
      <>
        {pos}
        {S("txt", "ป้าย LED แบบเม็ด", <>
          <textarea className="nxsle-inp" aria-label="ข้อความบนป้าย" value={m.text} maxLength={MAX_LED_TEXT} onChange={(e) => pm((l) => ({ ...l, text: e.target.value }))} onBlur={commit} />
          <div className="nxsle-f"><span>ฟอนต์</span>
            <Select className="nxsle-inp" aria-label="ฟอนต์" value={m.font} onChange={(e) => pm((l) => ({ ...l, font: e.target.value as LedLayer["font"] }), false)}>
              {SLIDE_FONTS.map((f) => <option key={f} value={f}>{FONT_LABEL[f] ?? f}</option>)}
            </Select>
          </div>
          <div className="nxsle-tb" role="group" aria-label="รูปแบบสีไฟ">
            {([["one", "สีเดียว"], ["tri", "สามสี"], ["rainbow", "ไล่สีรุ้ง"]] as const).map(([v, n]) => (
              <button key={v} type="button" aria-pressed={m.mode === v} onClick={() => pm((l) => ({ ...l, mode: v }), false)}>{n}</button>
            ))}
          </div>
          {m.mode !== "rainbow" && <Chip label={m.mode === "tri" ? "สีที่ 1" : "สีเม็ดไฟ"} value={m.colors[0]} onOpen={(b) => openColor("led.0", b)} />}
          {m.mode === "tri" && <>
            <Chip label="สีที่ 2" value={m.colors[1]} onOpen={(b) => openColor("led.1", b)} />
            <Chip label="สีที่ 3" value={m.colors[2]} onOpen={(b) => openColor("led.2", b)} />
          </>}
          <Num label="ขนาดตัวอักษร" unit="%" value={m.fsz} min={30} max={120} onLive={(v) => pm((l) => ({ ...l, fsz: v }))} onCommit={commit} />
          <Num label="ขนาดเม็ด" unit="px" value={m.dot} min={6} max={40} onLive={(v) => pm((l) => ({ ...l, dot: v }))} onCommit={commit} />
          <Num label="แสงเรือง" unit="%" value={m.glow} min={0} max={100} onLive={(v) => pm((l) => ({ ...l, glow: v }))} onCommit={commit} />
          <Tgl label="กรอบนีออน" on={m.frame} onChange={(v) => pm((l) => ({ ...l, frame: v }), false)} />
          <p className="nxsle-note">100% = เต็มความสูงหนึ่งบรรทัดของป้าย เกินนั้นหัวหรือหางตัวอักษรอาจถูกตัด · เม็ดเล็กลง = ตัวอักษรคมขึ้น</p>
        </>)}
        {S("bg", "พื้นป้าย", <>
          <Tgl label="พื้นโปร่งใส" on={m.clear} onChange={(v) => pm((l) => ({ ...l, clear: v }), false)} />
          {!m.clear && <>
            <Chip label="สีพื้น" value={m.bg} onOpen={(b) => openColor("led.bg", b)} />
            <div className="nxsle-tb" role="group" aria-label="สีพื้นสำเร็จรูป">
              {([["#000000", "ดำสนิท"], ["#3a0a0a", "แดงเข้ม"], ["#0b1f4d", "กรมท่า"], ["#0c3320", "เขียวเข้ม"], ["#3a2a06", "น้ำตาลทอง"], ["#f4f1e6", "ครีม"]] as const).map(([c, n]) => (
                <button key={c} type="button" aria-pressed={m.bg === c} onClick={() => pm((l) => ({ ...l, bg: c }), false)}>{n}</button>
              ))}
            </div>
          </>}
          <Tgl label="แสดงเม็ดไฟที่ดับ" on={m.dim} onChange={(v) => pm((l) => ({ ...l, dim: v }), false)} />
          <p className="nxsle-note">เม็ดที่ดับเป็นเทาเข้มตามสีพื้น · ปิดสวิตช์นี้ = เห็นเฉพาะเม็ดที่ติด</p>
        </>)}
      </>
    );
  }

  if (sel.type === "draw") {
    const n = sel.ink[ori].length;
    return (
      <>
        {S("pos", "ลายเส้น", <>
          <div className="nxsle-f"><span>ชื่อชั้น</span><input className="nxsle-inp" value={sel.name} maxLength={60} aria-label="ชื่อชั้น" onChange={(e) => pl((l) => ({ ...l, name: e.target.value }))} onBlur={commit} /></div>
          <Num label="ความโปร่ง" unit="%" value={sel.opacity} min={0} max={100} onLive={(v) => pl((l) => ({ ...l, opacity: v }))} onCommit={commit} />
          <p className="nxsle-note">แนวจอนี้มี {n} เส้น · เลือกเครื่องมือปากกาหรือยางลบเพื่อแก้</p>
          <button type="button" className="nxsle-ib danger" onClick={onDelete} disabled={sel.locked}>✕ ลบชั้นนี้</button>
        </>)}
      </>
    );
  }

  if (sel.type === "shape") {
    const sh = sel as ShapeLayer;
    return (
      <>
        {pos}
        {S("fill", "รูปทรง", <>
          <div className="nxsle-f"><span>ชื่อชั้น</span><input className="nxsle-inp" value={sh.name} maxLength={60} aria-label="ชื่อชั้น" onChange={(e) => pl((l) => ({ ...l, name: e.target.value }))} onBlur={commit} /></div>
          <Chip label={sh.shape === "line" ? "สีเส้น" : "สีพื้น"} value={sh.fill} onOpen={(b) => openColor("fill", b)} />
          {sh.shape === "rect" && <Num label="มุมโค้ง" unit="px" value={sh.radius} min={0} max={400} onLive={(v) => pl((l) => ({ ...(l as ShapeLayer), radius: v }))} onCommit={commit} />}
        </>)}
        {sh.shape === "line"
          ? S("stroke", "ความหนาเส้น", <Num label="ความหนา" unit="px" value={sh.stroke.w} min={1} max={40} onLive={(v) => pl((l) => ({ ...l, stroke: { ...l.stroke, on: true, w: v } }))} onCommit={commit} />)
          : strokeSec(40, "เส้นขอบ")}
        {shadowSec}
        {S("d3", "ยกนูน 3 มิติ", <>
          <Num label="ความนูน" unit="px" value={sh.d3.w} min={0} max={MAX_DEPTH} onLive={(v) => pl((l) => ({ ...(l as ShapeLayer), d3: { ...(l as ShapeLayer).d3, w: v } }))} onCommit={commit} />
          <Chip label="สีด้านข้าง" value={sh.d3.color} onOpen={(b) => openColor("d3.color", b)} />
        </>)}
      </>
    );
  }

  const t = sel as TextLayer;
  const pt = (fn: (l: TextLayer) => TextLayer, isLive = false) => (isLive ? pl : pc)((l) => fn(l as TextLayer));
  return (
    <>
      {pos}
      {S("txt", "ข้อความและตัวอักษร", <>
        <textarea className="nxsle-inp" aria-label="ข้อความ" value={t.text} maxLength={2000} onChange={(e) => pt((l) => ({ ...l, text: e.target.value }), true)} onBlur={commit} />
        <div className="nxsle-f"><span>ชื่อชั้น</span><input className="nxsle-inp" value={t.name} maxLength={60} aria-label="ชื่อชั้น" onChange={(e) => pt((l) => ({ ...l, name: e.target.value }), true)} onBlur={commit} /></div>
        <div className="nxsle-f"><span>ฟอนต์</span>
          <Select className="nxsle-inp" aria-label="ฟอนต์" value={t.font} onChange={(e) => pt((l) => ({ ...l, font: e.target.value as TextLayer["font"] }))}>
            {SLIDE_FONTS.map((f) => <option key={f} value={f} style={{ fontFamily: fontFamily(f) }}>{FONT_LABEL[f] ?? f}</option>)}
          </Select>
        </div>
        <Num label="ขนาด" unit="px" value={t.size} min={12} max={400} onLive={(v) => pt((l) => ({ ...l, size: v }), true)} onCommit={commit} />
        <div className="nxsle-f"><span>น้ำหนัก</span>
          <Select className="nxsle-inp" aria-label="น้ำหนักตัวอักษร" value={t.weight} onChange={(e) => pt((l) => ({ ...l, weight: Number(e.target.value) }))}>
            {WEIGHTS.filter(([v]) => v === t.weight || fontWeights(t.font).includes(v)).map(([v, n]) => <option key={v} value={v}>{v} · {n}</option>)}
          </Select>
        </div>
        <div className="nxsle-f"><span>รูปแบบ</span>
          <div className="nxsle-tb" role="group" aria-label="รูปแบบตัวอักษร">
            <button type="button" aria-pressed={t.weight >= 700} title="ตัวหนา" aria-label="ตัวหนา" style={{ fontWeight: 800 }} onClick={() => pt((l) => ({ ...l, weight: l.weight >= 700 ? 400 : 700 }))}>B</button>
            <button type="button" aria-pressed={t.italic} title="ตัวเอียง" aria-label="ตัวเอียง" style={{ fontStyle: "italic" }} onClick={() => pt((l) => ({ ...l, italic: !l.italic }))}>I</button>
            <button type="button" aria-pressed={t.underline} title="ขีดเส้นใต้" aria-label="ขีดเส้นใต้" style={{ textDecoration: "underline" }} onClick={() => pt((l) => ({ ...l, underline: !l.underline }))}>U</button>
          </div>
        </div>
        <div className="nxsle-f"><span>จัดย่อหน้า</span>
          <div className="nxsle-tb" role="group" aria-label="จัดย่อหน้า">
            {([["left", "⯇≡", "ชิดซ้าย"], ["center", "≡", "กึ่งกลาง"], ["right", "≡⯈", "ชิดขวา"], ["justify", "☰", "เต็มบรรทัด"]] as const).map(([v, ic, n]) => (
              <button key={v} type="button" aria-pressed={t.align === v} title={n} aria-label={n} onClick={() => pt((l) => ({ ...l, align: v }))}>{ic}</button>
            ))}
          </div>
        </div>
        <Num label="ระยะบรรทัด" value={t.lh} min={0.8} max={3} step={0.05} onLive={(v) => pt((l) => ({ ...l, lh: v }), true)} onCommit={commit} />
        <Num label="ระยะตัวอักษร" unit="%" value={t.ls} min={-10} max={50} onLive={(v) => pt((l) => ({ ...l, ls: v }), true)} onCommit={commit} />
      </>)}
      {S("fill", "สี", <Chip label="สีตัวอักษร" value={t.color} onOpen={(b) => openColor("color", b)} />)}
      {strokeSec(40, "เส้นขอบตัวอักษร")}
      {shadowSec}
      {S("d3", "ยกนูน 3 มิติ (ตัวอักษร)", <>
        <Num label="ความนูน" unit="px" value={t.d3.w} min={0} max={MAX_DEPTH} onLive={(v) => pt((l) => ({ ...l, d3: { ...l.d3, w: v } }), true)} onCommit={commit} />
        <Chip label="สีด้านข้าง" value={t.d3.color} onOpen={(b) => openColor("d3.color", b)} />
      </>)}
      {S("box", "กล่องพื้นหลังข้อความ", <>
        <Tgl label="เปิดกล่อง" on={t.box.on} onChange={(v) => pt((l) => ({ ...l, box: { ...l.box, on: v } }))} />
        <Chip label="สีกล่อง" value={t.box.color} onOpen={(b) => openColor("box.color", b)} />
        <Num label="ความทึบ" unit="%" value={t.box.alpha} min={0} max={100} onLive={(v) => pt((l) => ({ ...l, box: { ...l.box, alpha: v } }), true)} onCommit={commit} />
        <Num label="มุมโค้ง" unit="px" value={t.box.radius} min={0} max={200} onLive={(v) => pt((l) => ({ ...l, box: { ...l.box, radius: v } }), true)} onCommit={commit} />
        <Num label="ระยะขอบใน" unit="px" value={t.box.pad} min={0} max={120} onLive={(v) => pt((l) => ({ ...l, box: { ...l.box, pad: v } }), true)} onCommit={commit} />
        <Num label="ความหนาเส้น" unit="px" value={t.box.bw} min={0} max={60} onLive={(v) => pt((l) => ({ ...l, box: { ...l.box, bw: v } }), true)} onCommit={commit} />
        <Chip label="สีเส้น" value={t.box.bc} onOpen={(b) => openColor("box.bc", b)} />
        <Tgl label="เงากล่อง" on={t.box.sh} onChange={(v) => pt((l) => ({ ...l, box: { ...l.box, sh: v } }))} />
        <Num label="ยกนูน 3 มิติ" unit="px" value={t.box.d3} min={0} max={MAX_DEPTH} onLive={(v) => pt((l) => ({ ...l, box: { ...l.box, d3: v } }), true)} onCommit={commit} />
        <Chip label="สีด้านข้าง" value={t.box.d3c} onOpen={(b) => openColor("box.d3c", b)} />
      </>)}
    </>
  );
}

/** ถาดสี: เฉด-ความสว่าง แถบสี ความทึบ HEX หลอดดูดสี สีองค์กร สีล่าสุด */
export function ColorPicker({ anchor, value, recent, onLive, onClose }: {
  anchor: DOMRect; value: string; recent: string[]; onLive: (hex: string) => void; onClose: (hex: string) => void;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [hexText, setHexText] = useState(value.toUpperCase());
  const hsvRef = useRef(hsv);
  const boxRef = useRef<HTMLDivElement>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const apply = (n: Hsv, syncText = true) => {
    hsvRef.current = n;
    setHsv(n);
    const hex = hsvToHex(n);
    if (syncText) setHexText(hex.toUpperCase());
    onLive(hex);
  };
  // คลิกนอกถาด = ปิด (บันทึกสีล่าสุด)
  useEffect(() => {
    const h = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (boxRef.current?.contains(t) || t.closest?.(".nxsle-chip")) return;
      onClose(hsvToHex(hsvRef.current));
    };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(hsvToHex(hsvRef.current)); } };
    document.addEventListener("pointerdown", h, true);
    document.addEventListener("keydown", k, true);
    return () => { document.removeEventListener("pointerdown", h, true); document.removeEventListener("keydown", k, true); };
  }, [onClose]);
  const sv = (e: React.PointerEvent) => {
    const r = svRef.current!.getBoundingClientRect();
    apply({ ...hsvRef.current, s: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), v: Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)) });
  };
  const hex = hsvToHex(hsv);
  const W = typeof window !== "undefined" ? window.innerWidth : 1200, H = typeof window !== "undefined" ? window.innerHeight : 800;
  const left = Math.max(8, Math.min(W - 296, anchor.left - 300 < 8 ? anchor.right + 8 : anchor.left - 300));
  const top = Math.max(8, Math.min(H - 460, anchor.top - 120));
  const hasEye = typeof window !== "undefined" && "EyeDropper" in window;
  const sw = (c: string) => (
    <button key={c} type="button" style={{ "--c": c } as React.CSSProperties} title={c} aria-label={`สี ${c}`} onClick={() => apply(hexToHsv(c))} />
  );
  return (
    <div className="nxsle-cp" role="dialog" aria-label="เลือกสี" ref={boxRef} style={{ left, top }}>
      <div ref={svRef} className="nxsle-sv" style={{ "--hue": hsv.h } as React.CSSProperties} aria-label="ความอิ่มสีและความสว่าง"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); sv(e); }}
        onPointerMove={(e) => { if (e.buttons) sv(e); }}>
        <i style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
      </div>
      <input className="nxsle-hue" type="range" min={0} max={359} value={hsv.h} aria-label="เฉดสี" onChange={(e) => apply({ ...hsvRef.current, h: Number(e.target.value) })} />
      <input className="nxsle-a" type="range" min={0} max={100} value={Math.round(hsv.a * 100)} aria-label="ความทึบ" style={{ "--solid": hex.slice(0, 7) } as React.CSSProperties}
        onChange={(e) => apply({ ...hsvRef.current, a: Number(e.target.value) / 100 })} />
      <div className="nxsle-cprow">
        <span className="nxsle-now" style={{ "--c": hex } as React.CSSProperties} />
        <input className="nxsle-inp" value={hexText} aria-label="รหัสสี HEX" spellCheck={false}
          onChange={(e) => { setHexText(e.target.value); const v = e.target.value.trim().replace("#", ""); if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)) apply(hexToHsv(`#${v}`), false); }} />
        <input className="nxsle-inp" type="number" min={0} max={100} value={Math.round(hsv.a * 100)} aria-label="ความทึบ %"
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) apply({ ...hsvRef.current, a: Math.max(0, Math.min(100, v)) / 100 }); }} />
        <button type="button" className="nxsle-ib" title="ดูดสีจากหน้าจอ" aria-label="ดูดสีจากหน้าจอ" disabled={!hasEye}
          onClick={async () => {
            try {
              const r = await new (window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper().open();
              apply(hexToHsv(r.sRGBHex));
            } catch { /* ยกเลิก */ }
          }}>⌖</button>
      </div>
      <small>สีองค์กร</small>
      <div className="nxsle-sws">{BRAND_COLORS.map(sw)}</div>
      {recent.length > 0 && <><small>ใช้ล่าสุด</small><div className="nxsle-sws">{recent.map(sw)}</div></>}
      <button type="button" className="nxsle-go" onClick={() => onClose(hsvToHex(hsvRef.current))}>เสร็จ</button>
    </div>
  );
}
