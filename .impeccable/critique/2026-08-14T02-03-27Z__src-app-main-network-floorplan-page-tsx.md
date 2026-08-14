---
target: Network (floorplan/IPAM/racks)
total_score: 25
max_score: 36
na_heuristics: 10
p0_count: 1
p1_count: 1
timestamp: 2026-08-14T02-03-27Z
slug: src-app-main-network-floorplan-page-tsx
---
Method: dual-agent (A: a240df5f3b1581504 · B: ae632c9d41239a80c)

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|-----------|-------|-----------|
| 1 | Visibility of System Status | 3 | Status ไม่ใช้สีอย่างเดียวเสมอ แต่ dot สถานะในฉาก 3D ไม่มี timestamp ว่าข้อมูล "ตอนนี้" จริงไหม |
| 2 | Match System / Real World | 4 | Layout พอร์ตสวิตช์/แร็คตรงกับอุปกรณ์จริงเป๊ะ (คอมเมนต์อธิบายเหตุผลตรงๆ ว่าคนยืนหน้าตู้เทียบเครื่อง) |
| 3 | User Control and Freedom | 3 | Port edit มี view/edit mode แยกชัด, ลบอุปกรณ์จากแร็คใช้ ConfirmDialog จริง |
| 4 | Consistency and Standards | 3 | HUD ของ Network สอดคล้องกันเองภายใน แต่เป็นภาษาภาพที่สองแยกจาก Nebula หลัก (ตั้งใจ มีคอมเมนต์อธิบาย) |
| 5 | Error Prevention | 1 | ไม่มีการเช็ค IP ชนกัน หรือเครื่องเดียวเสียบซ้ำ 2 พอร์ต เลยแม้แต่จุดเดียว |
| 6 | Recognition Rather Than Recall | 3 | IPAM จัดกลุ่มตาม subnet พร้อม label เครื่อง, port panel โชว์ wall-jack ก่อน |
| 7 | Flexibility and Efficiency | 3 | Drag สลับพอร์ต/ย้ายอุปกรณ์ในแร็คได้ ไม่มี keyboard shortcut เสริม |
| 8 | Aesthetic and Minimalist Design | 3 | Port table หนาแน่นแต่ใช้งานได้ดี, aside 3D มี chrome เยอะไปหน่อยในพื้นที่แคบ |
| 9 | Error Recovery | 2 | Error message ของ action ทั่วไปมีมาตรฐาน แต่ไม่มี error design สำหรับ IP ชนกันเลยเพราะไม่เคยตรวจจับ |
| 10 | Help and Documentation | n/a | เครื่องมือ IT-only ภายใน ไม่คาดหวัง help system |

**Total: 25/36 (Acceptable — 69%, เกือบ Good)**

## Design Specificity Verdict

**LLM assessment:** ธีม HUD "digital-twin" ใช้งานได้จริงในจุดที่แตะ geometry อุปกรณ์จริง (`port-panel.tsx`/`rack-elevation.tsx` — เลย์เอาต์พอร์ตตรงกับสวิตช์จริง, LED มาจากแหล่งเดียว, สถานะไม่ใช้สีอย่างเดียว) แต่อ่อนกว่าตรงที่แผนที่ 3D แคมปัสมีภาษาภาพคู่ขนานแยกจาก Nebula หลักโดยสิ้นเชิง (ฟอนต์/สีเฉพาะ, ตั้งใจ มีคอมเมนต์อธิบาย) — ทีม IT ใหม่ต้องเรียนรู้ว่ามันตั้งใจแยก ไม่ใช่ความผิดพลาด

**Deterministic scan:** สแกน `network/` ทั้งหมด — เจอ 5 findings ทั้งหมดเป็น pattern เดียวกับที่เคย**ยืนยันแล้วว่าเป็น false positive**ในรอบ audit ก่อนหน้า (HUD corner-bracket motif ที่ `hud-panel.tsx`, tooltip accent ที่ `campus-3d-map.tsx`) — ไม่ใช่ปัญหาจริง ไม่แตะซ้ำ

**ข้อจำกัดสำคัญ:** เนื้อหาฉาก 3D (WebGL canvas) **ตรวจด้วยเครื่องมือไม่ได้เลย** ทั้ง static detector และ browser overlay มองไม่เห็น pixel ที่วาดผ่าน WebGL — การประเมินฉาก 3D จริงๆ (camera, การจัดแสง, ป้าย label ในฉาก) ต้องอาศัยตรวจด้วยตาเท่านั้น ยังไม่เคยทำ

**Visual overlays:** ทดสอบ chrome รอบๆ ไม่ได้เพราะ auth wall (dev server รันอยู่แล้วรอบนี้ แต่ไม่มี credential login ได้)

## Overall Impression

จุดแข็งสุดคือความเที่ยงตรงกับอุปกรณ์จริง (port layout, LED, U-numbering) แต่จุดอ่อนที่ร้ายแรงที่สุดคือ **ไม่มีการป้องกัน IP/พอร์ตชนกันเลยแม้แต่จุดเดียว** ทั้งที่นี่คือเหตุผลที่ IPAM มีอยู่ — พบ pattern เดียวกับ Settings เป๊ะ (missing uniqueness check ก่อนเขียนข้อมูล) ยืนยันว่าเป็นช่องโหว่ที่เกิดซ้ำในหลายจุดของระบบ ไม่ใช่ที่เดียว

## What's Working

1. `src/components/network/port-panel.tsx` — แยก view/edit mode ตั้งใจให้ตอบคำถามหน้างานจริง ("สายนี้ไปไหน") ก่อนเปิดฟอร์มแก้ไข
2. `src/components/network/rack-elevation.tsx` — ใช้ ConfirmDialog จริงสำหรับลบอุปกรณ์ออกจากแร็ค ข้อความ confirm บอกชัดว่า "ตัวอุปกรณ์ยังอยู่ในระบบ ผังพอร์ตไม่ถูกลบ"
3. `src/components/network/campus-3d/campus-3d-map.tsx` — มือถือ/ไม่มี WebGL fallback ไปเป็น `TopologyBoard` แบบ list จริง ไม่ใช่จอว่าง/พัง เป็นการตัดสินใจเชิง perf ที่คิดมาแล้ว

## Priority Issues

**[P0] ไม่มีการป้องกัน IP ชนกันในเส้นทางเขียนข้อมูลเลย** ✅ **แก้แล้ว**
- What: `updateNetworkDetail` upsert `ipAddress` โดยไม่เช็คว่าเครื่องอื่นใช้ IP นี้อยู่แล้วหรือยัง (`AssetNetworkDetail.ipAddress` ไม่มี `@unique` ใน schema)
- Why it matters: ตรงกับสถานการณ์ที่ PRODUCT.md ระบุว่าทำให้เกิด network outage จริง — จุดประสงค์ของ IPAM คือป้องกันเรื่องนี้ แต่ไม่มีอะไรบังคับตอนกรอกข้อมูลจริง
- Fix ที่ทำ: เพิ่มเช็ค IP ซ้ำก่อน upsert ใน `updateNetworkDetail` พร้อมบอกชื่อเครื่องที่ชนกันในข้อความ error

**[P1] เครื่องเดียวถูกบันทึกว่า "เสียบอยู่" มากกว่า 1 พอร์ตพร้อมกันได้** ✅ **แก้แล้ว**
- What: `NetworkPort.connectedAssetId` ไม่มีข้อจำกัดกันเครื่องเดียวกันถูกตั้งเป็นปลายทางของหลายพอร์ต
- Why it matters: ช่างที่ตามสายเชื่อ "เครื่องปลายทาง" เป็นความจริง ถ้าชี้ไปสองพอร์ตพร้อมกันเงียบๆ ความน่าเชื่อถือพังตอนที่ต้องการที่สุด
- Fix ที่ทำ: เพิ่มเช็คใน `upsertNetworkPort` ก่อนบันทึก บอกพอร์ต/สวิตช์ที่ชนกันในข้อความ error

**[P2] มุมมองผังชั้น 3D รีเซ็ตกลับ "topology" ทุกครั้งที่โหลดหน้า** ✅ **แก้แล้ว**
- What: `FloorPlanWorkspace` (`floorplan-workspace.tsx`) เริ่มต้นที่ topology เสมอเมื่อมีมากกว่า 1 อาคาร ไม่จำอาคารที่เพิ่งเลือกไว้
- Why it matters: ระหว่าง incident ที่ต้องรีบ การกดไล่ อาคาร→ชั้น ใหม่ทุกครั้งที่กลับมาหน้านี้ (เช่นจากหน้ารายละเอียดอุปกรณ์) เป็นแรงเสียดทานที่ไม่จำเป็น
- Fix ที่ทำ: จำอาคารที่เลือกไว้ใน URL query param (`?building=`) ตาม pattern `urlState` ที่ DESIGN.md กำหนดไว้แล้วสำหรับ DataTable — refresh/กลับมาแล้วยังอยู่จุดเดิม

**[P3] Tooltip บนฉาก 3D ทำงานด้วยเมาส์ hover เท่านั้น ไม่มีทาง keyboard**
- What: tooltip ที่ `campus-3d-map.tsx` เกิดจาก mouse hover event ในผืน canvas เท่านั้น ไม่มี keyboard trigger หรือ ARIA live region
- Why it matters: ความเสี่ยงต่ำวันนี้เพราะข้อมูลใน tooltip ซ้ำกับ panel รายละเอียดด้านข้างอยู่แล้ว (ไม่ใช่ข้อมูลที่หาที่อื่นไม่ได้) แต่ถ้ามีใครเพิ่มข้อมูลเฉพาะ hover ในอนาคตจะกลายเป็น a11y gap จริง
- Fix แนะนำ: เปลี่ยน `role="img"` เป็น `aria-hidden="true"` (เพราะทางโต้ตอบจริงคือปุ่มด้านข้างที่ focusable อยู่แล้ว ไม่ใช่ตัวฉาก) — **ยังไม่แก้ ผลกระทบต่ำ ยกไว้รอบหน้า**

## Persona Red Flags

**Alex (power user กลาง incident):** ต้อง context-switch ระหว่าง IPAM (ดูภาพรวม) กับหน้ารายละเอียดอุปกรณ์ (แก้ IP จริง) ซึ่งเป็นคนละหน้ากันและไม่มีอะไรเตือนเรื่องชนกัน — แก้ P0 แล้วอย่างน้อยกันไม่ให้บันทึกซ้ำได้อีก แต่ยัง 2 หน้าแยกกันอยู่เหมือนเดิม (ปรับปรุงต่อได้ในอนาคต); floorplan รีเซ็ต view ทุกครั้ง — แก้แล้ว
**Sam (accessibility-dependent):** aria-label ของฉาก 3D อ้างว่า "ใช้แผงด้านซ้ายเพื่อนำทางด้วยคีย์บอร์ด" — **ตรวจแล้วเป็นความจริง** ปุ่มด้านซ้ายเป็น `<button>` โฟกัสได้จริง ขับ state เดียวกับคลิกวัตถุ 3D ไม่ใช่คำโฆษณาเกินจริง

## Minor Observations

- `racks-view.tsx`: badge "พอร์ตเสีย" ใช้โทนสี primary/blue แทน destructive/red ทั้งที่เป็นตัวนับ fault — DESIGN.md กำหนดให้สีสถานะมาจากแหล่งเดียว จุดนี้หลุดออกนอกกฎ
- Drag-and-drop สลับพอร์ต/ย้ายอุปกรณ์ในแร็ค ไม่มีทาง keyboard เทียบเท่า — ตรงกับของค้างที่ DESIGN.md §4 (mobile overhaul) ระบุไว้แล้วว่า "การแก้ไขบนหน้าเหล่านี้ยังเป็น desktop-only" ไม่ใช่ finding ใหม่

## Questions to Consider

- IPAM มีไว้เพื่อกัน IP ชนกัน แต่การเช็คไม่เคยมีอยู่ในโค้ดเลยจนกว่ารอบนี้ — เป็นเพราะที่ผ่านมา "ทีม IT เช็คด้วยตาเอง" แล้วสมมติฐานนี้เคยพังจริงระหว่างทำงานหรือยัง?
- แผนที่แคมปัส 3D ตั้งใจไม่ theme-swap ตามระบบหลัก (มืดตลอด) — เหมาะกับสภาพแสงจริงที่ทีม IT ใช้งานจอนี้ไหม (เช่น ห้อง server สว่าง หรือ nursing station ตอนกลางวัน) หรือเป็นการตัดสินใจเพื่อความสะดวกด้าน engineering มากกว่า?
- ตอนนี้ป้องกัน "เสียบซ้ำ 2 พอร์ต" ที่จุดเขียนข้อมูลแล้ว — เคยตรวจข้อมูลเก่าที่มีอยู่แล้วในระบบไหมว่ามี pattern นี้ค้างอยู่กี่จุด?
