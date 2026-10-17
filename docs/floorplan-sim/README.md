# ชุดจำลองผังอาคาร 3 มิติ — จราจรและภาพ/fps (ไม่ใช่โค้ดของแอป ไม่ถูก build)

ใช้ตรวจงานในฉากแคมปัส (`src/lib/floorplan/scene/*`) ด้วยโค้ดจริงและของวางจริง ก่อน push · ผลและวิธีอ่านอยู่ใน `docs/handoff-floorplan.md` หัวข้อ 1.4.1

## วิธีเตรียม (คัดลอกไป scratchpad ก่อน ห้ามรันในรีโป)

ในรีโปตั้งชื่อเป็น `.txt` เพราะ tsconfig/eslint รวม `**/*.ts` · คัดลอกแล้วตัด `.txt` ออก จัดเป็นสองโฟลเดอร์ข้างกัน:

```
<scratchpad>/bench/   entry.ts (bench-entry) · shim.ts (bench-shim) · run.mjs (bench-run) · views.json · realdata.json · empty.js ("export {};")
<scratchpad>/sim/     entry.ts (traffic-entry) · run.mjs (traffic-run) · analyze.ts · an2.ts (traffic-group) · spots.ts · bld.ts (buildings)
```

`realdata.json` = `{ sites: [{ code, w, h, cx, cz, floors }], props: [ทั้งตาราง campus_props] }` จาก production **อ่านอย่างเดียว** — สคริปต์ชั่วคราวใน `scripts/` รันด้วย `npx tsx --env-file=.env.local` แล้วลบทิ้ง
(select `site` 111/115/123: code, buildingW/H, campusX/Z, จำนวน floorPlans · `campusProp`: id type x z rotation w d h locked fill) — **ดึงใหม่ทุกครั้งที่ผู้ใช้วางของเพิ่ม** (ผลจำลองเปลี่ยนตามของวาง)

ไฟล์ `.ts` ในสองโฟลเดอร์ import จากรีโปด้วยพาธเต็ม `C:/Users/IT/Documents/GitHub/Inventory-SEMed-IT/src/...` — รันด้วย `npx tsx` จากรากของรีโป

## จำลองจราจร — `sim/run.mjs`

`node run.mjs <วินาที>` (env: `TAG` ชื่อไฟล์ผล · `SNAPT='[t0,t1]'` เก็บภาพรวมรถ+คนทุก 0.5 วิในช่วงนั้น · `PROPS=<ไฟล์>` ใช้ของวางชุดอื่น)
- bundle `buildCampusEnv` + `buildCampusProps` + `reroute` ด้วย esbuild แล้ววน `update(t, 0.05)` ใน Chromium headless
- พิมพ์เหตุการณ์: `carHit` รถทับของ (ตรวจทั้งตัวรถด้วย `bodyClear` — เดิมสุ่ม 4 มุมพลาดเสาบาง ๆ) · `pedHit` · `carStuck20` / `pedStuck20` ค้างเกิน 20 วิ
- `waitUntil: "commit"` จำเป็น: สคริปต์ยาวเกิน 30 วิ หน้าโหลดไม่จบ

**หาว่าใครรอใคร**: `SNAPT` ช่วงก่อนค้าง → `npx tsx analyze.ts snaps.json x0 x1 z0 z1 t1 t2 …` ตัดรถ/คนทีละตัวแล้วเรียก `speedFactors`/`pedWaits` ซ้ำ ·
ถ้าไม่เจอสาเหตุเดี่ยว (คนสองคนยืนจุดเดียวกัน) ใช้ `an2.ts snaps.json <t> <carId>` ตัดทีละกลุ่ม · analyze ใช้ `CROSSWALKS` ชุดคงที่ ไม่รวม `DRIVEWAYS` ของลาน

**ตรวจจุดยืน/จุดหยุดใหม่** (คนคุยกัน คนรอที่ปั๊ม ฯลฯ): `spots.ts` (ทับของวาง/ห่างถนน) + `bld.ts` (ขอบเขตอาคาร — อาคารไม่ใช่ของวาง ตรวจด้วย `campusPositions`)

## ภาพและ fps — `bench/run.mjs`

`node run.mjs <tier 0-3> <day|night> <clear|rain> <shot|perf|both> [prefix] [view1,view2|live]`
- เรียก `mountFloorScene` + `setUltra` จริง · `shim.ts` ครอบ `render` ของ renderer วางกล้องหลัก (กล้องที่ `far === 900`) ตาม `views.json`
- env: `EXP='{"hide":["car","people"],"show":1}'` (ซ่อนชนิด / โหมดนำเสนอรอบอาคาร) · `SETTLE` มิลลิวินาทีก่อนถ่าย · `SRC=<worktree>/src` วัดโค้ดเวอร์ชันอื่น (เทียบก่อน–หลังด้วย `git worktree add`) · `live` + `NSHOT`/`GAP` ถ่ายต่อเนื่องไม่ล็อกกล้อง
- วัดกระตุกตอนกดเข้า/ออกอาคาร: `EVAL="$(cat eval-enter.js)"` (คัดลอกจาก `bench-eval-enter.js.txt`) ใช้คู่โหมด `perf` และมุมใดมุมหนึ่ง เช่น `node run.mjs 3 night rain perf x plaza`
- fps แกว่งมากเมื่อ session อื่นใช้การ์ดจอพร้อมกัน — เทียบสองเวอร์ชันให้สลับรันอย่างน้อยสองรอบ

## วัดเฟรมค้างตอนหัน/เดินกล้อง (เก็บจาก session 2569-10-16)
- `fly-views.js.txt` — วางกล้อง 11 มุม (หน้า 115, plaza, ระดับสายตา, รถ, ลาน, ป่า, ปั๊ม, ห้าง, สุนัข ฯลฯ) มุมละ 2.5 วิ คืน [ชื่อ, จำนวนเฟรม, เฟรมนานสุด ms, longtask]
- `fly-path.js.txt` — เลื่อนกล้องต่อเนื่อง 19 ช่วง ช่วงละ 1.6 วิ (เหมือนผู้ใช้หัน/เดิน) คืน [ช่วง, fps, เฟรมนานสุด, จำนวนเฟรม > 33 ms, longtask]
- ใช้กับชุดวัด (`bench-*`): สคริปต์อ่าน/เขียน `window.frames` และ `window.CAM` ที่ shim ตั้งไว้ · วางเนื้อไฟล์ใน `page.evaluate` หลังฉากพร้อม
