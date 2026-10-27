# Handoff — WiFi และรหัสอุปกรณ์ (`/network/wifi`)

> เขียน 2569-10-27 · กติกาทั่วไปอยู่ใน `CLAUDE.md` · เช็กกับโค้ดก่อนเชื่อ · spec เดิม: `docs/superpowers/specs/2026-10-26-it-tools-wave1-design.md` หัวข้อ 3 (เดิมชื่อ QR WiFi ที่ `/tools/wifi-qr` — ผู้ใช้ขยายขอบเขตให้เก็บรหัสเข้าอุปกรณ์ด้วย จึงย้ายมาหมวดเครือข่าย)

## สถานะ

- ลงแล้ว (`fdee15a0` + `bcbc7050`) · แบบที่ผู้ใช้เลือก: แบบ B "ตู้กุญแจ" `docs/mockups/wifi-keys-b.html` (แบบ A `wifi-keys.html` ไม่ได้ใช้)
- ทดสอบกดจริงบน production แล้ว 2569-10-27 ด้วยบัญชี admin: เพิ่มวง → แสดงรหัส → แสดง QR (เทียบตารางจุด QR กับที่ควรได้ตรงทุกช่อง รวม escape `;` `,`) → แก้รหัส (วันที่เปลี่ยนเป็นวันนี้เอง) → บันทึกรหัสอุปกรณ์ 13003 → แสดงรหัสอุปกรณ์ → ลบวงผ่านหน้าต่างยืนยัน · ประวัติในแผงขวาขึ้นครบทุกขั้น · console ไม่มี error · ลบข้อมูลทดสอบคืนครบ (วง + audit 7 แถว + ค่ารหัสของ 13003)
- **ยังไม่ได้ทดสอบ**: พิมพ์การ์ด A6/A4 จริง (ปุ่มเรียก `window.print`) · ดาวน์โหลด PNG · ปุ่มคัดลอก (สิทธิ์คลิปบอร์ด — ถ้าไม่ได้ ระบบแสดงรหัสในช่องแทน) · จอแคบ (แผงเป็นแผ่นเต็มจอผ่าน `FullscreenPortal`) · บัญชีที่ไม่มี `secret:reveal` / `asset:update` · QR ชั่วคราว · สแกน QR ด้วยมือถือจริง

## โครง

- ตาราง `wifi_networks` (`WifiNetwork`): สาขา (`Site.kind = branch` เท่านั้น) · SSID unique ต่อสาขา · `security` WPA2/WPA3/OPEN · `passwordEnc` (crypto.ts) · `passwordChangedAt` @db.Date · ลบจริง · อยู่ใน `backup-tables.ts`
- รหัสเข้าอุปกรณ์ **ไม่มีตารางใหม่** — ใช้ `AssetNetworkDetail.loginUser/loginPassEnc` เดิม (ช่องเดียวกับหน้าอุปกรณ์) · รายการ = หมวด 10–13 สถานะ active/spare/repair ตัด Patch Panel/Cable Management/Fiber Optic Panel (`isPassiveItem`)
- ไฟล์: หน้า `app/(main)/network/wifi/` · จอ `components/network/nx-wifi-keys.tsx` + `wifi-network-dialog.tsx` + `nx-wifi.css` (`nxwk-`) · ข้อมูล `lib/network/wifi-load.ts` · ตรรกะล้วน `lib/network/wifi.pure.ts` (+ เทสต์) · action `lib/actions/wifi.ts`
- รหัสไม่ลงเบราว์เซอร์ตอนโหลดหน้า: `revealWifiPassword(id, view|copy|qr)` / `revealNetworkLogin` (ต้องมี `secret:reveal`) ลง audit ทุกครั้ง · ซ่อนเองใน 30 วิ · ประวัติในแผง = `getCredentialHistory` อ่าน audit (อุปกรณ์กรองข้อความที่มีคำว่า "รหัสล็อกอิน"/"รหัสเข้าอุปกรณ์" — ถ้าเปลี่ยนข้อความ summary ต้องแก้ตัวกรองคู่กัน)
- QR: `wifiQrPayload` → `WIFI:T:WPA|nopass;S:..;P:..;H:true;;` · WPA2/WPA3 ใช้ T:WPA เหมือนกัน · พิมพ์การ์ดด้วย portal `.nxwk-print` + คลาส `nxwk-printing` บน html + `@page` ที่ใส่ชั่วคราว

## กับดัก

- "ใช้กับทุกเครื่องรุ่นเดียวกัน" เขียนทับ user/รหัสของทุกเครื่องที่เลือก — ติ๊กไว้ให้เองเฉพาะเมื่อเครื่องอื่นยังไม่มีรหัส (เจอจริงตอนทดสอบ: 13003 จะลากรหัสทับ 13002) ถ้าแก้ส่วนนี้ห้ามเปลี่ยนกลับเป็นติ๊กเสมอ
- ข้อมูลจริง ณ 2569-10-27: อุปกรณ์ 73 เครื่อง (HOSPITAL + LKB) มีรหัสแล้ว 3 เครื่อง (13002, 13020, 13021) · ยังไม่มีวง WiFi จริง (ผู้ใช้จะกรอกเอง)
