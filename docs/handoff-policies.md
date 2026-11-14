# เกณฑ์และนโยบาย `/settings/policies` + งานต่อจากรอบสำรวจค่า hardcode (2569-11-13)

## สถานะ

- หน้า `/settings/policies` (ธีม nx, ตัวย่อ `nxpol-` บน `nxcfg-`) แบบ A "ไม้บรรทัดนับถอยหลัง" รอบ 2
  — mockup `docs/mockups/settings-policies-nx-a.src.html` · Artifact https://claude.ai/artifact/HHuT4kUEgG7zWgxBUMtK3G
- เปิดให้แก้ 3 ส่วน: หน้าต่างเตือนต่อหมวด (9 หมวด) · Discord ส่งสรุปซ้ำวันไหน + เส้นเลขแดงบนกระดิ่ง · รอบเปลี่ยนแบต UPS
- **ยังไม่ได้ทดสอบบน production** (ตอน commit Vercel บล็อก deploy เพราะสิทธิ์ของบัญชี git author — ผู้ใช้กำลังย้ายไปเชื่อมบัญชีอื่น)

## กลไก

- เก็บใน AppSetting `policy_settings` JSON ก้อนเดียว เก็บเฉพาะช่องที่ต่างจากค่าเริ่มต้น (`policyToStored`)
- `src/lib/policy/policy.pure.ts` — ชนิด, `DEFAULT_POLICY` (= ค่าที่เคยฝังในโค้ด), `parsePolicy` (ปัดเข้าช่วง ค่าพังใช้ค่าเริ่มต้นรายช่อง)
- server: `getPolicy()` (`policy-server.ts`, unstable_cache แท็ก `PAGE_CACHE_TAGS.policy`) · client: `usePolicy()` (`components/policy-provider.tsx`, Provider อยู่ใน `(main)/layout.tsx`)
- **ไม่มีค่าคงที่ให้ import แล้ว** (`ESCALATION_DAYS` `RED_TIER_DAYS` `WARRANTY_WINDOW_DAYS` `CONTRACT_EXPIRY_WINDOW_DAYS` `LICENSE_EXPIRING_DAYS` `SIM_EXPIRY_WARN_DAYS` `EXPIRY_ALERT_DAYS` `AUTO_CERT_ALERT_DAYS` ลบทิ้ง) — ฟังก์ชันรับค่าเป็นพารามิเตอร์ (`isRedTier(days, red)`, `alertBucket(days, esc)`, `throttleSlowAlert(items, esc)`, `countRedTier(data, red)`, `isSimExpiring(d, w)`, `contractTone(d, w)`, `expiryItems(..., now, th)` ฯลฯ) จุดใหม่จึงเผลอใช้ค่าเดิมไม่ได้ (tsc ฟ้อง)
- ลิขสิทธิ์: เกณฑ์ฝังในข้อมูลใบ `LicenseCore.expiringWindowDays` ตอนสร้างฝั่ง server (ฟังก์ชันซ้อนหลายชั้น ไม่ส่งพารามิเตอร์ไล่ลงไป)
- ชื่อหมวดใน registry ไม่ฝัง "(90 วัน)" แล้ว — `alertTitle()`/`alertDigestLabel()` ต่อจำนวนวันจาก policy (`windowKind`)
- กระดิ่ง: เลขแดงของหมวด = `min(redTierDays, หน้าต่างของหมวด)` (`pulse-counts.ts`)
- บันทึก (`savePolicySettings`, requireAdmin + audit `app_setting`/`policy_settings`) ล้างแท็ก policy + `dashboard-alerts` + `dashboard-counts`
- จุดบนไม้บรรทัด: `loadPolicyImpact()` (`policy-impact.ts`) ใช้ where เดียวกับศูนย์แจ้งเตือน เปิดช่วง 1 ปี ส่งเฉพาะตัวเลขวันคงเหลือ

## เพิ่มช่องใหม่ในหน้านี้

`PolicySettings` + `DEFAULT_POLICY` + `parsePolicy` + `policyToStored` + เทสต์ใน `policy.pure.test.ts` → `PolicyInput` + ข้อความ audit ใน `actions/policy.ts` → แถวใน `policies-form.tsx` → ลบค่าคงที่เดิมให้ tsc ชี้ทุกจุดที่ต้องรับค่า

## ตัดสินใจแล้ว (อย่าเปิดให้ตั้งที่หน้านี้)

- **VAT** — `exVat()` หารราคาลิขสิทธิ์ที่บันทึก "รวม VAT" สดทุกครั้ง เปลี่ยนอัตรากลาง = รายการเก่าคิดผิด รวมเป็น `VAT_PERCENT` ค่าเดียวใน `software/annual-cost.ts` แล้ว (เปรียบเทียบราคาเก็บอัตราต่อใบอยู่แล้ว)
- **สีของ % SLA** — เส้นเขียวคือเป้า KPI ที่ `/kpi/settings` รวม 5 จุดเป็น `src/lib/sla-band.ts` แล้ว (ถ้าจะทำต่อ: ส่งเป้าจาก KpiMetric เข้า `slaBand(pct, good)`)
- กรอบเวลา PDPA (กฎหมาย) · รหัสฟอร์ม/วันที่ประกาศใช้ ISO (ติดในเลขที่คำขอที่บันทึกแล้ว — ADR 0003) · ปีงบ ต.ค.–ก.ย. และปีปฏิทินของโมดูลงบ
- เกณฑ์สุขภาพเครื่อง (CPU °C, SSD สึก, ดิสก์, Agent เงียบ) → ไปอยู่แท็บตั้งค่าของ Agent (`agent_health_thresholds`) ไม่ใช่หน้านี้

## งานที่เหลือจากรอบสำรวจ (เรียงตามที่เสนอผู้ใช้)

1. **ชื่อองค์กรบนเอกสาร** (ส่วนที่ 2 ของ mockup — ฟิลด์ `org` มีใน policy แล้ว แต่หน้ายังไม่เปิด) — `ORG_NAME`/`ORG` ใน `export/pdf-theme.ts` + ชื่อเขียนตรงเกิน 15 ที่ (`export/*-spec.ts`, หน้าพิมพ์, ป้ายอุปกรณ์, พรอมต์ AI 3 ไฟล์, สไลด์จอ) + ผู้อนุมัติ (`kpi/definitions.ts:326`, `software/register/register-single-print.tsx:63`) · ท้ายกระดาษ "SEMed Nexus"/"Nexus" ไม่ตรงกัน
2. ~~เกณฑ์สุขภาพเครื่องที่ขัดกัน~~ **ผู้ใช้ตัดสิน 2569-11-13: CPU เตือนที่ 90 °C · Agent เงียบเกิน 30 วัน** (ทั้งป้ายหน้าอุปกรณ์และหมวดแจ้งเตือน `agentOffline`) — ลงแล้วที่ `src/lib/agent-computers/thresholds.pure.ts` · ความสดของข้อมูลสำหรับ PM auto-check คงไว้ 3 วัน (`PM_SCAN_FRESH_DAYS` คนละเรื่อง) · 2569-11-14: SSD สึกเตือนที่ 90% (`SSD_WEAR_WARN_PCT`) · ออนไลน์ = heartbeat ภายใน 45 นาที ทั้งหน้า Agent และผังอาคาร (`ONLINE_THRESHOLD_MINUTES` ย้ายมาไฟล์เดียวกัน) — ข้อนี้จบ
3. หน้ารายการอุปกรณ์ใช้ "ประกันใกล้หมด" 30 วัน (`asset-card-grid.tsx:168`, `asset-list-nx.pure.ts:84`, `asset-row-view.tsx:217`, `nx-floorplan.tsx`) ขณะศูนย์แจ้งเตือน 90 — น่าจะตั้งใจเป็นโทนแดง ควรใช้ `redTierDays`
4. Discord ห้องแยกไม่ได้: `pdpa`, `error`, monitor (ไม่ส่ง category), NAS (ใช้ `nas-late-{id}` เป็น category) , signup key
5. Agent: heartbeat 20 นาที / สแกนเต็ม 03:00 / ตารางสแกน IP / พอร์ต ฝังในสคริปต์ (ลงทะเบียนครั้งเดียวตอนติดตั้ง) · VLAN ของโรงพยาบาลฝังใน `ip-scanner/vlans.ts` · `vlanId === 100` เขียนซ้ำ 6 จุด
6. รายการตัวเลือกที่ควรตั้งได้ (ป้ายล้วน): ประเภทย่อยต่อหมวดอุปกรณ์ (`assets/asset-form-profile.ts` TYPE_PRESETS), ชนิดลิขสิทธิ์ Windows, ชนิดลิขสิทธิ์ซอฟต์แวร์, อุปกรณ์เสริมที่ให้ยืม, หน่วยนับสต็อก (ซ้ำ 2 ไฟล์), ค่ายมือถือ/ประเภทซิม, กลุ่มเจ้าของข้อมูล PDPA, เหตุผลหยุดงานกราฟิก, เหตุผลลา, หมวดเหตุขัดข้อง, ชนิดสัญญา, รหัสแผนก IT "10"/"50" (3 ที่)
7. ป้ายสถานะซ้ำ/ไม่ตรงกัน: ความเร่งด่วนใบเบิก (หน้าจอ "ไม่เร่ง/ปกติ/เร่งด่วน" vs แจ้งเตือน "ต่ำ/ปานกลาง/สูง" — `api/procurement-request/route.ts:17`) · สถานะใบเบิกในหน้าผู้ให้บริการ (มี `closed` ที่ไม่มีใน enum) · retired "ยกเลิก/ปลดระวาง/ชำรุด" · ประเภทปัญหาแจ้งซ่อม hardcode 3 ไฟล์ + ตัวกรองรายงาน ทั้งที่ตัวเลือกจริงแก้ได้ที่ `/settings/ticket-form`
8. ปีงบเขียนซ้ำ 9 ที่ (`compliance/fiscal.ts` ใช้เวลาเครื่อง, `employee-turnover.ts:90`, `nx-idea-present.tsx:190` ฯลฯ) — รวมเป็นฟังก์ชันใน `src/lib/utils.ts`
9. ค่าอื่นที่ย้ายจาก env มาเป็นค่าตั้งได้: `NEXT_PUBLIC_INSPECTION_URL`, `SUPABASE_*_QUOTA_MB` · รุ่นโมเดล Gemini (`gemini.ts:7`)

## ยังไม่ได้ทดสอบ

- เปิดหน้าและกดบันทึกจริงบน production (นับแถว audit) · ศูนย์แจ้งเตือน/กระดิ่ง/Discord ตามค่าใหม่ · 6 ขนาดจอ · บัญชีที่ไม่ใช่ผู้ดูแล (requireAdmin)
