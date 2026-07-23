# Phase 7a — มุมมอง "แถว" ของหน้าอุปกรณ์ + แถบ "ต้องดูแล"

วันที่: 2026-07-23
หน้าเป้าหมายรอบแรก: `/assets/computers` — "คอมพิวเตอร์"
โครงสร้างรองรับทุกหมวด (รอบสองเติม config อีก 10 หมวด)

## เป้าหมาย

เพิ่มมุมมองใหม่ให้หน้ารายการอุปกรณ์ที่ **ยุบข้อมูลหลายคอลัมน์ให้อ่านจบในแถวเดียว** —
เห็นรุ่นเครื่อง, OS, EDR, ผู้ใช้, แผนก, สถานะ, ประกัน และปุ่มจัดการพร้อมกันโดยไม่ต้องเลื่อนแนวนอน
พร้อมแถบ **"ต้องดูแล"** ที่ชี้ให้เห็นทันทีว่ามีกี่เครื่องที่ต้องจัดการ และกดกรองได้เลย

## ขอบเขต

**ทำ (รอบแรก):**
- ขยาย `DataTable` ให้รองรับมุมมองทางเลือกหลายแบบ + จำมุมมองล่าสุด + ปุ่มเรียงสำหรับมุมมองที่ไม่ใช่ตาราง
- ตัวเรนเดอร์มุมมอง "แถว" ที่ขับด้วย config (ไม่รู้จักหมวดใด ๆ)
- config หมวดคอมพิวเตอร์ (`variant: "computer"`)
- แถบ "ต้องดูแล" 4 ชิป กดกรองได้ แสดงทุกมุมมอง

**ไม่ทำ (รอบสอง / นอกขอบเขต):**
- config ของอีก 10 หมวด (monitor / ups / mobile / …) — แยก spec ต่างหาก
- ไม่แตะ schema, ไม่มี migration, ไม่แก้ `getCategoryAssets`
- ไม่เขียน server action ใหม่ — การเขียนข้อมูลทั้งหมดใช้ `AssetActions` / `AssetBulkActions` ตัวเดิม
- ไม่แตะ [logs-view](../../../src/components/logs/logs-view.tsx), [pm-table](../../../src/components/pm/pm-table.tsx), [stock-table](../../../src/components/stock/stock-table.tsx) (ใช้ `DataTable` แต่ไม่ส่ง prop ใหม่)

## ข้อมูลที่ใช้ — มีครบอยู่แล้วทั้งหมด

| สิ่งที่แสดง | ฟิลด์ใน `AssetRow` |
|---|---|
| รหัสอุปกรณ์ | `assetId` |
| badge ชนิดเครื่อง | `deviceType` (จาก `computerSpecs.deviceType`) |
| ยี่ห้อ / รุ่น | `brand` + `series` |
| ชิปชื่อเครื่อง | `deviceName` |
| ชิป OS | `osLicenseType` |
| ชิป EDR | `edrInstalled` |
| ผู้ใช้งาน | `assignedEmployee.fullName` |
| แผนก | `department.name` |
| สถานะ | `status` (ใช้ `statusConfig` / `StatusBadge` เดิม) |
| วันหมดประกัน | `warrantyEnd` |

ไม่มีฟิลด์ใดที่ต้องเพิ่มใหม่

## โครงสร้าง

### แก้ `src/components/ui/data-table.tsx` — เพิ่ม 3 จุด (optional prop ล้วน)

1. **มุมมองทางเลือกหลายแบบ** แทน `cardView` เดิม

```ts
export type ViewCtx<T> = {
  visibleKeys: Set<string>;
  selected: ReadonlySet<string | number>;
  toggle: (key: string | number) => void;
  toggleAll: () => void;
  allSelected: boolean;
};

views?: { key: string; label: string; icon: ReactNode; render: (rows: T[], ctx: ViewCtx<T>) => ReactNode }[];
```

`viewMode` เปลี่ยนจาก `"table" | "grid"` เป็น `string` (`"table"` + คีย์ที่ส่งมาใน `views`)
ปุ่มสลับมุมมองใน toolbar สร้างจาก `views` (ตาราง + หนึ่งปุ่มต่อหนึ่ง view)

2. **ส่ง state การเลือกออกไปให้ตัวเรนเดอร์** ผ่าน `ViewCtx` — ปัจจุบัน `cardView` ได้แค่ `visibleKeys`
   จึงทำ checkbox ในมุมมองทางเลือกไม่ได้ · แถบ bulk เดิมของ `DataTable` ทำงานต่อได้ทันทีเพราะอ่าน `selected` ตัวเดียวกัน

3. **จำมุมมองล่าสุด + ปุ่มเรียง**
   - เก็บใน `localStorage` คีย์ `${tableId}:view` (มี `tableId` อยู่แล้วสำหรับเมนูคอลัมน์)
   - ค่าเริ่มต้นครั้งแรก = view แรกใน `views` (คือ "แถว") · ถ้าค่าที่จำไว้ไม่ตรงกับ view ที่มี → ถอยไป `"table"`
   - อ่าน `localStorage` ใน `useEffect` หลัง mount (กัน hydration mismatch) แบบเดียวกับ `requests-inbox`
   - ปุ่ม **"เรียง: …"** โผล่ใน toolbar เฉพาะเมื่อ `viewMode !== "table"` สร้างรายการจาก `columns.filter(c => c.sortable)`
     ใช้ `sortValue` ที่นิยามไว้แล้ว ไม่ต้องนิยามการเรียงซ้ำ · สลับ ขึ้น ↔ ลง ได้ · ผูกกับ `sortKey`/`sortDir` เดิม
     (ผลพลอยได้: หัวตารางในมุมมองตารางก็เรียงตามคอลัมน์เดียวกันนั้นได้อยู่แล้ว)

### ไฟล์ใหม่

```
src/components/assets/
  asset-row-view.tsx     ตัวเรนเดอร์มุมมอง "แถว": หัวตาราง + แถว + checkbox
                         ไม่มีความรู้เรื่องหมวดอุปกรณ์ อ่านจาก config ล้วน
  asset-row-config.ts    ตรรกะบริสุทธิ์: คลังกฎ CARE, ROW_CONFIG ต่อ variant, careCounts()
  asset-row-config.test.ts
  care-chips.tsx         แถบ "ต้องดูแล" — นับ + กดกรอง
```

### ไฟล์ที่แก้

```
src/components/assets/asset-list-table.tsx
  - แปลง cardView → views (การ์ด + แถว)
  - ถือ state ชิป "ต้องดูแล" แล้วกรอง data ก่อนส่งเข้า DataTable
  - เพิ่ม sortable ให้คอลัมน์ brand / department / status (เดิมมีแค่ assetId, assignedEmployee, dateAdded, warrantyEnd, price)
```

### ตะเข็บสำคัญ

แถบ "ต้องดูแล" อยู่ **นอก** `DataTable` — `AssetListTable` กรอง `data` ตามชิปที่กดก่อน
แล้วสร้าง `statusFilters` จากชุดที่กรองแล้วชุดเดียวกัน ตัวเลขบนปุ่มกรองสถานะจึงตรงกับสิ่งที่เห็นเสมอ
และไม่ต้องยุ่งกับ pipeline การกรองภายใน `DataTable` เลย

`asset-row-view` ไม่รู้จักหมวดอุปกรณ์แม้แต่นิดเดียว — เพิ่มหมวดใหม่ = เพิ่ม config ไม่ต้องแตะ component

## แถบ "ต้องดูแล"

วางเหนือ toolbar เป็นการ์ด 4 ช่อง (ตัวเลขใหญ่ + จุดสี + ป้าย) · แสดง **ทุกมุมมอง**

| ชิป | เงื่อนไข | โทนสี |
|---|---|---|
| ประกันหมดอายุ | `warrantyEnd != null && warrantyEnd < วันนี้` | แดง |
| ไม่มี EDR | `edrInstalled === false` | ส้ม |
| ยังไม่ผูกผู้ใช้ | `assignedEmployee == null` | สเลท |
| กำลังซ่อม | `status === "repair"` | เหลือง |

- กด = กรอง · กดซ้ำ = ยกเลิก · **เลือกได้ทีละอัน**
- ชิปที่นับได้ 0 → จางลงและกดไม่ได้ (ยังแสดงอยู่ เพื่อสื่อว่า "ตรวจแล้วไม่มี" ไม่ใช่ "ไม่ได้ตรวจ")
- ตัวเลขคิดจากข้อมูลทั้งหมดของหมวดนั้น (ก่อนกรอง) — ไม่ใช่เฉพาะหน้าที่แสดงอยู่
- `edrInstalled == null` (ยังไม่กรอกข้อมูล) **ไม่นับ** เป็น "ไม่มี EDR"
- `warrantyEnd == null` **ไม่นับ** เป็น "ประกันหมดอายุ" (ไม่มีข้อมูล ≠ หมดอายุ)
- ชิปเป็น `aria-pressed` toggle และมี `aria-label` เต็ม เช่น "กรองเฉพาะเครื่องที่ประกันหมดอายุ 2 รายการ"

## แถว

grid: `checkbox | ASSET ID | อุปกรณ์ | ผู้ใช้งาน / แผนก | สถานะ | ประกัน · จัดการ`

```
☐  ▍11001002        DELL OptiPlex 5000 SFF          (อ) อนุรักษณ์ วงศ์รัตนมนตรี    ● ใช้งาน      31 ต.ค. 68  [เบิก] [⋮]
   ▍ [PC]           [PC-10-02] OS OEM ⛊ EDR             บริหาร
```

- **แถบสีซ้าย** = สีตามสถานะ (`statusConfig` เดิม) เรืองแสงด้วย `shadow-[0_0_8px_currentColor]`
- **ASSET ID**: mono สี primary + badge ชนิดเครื่องจาก `config.typeBadge`
- **อุปกรณ์**: `brand` ตัวหนา + `series` ตัวบาง (ไม่มี series → `—`) · บรรทัดล่างเป็นชิปจาก `config.chips(row)`
  - หมวดคอม: ชิป `deviceName` · `OS {osLicenseType}` · `EDR` (โล่เขียว) หรือ `ไม่มี EDR` (โล่ขีดแดง)
  - ชิปที่ข้อมูลว่างถูกตัดทิ้ง ไม่แสดงชิปเปล่า
- **ผู้ใช้งาน / แผนก**: วงกลมอักษรย่อ + ชื่อ · ไม่มีผู้ใช้ → `— ยังไม่ผูกผู้ใช้` สีจาง ไม่มีวงกลม · บรรทัดล่าง = แผนก
- **สถานะ**: `StatusBadge` เดิม ไม่แก้
- **ประกัน · จัดการ**: วันหมดประกัน (แดงถ้าหมดแล้ว / `ไม่มีข้อมูล` สีจางถ้าเป็น `null`) + `<AssetActions>` ตัวเดิมทั้งดุ้น
  (เบิก / คืน / ส่งซ่อม / รับคืนจากซ่อม / แจ้งสูญหาย — ปุ่มโผล่ตามสถานะเหมือนเดิม)
- **คลิกที่แถวเปิด `/assets/item/{assetId}`** ทำด้วยปุ่มโปร่งใส `absolute inset-0` ทับทั้งแถว
  (accessible name = "เปิดรายละเอียด {assetId}") ส่วน checkbox และปุ่มจัดการวางทับด้วย `relative z-10`
  — ได้ทั้งคลิกทั้งแถวและ Tab เข้าถึงได้ โดยไม่ซ้อน `<button>` ในของที่เป็นปุ่มอยู่แล้ว
- **เลือกแล้ว** แถวเปลี่ยนพื้นหลัง · แถบ `AssetBulkActions` เดิมโผล่เอง (DataTable จัดการให้)
- หัวตารางมี checkbox "เลือกทั้งหน้า" พร้อมสถานะ indeterminate เมื่อเลือกบางส่วน

### จอเล็ก

ต่ำกว่า ~1000px grid 6 คอลัมน์แคบเกินไป → สลับไปแสดงการ์ด (`ComputerCardGrid` / `AssetCardGrid` ที่มีอยู่แล้ว) โดยอัตโนมัติ
ไม่ออกแบบ responsive ซ้อนอีกชั้น

## รูปร่าง config

```ts
type ChipTone = "neutral" | "good" | "bad";
type Chip = { label: string; tone: ChipTone };
type CareRule = { key: string; label: string; tone: "red" | "orange" | "slate" | "amber"; match: (r: AssetRow) => boolean };

type RowConfig = {
  typeBadge?: (r: AssetRow) => string | null;
  chips: (r: AssetRow) => Chip[];
  care: CareRule[];
};

/** คลังกฎที่ใช้ซ้ำได้ทุกหมวด — รอบสองหยิบจากตรงนี้ */
export const CARE: Record<"warrantyExpired" | "unassigned" | "inRepair" | "noEdr" | "batteryDue", CareRule>;

export const ROW_CONFIG: Partial<Record<Variant, RowConfig>> = {
  computer: {
    typeBadge: (r) => r.deviceType ?? null,
    chips: (r) => [ /* deviceName, OS, EDR */ ],
    care: [CARE.warrantyExpired, CARE.noEdr, CARE.unassigned, CARE.inRepair],
  },
};

export function careCounts(rows: AssetRow[], rules: CareRule[]): Record<string, number>;
```

**หมวดที่ยังไม่มี config → ปุ่ม "แถว" ไม่โผล่ และไม่มีแถบ "ต้องดูแล"** ใช้ตาราง/การ์ดเหมือนเดิมทุกประการ
ทำให้ปล่อยรอบแรกได้โดยอีก 10 หน้าไม่รู้สึกว่ามีอะไรเปลี่ยน

## ความปลอดภัยของข้อมูลเดิม

- ไม่แตะ schema · ไม่มี migration · ไม่แก้ query — `getCategoryAssets` ดึงฟิลด์ครบอยู่แล้ว
- มุมมองใหม่เป็นการแสดงผลอย่างเดียว · ไม่มีโค้ดเขียนข้อมูลใหม่แม้แต่บรรทัดเดียว
- `DataTable` ถูกใช้โดย 4 component และมีเพียง `asset-list-table` ที่ส่ง `cardView`
  → การเปลี่ยน `cardView` เป็น `views` แก้ที่จุดเรียกใช้จุดเดียว อีก 3 ตัวไม่รับรู้
- เมนู "คอลัมน์" ที่จำไว้ใน `localStorage` ใช้คีย์เดิม ไม่ถูกล้าง

## ทดสอบ

`asset-row-config.ts` เป็นตรรกะบริสุทธิ์ → `asset-row-config.test.ts` (รันด้วย `npm test` เดิม):
- `CARE.warrantyExpired`: `null` → ไม่นับ · วันในอดีต → นับ · วันนี้ → ไม่นับ · อนาคต → ไม่นับ
- `CARE.noEdr`: `false` → นับ · `true` → ไม่นับ · `null` → ไม่นับ
- `CARE.unassigned` / `CARE.inRepair`
- `careCounts()` นับครบทุกกฎในชุดเดียว
- `ROW_CONFIG.computer.chips()`: ข้อมูลครบ → 3 ชิป · `deviceName`/`osLicenseType` ว่าง → ตัดทิ้ง · `edrInstalled === null` → ไม่มีชิป EDR

UI (สลับมุมมอง, จำค่าใน localStorage, checkbox + bulk, ปุ่มเรียง, light/dark, จอเล็ก) ตรวจด้วยมือในเบราว์เซอร์

## เกณฑ์ว่าเสร็จ

1. `npm test` และ `npm run lint` ผ่าน · `npx tsc --noEmit` ไม่มี error
2. หน้าคอมพิวเตอร์มีปุ่มสลับ 3 มุมมอง: ตาราง / แถว / การ์ด · ครั้งแรกเข้ามาอยู่ที่ "แถว"
3. สลับมุมมองแล้วรีเฟรชหน้า → ยังอยู่มุมมองเดิม
4. มุมมองแถวแสดงครบตามโครงข้างต้น ทั้งธีม light และ dark
5. แถบ "ต้องดูแล" ตัวเลขถูกต้อง · กดแล้วกรองได้ · กดซ้ำยกเลิกได้ · ชิปที่เป็น 0 กดไม่ได้
6. เลือกหลายแถวในมุมมองแถว → แถบ bulk เดิมทำงาน
7. ปุ่ม "เรียง" ในมุมมองแถวเรียงได้ทุกตัวเลือก สลับขึ้น/ลงได้
8. ปุ่ม เบิก / คืน / ส่งซ่อม ในแถวทำงานเหมือนในตารางเดิมทุกประการ
9. คลิกแถวเปิดหน้ารายละเอียดได้ · กดปุ่มจัดการแล้วไม่เด้งไปหน้ารายละเอียด
10. หน้าอุปกรณ์อีก 10 หมวด, หน้า logs, PM, stock ทำงานเหมือนเดิมทุกประการ
