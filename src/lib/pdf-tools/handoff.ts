/**
 * ส่งไฟล์ที่ผู้ใช้วางในหน้ารวม /tools/pdf ต่อไปหน้าเครื่องมือ — File ใส่ใน URL ไม่ได้ จึงฝากไว้ในหน่วยความจำของแท็บ
 * (การเปลี่ยนหน้าแบบ client-side ของ Next เก็บ module state ไว้) · หยิบได้ครั้งเดียว · รีเฟรชหน้า = หาย ผู้ใช้วางใหม่
 */
let pending: File[] = [];

export function handOffFiles(files: File[]) {
  pending = files;
}

export function takeHandedOffFiles(): File[] {
  const f = pending;
  pending = [];
  return f;
}
