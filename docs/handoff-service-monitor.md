# Handoff — เฝ้าระวังบริการ + ทะเบียนโดเมน/SSL (`/network/monitor`) และรอบ "ระบบยังขาดอะไร" 2569-11-12

## ผู้ใช้ตัดสินแล้ว (2569-11-12) — ไม่ต้องถามซ้ำ
- รายการที่จะทำ (เรียงตามลำดับ): **1** ทะเบียนโดเมน/SSL + แจ้งเตือนก่อนหมดอายุ · **2** เฝ้าดูบริการ (uptime) — **ลงแล้ว** · **3** ทบทวนสิทธิ์ผู้ใช้ประจำปี · **5** พนักงานรับทราบนโยบาย IT · **6** ประกาศแผนปิดปรับปรุงระบบบน `/service`
- **ตัดออก ห้ามเสนอซ้ำ**: หน้า "อุปกรณ์ของฉัน" ให้พนักงาน (พนักงานไม่ได้ล็อกอินเข้าระบบ — ใช้แค่ฟอร์มสาธารณะ) · ตารางเวร IT นอกเวลา (ไม่มีงานนอกเวลาทำการ)
- ผลที่ตามมา: ข้อ 5 ต้องทำผ่านหน้าสาธารณะ/ลิงก์ ไม่ใช่หน้าที่ต้องล็อกอิน · การเฝ้าดูบริการตรวจเฉพาะเวลาทำการ
- **NAS ไม่ใส่ในหน้าเฝ้าระวังบริการ** (NAS เป็นเครื่องในองค์กร มีระบบของตัวเองที่ `/network/nas`)
- แบบที่เลือก: แบบ A "แผงสถานะ + เส้นนับถอยหลัง" — `docs/mockups/service-monitor-a.src.html` · Artifact https://claude.ai/artifact/1yAt7UV7ceb5jtMyPQKDk2
- สัญญา `CT-2568-0001` "เช่า VPS SERVER" = VPS ของ Hostatom (ผู้ใช้ยืนยัน) · ร้าน "Network Technical System Co., Ltd." (vendor id 20) = บริษัทของ Hostatom ใช้ร้านนี้กับทุกรายการของ Hostatom

## ทำงานอย่างไร
- **เครื่องตรวจ** = เครื่องสแกนของโรงพยาบาล (`AgentDevice.isNetworkScanner` และ `scanPrefix` ว่าง — ตอนนี้ PC-50-01) · `isMonitorProbe()` ใน `lib/monitor/targets.ts`
- heartbeat ทุก 5 นาที (งาน `AgentComputers-IpScanPoll` เดิม) ตอบ `monitorTargets` เฉพาะในเวลาตรวจ (จ.–ส. 08:00–18:00) และเมื่อรอบก่อนเกิน 4 นาที → สคริปต์เขียน `monitor-targets.json` แล้วเปิด process แยก `-Mode monitor` → POST `/api/agent/monitor` — **ไม่มี cron ใหม่**
- ตรวจ: http = GET ต้องได้ 200–399 ภายใน 10 วิ (ใบรับรองตรวจตามปกติ ใบเสีย = ล่ม) · https อ่านใบรับรองด้วย TLS handshake แยก (วันหมด ผู้ออก ชื่อ ผลตรวจ) · tcp = เปิดพอร์ตได้
- กติกาทั้งหมดอยู่ที่ `lib/monitor/monitor.pure.ts` (+ เทสต์): ล้มติดกัน 2 รอบ = ล่ม · ช้ากว่า `slowMs` = ช้า (ไม่แจ้ง) · แถบวันนี้ 120 ช่อง · ใบรับรองอายุ ≤100 วัน = ต่ออายุเอง เตือนเมื่อ <14 วัน · โดเมนเตือนภายใน 90 วัน
- ล่ม/กลับมา → Discord ช่องกลาง (`after()` ใน route) + หมวดแจ้งเตือน **50 `serviceDown`** (บวกเลขแดง กลุ่มรายคน "บริการล่ม" — `monitor`) · ผลเก่ากว่า 30 นาที (นอกเวลาตรวจ) ไม่ขึ้นแจ้งเตือน
- หมวด **51 `domainExpiring`** = โดเมน + ใบรับรอง (entity `monitor`: โดเมน = id, ใบรับรอง = −id ของบริการ) · โฮสติ้ง/VPS เตือนผ่าน `contractExpiring` เดิม หน้านี้แค่แสดงบนเส้น (บริการที่ผูก `contractId`)
- ตาราง: `monitor_services` · `monitor_checks` (ผลดิบ 35 วัน ลบใน cron notify ผ่าน `agent-computers/retention.ts`, ไม่ backup) · `monitor_incidents` · `monitor_domains` (backup ครบ)
- Agent **1.10.0** (ฟังก์ชัน `Test-MonitorTarget` / `Get-TlsCertInfo` / `Invoke-ServiceMonitor`) — PC-50-01 ต้องอัปเดตเองตามรอบ heartbeat ก่อนจึงจะเริ่มตรวจ
- หน้าจอ `components/network/nx-monitor.tsx` + `monitor-dialogs.tsx` + `nx-monitor.css` (`nxmt-`) · ข้อมูล `lib/monitor/load.ts` · action `lib/actions/monitor.ts` (สิทธิ์ `network:*`) · realtime หัวข้อ `service-monitor`

## ข้อมูลจริงที่ลงไว้แล้ว (2569-11-12, ลง audit ครบ)
- บริการ 8: HIS `https://semedhis.azurewebsites.net` · CRM `https://crm.semedcheckup.com` · ระบบตรวจต่างด้าว `https://semedcheckup.com` (ผูก CT-2568-0001) · เว็บโรงเรียน `https://www.semedcareschool.com` (ผูก CT-2569-0005, เกณฑ์ช้า 5 วิ — ตอนตั้งตอบ ~3 วิ) · เว็บองค์กร `https://semed.co.th` · Inventory · เว็บตรวจระบบประจำวัน · FortiGate `tcp 192.168.1.1:10443`
- โดเมน 3: semed.co.th (hostneverdies, หมด 22/01/2027, 999 บาทงวดแรก) · semedcheckup.com (Hostatom, 15/01/2027, 450/ปี) · semedcareschool.com (Hostatom, 09/03/2027, 450/ปี)
- สัญญา: CT-2568-0001 แก้วันหมด 17 → **14 มิ.ย. 2027** + รายละเอียดเซิร์ฟเวอร์ใน notes · **เพิ่ม CT-2569-0005** WordPress Hosting WP Plus (1,390/ปี, 25/02/2026–25/02/2027)
- ผลตรวจจริงตอนตั้งค่า (รันฟังก์ชัน PowerShell บนเครื่องนี้): ทุกบริการตอบ 200 · ใบรับรอง HIS ของ Microsoft หมด 21/01/2027 · CRM YR2 หมด 22/01/2027 (คนละใบกับ semedcheckup.com) · Vercel WR1

## สถานะการทดสอบ
- ทดสอบแล้ว: เทสต์ตรรกะ 11 ข้อ + ทั้งชุด 2,821 ข้อ สองเขตเวลา · ฟังก์ชันตรวจบน PowerShell 5.1 จริงกับปลายทางจริง (รวมใบหมดอายุ/พอร์ตปิด) · สคริปต์ Agent ผ่าน parser ของ PowerShell
- **ยังไม่ได้ทดสอบ** (ดูหัวข้อถัดไปหลัง deploy): PC-50-01 อัปเดตเป็น 1.10.0 แล้วส่งผลจริง · หน้าเว็บบน production 6 ขนาดจอ · กดบันทึก/หยุดตรวจจริง · Discord ตอนล่มจริง
