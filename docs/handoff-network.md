# Handoff — หมวด "เครือข่าย & ผัง" (`/network/*`) ในธีม nx

> เขียน 2569-10-08 (session `inventory-semed-it-df`) · กติกาทั่วไปอยู่ใน `CLAUDE.md` · เช็กกับโค้ดก่อนเชื่อ
> ทุกอย่างในไฟล์นี้อยู่บน production แล้ว (คอมมิต `31add4fb`, `67990acb`, `2b8ddb4c`, `1c8dd193`) ไม่มีงานค้างในเครื่อง ไม่มี migration ไม่มีข้อมูลทดสอบบน production

## สถานะรายหน้า (5 หน้าตามเมนู)

| หน้า | สถานะ | อ่านต่อ |
|---|---|---|
| `/network/ipam` IPAM | **ครบ** — แบบ B "สมุดวง" ตัวย่อ `nxip-` มีชั้นข้อมูลจาก Agent | `docs/handoff-ipam.md` |
| `/network/nas` NAS | **ครบ** (ทำก่อนรอบนี้) | `docs/handoff-nx-layout.md` + ADR 0026 |
| `/network/racks`, `/network/racks/[rackId]` Rack & Port Mapping | **ยังธีมเดิม** — ยังไม่มี mockup | หัวข้อ "เริ่มตรงนี้" |
| `/network/floorplan` แผนผัง 3D อาคาร | **ยังธีมเดิม** — ยังไม่มี mockup | หัวข้อ "เริ่มตรงนี้" |
| `/network/phone-directory` ทะเบียนเบอร์โทรภายใน | **ยังธีมเดิม** — ยังไม่มี mockup | หัวข้อ "เริ่มตรงนี้" |

## สิ่งที่ทำรอบนี้

1. **IPAM เข้าธีม nx** — รายละเอียดทั้งหมด (ไฟล์ กติกาของข้อมูล สิ่งที่ผู้ใช้ตัดสิน ตรวจแล้ว/ยังไม่ได้ตรวจ) อยู่ที่ `docs/handoff-ipam.md`
2. **พื้นหลังของทั้งหมวดเท่ากับหมวดอื่นแล้ว** (ผู้ใช้ทัก 2569-10-08 ว่า "background ไม่ได้เป็นสีเหมือนหมวดอื่น") — เอา `.room-scope::before` ออกจาก `src/app/globals.css` (ฉากหลัง "ห้องเซิร์ฟเวอร์" แบบ `position: fixed` เต็มจอที่ทับพื้นของ `.nxs-main`) · ตรวจบน production โหมดมืดแล้ว 4 หน้า (IPAM, Rack, ทะเบียนเบอร์โทร, แผนผัง 3D) · ยังไม่ได้เปิดดู: หน้า NAS หลังแก้ และโหมดสว่างทุกหน้า

## ของที่ใช้ร่วมกันทั้งหมวด — อ่านก่อนแก้

- **`src/app/(main)/network/layout.tsx` ครอบทุกหน้าด้วย `<div className="room-scope">`** ตอนนี้ `.room-scope` เหลือหน้าที่เดียวคือประกาศตัวแปรวัสดุ `--rk-*` (หนังตู้แร็ค พอร์ต สกรู HUD) คู่ light/dark ใน `globals.css` — **ห้ามใส่ฉากหลังกลับที่ `.room-scope`** · คอมเมนต์หัวไฟล์ `layout.tsx` ที่พูดถึง "โทนอำพัน/ส้ม" ล้าสมัยแล้ว ยังไม่ได้แก้
- **IPAM ไม่ใช้ `--rk-*` และ `src/lib/room-palette.ts` แล้ว** ที่ยังใช้: Rack (`rack-cabinet.tsx`, `racks-view.tsx`, `port-panel.tsx`, `rack-elevation.tsx`, `hud-panel.tsx`) และแผนผัง
- **พื้น "ห้อง" ที่ยังอยู่โดยตั้งใจ** (เป็นภาพของของจริง อยู่ในกรอบของตัวเอง ไม่ใช่พื้นของหน้า): กรอบตู้แร็ค `ROOM_BG` ใน `rack-cabinet.tsx`/`racks-view.tsx` · ฉาก WebGL ของแผนผังอาคาร (`components/network/campus-3d/*` มืดคงที่ เป็นข้อยกเว้นถาวร `ROOM_ALLOW` ใน `ui-conventions.test.ts`) — ผู้ใช้ยังไม่ได้ตัดสินว่าจะให้เป็นสีกลางด้วยหรือไม่ ถามก่อนเปลี่ยน
- เทสต์ `ui-conventions.test.ts` ห้ามฮาร์ดโค้ดสี hex ในไฟล์ `.ts/.tsx` ใต้ `app/(main)/network` และ `components/network` (ไฟล์ CSS ไม่ถูกตรวจ) และตรวจว่าบล็อก `.dark .room-scope` / `:root:not(.dark) .room-scope` มี `--rk-cat-*` ครบ — ลบตัวแปร `--rk-*` ทิ้งต้องดูเทสต์นี้
- สิทธิ์: ทั้งหมวดอยู่หลัง `network:view` (ใน `layout.tsx`) · action ใช้ `network:create/update/delete`

## เริ่มตรงนี้ (งานถัดไปของหมวด)

ขั้นตอนต่อหน้าตาม `CLAUDE.md` ("ขั้นตอนที่ผู้ใช้ใช้ทุกหน้า"): อ่านหน้าเดิม + ดึงข้อมูลจริงแบบอ่านอย่างเดียว → mockup แบบ A → ผู้ใช้เลือก → ลงโค้ด → ทดสอบบน production

**บทเรียนของรอบนี้**: mockup แบบ A ของ IPAM ถูกติว่า "ไม่สมเป็นหน้า IPAM" เพราะเป็นการ์ดตัวเลข + ผัง + ตารางทั่วไป แบบที่ผ่านคือแบบที่ใช้โครงและศัพท์ของเครื่องมือประเภทนั้นจริง (รายการวง, CIDR, Netmask/Gateway/Broadcast, บล็อก /27, ตาราง address ที่ยุบช่วงว่าง) — หน้าที่เหลือให้เริ่มจากคำถามว่า "เครื่องมือ DCIM / ผังอาคาร / สมุดเบอร์โทร ของจริงจัดหน้าอย่างไร" ตั้งแต่แบบ A

ขนาดของงานที่เหลือ (จำนวนบรรทัดของไฟล์เดิม):

| หน้า | ไฟล์หลัก | หมายเหตุ |
|---|---|---|
| Rack & Port Mapping | `app/(main)/network/racks/page.tsx` (52), `[rackId]/page.tsx` (78) · `components/network/racks-view.tsx` (118), `rack-cabinet.tsx` (174), `rack-detail-view.tsx` (55), `rack-elevation.tsx` (143), `port-panel.tsx` (605), `hud-panel.tsx`, `classification-donut.tsx` · ไดอะล็อก 3 ตัว (`create-rack`, `edit-rack`, `add-rack-device`) | ข้อมูลจริงตอนตรวจมีแร็ค 1 ตู้ — แบบต้องอ่านดีกับตู้เดียว · ตัวตู้และผังพอร์ตเป็นภาพวัสดุจริง (`--rk-*`) ต้องถามผู้ใช้ว่าจะคงภาพวัสดุหรือเปลี่ยนเป็นสีกลาง |
| แผนผัง 3D อาคาร | `app/(main)/network/floorplan/page.tsx` (216), `floorplan-viewer.tsx` (704), `floor-editor.tsx` (473), `topology-board.tsx` (287), `floor-schematic-3d.tsx` (279), `floor-schematic.tsx` (166), `floorplan-workspace.tsx` (120) · `components/network/campus-3d/*` | ใหญ่ที่สุดของหมวด · ฉาก 3 มิติเป็นข้อยกเว้นถาวร (มืดคงที่) — ที่ย้ายได้คือแถบเครื่องมือ แผงข้าง และตัวแก้ไขผังชั้น · อ่าน `docs/adr/` ที่เกี่ยวกับ Floor Plan ก่อน |
| ทะเบียนเบอร์โทรภายใน | `app/(main)/network/phone-directory/page.tsx` (125), `phone-directory-table.tsx` (239), `sim-section.tsx` (195), `sim-dialog.tsx` (174), `phone-entry-dialog.tsx` (116), `sim-detail-drawer.tsx` (78) | เล็กที่สุด เหมาะทำก่อน · มี 2 แท็บ (เบอร์ภายใน / SIM) ตอนตรวจมี 66 เบอร์ · ตารางเดิมมีค้นหา ตัวกรอง ส่งออก — ต้องคงไว้ครบ |

## ยังไม่ได้ตรวจ / ค้าง

- ของ IPAM: ดูรายการใน `docs/handoff-ipam.md` (หลัก ๆ คือยังไม่ได้กดบันทึกแก้ชื่อ/เพิ่มสาขาจริง และโหมดสว่างบน production)
- **รอผู้ใช้ตอบ**: วง `192.168.0.0/24` ของโรงพยาบาลที่มาจาก Agent อย่างเดียว 4 เครื่อง (NB-81-19 ถึง 22) เป็นวงจริงหรือไม่ — ถ้าไม่ใช่ต้องหาทางกรอง (เช่นแสดงชั้น Agent เฉพาะวงที่ทะเบียนมีอยู่แล้ว)
- พื้นหลังใหม่ของหมวด: โหมดสว่าง · หน้า NAS · หน้ารายละเอียดแร็ค `[rackId]` · ความคมชัดของการ์ดธีมเดิมบนพื้นใหม่ (หน้า Rack/เบอร์โทรออกแบบไว้กับพื้นเดิมที่สว่างกว่าเล็กน้อย)
