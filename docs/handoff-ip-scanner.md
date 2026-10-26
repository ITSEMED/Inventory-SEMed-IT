# Handoff — สแกน IP เครือข่าย (`/tools/ip-scanner`)

> เขียนทับไฟล์นี้ทุกรอบ ไม่เล่าประวัติ (git log เก็บแล้ว) · mockup ที่ผู้ใช้อนุมัติ: `docs/mockups/ip-scanner-nx-minimal.src.html` (แบบ A "ทะเบียนเทียบของจริง") · Artifact https://claude.ai/artifact/WBZQTaMXBBdgcx9zHZ4PDf

## ทำงานอย่างไร

- เว็บอยู่บน Vercel สแกน LAN เองไม่ได้ → **Agent บนเครื่องสแกนเครื่องเดียว** (`AgentDevice.isNetworkScanner`, ตอนนี้ PC-50-01 ต่อสายอยู่ VLAN 1 อย่างเดียว) สแกนแล้ว POST `/api/agent/ip-scan` รอบละ 1 คำขอ
- **VLAN 1** (192.168.1.0/24): ping ทั้งวง + ตาราง ARP + reverse DNS + ลองเชื่อมต่อพอร์ต 22/80/443/445/3389/554/9100 (ชุดที่ผู้ใช้เลือก "ยังปลอดภัยต่อองค์กร")
- **VLAN 20 (แขก) / 100 (IP Phone)**: เครื่องสแกนเข้าไม่ถึง → อ่าน ARP + DHCP lease จาก **FortiGate 121G (https://192.168.1.1:10443, FortiOS 8.0)** ผ่าน REST API · ARP = มีตัวตนจริง, DHCP ใช้แค่เติมชื่อ (lease ค้างนานกว่าเครื่อง) · ไม่ตรวจพอร์ต
- ตั้งเวลา: เครื่องสแกนลงงานเองเมื่อ heartbeat ตอบ `scanner:true` — `AgentComputers-IpScan` ทุก 1 ชม. จ.–ส. 08:00–18:00 + `AgentComputers-IpScanPoll` (heartbeat ทุก 5 นาที ให้ปุ่ม "สแกนตอนนี้" รอไม่เกิน 5 นาที) · เครื่องอื่นจบที่การเช็กไฟล์ `scanner.flag` ไฟล์เดียว
- วงที่ VLAN/พอร์ตอยู่ที่ `src/lib/ip-scanner/vlans.ts` จุดเดียว (ฝังลงสคริปต์ Agent ด้วย — แก้แล้วต้องเพิ่ม `AGENT_CURRENT_VERSION`)
- ตัวตนของเครื่อง = (VLAN, MAC) · สถานะคิดตอนเปิดหน้า (`match.ts`) ไม่เก็บลงตาราง · "ในทะเบียนแต่ไม่ตอบ" = ไม่เห็น 3 รอบติด และขึ้นเฉพาะตอนข้อมูลวงนั้นยังสด (ในเวลาสแกน ≤90 นาที นอกเวลา ≤40 ชม.) · รอบที่เห็นเครื่องน้อยกว่า 30% ของรอบก่อน (`suspectLow`) ไม่นับว่าเครื่องหาย
- ผูกเครื่อง: เขียน MAC (และ IP ถ้าเลือก) ลง `AssetNetworkDetail` ผ่านกติกา IP ห้ามชนจุดเดียว `src/lib/assets/network-identity.ts` (ใช้ร่วมกับฟอร์มอุปกรณ์) · ต้องมีทั้ง `network:update` และ `asset:update` · วง 100 ผูกได้เฉพาะหมวด 06
- เก็บข้อมูล: วงแขกลบเมื่อไม่เห็นเกิน 90 วัน (พ.ร.บ.คอมพิวเตอร์ ม.26 — ผู้ใช้ตกลง) วงอื่นที่ไม่มีชื่อกำกับ 365 วัน — พ่วง cron notify รายวัน (`agent-computers/retention.ts`) · `ip_scan_hosts` อยู่ใน backup (มีชื่อที่คนตั้ง) `ip_scan_vlan_states` ไม่ backup
- ตาราง OUI (ชื่อผู้ผลิต) สร้างจากไฟล์ `manuf` ของ Wireshark ด้วย `node scripts/gen-oui.mjs <ไฟล์>` คัดเฉพาะ 62 ยี่ห้อ (เว็บ IEEE บล็อกการดาวน์โหลดจากเครือข่ายองค์กร)

## ติดตั้งเครื่องสแกน (ทำครั้งเดียว)

1. หน้า `/tools/ip-scanner` → "ตั้งเครื่องสแกน" (ผู้ดูแลระบบ) → เลือก PC-50-01
2. บน PC-50-01 เปิด PowerShell แบบ Administrator:
   `powershell -ExecutionPolicy Bypass -File C:\ProgramData\AgentComputers\agent-computers-install.ps1 -Mode setup-fortigate`
   ใส่ที่อยู่ (Enter = https://192.168.1.1:10443 — หน้าจัดการ/REST API ของ FortiGate อยู่พอร์ต 10443 ไม่ใช่ 443) และ token แบบอ่านอย่างเดียว (ซ่อนตัวอักษร) → สคริปต์อ่าน thumbprint ใบรับรองมาตรึงไว้ ทดสอบเรียก แล้วเขียน `C:\ProgramData\AgentComputers\fortigate.json` (สิทธิ์ SYSTEM+Administrators เท่านั้น — token ไม่เคยส่งขึ้นเว็บ)
3. FortiGate: REST API Admin `ip-scanner` + profile อ่านอย่างเดียว (System/Network = Read) + Trusted Host = IP ของ PC-50-01/32 (IP ของเครื่องต้องคงที่)
4. ใบรับรองของ FortiGate เปลี่ยน (ต่ออายุ) = VLAN 20/100 ขึ้นแดง "ดึงข้อมูลไม่ได้" → รันข้อ 2 ใหม่

## สถานะ

- ลงโค้ดแล้ว (ยังไม่ commit ณ เขียนไฟล์นี้) · migration `20261026150000_ip_scanner` ลง production แล้ว
- ทดสอบแล้ว: เทสต์หน่วย (`ip-scanner.test.ts` 30 ข้อ + เทสต์สคริปต์ Agent รวมตรวจไวยากรณ์ด้วย PowerShell จริง) · รันส่วนสแกน VLAN 1 บน PC-50-01 จริงแบบไม่ส่งขึ้นเว็บ: 143 เครื่อง 13.6 วินาที · เทียบทะเบียนจริงแบบอ่านอย่างเดียว: ตรง 37 · Agent 9 · ไม่รู้จัก 77 · สุ่ม MAC 19 · ชน 1 (192.168.1.56 = 13002 MAC ไม่ตรงทะเบียน) · ไม่ตอบ 2 (11030 .13, 1017 .96)
- **ยังไม่ได้ทดสอบ**: endpoint ของ FortiOS 8.0 (`/api/v2/monitor/network/arp` → สำรอง `/system/arp`, `/system/dhcp`) และรูปแบบ JSON จริง · การลงงานตั้งเวลาจริงในฐานะ SYSTEM · ปุ่ม "สแกนตอนนี้" ครบรอบ · หน้าเว็บบน production 6 ขนาดจอ · ผูกเครื่อง/ตั้งชื่อด้วยข้อมูลติดป้าย
- **`AGENT_CURRENT_VERSION` ยังเป็น 1.7.5** — ตั้งใจยังไม่เพิ่ม: เครื่องทั้งองค์กรจะโหลดสคริปต์ใหม่ก็ต่อเมื่อเพิ่มเลข · ลำดับที่ตั้งไว้: deploy → ทดสอบสคริปต์ใหม่บน PC-50-01 ด้วยมือ (`/api/agent/latest-script` หรือ render ในเครื่อง) → ผ่านแล้วค่อยเพิ่มเป็น 1.8.0
- งานรอบถัดไป (ตกลงกับผู้ใช้แล้ว): แจ้งเตือนเครื่องไม่รู้จักตัวใหม่ใน VLAN 1 เข้าศูนย์แจ้งเตือน (จุดต่ออยู่ใน `api/agent/ip-scan/route.ts`, ต้องแก้ตามรายการ "หมวดแจ้งเตือน" ใน CLAUDE.md) · ผูกโทรศัพท์ 28 เครื่องใน VLAN 100 ทีละเครื่อง (ทะเบียนยังไม่มี IP/MAC ของโทรศัพท์เลย)
