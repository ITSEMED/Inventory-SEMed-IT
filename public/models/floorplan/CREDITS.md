# ที่มาและสัญญาอนุญาตของโมเดล 3 มิติในโฟลเดอร์นี้

ใช้ในแผนผังอาคาร 3 มิติ (`/network/floorplan`) ผ่าน `src/lib/floorplan/scene/campus-models.ts`
ไฟล์ที่เป็น CC-BY ต้องคงเครดิตผู้ทำไว้ — ถ้าเปลี่ยนหรือเพิ่มไฟล์ ให้แก้ตารางนี้ในคอมมิตเดียวกัน

| ไฟล์ | ใช้เป็น | ชื่อโมเดล | ผู้ทำ | สัญญาอนุญาต | ที่มา |
|---|---|---|---|---|---|
| `sports-car.glb` | รถสปอร์ต (ชนิด `mustang`) | 2015 Dodge Challenger | Grzybek | CC-BY 3.0 | https://poly.pizza/m/1jB8I4t5w4 |
| `mini.glb` | รถมินิคูเปอร์ (ชนิด `mini`) | Low Poly Mini Cooper | Gilang Romadhan | CC-BY 3.0 | https://poly.pizza/m/2whNujq5rNd |
| `toyota-chr.glb` | รถบริษัท Toyota C-HR (ชนิด `chr`) | Toyota C-HR 2020 | ItsDiyor | CC-BY 4.0 | https://sketchfab.com/3d-models/toyota-c-hr-2020-bc9bf0f48e174e918a5187dd1de019f8 |
| `tata-xenon-box.glb` | รถบริษัท กระบะตู้ทึบ TATA Xenon Single Cab (ชนิด `xenon` และรถที่วิ่งรับส่งของในซอย) | — | ปั้นขึ้นเองในโปรเจกต์นี้จากรูปถ่ายคันจริง (ไม่มีโมเดลสาธารณะของรุ่นนี้) | ไม่มีสัญญาอนุญาตภายนอก | — |
| `tree-oak.glb` | ต้นไม้ (ชนิด `tree`) | tree_oak — Nature Kit | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/nature-kit |
| `tree-detailed.glb` | ต้นไม้ (ชนิด `tree`) | tree_detailed — Nature Kit | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/nature-kit |
| `tree-default.glb` | ต้นไม้ (ชนิด `tree`) | tree_default — Nature Kit | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/nature-kit |
| `forest/*.glb` (22 ไฟล์) | ไม้ใหญ่ ปาล์ม ไม้พุ่ม เฟิร์น หญ้า ขอนไม้ ตอไม้ หิน เห็ด ของชนิด `forest` (ไม้ใหญ่ใช้ `tree-*.glb` สามไฟล์ข้างบนร่วมด้วย) | ชื่อไฟล์ตรงกับชื่อในชุด Nature Kit | Kenney (www.kenney.nl) | CC0 1.0 | https://kenney.nl/assets/nature-kit |

สิ่งที่ระบบเปลี่ยนตอนแสดงผล (ไม่ได้แก้ไฟล์): สีตัวถังรถ สีของพืช ขอนไม้ และหิน ขนาดให้พอดีกับของวาง และตัดแท่นวางที่ติดมากับไฟล์รถมินิออก

ไฟล์ที่ผ่านการแปลงก่อนนำมาใช้ (แก้ไฟล์แล้ว): `toyota-chr.glb` — ตัดลายผิว (texture) ทิ้ง แบ่งชิ้นตามสีที่อ่านจากลายผิว แยกหลังคาเป็นชิ้นของตัวเอง (ทาสีดำตามคันจริง) และลดจำนวนสามเหลี่ยมจากราว 200,000 เหลือราว 12,000

CC-BY 3.0: https://creativecommons.org/licenses/by/3.0/ · CC-BY 4.0: https://creativecommons.org/licenses/by/4.0/ · CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
