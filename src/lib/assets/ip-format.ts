/**
 * ตรวจรูปแบบ IPv4 ของช่อง IP ในฟอร์มอุปกรณ์ — ใช้ทั้งฟอร์ม (ขึ้นข้อความใต้ช่องก่อนกดบันทึก) และ server
 * (updateNetworkDetail) ข้อความเดียวกัน · ค่าว่าง = ผ่าน (ไม่บังคับกรอก)
 * เดิมเช็คที่ server อย่างเดียว ตอนเพิ่มเครื่องใหม่จึงสร้างเครื่องไปก่อนแล้วค่อยแจ้งว่า IP ผิด = บันทึกได้ครึ่งเดียว
 */
export function ipv4FormatError(raw: string | null | undefined): string | null {
  const ip = raw?.trim() ?? "";
  if (!ip) return null;
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m || m.slice(1).some((oct) => Number(oct) > 255)) {
    return `รูปแบบ IP "${ip}" ไม่ถูกต้อง — ต้องเป็น IPv4 เช่น 192.168.1.10`;
  }
  return null;
}
