# DESIGN.md — ระบบออกแบบของ Inventory SEMed IT

เอกสารนี้คือ **แหล่งอ้างอิงเดียว** ของงานหน้าตาในโปรเจกต์นี้ ค่าทุกตัวคัดมาจากโค้ดจริง
(`src/app/globals.css`, `tailwind.config.ts`) ไม่ใช่จากงานออกแบบภายนอก

> แทนที่ `UXUI.md` เดิมซึ่งอธิบายพาเลต zinc/เขียวจาก landing page คนละตัวกับแอปนี้
> ถ้าเจอเอกสารเก่าที่ขัดกับไฟล์นี้ — ไฟล์นี้ถูก

ธีมชื่อ **Nebula** โทนอวกาศ น้ำเงิน-ม่วง รองรับทั้งโหมดสว่างและมืด

---

## 1. Token สี

ทุกสีเป็น HSL แบบไม่มี `hsl()` ครอบ ใช้ผ่าน Tailwind (`bg-primary`, `text-muted-foreground`, `border-border`)
หรือใน arbitrary value ด้วย `hsl(var(--violet))`

| Token | Light | Dark | ใช้ทำอะไร |
|---|---|---|---|
| `--background` | `226 50% 96%` | `228 44% 4%` | พื้นหลังหน้า |
| `--foreground` | `230 30% 12%` | `220 40% 97%` | ตัวอักษรหลัก |
| `--card` | `0 0% 100%` | `230 34% 9%` | พื้นการ์ด |
| `--primary` | `222 90% 54%` | `222 100% 62%` | สีหลัก (น้ำเงิน) — ปุ่มหลัก/ลิงก์/สถานะ active |
| `--primary-soft` | `217 92% 62%` | `217 100% 74%` | คู่ไล่เฉดกับ primary |
| `--violet` | `257 68% 56%` | `257 72% 64%` | accent คู่กับ primary (ไล่เฉด/เรืองแสง) |
| `--warm` | `22 92% 52%` | `22 100% 60%` | accent อุ่น ใช้น้อยมาก |
| `--muted-foreground` | `228 14% 42%` | `224 22% 62%` | ข้อความรอง/ป้ายกำกับ |
| `--border` | `224 32% 87%` | `226 34% 18%` | เส้นขอบทั้งระบบ |
| `--destructive` | `0 72% 48%` | `0 72% 58%` | ลบ/อันตราย |
| `--radius` | `1rem` | `1rem` | ฐานความโค้ง (`rounded-lg`) |
| `--surface-alpha` | `0.7` | `0.26` | ความทึบของ `.surface` |
| `--glow-strength` | `0.2` | `0.32` | ความแรงแสงเรือง |

`--warm`, `--violet`, `--primary-soft` **ไม่ได้อยู่ใน tailwind.config** ต้องเขียน `hsl(var(--violet))` เอง

### สีสถานะ — ห้ามคิดใหม่เอง

สีบอกสถานะมาจากแหล่งกลางที่มีอยู่แล้วเท่านั้น:

| ใช้กับ | แหล่ง |
|---|---|
| สถานะอุปกรณ์ (active/spare/repair/retired/lost) | `src/lib/asset-status.ts` |
| สถานะใบซ่อม | `src/lib/repair-status.ts`, `src/lib/repair-type.ts` |
| คอลัมน์/สถานะคำร้อง (sky/amber/violet/cyan/emerald) | `ACCENT` ใน `src/app/(main)/repairs/requests/shared.ts` |
| การ์ด KPI | `STAT_TILE_ACCENTS` ใน `src/components/ui/stat-tile.tsx` |

ถ้าต้องการสีสถานะใหม่ → เพิ่มในแหล่งกลาง ไม่ใช่เขียน `text-pink-500` ในหน้า

---

## 2. ตัวอักษร

**`html { font-size: 17px }`** — ทุก `rem` คูณ 17 ไม่ใช่ 16 อย่าย่อสเกลนี้

| คลาส | ขนาด | ใช้ทำอะไร |
|---|---|---|
| `text-2xs` | 0.6875rem ≈ 11.7px | meta / badge / ป้ายกำกับเท่านั้น |
| `text-xs` | 0.75rem ≈ 12.8px | ข้อความรอง |
| `text-sm` | 0.875rem ≈ 15px | **body หลัก** (ใช้อยู่ 276 ที่) |
| `text-base` | 1rem ≈ 17px | หัวข้อย่อย |
| `text-xl` / `text-2xl` | | หัวเรื่อง / ตัวเลข KPI |

ฟอนต์: `font-sans` (IBM Plex Thai) เป็นค่าเริ่มต้น · `font-manrope` สำหรับ**หัวเรื่องและตัวเลข** · `font-mono` สำหรับรหัส (asset ID, เลขคำร้อง)

---

## 3. เลือกใช้อะไรเมื่อไหร่

| อยากได้ | ใช้ |
|---|---|
| เปลือกหน้า (หัวเรื่อง + กรอบเนื้อหา) | `<PageShell title subtitle>` — `src/components/layout/page-shell.tsx` |
| การ์ดหัวข้อในหน้า | `<SectionCard title icon actions>` — `src/components/ui/section-card.tsx` |
| ไม่มีข้อมูล / ค้นไม่เจอ | `<EmptyState icon title description action>` — `src/components/ui/empty-state.tsx` |
| ตาราง | `<DataTable>` — `src/components/ui/data-table.tsx` (ดูข้อ 5) |
| การ์ด KPI ตัวเลข | `<StatTile>` + `STAT_TILE_ACCENTS` |
| ชิปกรอง | คลาส `.neb-pill` + `.neb-pill-active` |
| ปุ่มใน toolbar | คลาส `.neb-toolbar-btn` |
| หัวข้อมีขีดสีนำหน้า | คลาส `.section-title` |
| การ์ดเด่น (gradient + blur + ดาว) | คลาส `.surface` |
| การ์ดเนื้อหาธรรมดา | `<Card>` |
| ฟอร์ม | `<Field>` ครอบเสมอ (จัดการ label/aria/description ให้) |

`.surface` แพงกว่า `<Card>` (backdrop-blur + ชั้นดาว) ใช้กับของที่ต้องเด่นจริง ไม่ใช่ทุกกล่อง

---

## 4. เลย์เอาต์และระยะห่าง

```tsx
<PageShell title="ชื่อหน้า" subtitle="คำอธิบายสั้น">
  {/* บล็อกเนื้อหา ห่างกันด้วย space-y-4 ของ PageShell */}
</PageShell>
```

| ระยะ | ค่า |
|---|---|
| ขอบนอกเนื้อหา | `p-6` |
| ระหว่างบล็อกใหญ่ | `space-y-4` |
| ใน `SectionCard` | `p-5` |
| ระหว่าง field ในฟอร์ม | `space-y-3` |

**Responsive** — sidebar กว้าง `16rem` = 272px ที่ root 17px ดังนั้น
พื้นที่เนื้อหา ≈ ความกว้างจอ − 272 − 48 (`p-6`) แต่ media query ของ Tailwind วัดจาก**ความกว้างจอ**
เวลาตั้ง breakpoint ต้องคิดจากพื้นที่จริงเสมอ ไม่ใช่จากตัวเลข breakpoint ตรง ๆ

ต้องดูได้ที่ **1280 / 1440 / 1920px** และไม่มี horizontal scroll ที่ 375px สำหรับหน้าสาธารณะ

---

## 5. ตาราง

**ใช้ `DataTable` เสมอ** ได้ฟรีทั้งหมด: ค้นหา · เรียง · แบ่งหน้า · ซ่อนคอลัมน์ (จำใน localStorage) ·
กรองรายคอลัมน์ · ชิปกรองสถานะ · เลือกหลายแถว + bulk action · ส่งออก Excel · สถานะว่าง · มุมมองทางเลือก

ถ้า**จำเป็นจริง ๆ** ต้องเขียน CSS grid เอง:

> **ทุก track ต้องเป็น `minmax(0, …)` ห้ามเขียน `1fr` เปล่า ๆ**
> เพราะ `1fr` = `minmax(auto, 1fr)` ซึ่งมีพื้นล่างเป็น `min-content` แปลว่าคอลัมน์หดได้แค่ถึง
> คำที่ยาวที่สุดในนั้นแล้วหยุด ส่วนเกินจะไปวาดทับเซลล์ข้าง ๆ (grid ไม่ clip ให้)
> ใช้ `minmax(<px>, …)` เฉพาะคอลัมน์ที่แคบกว่านั้นแล้วใช้งานไม่ได้จริง (รหัสอ้างอิง, dropdown, แถบ)

และต้องมี `overflow-hidden` ที่แถว เพื่อว่าถ้ามีอะไรล้นในอนาคตมันจะถูกตัด ไม่ใช่ไปทับเซลล์อื่น

---

## 6. ข้อบังคับ (ไม่ใช่คำแนะนำ)

- ปุ่มที่มีแต่ไอคอนต้องมี `aria-label` เจาะจง (`พิมพ์สติ๊กเกอร์ ${assetId}` ไม่ใช่ `พิมพ์`)
- เป้ากด ≥ 24px (มือถือ ≥ 44px)
- **ห้ามสื่อสถานะด้วยสีอย่างเดียว** ต้องมีข้อความหรือไอคอนกำกับเสมอ (คนตาบอดสีต้องอ่านออก)
- ตัวเลขที่เอามาเทียบกันใช้ `tabular-nums`
- ทุกข้อความที่ผู้ใช้กรอกได้ต้อง `truncate` หรือ `line-clamp-*` และกล่องแม่ต้องมี `min-w-0`
  (flex/grid item มี `min-width: auto` โดยปริยาย — ไม่ใส่ `min-w-0` แล้ว `truncate` จะไม่ทำงาน)
- **ป้ายที่แอดมินตั้งเองได้** (สถานะ/ความเร่งด่วน จาก `useTicketLabels()`) ยาวได้ไม่จำกัด
  ห้ามออกแบบกล่องความกว้างตายตัวรอบมัน และห้าม hardcode คำ
- รหัส/ตัวย่อใส่ `translate="no"` กันเบราว์เซอร์แปลอัตโนมัติจนเพี้ยน
- ทุกอย่างต้องใช้งานด้วยคีย์บอร์ดได้ และเห็น focus ring ชัด
- ค่าที่คำนวณจากเวลาปัจจุบันห้ามเรียก `Date.now()` ตอน render (hydration mismatch)
  ให้รับ `nowMs` เข้ามา หรือเซ็ตหลัง mount

---

## 7. ตรวจงานก่อนส่ง

1. `npx tsc --noEmit`
2. ดูหน้าจริงที่ 1280 / 1440 / 1920px — ไม่มี horizontal scroll ไม่มีเซลล์ทับกัน
3. ทดสอบด้วยข้อมูลยาวผิดปกติ (ชื่อคน/สถานที่/ป้ายสถานะ) และข้อมูลว่าง
4. เปิด console ต้องไม่มี hydration warning
5. Tab ไล่ทั้งหน้าได้ครบ

**อย่ารัน `npm run build` ขณะ `next dev` ทำงานอยู่** — `.next` จะพังจน route 404 ทั้งหมด

### ให้ AI ตรวจหน้าที่ต้องล็อกอินเองได้ (แนะนำให้ตั้งครั้งเดียว)

ตอนนี้ AI เข้าได้แต่หน้าสาธารณะ (`/pm/[token]`, `/report-issue`, `/track`) หน้าที่เหลือต้องล็อกอิน
จึงตรวจหน้าตาเองไม่ได้ — เป็นสาเหตุที่บั๊กหน้าตาต้องรอคนมาเจอ

แก้ครั้งเดียวจบ: ล็อกอินหนึ่งครั้งแล้วเซฟ session ของ Playwright ไว้

```bash
npx playwright open --save-storage=.auth/state.json http://localhost:3000/login
# ล็อกอินในหน้าต่างที่เปิดขึ้นมา แล้วปิด
echo ".auth/" >> .gitignore
```

จากนั้นสคริปต์ตรวจหน้าตาใช้ `browser.newContext({ storageState: ".auth/state.json" })` ได้เลย

> `.auth/state.json` มี session token ของบัญชีจริง **ห้าม commit** และควรลบเมื่อไม่ใช้
