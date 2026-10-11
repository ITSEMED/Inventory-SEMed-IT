export type FootPart = { x: number; z: number; w: number; d: number };

/** โมเดลตึกสำเร็จรูป — สร้าง footprint (กล่องหลายส่วน) จากกว้าง×ลึกของอาคาร */
export type ShapeKey = "tower" | "block" | "long" | "L" | "U" | "T" | "house";

export const SHAPES: { key: ShapeKey; label: string }[] = [
  { key: "block", label: "บล็อกสี่เหลี่ยม" },
  { key: "tower", label: "อาคารสูง (Tower)" },
  { key: "long", label: "อาคารยาว" },
  { key: "L", label: "ตัว L" },
  { key: "U", label: "ตัว U" },
  { key: "T", label: "ตัว T" },
  { key: "house", label: "บ้านเดี่ยว" },
];

/**
 * คืน footprint ตามรูปทรง โดย scale ให้อยู่ในกรอบ W×D (เมตร)
 * แต่ละ part = กล่องกลางที่ (x,z) กว้าง w (แกน X) ลึก d (แกน Z)
 */
export function footFor(shape: string | null | undefined, W: number, H: number): FootPart[] {
  const w = W > 0 ? W : 26;
  const d = H > 0 ? H : 15;
  switch (shape) {
    case "tower":
      // ฐานแคบ (ให้ดูสูงชะลูดเมื่อมีหลายชั้น)
      return [{ x: 0, z: 0, w: w * 0.6, d: d * 0.6 }];
    case "long":
      // แท่งยาวตามแกน X
      return [{ x: 0, z: 0, w, d: d * 0.5 }];
    case "L":
      // แกนหลัก + ปีกล่างซ้าย
      return [
        { x: 0, z: 0, w, d: d * 0.45 },
        { x: -w * 0.28, z: d * 0.4, w: w * 0.42, d: d * 0.55 },
      ];
    case "U":
      // แกนหลัก + ปีกซ้าย/ขวา (เหมือนอาคาร 111)
      return [
        { x: 0, z: 0, w, d: d * 0.4 },
        { x: -w * 0.36, z: d * 0.42, w: w * 0.26, d: d * 0.6 },
        { x: w * 0.36, z: d * 0.42, w: w * 0.26, d: d * 0.6 },
      ];
    case "T":
      // แกนหลัก + ส่วนต่อด้านหลังตรงกลาง (เหมือนอาคาร 115)
      return [
        { x: 0, z: 0, w, d: d * 0.5 },
        { x: 0, z: d * 0.42, w: w * 0.4, d: d * 0.55 },
      ];
    case "house":
      // ฐานเล็กกะทัดรัด (หลังคาเด่นเติมใน scene)
      return [{ x: 0, z: 0, w: w * 0.7, d: d * 0.8 }];
    case "block":
    default:
      return [{ x: 0, z: 0, w, d }];
  }
}
