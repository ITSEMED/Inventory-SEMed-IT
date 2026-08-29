# แผนระบบ Network Monitoring Dashboard (Ruijie + FortiGate)

## เป้าหมาย
รวมสถานะอุปกรณ์เครือข่าย (Ruijie Reyee + FortiGate) เข้ากับระบบ IT Inventory เดิม
โดยแยกหน้าที่ระหว่าง "monitoring/metrics" (Grafana) กับ "business/asset view" (custom dashboard)

---

## สถาปัตยกรรมโดยรวม

```
Ruijie Cloud API ──┐
FortiGate REST API ─┼─→ [Adapter: Nuxt 3 server route]
                     │        │
                     │        ├─→ Postgres บน Synology NAS (สถานะล่าสุดต่ออุปกรณ์, upsert ไม่ insert log)
                     │        │       └─→ ผูกกับ Asset ID (SSCCNNNN) ผ่าน MAC address
                     │        │       └─→ ใช้กับ custom dashboard / แผนที่สาขาใน inventory app
                     │        │
                     │        └─→ /api/metrics (Prometheus exposition format)
                     │                └─→ Prometheus (self-host บน Synology RS1221RP+)
                     │                        └─→ Grafana (self-host บน Synology RS1221RP+)
                     │                        └─→ export ระยะยาว → NAS storage (นอก container)
```

> **หมายเหตุ**: ข้อมูล network status ทั้งหมด (Postgres + Prometheus + Grafana) ย้ายไปอยู่บน Synology NAS ทั้งชุด แยกขาดจาก Supabase โดยสิ้นเชิง — เหตุผล: (1) privacy เพราะเป็นข้อมูล network ภายในองค์กร ไม่อยากให้ออกนอกองค์กร (2) เก็บพื้นที่ Supabase free tier ไว้ให้ระบบ inventory เต็มๆ ระบบ Realtime ที่เคยวางแผนใช้จาก Supabase เปลี่ยนเป็น polling (fetch ทุก 5-10 วิ) จาก Postgres บน NAS แทน หรือเขียน WebSocket เองถ้าต้องการ push จริง

## หลักการแบ่งหน้าที่

| ส่วน | ใช้ทำอะไร | เก็บที่ไหน |
|---|---|---|
| Postgres (self-host) | สถานะล่าสุด (online/offline, ผูก asset) | Synology RS1221RP+ (Container Manager) |
| Supabase | ใช้เฉพาะระบบ Inventory เท่านั้น (asset, ticket, PM plan ฯลฯ) ไม่เกี่ยวกับ network status แล้ว | Supabase free tier |
| Prometheus | Metrics ละเอียด แบบ time-series (CPU, bandwidth, client count) | Synology RS1221RP+ (Container Manager), เก็บ ~15 วัน |
| Grafana | แสดงผล metrics, ตั้ง alert | Synology RS1221RP+ (Container Manager) |
| NAS (นอก container) | Archive metrics ระยะยาว (เดือน/ปี) | Synology volume ปกติ |
| Custom dashboard (แผนที่สาขา) | มุมมองเชิง asset/business ดึงจาก Postgres บน NAS | รวมใน inventory app (Next.js เดิม) ใช้ auth M365 SSO เดิม |

---

## Prerequisite ที่ต้องทำก่อนเริ่มเขียนใน Claude Code

- [ ] **Ruijie**: เข้า Ruijie Cloud console → หาเมนู Open API/Open Platform → ยื่นขอ app_id + app_secret (มีบัญชีอยู่แล้ว แต่ยังไม่ได้ขอ API — ควรยื่นไว้ก่อนเพราะอาจรออนุมัติ)
- [ ] **FortiGate**: System > Administrators → สร้าง REST API Admin → generate token → จำกัด trusted host เป็น IP เครื่องที่รัน adapter
- [ ] **Synology RS1221RP+**: เปิด Container Manager, เตรียม volume แยกสำหรับ Postgres data + Prometheus data + Grafana data
- [ ] เตรียมรายการ MAC address ของอุปกรณ์ network ที่มีอยู่ (ไว้ผูกกับ Asset ID ตอน seed ข้อมูลครั้งแรก)

---

## Schema กลาง (normalized format ที่ adapter สร้าง)

```ts
{
  branch_id: string,        // เช่น "12"
  device_type: "ap" | "switch" | "firewall" | "gateway",
  vendor: "ruijie" | "fortigate",
  mac_address: string,
  asset_id: string | null,  // ผูกกับ SSCCNNNN ถ้า match เจอ, null = unmatched (ต้องลง asset register)
  status: "online" | "offline",
  metrics: {
    cpu?: number,
    mem?: number,
    client_count?: number,
    bandwidth_in?: number,
    bandwidth_out?: number
  },
  updated_at: string // ISO timestamp
}
```

- Match `mac_address` กับ asset register ที่มีอยู่ → เติม `asset_id`
- ถ้าไม่เจอ match → ตั้ง flag "unmatched device" ให้ขึ้นแจ้งเตือนใน dashboard แทนที่จะหายไปเงียบๆ

---

## Deployment / การเข้าถึงหน้าเว็บ

แยกเป็น 2 เว็บ ตามความต้องการ privacy ของข้อมูล network ภายใน:

| เว็บ | Deploy ที่ | เข้าถึงได้จาก | หมายเหตุ |
|---|---|---|---|
| Inventory app (asset, ticket ฯลฯ) | **Vercel** (เหมือนเดิม) | Internet (คนทั้งองค์กร, auth M365 SSO) | ไม่กระทบจากการเปลี่ยนแปลงนี้ |
| Network monitoring dashboard + Grafana | **Docker container บน Synology RS1221RP+** (Container Manager) | เฉพาะ LAN/VPN ภายในองค์กร | ข้อมูล network ไม่ออกนอกองค์กรเลยแม้ตอน request — ตรงกับ IT-only access ที่ต้องการ |

**เหตุผลที่ไม่รวมเป็นเว็บเดียวบน Vercel**: ถ้า Vercel function ต้องเรียกเข้าถึง Postgres ที่อยู่หลัง firewall ภายในองค์กร จะต้องเปิด port ให้ internet เข้าถึง DB ซึ่งขัดกับเป้าหมาย privacy โดยตรง — เคยพิจารณาทางเลือกใช้ Cloudflare Tunnel เชื่อม Vercel เข้ามาแล้ว แต่ตัดออกเพราะยังมีข้อมูลวิ่งออกนอกองค์กรอยู่ดี

**Dev workflow**: เขียนโค้ดด้วย Claude Code เหมือนเดิม (Next.js/Nuxt) ทดสอบด้วย `docker compose up` บนเครื่อง dev ตอน deploy จริงใช้ Container Manager บน Synology แทนคำสั่ง `vercel deploy`

## Phase การทำงาน

### Phase 1 — Ruijie adapter + Supabase + custom dashboard
- เขียน Nuxt server route ดึง Ruijie Cloud API (OAuth2 token flow)
- Normalize → upsert เข้า Postgres บน Synology NAS
- Match MAC ↔ Asset ID
- ต่อยอด custom map prototype เดิมให้ดึงจากตารางนี้ (polling หรือ WebSocket แทน Supabase Realtime เดิม)

### Phase 2 — เพิ่ม FortiGate เข้า adapter
- เขียน route ดึง FortiGate REST API
- Normalize เข้า schema เดียวกับ Ruijie
- รวมเข้า flow เดิม

### Phase 3 — Prometheus + Grafana
- เปิด `/api/metrics` endpoint (Prometheus exposition format) จาก adapter
- Deploy Prometheus + Grafana บน Synology (Container Manager)
- ตั้ง scrape config ให้ Prometheus ดึงจาก `/api/metrics`
- สร้าง dashboard ใน Grafana (uptime, bandwidth, alert เมื่อ device offline)

### Phase 4 — Archive & polish
- ตั้ง export/backup metrics ระยะยาวจาก Prometheus ไปเก็บที่ NAS volume
- เชื่อม custom dashboard ↔ Grafana (embed panel หรือ deep link)
- แก้ปัญหา unmatched device (เติม asset register ให้ครบ)

---

## หมายเหตุ
- คนเข้าถึง Grafana/Prometheus: เฉพาะทีม IT (ตรงกับที่ระบุไว้)
- เน้นใช้ของฟรี/self-host ทั้งหมด (Prometheus, Grafana, Container Manager บน NAS ที่มีอยู่แล้ว) ไม่มีค่าใช้จ่ายเพิ่ม
