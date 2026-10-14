# ต้นแบบโหมด Ultra (ขั้นที่ 1) — ชุดเรนเดอร์และวัด fps

ไม่ใช่โค้ดของแอป ไม่ถูก build · ใช้ทำภาพเทียบ https://claude.ai/artifact/Q3bzCe6mR8GaGy8Ypcd8MX (`docs/mockups/floorplan-ultra-nx.*`)
อ่านสรุปผลและสิ่งที่เรียนรู้ใน `docs/handoff-floorplan-ultra.md` ก่อน

## วิธีรัน (คัดลอกทั้งโฟลเดอร์ไปไว้ใน scratchpad ก่อน ห้ามรันในรีโป · เปลี่ยน `*.ts.txt` กลับเป็น `.ts` — ในรีโปตั้งเป็น .txt เพราะ tsconfig รวม `**/*.ts`)

1. ลายผิว CC0 (ambientCG, 1K JPG) ลง `tex/<ชื่อ>/`:
   `curl -L -o X.zip "https://ambientcg.com/get?file=<ชื่อ>_1K-JPG.zip"` แล้ว unzip — ชื่อ: Asphalt025C Plaster001 Concrete034 Grass004 Bricks076A RoofingTiles013A PavingStones130
2. ท้องฟ้า CC0 (Poly Haven) ลง `tex/<ชื่อ>_1k.hdr`: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/<ชื่อ>_1k.hdr`
   — kloofendal_48d_partly_cloudy_puresky (กลางวัน) · overcast_soil_puresky (ฝน) · satara_night (กลางคืน)
3. `realdata.json` = อาคาร + `campus_props` จาก production แบบอ่านอย่างเดียว ({ sites: [{code,w,h,cx,cz,floors}], props: [...] })
4. `node ultra.mjs <ระดับ 0-3> <day|night> <clear|rain> <shot|perf|both>` — เปิด Chromium แบบมีหน้าต่าง ไม่จำกัดเฟรม 1920×1080 ผลอยู่ `shots/`
   ชุดเต็ม: `bash runall.sh` · แปลงภาพ + ใส่ตัวเลขลงหน้าเทียบ: `python prep.py <ไฟล์ html ที่ประกอบแล้ว>`

## ไฟล์

- `three-shim.ts` — แทน `"three"` ทั้งบันเดิล (esbuild plugin): ระดับ > 0 เปลี่ยน `MeshLambertMaterial` เป็น PBR + ลายผิว triplanar (ไม่ต้องมี UV) จับคู่จากสีในโค้ดฉาก, ลดแสง Hemisphere, ลดวงไฟถนน, ครอบ `renderer.render`
- `ultra-entry.ts` — เรียก `mountFloorScene` จริง แล้วใส่ท้องฟ้า (HDR ตัดดวงอาทิตย์ออก) tone mapping Neutral เงา 4K AO bloom และภาพสะท้อนพื้นเปียก
- ตัวแปรช่วยดีบัก (ตั้งผ่าน env ของ `ultra.mjs`): `NOAO` `NOBLOOM` `AODBG` `KEEPSHADOW` `ENVI` `REFLDBG` `DUMPREFL`
