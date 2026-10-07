/**
 * ข้อมูลกลางของฉาก "circuit" (ไดกลาง + 10 แพดโมดูล) — ใช้ร่วมกันโดย 2 renderer ที่วาดคนละวิธี:
 *   - (เลิกใช้ 2569-10-07) components/auth/circuit-scene.tsx — canvas 2D ของหน้า /login เดิม ถูกแทนด้วย login-network.tsx
 *   - src/components/layout/nebula-ambient.tsx — SVG นิ่ง, ใช้ที่กลุ่มหน้าสาธารณะ (report-issue,
 *     procurement-request, loan-request, track, kb, pm, service)
 *
 * เก็บเฉพาะ "ข้อมูล" (ชื่อโมดูล/มุม/สี) ที่สองไฟล์ต้องตรงกันเป๊ะ — ไม่รวม path ไอคอนของแต่ละโมดูล
 * เพราะ canvas วาดด้วย ctx calls ส่วน SVG วาดด้วย <path d="">  รูปแบบข้อมูลคนละอย่างกันจริง ๆ
 * แก้ path ยังต้องแก้ 2 ที่เหมือนเดิม แต่ชื่อ/มุม/สี (จุดที่เปลี่ยนบ่อยกว่า) แก้ที่เดียวจบ
 *
 * ⚠️ ห้ามแก้ไฟล์นี้แล้วลืมเช็คหน้า /login — ค่าที่นี่ตรงกับที่เคยฮาร์ดโค้ดในทั้งสองไฟล์เป๊ะ
 * (ย้ายมาไว้ตรงนี้แบบไม่เปลี่ยนค่า) ดังนั้นแก้ไฟล์นี้ = มีผลกับหน้า login ทันทีด้วย
 */

export type CircuitIconKind =
  | "db"
  | "code"
  | "health"
  | "wrench"
  | "server"
  | "net"
  | "gear"
  | "chip"
  | "refresh"
  | "stack";

/** ชื่อโมดูล + ไอคอน เรียงตามมุมเริ่ม -90° (บนสุด) ห่างกัน 36° ตามเข็มนาฬิกา */
export const CIRCUIT_MODULES: { label: string; icon: CircuitIconKind }[] = [
  { label: "Database", icon: "db" },
  { label: "Software", icon: "code" },
  { label: "SEMed Health+", icon: "health" },
  { label: "Ticket Support", icon: "wrench" },
  { label: "Infrastructure", icon: "server" },
  { label: "Network", icon: "net" },
  { label: "Maintenance", icon: "gear" },
  { label: "Hardware", icon: "chip" },
  { label: "Equipment Borrowing", icon: "refresh" },
  { label: "Stock Management", icon: "stack" },
];

/** Lumen Console (DESIGN.md §0) — mint/glow/hub มาจาก --primary #10b981 กับ die-gradient #34d399→#0ea56f
 *  (เดิมต้องตรงกับ login-circuit.css ของหน้า /login ซึ่งลบไปแล้ว — ตอนนี้ใช้ที่ nebula-ambient.tsx ที่เดียว) */
export const CIRCUIT_COLORS = {
  dark: { mint: "#34d399", lime: "#6ee7b7", dim: "rgba(196,236,219,.72)", glow: "52,211,153", hub: "16,185,129", die2: "#0ea56f", chip: "#04140c" },
  light: { mint: "#0ea56f", lime: "#059669", dim: "rgba(4,90,64,.72)", glow: "11,122,85", hub: "11,122,85", die2: "#047857", chip: "#fff" },
} as const;
