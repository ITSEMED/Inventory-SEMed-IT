"use client";

// ล้างประวัติแชท AI ก่อนออกจากระบบ — เครื่องใช้ร่วมกันหลายคนได้ (เช่น เคาน์เตอร์พยาบาล)
// ไม่งั้นคนถัดไปที่ล็อกอินจะเห็นประวัติ/ชื่อคนก่อนหน้าค้างอยู่ (localStorage ไม่ผูกกับบัญชี)
export function SignOutForm({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <form
      action="/auth/signout"
      method="POST"
      className={className}
      onSubmit={() => { try { localStorage.removeItem("assistant:chat"); } catch {} }}
    >
      {children}
    </form>
  );
}
