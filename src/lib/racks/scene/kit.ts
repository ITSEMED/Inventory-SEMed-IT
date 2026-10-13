/**
 * ชุดเครื่องมือของฉาก Rack 3 มิติ — วัสดุ ชิ้นงานพื้นฐาน ลายพิมพ์ และไฟ LED ที่อุปกรณ์ทุกรุ่นใช้ร่วมกัน
 * หน่วยของฉาก = มิลลิเมตร · หน้าเครื่องอยู่ที่ z = 0 หันออกทาง +z · ใช้ฝั่งเบราว์เซอร์เท่านั้น (โหลดด้วย dynamic import)
 * สีในไฟล์กลุ่มนี้คือสีจริงของตัวเครื่อง (พลาสติก โลหะ ฉลาก) ไม่ใช่สีของธีม จึงไม่ผ่าน token
 */
import * as THREE from "three";

export type G2 = CanvasRenderingContext2D;
export type TextFn = (text: string, x: number, y: number, size: number, color?: string, align?: CanvasTextAlign, weight?: string, font?: string) => void;
export type Led = { set(v: number): void };
export type Parent = THREE.Object3D;

export const RJW = 13.4, RJH = 11.6, SFW = 13.8, SFH = 9.6;
export const LED_GREEN = 0x35d07f, LED_AMBER = 0xffb340, LED_BLUE = 0x3f8cff;

export function createKit(renderer: THREE.WebGLRenderer) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  /* ค่าสีของวัสดุในไฟล์กลุ่มนี้ปรับด้วยตาในปริภูมิเชิงเส้น (แบบที่อนุมัติใช้ three รุ่นที่ยังไม่แปลงสี) จึงตั้งเป็น Linear ตรง ๆ ไม่ให้ three แปลงจาก sRGB ซ้ำ */
  const lin = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
  const std = (color: number, metalness: number, roughness: number, extra?: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ metalness, roughness, ...extra, color: lin(color), ...(extra?.emissive != null ? { emissive: lin(extra.emissive as number) } : {}) });
  const gloss = (color: number, roughness = 0.2) => new THREE.MeshPhysicalMaterial({ color: lin(color), metalness: 0, roughness, clearcoat: 1, clearcoatRoughness: 0.12 });

  const canvasTex = (w: number, h: number, draw: (g: G2, w: number, h: number) => void, color = true) => {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    draw(c.getContext("2d") as G2, c.width, c.height);
    const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t;
  };
  /* พื้นผิว: ใช้เป็น roughnessMap + bumpMap — ลายขัดแนวนอนของโลหะ และเม็ดละเอียดของสีพ่น */
  const noiseTex = (kind: "brush" | "speck", rx: number, ry: number) => {
    const t = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#cfcfcf"; g.fillRect(0, 0, w, h);
      if (kind === "brush") for (let i = 0; i < 1100; i++) { const v = Math.random() < 0.5 ? 255 : 96; g.fillStyle = `rgba(${v},${v},${v},${0.05 + Math.random() * 0.14})`; g.fillRect(Math.random() * w - 60, Math.random() * h, 40 + Math.random() * 220, 1); }
      else for (let i = 0; i < 6500; i++) { const v = Math.random() < 0.5 ? 255 : 70; g.fillStyle = `rgba(${v},${v},${v},${0.1 + Math.random() * 0.2})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    }, false);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t;
  };
  /* E = สำหรับแผ่นที่ extrude (UV เป็นหน่วย มม.) · B = สำหรับกล่อง (UV 0–1 ต่อด้าน) */
  const brushE = noiseTex("brush", 0.012, 0.03), brushB = noiseTex("brush", 2, 1.2), speckE = noiseTex("speck", 0.035, 0.035), speckB = noiseTex("speck", 5, 3);
  const tex = (color: number, metalness: number, roughness: number, map: THREE.Texture, bump = 0.12) => new THREE.MeshStandardMaterial({ color: lin(color), metalness, roughness, roughnessMap: map, bumpMap: map, bumpScale: bump });

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: Parent) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  /** กล่องบางที่ใช้เป็นเงามืด/ร่อง — ไม่ทอดเงา */
  const flat = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: Parent) => { const m = box(w, h, d, mat, x, y, z, parent); m.castShadow = false; return m; };
  const cyl = (r: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: Parent) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d, 28), mat); m.rotation.x = Math.PI / 2; m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  };
  const rectPath = (x: number, y: number, w: number, h: number) => { const p = new THREE.Path(); p.moveTo(x - w / 2, y - h / 2); p.lineTo(x + w / 2, y - h / 2); p.lineTo(x + w / 2, y + h / 2); p.lineTo(x - w / 2, y + h / 2); p.closePath(); return p; };
  const rectShape = (w: number, h: number) => { const s = new THREE.Shape(); s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath(); return s; };
  const rrShape = (w: number, h: number, r: number, cx = 0, cy = 0) => {
    const sh = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2;
    sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y); return sh;
  };
  const circlePath = (x: number, y: number, r: number) => { const o = new THREE.Path(); o.absarc(x, y, r, 0, Math.PI * 2, false); return o; };
  const ovalPath = (x: number, y: number, rx: number, ry: number) => { const o = new THREE.Path(); o.absellipse(x, y, rx, ry, 0, Math.PI * 2, false, 0); return o; };
  const hexPath = (cx: number, cy: number, r: number) => { const p = new THREE.Path(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k + Math.PI / 6; if (k) p.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); else p.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)); } p.closePath(); return p; };
  const polyPath = (pts: number[][]) => { const p = new THREE.Path(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); return p; };
  /** ย่อรูปหลายเหลี่ยมนูนเข้าด้านในเป็นระยะ d (ใช้เจาะช่องของหน้ากากให้เหลือโครงกว้างเท่ากัน) */
  const inset = (pts: number[][], d: number) => {
    const n = pts.length; let area = 0;
    for (let i = 0; i < n; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n]; area += x1 * y2 - x2 * y1; }
    const sg = area > 0 ? 1 : -1;
    const lines = pts.map((p, i) => { const q = pts[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); return [p[0] - (dy / l) * sg * d, p[1] + (dx / l) * sg * d, dx, dy]; });
    return lines.map((a, i) => { const b = lines[(i + n - 1) % n], det = b[2] * a[3] - b[3] * a[2], t = ((a[0] - b[0]) * a[3] - (a[1] - b[1]) * a[2]) / det; return [b[0] + b[2] * t, b[1] + b[3] * t]; });
  };
  const extrude = (shape: THREE.Shape, depth: number, mat: THREE.Material, parent: Parent, z = 0) => {
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: depth - 0.5, bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 1 }), mat);
    m.position.z = z + 0.25; m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };

  /* ลายพิมพ์บนตัวเครื่อง: วาดเป็นเวกเตอร์ลง canvas (12 px/มม. กว้างไม่เกิน 4096px) พิกัดเป็น มม. จากกึ่งกลาง แกน y ชี้ขึ้น — รับแสงเงาเหมือนตัวเครื่อง */
  const print = (parent: Parent, W: number, H: number, draw: (g: G2, T: TextFn) => void, z = 1.24, lit = true) => {
    const S = Math.min(7, 4096 / W, 8192 / H); /* 7 px/มม. พอสำหรับเวทีซูมกว้าง 1600px ที่ DPR 1.75 (~5.6 px/มม.) — เดิม 12 ทำให้ต้องอัปโหลด texture รวม ~30 ล้านพิกเซลก่อนภาพแรกขึ้น */ /* ตู้ 42U: แถบเลข U สูงเกือบ 1.9 ม. — จำกัดด้านสูงด้วย ไม่งั้น canvas ใหญ่เกินขนาด texture */
    const t = canvasTex(W * S, H * S, (g) => {
      g.scale(S, S); g.translate(W / 2, H / 2);
      const T: TextFn = (text, x, y, size, color = "#3d444c", align = "center", weight = "500", font = "Arial, Helvetica, sans-serif") => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, x, -y); };
      draw(g, T);
    });
    const mat = lit ? new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, metalness: 0, roughness: 0.6 }) : new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat); m.position.z = z; m.receiveShadow = lit; parent.add(m); return m;
  };

  /* ไฟ LED = กล่องเรืองแสง + แสงฟุ้งแบบ additive (ขนาดตามดวงไฟ) */
  const glowTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
  const led = (parent: Parent, x: number, y: number, color: number, w = 1.7, h = 1.1, z = 1.25): Led => {
    const mat = new THREE.MeshStandardMaterial({ color: lin(0x1b1d20), emissive: lin(color), emissiveIntensity: 0, roughness: 0.4 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.7), mat); m.position.set(x, y, z); parent.add(m);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: lin(color), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    const k = Math.max(w, h) * 2.3; sp.scale.set(k, k, 1); sp.position.set(x, y, z + 1); parent.add(sp);
    return { set(v) { mat.emissiveIntensity = v * 0.75; sp.material.opacity = v * 0.3; } };
  };

  /* ชิ้นส่วนที่ใช้ซ้ำ: ช่อง RJ45 (มีร่องคลิป + หน้าสัมผัสทอง) และกรง SFP */
  const pit = std(0x030304, 0, 1), gold = std(0xd4a437, 1, 0.3), cageMat = std(0xb4bac0, 0.92, 0.26), cageLip = std(0x6f757c, 0.9, 0.3);
  const rjShape = rectShape(RJW, RJH);
  rjShape.holes.push(polyPath([[-5.5, -4.1], [5.5, -4.1], [5.5, 2.0], [2.3, 2.0], [2.3, 4.2], [-2.3, 4.2], [-2.3, 2.0], [-5.5, 2.0]]));
  const rjGeo = new THREE.ExtrudeGeometry(rjShape, { depth: 11, bevelEnabled: false });
  const sfShape = rectShape(SFW, SFH); sfShape.holes.push(rectPath(0, 0, SFW - 1.6, SFH - 1.6));
  const sfGeo = new THREE.ExtrudeGeometry(sfShape, { depth: 14, bevelEnabled: false });
  const rjJack = (parent: Parent, x: number, y: number, flip: boolean, mat: THREE.Material) => {
    const h = new THREE.Mesh(rjGeo, mat); h.position.set(x, y, -9.6); if (flip) h.rotation.z = Math.PI; h.castShadow = h.receiveShadow = true; parent.add(h);
    flat(RJW - 1, RJH - 1, 0.6, pit, x, y, -9.2, parent);
    for (let i = 0; i < 8; i++) flat(0.55, 0.5, 6, gold, x - 3.15 + i * 0.9, y + (flip ? 2.9 : -2.9), -5.5, parent);
  };
  const sfpCage = (parent: Parent, x: number, y: number) => {
    const h = new THREE.Mesh(sfGeo, cageMat); h.position.set(x, y, -12.8); h.castShadow = h.receiveShadow = true; parent.add(h);
    flat(SFW - 1.6, SFH - 1.6, 0.6, pit, x, y, -12.4, parent); flat(SFW - 4, 0.5, 1, cageLip, x, y - SFH / 2 + 1.3, 0.2, parent);
  };

  /* หูยึด 19 นิ้ว ตัวถัง และสกรู */
  const earYs = (H: number) => (H > 50 ? [-31.75, -6.35, 6.35, 31.75] : [-13, 13]);
  const earHoles = (s: THREE.Shape, H: number) => { for (const sx of [-1, 1]) for (const sy of earYs(H)) s.holes.push(ovalPath(sx * 231.5, sy, 2.6, 4.2)); };
  const shell = (parent: Parent, H: number, mat: THREE.Material, depth = 300) => {
    box(440, 1.2, depth, mat, 0, H / 2 - 0.6, -depth / 2, parent); box(440, 1.2, depth, mat, 0, -H / 2 + 0.6, -depth / 2, parent);
    box(1.2, H, depth, mat, -219.4, 0, -depth / 2, parent); box(1.2, H, depth, mat, 219.4, 0, -depth / 2, parent); box(438, H - 2, 2, pit, 0, 0, -18, parent);
  };
  const screwMat = std(0xb9bec5, 0.9, 0.3);
  const screws = (parent: Parent, H: number) => {
    for (const sx of [-1, 1]) for (const y of earYs(H)) { cyl(3.7, 1.6, screwMat, sx * 231.5, y, 1.9, parent).castShadow = false; flat(4.6, 0.7, 0.4, pit, sx * 231.5, y, 2.75, parent); flat(0.7, 4.6, 0.4, pit, sx * 231.5, y, 2.75, parent); }
  };
  /** แผ่นยกรอบกลุ่มพอร์ต (กรอบโลหะของ FortiGate / บล็อกพลาสติกขาวของสวิตช์) เจาะช่องตามพอร์ตในกลุ่ม */
  const portBlock = (parent: Parent, ports: Array<{ x: number; y: number; type: "rj" | "sfp" }>, x0: number, x1: number, y0: number, y1: number, mat: THREE.Material) => {
    const sh = rrShape(x1 - x0, y1 - y0, 0.8, (x0 + x1) / 2, (y0 + y1) / 2);
    for (const p of ports) if (p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) sh.holes.push(rectPath(p.x, p.y, p.type === "rj" ? RJW : SFW, p.type === "rj" ? RJH : SFH));
    extrude(sh, 0.9, mat, parent, 1.2);
  };

  const black = tex(0x141517, 0.35, 0.62, speckE, 0.1), blackB = tex(0x141517, 0.35, 0.62, speckB, 0.1);
  return {
    lin, std, gloss, tex, canvasTex, brushE, brushB, speckE, speckB, box, flat, cyl, rectPath, rectShape, rrShape, circlePath, ovalPath, hexPath, polyPath, inset, extrude, print, led,
    pit, gold, black, blackB, rjJack, sfpCage, earHoles, shell, screws, portBlock,
  };
}
export type Kit = ReturnType<typeof createKit>;
