/**
 * ค่าคงที่ประเภทสิทธิ์การใช้งาน — ใช้ร่วมกันทั้งฟอร์ม License (`SoftwareLicense.licenseType`)
 * และฟอร์มทะเบียน ISO (`SoftwareRegisterEntry.licenseType`) กันสองฟอร์มมีตัวเลือกไม่ตรงกัน
 */
export const LICENSE_TYPE_PRESETS = ["Subscription", "Perpetual", "OEM", "Volume/Open", "Freeware"] as const;
