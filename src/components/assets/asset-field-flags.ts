/**
 * ธงบอกว่าแต่ละหมวดควรโชว์ field ไหน — ใช้ร่วมกันทั้งฟอร์มเพิ่มและแก้ไข
 * เพื่อให้ทั้งสองฟอร์มแสดง field ตรงกันทุกหมวด
 */
export function assetFieldFlags(code: string) {
  return {
    isComputer: code === "01",
    // มือถือ/แท็บเล็ต → มีรายละเอียดซิม (phone/imei/sim)
    isMobile: code === "07" || code === "09",
    // IP: คอม + สื่อสาร + โครงข่าย + CCTV + เครื่องพิมพ์เครือข่าย
    showIp: ["01", "06", "07", "09", "10", "11", "12", "13", "14"].includes(code),
    // Username/Password: อุปกรณ์ที่มีหน้า login (สื่อสาร/โครงข่าย/CCTV/access)
    showLogin: ["06", "07", "09", "10", "11", "12", "13"].includes(code),
    // Hikconnect: กล้องวงจรปิด + อุปกรณ์สื่อสาร
    showHik: ["06", "07", "09", "12"].includes(code),
  };
}
