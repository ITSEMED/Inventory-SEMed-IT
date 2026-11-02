// แบบเริ่มต้น (template) ของสไลด์ข้อความ 7 แบบ — ค่ายกมาจาก docs/mockups/signage-editor.src.html (TEMPLATES/tplDoc)
// CSS พื้นหลังอยู่ที่นี่ที่เดียว (เอกสารเก็บแค่คีย์) · {{SW}} = ขนาดลายโค้ง ตัววาดแทนเป็นพิกเซลตามแนวจอ
import {
  type ImageLayer, type ImageSrc, type Pos, type SlideDoc, type SlideLayer, type TemplateKey, type TextLayer, ANIM_DEFAULT, IMAGE_FX_DEFAULT, TEMPLATE_KEYS,
} from "./slide-doc.pure";
import { newLedLayer } from "./slide-edit.pure";

export { TEMPLATE_KEYS, type TemplateKey };

const SWOOSH = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 400'%3E%3Cpath d='M0 0H230C150 70 70 180 0 300Z' fill='%23236b16'/%3E%3Cpath d='M0 0H300C200 80 100 210 0 360Z' fill='%236aa431' opacity='.6'/%3E%3Cpath d='M0 0H360C240 90 120 230 0 400Z' fill='%23a9cf6f' opacity='.35'/%3E%3Cpath d='M0 330C80 200 170 90 300 0' fill='none' stroke='%23fff' stroke-width='5' opacity='.9'/%3E%3C/svg%3E")`;
const SWOOSH2 = SWOOSH.replace("viewBox='0 0 400 400'%3E", "viewBox='0 0 400 400'%3E%3Cg transform='rotate(180 200 200)'%3E").replace("%3C/svg%3E", "%3C/g%3E%3C/svg%3E");

export const TEMPLATES: Record<TemplateKey, { name: string; bgCss: string }> = {
  notice: { name: "ประกาศทั่วไป", bgCss: "radial-gradient(120% 90% at 100% 0%, #2f7d4a 0%, #14432a 55%, #0b2a1a 100%)" },
  urgent: { name: "ประกาศด่วน", bgCss: "repeating-linear-gradient(-45deg, rgb(255 255 255 / .06) 0 32px, transparent 32px 64px), #b3121b" },
  closed: { name: "งดบริการ", bgCss: "repeating-linear-gradient(-45deg, #141414 0 36px, #ffcc1a 36px 72px) left bottom / 100% 56px no-repeat, #ffcc1a" },
  welcome: { name: "ต้อนรับ (ทางการ)", bgCss: "radial-gradient(90% 70% at 50% 30%, #1d3a6b 0%, #0c1a33 70%)" },
  hours: { name: "เวลาทำการ", bgCss: "#f4f6f2" },
  health: { name: "สาระสุขภาพ", bgCss: "radial-gradient(circle at 92% 8%, #b9e6d3 0 28%, transparent 28.2%), radial-gradient(circle at 4% 104%, #fff3c4 0 16%, transparent 16.2%), #dff3ea" },
  led: { name: "ป้ายไฟ LED", bgCss: "#000000" },
  guest: { name: "ต้อนรับลูกค้า", bgCss: `${SWOOSH} left top / {{SW}} {{SW}} no-repeat, ${SWOOSH2} right bottom / {{SW}} {{SW}} no-repeat, linear-gradient(180deg, #fdfdf8 0%, #eceddc 50%, #d4d7b9 100%)` },
};

const P = (x: number, y: number, w: number, r = 0): Pos => ({ x, y, w, r });
const LOGO: ImageSrc = { builtin: "semed-logo" };

type TxtOpt = Partial<Omit<TextLayer, "stroke" | "shadow" | "box" | "type" | "id">> & {
  land: Pos; port: Pos; shadow?: Partial<TextLayer["shadow"]>; box?: Partial<TextLayer["box"]>;
};
function factory() {
  let seq = 1;
  const TXT = (o: TxtOpt): TextLayer => ({
    id: seq++, type: "text", name: o.name ?? "ข้อความ", hidden: false, locked: false, text: o.text ?? "ข้อความ",
    font: o.font ?? "Noto Sans Thai", size: o.size ?? 64, weight: o.weight ?? 700, italic: false, underline: false,
    align: o.align ?? "center", lh: o.lh ?? 1.3, ls: 0, color: o.color ?? "#3e5122", opacity: 100,
    stroke: { on: false, w: 4, color: "#ffffff" },
    shadow: { on: !!o.shadow, x: 0, y: 6, blur: 14, alpha: 45, color: "#000000", ...(o.shadow ?? {}) },
    box: { on: false, color: "#ffffff", alpha: 80, radius: 16, pad: 24, bw: 0, bc: "#ffffff", sh: false, d3: 0, d3c: "#000000", ...(o.box ?? {}) },
    d3: { w: 0, color: "#000000" }, mq: { on: false, sec: 12 }, anim: { ...ANIM_DEFAULT },
    land: o.land, port: o.port,
  });
  const IMGL = (name: string, src: ImageSrc, land: Pos, port: Pos): ImageLayer => ({
    id: seq++, type: "image", name, hidden: false, locked: false, src, opacity: 100, img: { ...IMAGE_FX_DEFAULT }, anim: { ...ANIM_DEFAULT },
    stroke: { on: false, w: 4, color: "#ffffff" }, shadow: { on: false, x: 0, y: 8, blur: 18, alpha: 40, color: "#000000" }, land, port,
  });
  return { TXT, IMGL };
}

const LAYERS: Record<TemplateKey, (f: ReturnType<typeof factory>) => SlideLayer[]> = {
  led: () => [{ ...newLedLayer(1), text: "ยินดีต้อนรับ", land: { x: 0, y: 0, w: 1920, h: 1080, r: 0 }, port: { x: 0, y: 0, w: 1080, h: 1920, r: 0 } }],
  guest: ({ TXT, IMGL }) => [
    IMGL("โลโก้โรงพยาบาล", LOGO, P(1530, 50, 330), P(560, 60, 460)),
    TXT({ name: "หัว", text: "โรงพยาบาลซีเมด ลีฟวิ่งแคร์", size: 76, weight: 800, land: P(360, 150, 1200), port: P(60, 520, 960) }),
    TXT({ name: "ยินดีต้อนรับ", text: "ยินดีต้อนรับ", size: 58, land: P(560, 250, 800), port: P(140, 620, 800) }),
    IMGL("โลโก้ลูกค้า", null, P(660, 390, 600), P(140, 820, 800)),
    TXT({ name: "ชื่อบริษัท", text: "บริษัท ตัวอย่างอุตสาหกรรม จำกัด", size: 72, color: "#5b5b5b", land: P(260, 680, 1400), port: P(60, 1150, 960) }),
    TXT({ name: "ข้อความโอกาส", text: "ในโอกาสเยี่ยมชม\nอาคารโรงพยาบาลซีเมด ลีฟวิ่งแคร์\nและห้องปฏิบัติการทางการแพทย์ ด้วยความยินดียิ่ง", size: 44, lh: 1.35, land: P(360, 790, 1200), port: P(60, 1400, 960) }),
  ],
  urgent: ({ TXT, IMGL }) => [
    TXT({ name: "ป้าย", text: "! ประกาศด่วน", size: 40, weight: 800, color: "#b3121b", box: { on: true, color: "#ffffff", alpha: 100, radius: 99, pad: 18 }, land: P(90, 80, 420), port: P(70, 90, 520) }),
    TXT({ name: "หัวเรื่อง", text: "ไฟฟ้าดับชั่วคราว อาคาร 115", size: 120, weight: 800, color: "#ffffff", align: "left", lh: 1.12, shadow: { y: 6, blur: 18, alpha: 40 }, land: P(90, 330, 1600), port: P(70, 640, 940) }),
    TXT({ name: "เนื้อหา", text: "กรุณาใช้บันไดหนีไฟ งดใช้ลิฟต์\nเจ้าหน้าที่กำลังแก้ไข", size: 56, weight: 500, color: "#ffffff", align: "left", land: P(90, 610, 1500), port: P(70, 1180, 940) }),
    IMGL("โลโก้โรงพยาบาล", LOGO, P(90, 940, 260), P(70, 1760, 300)),
  ],
  notice: ({ TXT, IMGL }) => [
    IMGL("โลโก้โรงพยาบาล", LOGO, P(90, 70, 300), P(70, 80, 380)),
    TXT({ name: "หัวเรื่อง", text: "เปิดรับบริจาคโลหิต", size: 110, weight: 800, color: "#f3f7f1", align: "left", land: P(90, 360, 1500), port: P(70, 700, 940) }),
    TXT({ name: "เนื้อหา", text: "ทุกวันพุธ 09:00–15:00 น.\nชั้น 1 อาคาร 115", size: 54, weight: 400, color: "#d7e6d9", align: "left", land: P(90, 560, 1400), port: P(70, 1000, 940) }),
  ],
  closed: ({ TXT }) => [
    TXT({ name: "หัวเรื่อง", text: "งดจ่ายยาช่วงพักกลางวัน", size: 110, weight: 800, color: "#141414", align: "left", land: P(90, 330, 1700), port: P(70, 700, 940) }),
    TXT({ name: "เนื้อหา", text: "ห้องยาปิด 12:00–13:00 น.\nขออภัยในความไม่สะดวก", size: 54, weight: 500, color: "#141414", align: "left", land: P(90, 560, 1500), port: P(70, 1060, 940) }),
  ],
  welcome: ({ TXT }) => [
    TXT({ name: "WELCOME", text: "W E L C O M E", size: 34, weight: 500, color: "#d8b56a", land: P(560, 330, 800), port: P(140, 640, 800) }),
    TXT({ name: "หัวเรื่อง", text: "ยินดีต้อนรับคณะผู้เยี่ยมชม", size: 104, font: "Noto Serif Thai", weight: 700, color: "#f5f1e6", land: P(260, 400, 1400), port: P(60, 720, 960) }),
    TXT({ name: "เนื้อหา", text: "กระทรวงสาธารณสุข\n28 ตุลาคม 2569", size: 48, weight: 400, color: "#cfd6e6", land: P(460, 620, 1000), port: P(90, 1080, 900) }),
  ],
  hours: ({ TXT }) => [
    TXT({ name: "หัวเรื่อง", text: "เวลาทำการช่วงวันหยุด", size: 92, weight: 700, color: "#1c5a34", align: "left", land: P(180, 320, 1560), port: P(90, 640, 900) }),
    TXT({ name: "ตาราง", text: "อา. 2 พ.ย.   08:00–16:00\nจ. 3 พ.ย.    หยุดทำการ", size: 60, weight: 500, color: "#13261b", align: "left", lh: 1.5, land: P(180, 500, 1560), port: P(90, 900, 900) }),
  ],
  health: ({ TXT }) => [
    TXT({ name: "ป้าย", text: "สาระสุขภาพ", size: 36, weight: 600, color: "#dff3ea", box: { on: true, color: "#10372a", alpha: 100, radius: 99, pad: 18 }, land: P(90, 260, 300), port: P(70, 560, 360) }),
    TXT({ name: "หัวเรื่อง", text: "ล้างมือ 7 ขั้นตอน", size: 110, weight: 800, color: "#10372a", align: "left", land: P(90, 360, 1500), port: P(70, 680, 940) }),
    TXT({ name: "เนื้อหา", text: "ใช้เวลาอย่างน้อย 20 วินาที\nลดการติดเชื้อได้ถึง 50%", size: 54, weight: 400, color: "#24564a", align: "left", land: P(90, 560, 1400), port: P(70, 980, 940) }),
  ],
};

/** เอกสารเริ่มต้นของแบบนั้น (ชั้น id เริ่มที่ 1 ทุกครั้ง) */
export function templateDoc(k: TemplateKey): SlideDoc {
  return { v: 1, tpl: k, bg: { kind: "tpl" }, layers: LAYERS[k](factory()) };
}
