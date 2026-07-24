import { toast } from "sonner";

/**
 * แจ้ง error ตอน server action เรียกไม่สำเร็จ (throw/reject)
 *
 * สาเหตุที่พบบ่อยสุด: เซสชันหมดอายุ/idle-timeout → middleware redirect action POST
 * ไป /login → fetch ของ action reject · ผู้ใช้กู้คืนได้ด้วยการโหลดหน้าใหม่ (ต่ออายุเซสชัน
 * ผ่าน GET หรือถ้าหมดจริงจะพาไป /login) — จึงให้ปุ่ม "เข้าสู่ระบบใหม่" แทน error งง ๆ
 */
export function sessionErrorToast() {
  toast.error("เซสชันหมดอายุหรือเชื่อมต่อไม่ได้ — เข้าสู่ระบบใหม่แล้วลองอีกครั้ง", {
    duration: 8000,
    action: { label: "โหลดหน้าใหม่", onClick: () => window.location.reload() },
  });
}
