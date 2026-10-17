/**
 * ของวางระดับแคมปัสของผังอาคาร 3 มิติ — กำแพง รั้ว ลานจอดรถ ต้นไม้ ป้อมยาม ฯลฯ ที่ผู้ใช้วางรอบอาคารเอง (สถานที่จริงเปลี่ยนได้ ภาพดาวเทียมตามไม่ทัน)
 * ตรรกะล้วน ไม่แตะ three.js · ตัวปั้นอยู่ที่ scene/campus-env.ts (buildCampusProps)
 * พิกัด = เมตรบนพื้นแคมปัส จุดกำเนิดคือกึ่งกลางอาคารหลัก (115) · +x ตะวันออก · +z ใต้ — ระบบเดียวกับ CAMPUS_POS ใน floor-view.pure.ts
 * size: "len" = ปรับความยาวได้ (w) · "area" = ปรับได้ทั้งกว้าง (w) และลึก (d) · "dep" = ปรับได้เฉพาะลึก (d — หน้ากว้างของห้องร้านว่างในปั๊ม) · "none" = ขนาดตายตัว
 * tall = ปรับความสูงได้ (CampusProp.h เป็นเมตร · null = ความสูงของคลัง) — ตัวปั้นยืดทั้งชิ้นตามแกนตั้ง
 * เฟอร์นิเจอร์ของในอาคาร (props.pure.ts) วางนอกอาคารได้ด้วยชนิด "f:<ชนิดของเฟอร์นิเจอร์>" (furniture = ชนิดเดิม) — ขนาดตายตัว ปรับความสูงได้
 */
import { PROP_CATALOG } from "./props.pure";
import { BANGCHAK_PIECES, pieceCenter, pieceSize } from "./bangchak-pieces.pure";

export type CampusSizing = "len" | "area" | "dep" | "none";
/** หมวดของของนอกอาคารในแถบคลัง — เดิมรวมเป็นหมวดเดียว 34 ชิ้น ต้องเลื่อนหายาว */
export type CampusGroup = "wall" | "ground" | "car" | "green" | "build" | "light" | "bangchak" | "animal";
export const CAMPUS_GROUPS: { key: CampusGroup; label: string }[] = [{ key: "wall", label: "รั้วและกำแพง" }, { key: "ground", label: "พื้นและถนน" }, { key: "car", label: "รถและที่จอด" }, { key: "green", label: "ต้นไม้และสวน" }, { key: "build", label: "สิ่งปลูกสร้าง" }, { key: "light", label: "เสาไฟและกล้อง" }, { key: "bangchak", label: "ปั๊มบางจาก" }, { key: "animal", label: "สัตว์" }];
export interface CampusPropDef { type: string; label: string; hint: string; w: number; d: number; h: number; size: CampusSizing; tall?: boolean; furniture?: string; /** หมวดในแถบคลัง (CAMPUS_GROUPS) — ไม่ใส่ = สิ่งปลูกสร้าง */ group?: CampusGroup }
export const CAMPUS_PROP_CATALOG: CampusPropDef[] = [
  { type: "wall", label: "กำแพงทึบ", hint: "ปรับความยาวได้", w: 12, d: 0.3, h: 2.2, size: "len" },
  { type: "fence", label: "รั้วโปร่ง", hint: "ปรับความยาวได้", w: 12, d: 0.2, h: 1.6, size: "len" },
  { type: "hedge", label: "แนวไม้พุ่ม", hint: "ปรับความยาวได้", w: 10, d: 1, h: 1.2, size: "len" },
  { type: "parking", label: "ลานจอดรถ", hint: "ปรับกว้างและลึกได้ มีช่องจอดและรถ (ตั้งจำนวนรถได้)", w: 26, d: 18, h: 0.2, size: "area" },
  { type: "lotempty", label: "ลานจอดรถเปล่า", hint: "มีเส้นช่องจอด ไม่มีรถ — วางรถเองได้", w: 26, d: 18, h: 0.2, size: "area" },
  { type: "canopy", label: "หลังคาจอดรถ", hint: "ปรับกว้างและลึกได้", w: 12, d: 5.5, h: 2.8, size: "area" },
  { type: "road", label: "ถนน / ทางรถ", hint: "ปรับกว้างและยาวได้", w: 6, d: 24, h: 0.1, size: "area" },
  { type: "walkway", label: "ทางเดิน", hint: "ปรับกว้างและยาวได้", w: 2, d: 12, h: 0.1, size: "area" },
  { type: "lawn", label: "สนามหญ้า", hint: "ปรับกว้างและลึกได้", w: 12, d: 10, h: 0.1, size: "area" },
  { type: "gravel", label: "ลานกรวด", hint: "ปรับกว้างและลึกได้ ไม่มีเส้นช่องจอด", w: 20, d: 20, h: 0.1, size: "area" },
  { type: "block", label: "อาคารประกอบ", hint: "อาคารชั้นเดียวที่ไม่มีอุปกรณ์ เช่น โรงเก็บของ", w: 8, d: 6, h: 4, size: "area" },
  { type: "shop", label: "ร้านค้าหน้าบ้าน", hint: "ปรับหน้ากว้างและลึกได้ มีประตูเหล็กดัดและป้ายหน้าร้าน", w: 9, d: 8, h: 3.5, size: "area" },
  { type: "tree", label: "ต้นไม้", hint: "", w: 4.6, d: 4.6, h: 6, size: "none" },
  { type: "guard", label: "ป้อมยาม", hint: "", w: 2.8, d: 2.8, h: 2.7, size: "none" },
  { type: "mustang", label: "Ford Mustang GT (รถผู้บริหาร)", hint: "ขนาดตายตัว", w: 4.9, d: 2.13, h: 1.4, size: "none" },
  { type: "ambulance", label: "รถพยาบาล", hint: "ขนาดตายตัว", w: 5.4, d: 2, h: 2.6, size: "none" },
  { type: "gate", label: "ไม้กั้นรถ", hint: "", w: 5.4, d: 0.6, h: 1.2, size: "none" },
  { type: "lamp", label: "เสาไฟถนน", hint: "", w: 2.4, d: 0.6, h: 7, size: "none", group: "light" },
  { type: "parklamp", label: "เสาไฟส่องลานจอด", hint: "โคมเดี่ยว ส่องวงกว้าง", w: 1.6, d: 0.5, h: 6.5, size: "none", group: "light" },
  { type: "spotlight", label: "สปอร์ตไลท์ (เสา 3 ดวง)", hint: "ส่องลานกว้าง", w: 1.8, d: 1.2, h: 8, size: "none", group: "light" },
  { type: "solar", label: "ไฟโซล่าเซลล์", hint: "แผงโซล่าบนเสา ไม่ต้องเดินสาย", w: 1.4, d: 1.4, h: 4.5, size: "none", group: "light" },
  { type: "bollard", label: "ไฟสนามเตี้ย", hint: "ส่องทางเดิน", w: 0.5, d: 0.5, h: 0.9, size: "none", group: "light" },
  { type: "cctv", label: "กล้องวงจรปิดบนเสา", hint: "หันตามทิศของชิ้น", w: 1.2, d: 0.8, h: 4.5, size: "none", group: "light" },
  { type: "meshfence", label: "รั้วตาข่ายเหล็กบนฐานปูน", hint: "ปรับความยาวได้ มีค้ำยันปูนด้านใน", w: 12, d: 1.2, h: 2.1, size: "len" },
  { type: "covidbooth", label: "ตู้ตรวจโควิดเคลื่อนที่", hint: "", w: 1.5, d: 1, h: 2.2, size: "none" },
  { type: "woodshed", label: "โรงเก็บของไม้", hint: "ปรับกว้างและลึกได้", w: 4, d: 2.5, h: 2.6, size: "area" },
  { type: "slope", label: "ทางลาดเทปูน (ไม่มีราว)", hint: "ปรับกว้างและยาวได้ ปลายสูงอยู่ด้าน −x ของชิ้น", w: 2.5, d: 2.5, h: 0.3, size: "area" },
  { type: "panamera", label: "Porsche Panamera Turbo S (รถผู้บริหาร)", hint: "ขาวมุก หลังคากระจกดำ", w: 5.05, d: 2.17, h: 1.42, size: "none" },
  // รถตกแต่ง (ผู้ใช้ส่งไฟล์ 2569-10-15 "วางตกแต่งเอง สวยเหมือนจริง สีเงาสวยตอน Ultra/Extreme") — ไฟล์คมชัด public/models/floorplan/decor โหลดเมื่อมีชิ้นในผังเท่านั้น
  { type: "sc-m4csl", label: "BMW M4 CSL", hint: "รถตกแต่ง · เทาเข้ม คาดแดง", w: 4.8, d: 2.06, h: 1.4, size: "none" },
  { type: "sc-centenario", label: "Lamborghini Centenario", hint: "รถตกแต่ง · ดำ ขลิบเหลือง", w: 4.92, d: 2.25, h: 1.14, size: "none" },
  { type: "sc-revuelto", label: "Lamborghini Revuelto", hint: "รถตกแต่ง · ขาว", w: 4.95, d: 2.27, h: 1.15, size: "none" },
  { type: "sc-veneno", label: "Lamborghini Veneno", hint: "รถตกแต่ง · ชมพูโรสโกลด์", w: 5.02, d: 2.23, h: 1.21, size: "none" },
  { type: "sc-p1", label: "McLaren P1", hint: "รถตกแต่ง · ทอง", w: 4.59, d: 2.15, h: 1.19, size: "none" },
  { type: "sc-750s", label: "McLaren 750S Spider", hint: "รถตกแต่ง · แดง เปิดประทุน", w: 4.57, d: 2.14, h: 1.16, size: "none" },
  { type: "sc-sl63", label: "Mercedes-AMG SL63", hint: "รถตกแต่ง · ทอง เปิดประทุน", w: 4.71, d: 2.03, h: 1.33, size: "none" },
  { type: "sc-gt3rs", label: "Porsche 911 GT3 RS", hint: "รถตกแต่ง · ขาว ฝากระโปรงคาร์บอน", w: 4.57, d: 2.03, h: 1.4, size: "none" },
  { type: "ev-dolphin", label: "BYD Dolphin (รถไฟฟ้า)", hint: "รถตกแต่ง · สีเทา", w: 4.29, d: 2.0, h: 1.57, size: "none" },
  { type: "mt-vespa2", label: "Vespa สีเขียวมิ้นต์", hint: "มอเตอร์ไซค์ตกแต่ง", w: 1.85, d: 0.84, h: 1.21, size: "none" },
  { type: "mt-shadow", label: "Honda Shadow (ครุยเซอร์)", hint: "มอเตอร์ไซค์ตกแต่ง", w: 2.31, d: 0.93, h: 1.25, size: "none" },
  { type: "mini", label: "Mini Cooper SE", hint: "ขาว หลังคาดำ กระจกมองข้างเหลือง", w: 3.88, d: 1.93, h: 1.45, size: "none" },
  { type: "wild", label: "ที่ดินรกร้าง (พงหญ้าและไม้พุ่ม)", hint: "ปรับกว้างและลึกได้", w: 20, d: 20, h: 0.1, size: "area" },
  { type: "swamp", label: "บึงน้ำ (แหน กก หญ้าแห้ง)", hint: "ปรับกว้างและลึกได้ · ผิวน้ำมีแหนเป็นหย่อม กอกกและหญ้าแห้งริมบึง ต้นไม้ประปราย", w: 30, d: 20, h: 0.1, size: "area" },
  { type: "forest", label: "ป่า (ไม้ใหญ่ ไม้พุ่ม ขอนไม้)", hint: "ปรับกว้างและลึกได้", w: 20, d: 16, h: 0.1, size: "area" },
  { type: "bins", label: "ถังขยะล้อลาก 4 ใบ", hint: "เหลือง เทา เขียว เหลือง", w: 2.8, d: 0.8, h: 1.1, size: "none" },
  { type: "sgate", label: "ประตูรั้วสแตนเลสบานเลื่อน", hint: "ปรับความยาวได้", w: 6, d: 0.3, h: 1.8, size: "len" },
  { type: "wicket", label: "ประตูรั้วบานเลื่อนเล็ก", hint: "", w: 1.2, d: 1.2, h: 1.7, size: "none" },
  { type: "flag", label: "เสาธง", hint: "", w: 1.6, d: 1.6, h: 9, size: "none" },
  { type: "paved", label: "ลานพื้นพิมพ์ลาย", hint: "ปรับกว้างและลึกได้", w: 7, d: 24, h: 0.1, size: "area" },
  { type: "bikes", label: "มอเตอร์ไซค์จอดเรียง", hint: "", w: 3.6, d: 2, h: 1.1, size: "none" },
  { type: "bicycles", label: "จักรยานจอดเรียง", hint: "3 คัน", w: 2.4, d: 1.8, h: 1.1, size: "none" },
  { type: "fountain", label: "สวนน้ำพุในกระบะ", hint: "", w: 2, d: 5.6, h: 3.6, size: "none" },
  { type: "shrine", label: "ศาลพระภูมิ", hint: "", w: 1.5, d: 1.5, h: 2.4, size: "none" },
  { type: "ramp", label: "ทางลาดรถเข็นมีราว", hint: "", w: 4.4, d: 1.4, h: 0.9, size: "none" },
  { type: "pole", label: "เสาไฟฟ้า", hint: "", w: 2.4, d: 0.6, h: 9, size: "none" },
  { type: "transformer", label: "หม้อแปลงบนเสาคู่", hint: "", w: 1.4, d: 2.8, h: 8, size: "none" },
  { type: "hospsign", label: "ป้ายชื่อโรงพยาบาล", hint: "", w: 6.5, d: 0.3, h: 3.4, size: "none" },
  // เพิ่ม 2569-10-14 (ผู้ใช้ให้เพิ่มของที่ควรมีได้เอง)
  { type: "bench", label: "ม้านั่งสวน", hint: "ปรับความยาวได้", w: 2, d: 0.6, h: 0.85, size: "len" },
  { type: "signpost", label: "ป้ายบอกทาง", hint: "", w: 1.2, d: 0.2, h: 2.4, size: "none" },
  { type: "hydrant", label: "หัวดับเพลิงริมทาง", hint: "", w: 0.5, d: 0.5, h: 0.8, size: "none" },
  // เพิ่ม 2569-10-14 จากรูปอาคาร 123 ของผู้ใช้
  { type: "golfcart", label: "รถกอล์ฟ 2 แถว", hint: "หน้ารถหันทาง +x ของชิ้น", w: 2.9, d: 1.3, h: 1.9, size: "none" },
  { type: "gardenset", label: "โต๊ะหินอ่อน ม้านั่ง และร่มสนาม", hint: "", w: 1.6, d: 1.8, h: 2.6, size: "none" },
  { type: "stools", label: "กองเก้าอี้พลาสติกซ้อน", hint: "ปรับความยาวได้", w: 2, d: 0.6, h: 1.8, size: "len" },
  { type: "foambox", label: "กล่องโฟมซ้อน", hint: "ปรับความยาวได้", w: 2, d: 0.7, h: 1.4, size: "len" },
  // ร้านกาแฟสำเร็จรูปจาก Sketchfab (ผู้ใช้สั่ง 2569-10-15 วางประดับรอบผัง) — รวมหัวมุมถนนที่ติดมากับไฟล์ ขนาดตามไฟล์ · ไฟล์และเครดิต: campus-models.ts / CREDITS.md
  { type: "cafe", label: "ร้านกาแฟหัวมุม (Caffè Bernini)", hint: "รวมหัวมุมถนน ซูมเข้าไปดูในร้านได้", w: 10.47, d: 11.7, h: 6.02, size: "none" },
  // ร้านขายของชำสำเร็จรูป (ผู้ใช้สั่ง 2569-10-15 ใช้แทนร้าน BE HAPPY เดิม — แยกชนิด ผู้ใช้ลบร้านเดิมเอง) · ปั๊มน้ำมันหน้าซอย (รวมลานปั๊ม ถนน ที่จอดในไฟล์)
  { type: "mart", label: "ร้านขายของชำ (ร้านสะดวกซื้อสำเร็จรูป)", hint: "ใช้แทนร้าน BE HAPPY", w: 12.2, d: 13.12, h: 4.85, size: "none" },
  // ปั๊มน้ำมัน: ไฟล์กว้าง 62.4 × ลึก 102.8 ม. — ผู้ใช้บอกปั๊มจริงหน้าซอยกว้าง ~40 ม. ลึกไปตามแนวซอย → ย่อทั้งชิ้นตามสัดส่วนให้กว้าง 40 ม. (ด้านยาวตามแกน z ของชิ้น)
  // แบบบ้าน (ผู้ใช้ส่งไฟล์ 2569-10-15 "เข้าไปดูข้างในได้ ผมจะวางเอง") — ซูมกล้องเข้าไปในบ้านได้
  { type: "house-modern", label: "บ้านโมเดิร์น 2 ชั้น", hint: "ซูมเข้าไปดูในบ้านได้", w: 14.8, d: 6.47, h: 7.1, size: "none" },
  { type: "house-suburban", label: "บ้านสองชั้นหลังคาจั่ว มีชาน", hint: "ซูมเข้าไปดูในบ้านได้", w: 16.43, d: 15.58, h: 7.45, size: "none" },
  // ห้างและร้านเหล้า (ผู้ใช้ส่งไฟล์ 2569-10-15) — ห้างมาจากแผนที่เกม รวมลานจอดและถนนรอบห้าง (คนเดินผ่านได้แบบปั๊มน้ำมัน) · ร้านเหล้าเป็นห้องตัดหลังคาให้เห็นข้างใน
  // ขนาดจากจุดยอดจริงของไฟล์ (เดิม 153.06 × 144.16 มาจากกรอบแบบเร็วของ three ที่ขยายตามชิ้นที่หมุนเอียง — กรอบเลือกใหญ่กว่าห้างที่เห็น · แก้ 2569-10-16 ภาพเท่าเดิม)
  { type: "bld-mall", label: "ห้างสรรพสินค้า (รวมลานจอด)", hint: "ใหญ่ ~120 × 90 ม. · ซูมเข้าไปดูในห้างได้", w: 117.85, d: 90, h: 15.27, size: "none" },
  { type: "bld-bar", label: "ร้านเหล้า (เปิดหลังคา เห็นข้างใน)", hint: "", w: 19.14, d: 10.89, h: 3.9, size: "none" },
  // ปั๊มบางจาก สาขาเลียบคลองรังสิต (ผู้ใช้สั่ง 2569-10-16 แทนปั๊มสำเร็จรูปสีส้มเดิม "gasstation") — ปั้นด้วยโค้ดใน scene/bangchak.ts · หน้าปั๊ม (ทางเข้า-ออก ด้าน −z ของชิ้น) หันเข้าซอย
  // ร้าน Cockpit แยกจากท้ายปั๊ม (ผู้ใช้ขอ 2569-10-16 ให้ขยับได้เอง) — หน้าร้านหัน −z (หมุน 0) · ตำแหน่งเดิม = x ปั๊ม − 8 · z ปั๊ม + 98
  { type: "cockpit", label: "ร้าน Cockpit (ซ่อมรถ เปลี่ยนยาง ถ่ายน้ำมันเครื่อง)", hint: "22 × 14 ม. · ท้ายปั๊มบางจาก: x ปั๊ม − 8 · z ปั๊ม + 98 หมุน 0", w: 22, d: 14, h: 7.5, size: "none", group: "bangchak" },
  // ร้านในปั๊มแยกเป็นชิ้นของมันเอง 2569-10-16 รอบ 10 (bangchak-pieces.pure.ts) — ชิ้นปั๊มเหลือลานโล่ง หลังคาหัวจ่าย ป้าย ลานจอด
  { type: "bangchak", label: "ปั๊มบางจาก (ลาน หลังคาหัวจ่าย ป้าย ลานจอด — ร้านเป็นชิ้นแยก)", hint: "40 × 250 ม. · วางที่ x 1 z −413.5 หมุน 0 = หน้าซอยติดถนน 44 กึ่งกลางระหว่างสองซอย", w: 40, d: 250, h: 14.8, size: "none", group: "bangchak" },
  ...BANGCHAK_PIECES.map((p): CampusPropDef => {
    const [cx, cz] = pieceCenter(p), [w, d] = pieceSize(p);
    const face = p.side < 0 ? "หน้าร้านหัน +x" : p.side > 0 ? "หน้าร้านหัน −x" : "";
    const hint = p.empty ? `ปรับหน้ากว้างได้ · วางที่ x ปั๊ม ${cx >= 0 ? "+" : "−"} ${Math.abs(cx)} หมุนเท่าปั๊ม = แนวเดียวกับร้านข้างเคียง · ${face}` : `${w} × ${d} ม. · ตำแหน่งเดิม: x ปั๊ม ${cx >= 0 ? "+" : "−"} ${Math.abs(cx)} · z ปั๊ม ${cz >= 0 ? "+" : "−"} ${Math.abs(cz)} หมุนเท่าปั๊ม${face ? ` · ${face}` : ""}`;
    return { type: p.type, label: p.label, hint, w, d, h: p.h, size: p.empty ? "dep" : "none", group: "bangchak" };
  }),
  // สุนัขประจำตึก (ผู้ใช้สั่ง 2569-10-16 จากรูปตัวจริง — docs/floorplan-dog/README.md): โมเดลมีโครงกระดูก ท่านอน ยืน นั่ง เดิน · นอนประจำจุดแล้วลุกเดินวนรอบจุดเป็นพัก ๆ (campus-env dogLife)
  { type: "dog", label: "สุนัขประจำตึก (ดำแต้มน้ำตาล)", hint: "นอนประจำจุด ลุกเดินเล่นรอบจุดเป็นพัก ๆ (หลบของ ถนน และอาคาร) · หัวหัน +x ของชิ้น", w: 0.98, d: 0.6, h: 0.85, size: "none", group: "animal" },
  // รถของบริษัท (ผู้ใช้ส่งรูปคันจริง 2569-10-14) — โมเดลจากไฟล์ .glb ตามรุ่นจริง (campus-models.ts)
  { type: "chr", label: "Toyota C-HR (รถบริษัท)", hint: "ขาวมุก หลังคาดำ", w: 4.36, d: 2.05, h: 1.57, size: "none" },
  { type: "hilux", label: "กระบะ Toyota Hilux หลังคาไฟเบอร์ (รถบริษัท)", hint: "บรอนซ์เงิน มีแร็คหลังคา", w: 5.18, d: 2.01, h: 1.86, size: "none" },
  { type: "ventury", label: "รถตู้ Toyota Hiace Ventury (รถบริษัท)", hint: "ขาว", w: 4.74, d: 2.29, h: 1.93, size: "none" },
  { type: "coaster", label: "มินิบัส Toyota Coaster (รถบริษัท)", hint: "สีครีม", w: 6.99, d: 2.36, h: 2.43, size: "none" },
  { type: "xenon", label: "กระบะตู้ทึบ TATA Xenon (รถบริษัท)", hint: "แค็บตอนเดียว ตู้ทึบขาว", w: 5.6, d: 2.03, h: 2.69, size: "none" },
];
const TALL = new Set(["wall", "fence", "hedge", "canopy", "block", "shop", "tree", "guard", "lamp", "parklamp", "spotlight", "solar", "cctv", "sgate", "wicket", "meshfence", "covidbooth", "woodshed", "slope", "flag", "pole", "transformer", "shrine", "signpost"]);
for (const p of CAMPUS_PROP_CATALOG) if (TALL.has(p.type)) p.tall = true;
const GROUP_OF: Record<string, CampusGroup> = {
  wall: "wall", fence: "wall", meshfence: "wall", sgate: "wall", wicket: "wall",
  road: "ground", walkway: "ground", gravel: "ground", paved: "ground", slope: "ground", ramp: "ground",
  parking: "car", lotempty: "car", canopy: "car", mustang: "car", panamera: "car", "sc-m4csl": "car", "sc-centenario": "car", "sc-revuelto": "car", "sc-veneno": "car", "sc-p1": "car", "sc-750s": "car", "sc-sl63": "car", "sc-gt3rs": "car", "mt-vespa2": "car", "ev-dolphin": "car", "mt-shadow": "car", ambulance: "car", mini: "car", bikes: "car", bicycles: "car", gate: "car", chr: "car", xenon: "car", hilux: "car", ventury: "car", coaster: "car", golfcart: "car",
  // พื้นที่ที่มีพืชขึ้น (สนามหญ้า ที่รกร้าง ป่า) อยู่หมวดต้นไม้และสวน ไม่ใช่พื้นและถนน · ม้านั่งสวนอยู่กับสวน
  tree: "green", hedge: "green", fountain: "green", forest: "green", swamp: "green", lawn: "green", wild: "green", bench: "green", gardenset: "green",
  // เสาไฟฟ้าและหม้อแปลงอยู่กับเสาไฟถนน (หมวด "เสาไฟและกล้อง") ไม่ใช่สิ่งปลูกสร้าง
  pole: "light", transformer: "light",
};
for (const p of CAMPUS_PROP_CATALOG) p.group ??= GROUP_OF[p.type] ?? "build";
/** คำนำหน้าชนิดของเฟอร์นิเจอร์ที่วางนอกอาคาร */
export const CAMPUS_FURNITURE = "f:";
export const CAMPUS_PROP_BY_TYPE: Record<string, CampusPropDef> = Object.fromEntries([
  ...CAMPUS_PROP_CATALOG.map((p) => [p.type, p] as const),
  ...PROP_CATALOG.map((p) => [CAMPUS_FURNITURE + p.type, { type: CAMPUS_FURNITURE + p.type, label: p.label, hint: "", w: p.w, d: p.d, h: p.h, size: "none", tall: true, furniture: p.type } satisfies CampusPropDef] as const),
]);
/** ช่วงความสูงที่ตั้งได้ เทียบกับความสูงของคลัง */
export const CAMPUS_H_MIN = 0.3, CAMPUS_H_MAX = 3;

export interface CampusProp { id: number; type: string; x: number; z: number; /** องศา ทวนเข็มเมื่อมองจากบน ทีละ 15 */ rotation: number; w: number; d: number; /** ความสูง (เมตร) ของชนิดที่ปรับได้ · null/ไม่ใส่ = ความสูงของคลัง */ h?: number | null; /** ล็อก = กดเลือกและลากในฉากไม่ได้ แก้ไม่ได้จนกว่าจะปลดล็อกจากรายการ */ locked?: boolean; /** ลานจอดรถ: สัดส่วนช่องที่มีรถ 0–1 · ป่า: ความหนาแน่นของต้นไม้ 0–1 · null/ไม่ใส่ = ค่าตั้งต้นของชนิด (fillDefault) */ fill?: number | null }
/** ลานจอดรถ: ค่าตั้งต้นของสัดส่วนช่องที่มีรถจอด (ผู้ใช้ปรับได้ทีละ 5% ในการ์ดของชิ้น) */
export const PARKING_FILL_DEFAULT = 0.75, PARKING_FILL_STEP = 0.05;
/** ป่า: ความหนาแน่นตั้งต้น 100% (เท่าก่อนมีค่านี้) ปรับทีละ 5% เหมือนลานจอด (ผู้ใช้สั่ง 2569-10-14) */
export const FOREST_FILL_DEFAULT = 1;
/** ชนิดที่มีค่า fill และค่าตั้งต้น */
/** ปั๊มบางจาก: สัดส่วนช่องจอดหน้าร้านที่มีรถ (ผู้ใช้สั่ง 2569-10-16 ให้ปรับได้เหมือนลานจอด) */
export const BANGCHAK_FILL_DEFAULT = 0.5;
export const FILL_TYPES: Record<string, number> = { parking: PARKING_FILL_DEFAULT, forest: FOREST_FILL_DEFAULT, bangchak: BANGCHAK_FILL_DEFAULT, ...Object.fromEntries(BANGCHAK_PIECES.filter((p) => p.stalls).map((p) => [p.type, BANGCHAK_FILL_DEFAULT])) };
/** ชิ้นของปั๊มบางจากที่ตั้งจำนวนรถจอดได้ (ตัวปั๊ม: ลานข้างและลานหลัง · ร้าน: ช่องจอดหน้าร้าน) */
export const isBangchakFill = (type: string) => type !== "parking" && type !== "forest" && type in FILL_TYPES;
export const fillDefault = (type: string) => FILL_TYPES[type] ?? PARKING_FILL_DEFAULT;
/** ช่องจอด (แถว r ลำดับ i) ของลานชิ้นนี้มีรถไหม — สุ่มแบบคงที่ตามรหัสของชิ้นและช่อง เพิ่มสัดส่วนแล้วช่องเดิมยังมีรถอยู่ (เติมเพิ่ม ไม่สลับ) */
export function parkingBayFilled(id: number, i: number, r: number, fill: number | null | undefined): boolean {
  const f = fill ?? PARKING_FILL_DEFAULT; if (f <= 0) return false; if (f >= 1) return true;
  let h = (Math.imul(Math.abs(id) + 1, 73856093) ^ Math.imul(i + 1, 19349663) ^ Math.imul(r + 1, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = (h ^ (h >>> 13)) >>> 0;
  return h / 4294967296 < f;
}
export const CAMPUS_SNAP = 0.5, CAMPUS_ROT_STEP = 15, CAMPUS_MIN = 1, CAMPUS_MAX = 160,
  /** ระยะวางของจากจุดกำเนิด (เมตร) — ครอบซอยที่ต่อถึงถนน 44 หน้าปั๊มบางจาก (z −545 · campus-env ROAD44_Z) เดิม 260 วางปั๊มชิดถนนไม่ได้ (ผู้ใช้แจ้ง 2569-10-16) */
  CAMPUS_RANGE = 600;
const snap = (v: number) => Math.round(v / CAMPUS_SNAP) * CAMPUS_SNAP;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** ค่าที่บันทึกได้จริงของของชิ้นหนึ่ง: ตำแหน่งปัดลงตาราง 0.5 ม. อยู่ในระยะแคมปัส · มุมปัดทีละ 15° · ขนาดตามชนิด (ชนิดที่ปรับไม่ได้ใช้ขนาดในคลังเสมอ) · null = ไม่รู้จักชนิด */
export function normalizeCampusProp<T extends Omit<CampusProp, "id">>(p: T): T | null {
  const def = CAMPUS_PROP_BY_TYPE[p.type];
  if (!def || ![p.x, p.z, p.rotation, p.w, p.d].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const rotation = (((Math.round(p.rotation / CAMPUS_ROT_STEP) * CAMPUS_ROT_STEP) % 360) + 360) % 360;
  return {
    ...p, x: clamp(snap(p.x), -CAMPUS_RANGE, CAMPUS_RANGE), z: clamp(snap(p.z), -CAMPUS_RANGE, CAMPUS_RANGE), rotation,
    w: def.size === "none" || def.size === "dep" ? def.w : clamp(snap(p.w), CAMPUS_MIN, CAMPUS_MAX), d: def.size === "area" || def.size === "dep" ? clamp(snap(p.d), CAMPUS_MIN, CAMPUS_MAX) : def.d,
    ...("fill" in p || p.type in FILL_TYPES ? { fill: p.type in FILL_TYPES && typeof p.fill === "number" && Number.isFinite(p.fill) ? clamp(Math.round(Math.round(p.fill / PARKING_FILL_STEP) * PARKING_FILL_STEP * 100) / 100, 0, 1) : null } : {}),
    h: def.tall && typeof p.h === "number" && Number.isFinite(p.h) && Math.abs(p.h - def.h) > 0.049 ? clamp(Math.round(p.h * 10) / 10, Math.round(def.h * CAMPUS_H_MIN * 10) / 10, Math.round(def.h * CAMPUS_H_MAX * 10) / 10) : null,
  };
}
/** ของชิ้นใหม่ของชนิดนี้ที่ตำแหน่ง (x, z) */
export const newCampusProp = (type: string, x: number, z: number, rotation = 0): Omit<CampusProp, "id"> | null => {
  const def = CAMPUS_PROP_BY_TYPE[type];
  return def ? normalizeCampusProp({ type, x, z, rotation, w: def.w, d: def.d }) : null;
};
/** ชนิดที่เป็นพื้นราบ (ลาน ถนน สนามหญ้า ฯลฯ) — ของที่ตั้งอยู่บนพื้นพวกนี้ต้องกดเลือกได้ก่อนตัวพื้นเสมอ */
export const isCampusGround = (type: string): boolean => (CAMPUS_PROP_BY_TYPE[type]?.h ?? 1) <= 0.3;
/**
 * ชิ้นที่ถูกเลือกเมื่อกดลงบนของที่ซ้อนกัน — hits = ชิ้นที่แนวเล็งผ่าน เรียงจากใกล้กล้องไปไกล
 * ลำดับ: ของที่ตั้งบนพื้น (ใกล้กล้องก่อน) แล้วจึงพื้นราบ (ผืนเล็กก่อน เพราะผืนเล็กวางทับผืนใหญ่)
 * next = กดซ้ำที่จุดเดิม: ถ้าชิ้นที่เลือกอยู่เป็นหนึ่งในนั้น เลื่อนไปชิ้นถัดไป (วนกลับชิ้นแรก) — ทางเดียวที่จะเลือกชิ้นที่ถูกบังได้จากในฉาก
 */
export function pickCampusProp(hits: Pick<CampusProp, "id" | "type" | "w" | "d">[], selected: number | null, next: boolean): number | null {
  const seen = new Set<number>(), uniq = hits.filter((h) => !seen.has(h.id) && seen.add(h.id));
  const order = [...uniq.filter((h) => !isCampusGround(h.type)), ...uniq.filter((h) => isCampusGround(h.type)).sort((a, b) => a.w * a.d - b.w * b.d)];
  if (!order.length) return null;
  const at = next ? order.findIndex((h) => h.id === selected) : -1;
  return order[(at + 1) % order.length].id;
}
/** ชิ้นที่กดค้างแล้วลากได้เลยโดยไม่ต้องเลือกก่อน: ของที่ตั้งบนพื้นและยาวไม่เกิน 8 ม. (รถ เสาไฟ ต้นไม้ ป้อม) — พื้นราบและของชิ้นใหญ่ (กำแพง อาคาร) ต้องเลือกก่อน ไม่งั้นหมุนกล้องแล้วของเลื่อน */
export const campusDragsDirect = (p: Pick<CampusProp, "type" | "w" | "d">): boolean => !isCampusGround(p.type) && Math.max(p.w, p.d) <= 8;
/** จำนวนช่องจอดของลานจอดขนาด w × d: จอดสองฝั่งตามแนวยาว ช่องละ 2.6 ม. (ลานที่ลึกไม่ถึง 10 ม. จอดได้ฝั่งเดียว) */
export function parkingBays(w: number, d: number): { perRow: number; rows: 1 | 2 } {
  return { perRow: Math.max(0, Math.floor((w - 0.6) / 2.6)), rows: d >= 10 ? 2 : 1 };
}
/** แปลงพิกัดโลก (ละติจูด ลองจิจูด) เป็นเมตรบนพื้นแคมปัส — จุดกำเนิดคืออาคาร 115 ที่ 13.981168, 100.639696 (พิกัดที่ผู้ใช้ให้ 2569-10-12) */
export const CAMPUS_ORIGIN = { lat: 13.981168, lng: 100.639696 };
export function latLngToCampus(lat: number, lng: number): [x: number, z: number] {
  return [(lng - CAMPUS_ORIGIN.lng) * 111320 * Math.cos((CAMPUS_ORIGIN.lat * Math.PI) / 180), -(lat - CAMPUS_ORIGIN.lat) * 110574];
}

/**
 * ชิ้นส่วนที่ปั้นติดกับผิวนอกของอาคาร (scene/exterior-real.ts) ซึ่งผู้ใช้เอาออกจากผังได้ (ซ่อน) และนำกลับได้ — ขยับไม่ได้เพราะเป็นส่วนของรูปทรงอาคาร
 * รหัส = "<อาคาร>:<ชื่อชิ้น>" ตรงกับ partName ใน exterior-real.ts · รายการที่ซ่อนเก็บใน AppSetting floorplan_hidden_parts
 */
export const BUILTIN_PARTS: Record<string, string> = {
  "123:office": "สำนักงานชั้นเดียวหน้าบ้าน 123 (ชานยก ราว ประตูกระจก ป้าย หลังคายื่น)", "123:carport": "โรงจอดโครงเหล็กดำหลังคาขาวของ 123", "123:awning": "กันสาดผ้าใบโค้งสีเขียวคลุมทางรถของ 123",
  "123:sala": "ศาลาหลังคากระเบื้องมุมใต้ของ 123", "123:frontwall": "กำแพง ประตู และพุ่มไม้หน้าบ้าน 123", "123:porchrail": "เฉลียงลูกกรงปูนของตัวบ้าน 123",
  "115:porch": "ระเบียงชั้น 2 ขอบคอนกรีตเทาเข้มมุมตะวันออกเฉียงเหนือของ 115 (คลุมลานนั่งกินข้าว)", "115:porch2": "กล่องคอนกรีตคลุมระเบียงชั้น 2 ด้านเหนือของ 115", "115:northdeck": "พื้นกระเบื้องแดง-ดำใต้ระเบียงด้านเหนือของ 115", "115:sidepave": "พื้นปูนเหลืองหน้าประตูข้างของ 115", "115:tank": "ถังน้ำสแตนเลสและปั๊มหลัง 115", "115:planters": "กระบะต้นไม้หน้าโถง 115",
  "111:booth": "ป้อมยามของ 111", "111:sign": "ป้ายหินและบ่อน้ำพุริมทางเข้าลานของ 111", "111:fence": "กำแพงบล็อกและรั้วตาข่ายริมซอย (หน้าลานกรวด)",
  "111:netwall": "กำแพงตาข่ายเขียวข้างตึก 111", "111:gate": "ประตูหลังและถังน้ำของ 111", "111:wall_e": "กำแพงคอนกรีตด้านหลัง (ฝั่งหมู่บ้าน)",
  "111:entryplat": "พื้นยกระดับกระเบื้องและราวหน้าทางเข้า 111 (ใต้กันสาดทอง)", "111:landingrail": "ราวกันตกชานพักชั้น 2 หน้าประตูกระจกของ 111", "111:backwalk": "ทางเดินด้านหลังตึก 111 และส่วนต่อเติม (พื้น รางระบาย ท่อ แอร์ ป้ายประกาศ สังกะสี)", "111:backcover": "หลังคาตาข่ายดำและส่วนยื่นมีฝ้าไม้ของทางเดินด้านหลัง",
};
