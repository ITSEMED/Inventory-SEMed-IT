/**
 * กลุ่มเมนู "โครงสร้างพื้นฐาน" (Rack / IPAM / Floorplan) อยู่ในโลกภาพเดียวกัน — ห้องเซิร์ฟเวอร์
 *
 * หน้าพวกนี้เป็นภาพของ "สถานที่จริง" ไม่ใช่หน้าตารางข้อมูล จึงคุมโทนเป็นห้องมืด
 * + ไฟทำงานสีส้มโซเดียม แทนธีม Nebula น้ำเงิน-ม่วงของหน้าอื่น
 *
 * `.room-scope` เขียนทับ token ของธีมทั้งชุด (ดู globals.css) ทำให้ Card / Input /
 * Select / Badge / ตาราง ที่ใช้อยู่เดิมเปลี่ยนตามทั้งหมด โดยไม่ต้องไล่แก้ทีละกล่อง
 * — ก่อนหน้านี้แก้เฉพาะบางกล่อง ผลคือเห็นสองธีมซ้อนกันในหน้าเดียว
 */
export default function NetworkLayout({ children }: { children: React.ReactNode }) {
  return <div className="room-scope min-h-full">{children}</div>;
}
