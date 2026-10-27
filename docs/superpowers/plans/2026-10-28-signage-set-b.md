# จอประชาสัมพันธ์ ชุด B — สไลด์ข้อความ + ตัวแก้ไข + ประกาศด่วน Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** เพิ่มสื่อชนิด "ข้อความ" ที่ทีวีวาดเองจากเอกสาร JSON (สร้างในตัวแก้ไขแบบชั้นเต็มจอ) และ "ประกาศด่วน" ที่ทับทุกอย่างบนจอปลายทางตามช่วงเวลา

**Architecture:** เอกสารสไลด์ (`SlideDoc`) เป็น JSON ที่ตรวจรูปแบบฝั่ง server แล้วเก็บใน `SignageMedia.doc` · พื้นหลังแบบ template อ้างด้วยชื่อ CSS อยู่ในโค้ด ไม่เก็บ CSS จาก client · ตัววาดตัวเดียว (`SlideCanvas`) ใช้ทั้งตัวแก้ไข ภาพย่อหลังบ้าน และหน้าเล่น `/tv` วาดที่ขนาดอ้างอิง 1920×1080 / 1080×1920 แล้ว `transform: scale()` · ประกาศด่วนเป็นตารางใหม่ ส่งไปใน manifest ให้หน้าเล่นตัดสินเวลาเอง (ทุก 30 วิ เหมือนตั้งเวลาฉาย)

**Tech Stack:** Next.js 16 · React 19 · Prisma (migration เขียนเอง) · Supabase Storage/Realtime · `next/font/google` (ฝังฟอนต์ไว้ในระบบตอน build — เสิร์ฟจาก `/_next/static/media` ผ่าน `font-src 'self'`) · `node:test`

**Spec:** หัวข้อ "⏭ งานถัดไป: ชุด B" ใน `docs/handoff-signage.md` (ข้อที่ผู้ใช้ตัดสินแล้ว + แนวทางลงโค้ด) · mockup ตัวแก้ไข `docs/mockups/signage-editor.src.html` (ตรรกะ `TXT`/`IMGL`/`TEMPLATES`/`layerHtml`/`bgCss` บรรทัด 153–282 คือต้นแบบ) · mockup หน้าต่างลงสื่อข้อความ + ประกาศด่วน `docs/mockups/signage-broadcast.src.html`

## Global Constraints

- ฐานข้อมูลมีชุดเดียวคือ production — เขียน `migration.sql` เอง แล้ว `npx prisma migrate deploy` (ห้าม `migrate dev`/`db push`) · ตารางใหม่ต้องเข้า `src/lib/backup-tables.ts`
- ทุก server action: `requireCap("signage:create|update")` + `logAudit` · แก้ข้อมูลแล้วเรียก `publish()` เดิมใน `src/lib/actions/signage.ts` (ทำ `updateTag` ก่อน `scheduleRefresh("signage")`)
- ไฟล์ `"use server"` export เฉพาะ action · ค่าที่ผ่าน `unstable_cache` ห้ามมี `Date`
- **ห้ามเก็บ CSS ดิบจาก client** — สีเป็น hex `#rrggbb` หรือ `#rrggbbaa` เท่านั้น ฟอนต์ต้องอยู่ในรายการ 6 ฟอนต์ พื้นหลังแบบ template อ้างด้วยคีย์
- ฟอนต์ 6 แบบ: Noto Sans Thai, Noto Serif Thai, Sarabun, Kanit, Prompt, Mitr · โหลดเฉพาะหน้า `/tv` และตัวแก้ไข (ไม่ใส่ใน root layout — preload จะติดทุกหน้า ดูคอมเมนต์ `src/lib/fonts-display.ts`)
- ขนาดอ้างอิง: จอนอน 1920×1080 · จอตั้ง 1080×1920 · ตำแหน่งชั้นเก็บแยก `land`/`port` · รูปแบบอื่นของชั้นใช้ร่วมกัน
- รูปในสไลด์อัปโหลดด้วย `createMediaUploadTicket` เดิม (อยู่ใต้ `signage/media/`) และต้องนับเป็น "ใช้อยู่" ในงานรายวันและถูกลบตามสื่อ
- ลำดับความสำคัญบนจอ: ประกาศด่วน > โหมดแขก (override) > รายการปกติ · ประกาศด่วนขึ้นแม้นอกเวลาเปิดจอ
- ธีม nx ตัวย่อ `nxsn-` · ปุ่ม ≥44px · ตัวอักษร ≥12.5px · หน้าต่างใช้ `NX_DLG` · ปุ่ม "ประกาศด่วน…" ขอบแดง อยู่ข้าง "ลงสื่อใหม่"
- ก่อน commit: `npx tsc --noEmit` + `npm test` + `TZ=UTC npm test` ผ่าน · commit ด้วย `git add -- <ไฟล์>` แล้ว `git commit --only -- <ไฟล์>` · ห้าม `git add -A` · **ห้าม amend**
- การเปลี่ยน CSP หรือทรัพยากรที่ `/tv` โหลด: เปิด `/tv` บน production ดู console ก่อนบอกว่าเสร็จ

## Review Focus

1. **เอกสารจาก client ที่จงใจทำเสีย** (สีเป็น `red;background:url(...)`, ฟอนต์ชื่อแปลก, path `../`, 10,000 ชั้น, ข้อความ 1 MB) → server ปฏิเสธพร้อมข้อความไทย ไม่เขียน DB (Task 1 เทสต์ `parseSlideDoc`/`validateSlideDoc`)
2. **รูปในสไลด์หายจาก Storage** → manifest ตัดเฉพาะชั้นรูปนั้น (ไม่ทำทั้ง manifest 503 และไม่ทิ้งสไลด์) หน้าเล่นวาดสไลด์ที่เหลือ (Task 4 เทสต์ `signDocAssets`)
3. **ทีวีออฟไลน์ระหว่างประกาศด่วนมีผล** → ประกาศเริ่ม/จบตามเวลาจาก manifest ที่แคชไว้ ไม่ค้างแดงหลังหมดเวลา (Task 6 เทสต์ `activeBroadcast` กับ `endsAt` ผ่านไปแล้ว)
4. **ประกาศแบบ "จนกว่าจะกดปิด" ข้ามวัน/ข้ามรีโหลดตี 3** → ยังขึ้นต่อจนกดปิด (Task 5 เทสต์ manifest ส่งประกาศ `endsAt=null` ทุกวัน)
5. **แก้สื่อข้อความแล้วเอารูปออก** → รูปเก่าถูกลบจาก Storage แต่รูปที่ยังใช้อยู่ไม่ถูกลบ (Task 3 เทสต์ `oldPathsToDelete` กับ `docPaths`)

---

### Task 1: โครงข้อมูลสไลด์ + ตรวจรูปแบบ + template

**Files:**
- Create: `src/lib/signage/slide-doc.pure.ts`, `src/lib/signage/slide-templates.pure.ts`
- Test: `src/lib/signage/slide-doc.pure.test.ts`

**Interfaces:**
- Produces:
  - `type Ori = "land" | "port"` · `const SLIDE_REF: Record<Ori, [number, number]> = { land: [1920, 1080], port: [1080, 1920] }`
  - `const SLIDE_FONTS = ["Noto Sans Thai", "Noto Serif Thai", "Sarabun", "Kanit", "Prompt", "Mitr"] as const` · `type SlideFont`
  - `type Pos = { x: number; y: number; w: number; r: number }`
  - `type Stroke = { on: boolean; w: number; color: string }` · `type Shadow = { on: boolean; x: number; y: number; blur: number; alpha: number; color: string }` · `type TextBox = { on: boolean; color: string; alpha: number; radius: number; pad: number }`
  - `type TextLayer = { id: number; type: "text"; name: string; hidden: boolean; locked: boolean; text: string; font: SlideFont; size: number; weight: number; italic: boolean; underline: boolean; align: "left" | "center" | "right" | "justify"; lh: number; ls: number; color: string; opacity: number; stroke: Stroke; shadow: Shadow; box: TextBox; land: Pos; port: Pos }`
  - `type ImageSrc = { builtin: "semed-logo" } | { path: string } | null` (null = ช่องว่างรอใส่รูป — ตัวแก้ไขวาดกรอบเส้นประ ทีวีไม่วาด)
  - `type ImageLayer = { id; type: "image"; name; hidden; locked; src: ImageSrc; opacity; stroke; shadow; land: Pos; port: Pos }`
  - `type SlideBg = { kind: "tpl" } | { kind: "solid"; c1: string } | { kind: "grad"; c1: string; c2: string; angle: number } | { kind: "img"; path: string }`
  - `type SlideDoc = { v: 1; tpl: TemplateKey; bg: SlideBg; layers: (TextLayer | ImageLayer)[] }`
  - `parseSlideDoc(raw: unknown): SlideDoc | null` — คัดเฉพาะฟิลด์ที่รู้จัก (ทิ้งฟิลด์แปลกปลอม) ค่าที่ขาดเติมค่าเริ่มต้นแบบ `TXT()`/`IMGL()` ใน mockup · รูปแบบผิดโครง = null
  - `validateSlideDoc(doc: SlideDoc): string | null` — ข้อความไทยข้อแรกที่ผิด
  - `docPaths(doc: SlideDoc | null): string[]` — path ใน Storage ทั้งหมด (รูปชั้น + พื้นหลังรูป) ไม่ซ้ำ
  - `docSummary(doc: SlideDoc): string` — ข้อความชั้นแรกที่ไม่ว่าง ตัด 60 ตัวอักษร (ใช้ตั้งชื่อสื่ออัตโนมัติ)
  - `TEMPLATE_KEYS = ["notice", "urgent", "closed", "welcome", "hours", "health", "guest"] as const` · `type TemplateKey`
  - `TEMPLATES: Record<TemplateKey, { name: string; bgCss: string }>` (CSS พื้นหลังคัดลอกจาก mockup ตรง ๆ — `62vmin` แทนด้วย token `{{SW}}` ให้ตัววาดแทนเป็นพิกเซล)
  - `templateDoc(k: TemplateKey): SlideDoc` — ชั้นและตำแหน่งตาม `TEMPLATES` ใน mockup (รวมกล่องพื้นหลังของป้ายใน `health`/`urgent` จาก `tplDoc`) · id ชั้นเริ่ม 1 · โลโก้รพ. = `{ builtin: "semed-logo" }` · โลโก้ลูกค้าใน `guest` = `src: null`
  - `nextLayerId(doc: SlideDoc): number`

- [ ] **Step 1: เขียนเทสต์ที่ล้ม** ใน `slide-doc.pure.test.ts`:
  - `templateDoc` ทุกคีย์ผ่าน `validateSlideDoc` (คืน null) และ `parseSlideDoc(JSON.parse(JSON.stringify(doc)))` ได้ค่าเท่าเดิม (`deepStrictEqual`)
  - `parseSlideDoc` ทิ้งฟิลด์ที่ไม่รู้จัก: ชั้นที่มี `{ ..., style: "x" }` แล้วผลลัพธ์ไม่มี `style`
  - `parseSlideDoc("x")`, `parseSlideDoc({ v: 2 })`, `parseSlideDoc({ v: 1, layers: "a" })` → `null`
  - `validateSlideDoc` คืนข้อความ (ไม่ใช่ null) เมื่อ: สี `"red"` · สี `"#fff;x"` · ฟอนต์ `"Comic Sans"` · ชั้น 41 ชั้น · ข้อความ 2,001 ตัวอักษร · `size` 7 หรือ 601 · `w` 19 · `x` 6001 · `weight` 450 · `opacity` 101 · path `"signage/media/../x.png"` · path `"other/x.png"` · path นามสกุล `.mp4` · `angle` 361 · `tpl` ที่ไม่อยู่ใน `TEMPLATE_KEYS`
  - `docPaths` คืน path รูปชั้นและพื้นหลังรูปโดยไม่ซ้ำ ไม่รวม `builtin`/`null`
- [ ] **Step 2:** `npx tsx --test src/lib/signage/slide-doc.pure.test.ts` → FAIL (ไม่พบโมดูล)
- [ ] **Step 3: เขียนโค้ด** ตาม Interfaces · ขอบเขตค่า: ชั้น ≤40 · `text` ≤2000 · `name` ≤60 · `size` 8–600 · `weight` 100–900 ทีละ 100 · `lh` 0.8–3 · `ls` -20–100 · `opacity`/`alpha` 0–100 · `x`,`y` -4000–6000 · `w` 20–4000 · `r` -360–360 · `stroke.w` 0–40 · `shadow.blur` 0–200 · `shadow.x/y` -200–200 · `box.radius` 0–999 · `box.pad` 0–200 · สี `/^#[0-9a-f]{6}([0-9a-f]{2})?$/i` · path ผ่าน `isSafeStoragePath(p, "signage/media/")` และลงท้าย `.jpg|.jpeg|.png`
- [ ] **Step 4:** รันเทสต์ซ้ำ → PASS
- [ ] **Step 5: Commit** `feat(signage): โครงเอกสารสไลด์ข้อความ + ตรวจรูปแบบ + template 7 แบบ`

### Task 2: ตัววาดสไลด์ + ฟอนต์

**Files:**
- Create: `src/lib/signage/slide-render.pure.ts`, `src/components/signage/slide-canvas.tsx`, `src/lib/signage/slide-fonts.ts`
- Test: `src/lib/signage/slide-render.pure.test.ts`

**Interfaces:**
- Consumes: Task 1 ทั้งหมด
- Produces:
  - `type AssetResolver = (src: { builtin: "semed-logo" } | { path: string }) => string | null` (null = วาดไม่ได้ ข้ามชั้นนั้น)
  - `rgba(hex: string, alphaPct?: number): string` — แบบเดียวกับ mockup
  - `bgCss(doc: SlideDoc, ori: Ori, resolve: AssetResolver): string` — `tpl` → `TEMPLATES[doc.tpl].bgCss` แทน `{{SW}}` ด้วย `Math.round(min(SLIDE_REF[ori]) * .62)px` · `img` → `url("…") center / cover no-repeat` (resolve ได้ null = สีพื้น `#000`)
  - `layerBoxStyle(l, ori): CSSProperties` · `textStyle(l: TextLayer): CSSProperties` · `textBoxStyle(l: TextLayer): CSSProperties` · `strokeStyle(l: TextLayer): CSSProperties` · `imageFilter(l: ImageLayer): string | undefined` — ตรงกับ `layerHtml` ใน mockup (เส้นขอบรูป = drop-shadow 8 ทิศ, เส้นขอบตัวอักษร = ชั้นซ้อนใต้ `-webkit-text-stroke` หนา×2)
  - `fontFamily(f: SlideFont): string` — คืน `var(--sf-<slug>), '<ชื่อ>', sans-serif`
  - `<SlideCanvas doc ori resolve scale? editing? onLayerPointerDown? />` — client-safe ไม่มี hook state วาด div ขนาด `SLIDE_REF[ori]` ที่ `transform: scale(scale ?? 1)` origin มุมบนซ้าย · `editing` = วาดกรอบเส้นประให้ `src: null` และใส่ `data-id` ทุกชั้น · ชั้น `hidden` ไม่วาด
  - `slideFontClass: string` จาก `slide-fonts.ts` — `next/font/google` 6 ตัว `subsets: ["thai", "latin"]`, `display: "swap"`, `preload: false`, `variable: "--sf-<slug>"` · น้ำหนัก: Noto Sans Thai/Noto Serif Thai/Kanit/Prompt 400–800, Sarabun 400–800, Mitr 400–700 (ใช้น้ำหนักที่ฟอนต์มีจริง)
  - `useSlideScale(ref, ori): number` (ใน `slide-canvas.tsx`) — ResizeObserver คำนวณสเกลพอดีกล่อง

- [ ] **Step 1: เทสต์ที่ล้ม:** `bgCss(templateDoc("guest"), "land", r)` มี `"670px 670px"` และไม่มี `{{SW}}` · จอตั้งก็ได้ `670px` · `bgCss` ของ `{kind:"grad", c1:"#000000", c2:"#ffffff", angle:90}` = `"linear-gradient(90deg, #000000, #ffffff)"` · `rgba("#ff000080", 50)` = `"rgb(255 0 0 / 0.25…)"` (ตรวจด้วย regex) · `imageFilter` เมื่อ `stroke.on` มี `drop-shadow(` 8 ครั้ง · `layerBoxStyle(l,"port")` ใช้ค่าจาก `l.port` · `fontFamily("Noto Serif Thai")` มี `--sf-noto-serif-thai`
- [ ] **Step 2:** รันเทสต์ → FAIL
- [ ] **Step 3:** เขียน `slide-render.pure.ts` แล้ว `slide-canvas.tsx`, `slide-fonts.ts`
- [ ] **Step 4:** รันเทสต์ → PASS · `npx tsc --noEmit` ผ่าน
- [ ] **Step 5: Commit** `feat(signage): ตัววาดสไลด์ตัวเดียว (SlideCanvas) + ฟอนต์ไทย 6 แบบฝังในระบบ`

### Task 3: สื่อชนิด "text" ในฐานข้อมูลและ action

**Files:**
- Create: `prisma/migrations/20261028140000_signage_media_doc/migration.sql`
- Modify: `prisma/schema.prisma` (`SignageMedia`: คอมเมนต์ `kind` = `file | web | text`, เพิ่ม `doc Json?` — `/// เอกสารสไลด์ข้อความ (slide-doc.pure.ts) — เฉพาะ kind=text`)
- Modify: `src/lib/signage/signage-validate.ts` (`MediaInputLike.kind` เพิ่ม `"text"` + `doc?: unknown`; `validateMediaInput` สำหรับ text: `doc` ต้อง `parseSlideDoc` ได้และ `validateSlideDoc` ผ่าน → ไม่งั้น `e.doc` · `durationSec` บังคับ 1–3600 → `e.durationSec`; `oldPathsToDelete` รับ `docPaths?: string[]` ในทั้งสองฝั่ง)
- Modify: `src/lib/signage/signage.pure.ts` (`MediaLite.kind` เพิ่ม `"text"` — `targetsScreen` ปฏิบัติแบบเว็บ: ขึ้นได้ทุกแนว) · `signage-server.pure.ts` `toMediaLite` (text → `hasLand/hasPort = true`)
- Modify: `src/lib/actions/signage.ts` (`prepareMedia`: text → ไม่มี land/port/thumb, `doc` = ผลของ `parseSlideDoc`, repeatCount 1; `updateMedia`/`deleteMedia` ลบ `docPaths` ที่ไม่ใช้แล้ว; `select` เพิ่ม `doc`)
- Modify: `src/lib/signage/signage-daily.ts` (ไฟล์ที่ใช้อยู่ + ลบตอนหมดอายุ รวม `docPaths(parseSlideDoc(m.doc))`; ตอน soft delete หมดอายุตั้ง `doc: Prisma.DbNull`)
- Modify: ที่ลบถาวรจากถังขยะของ `signage_media` (หาด้วย `grep -rn "thumbPath" src/lib --include=*.ts`) ให้ลบ `docPaths` ด้วย
- Modify: `src/lib/signage/signage-load.ts` (`SignageMediaRow.kind` เพิ่ม `"text"`, ส่ง `doc` + `docUrls: Record<string,string>` ที่เซ็นแล้ว สำหรับวาดภาพย่อ)
- Test: `src/lib/signage/signage-validate.test.ts`, `src/lib/signage/signage.pure.test.ts`

**Interfaces:**
- Consumes: `parseSlideDoc`, `validateSlideDoc`, `docPaths`
- Produces: `MediaInput` รับ `{ kind: "text", doc: SlideDoc, durationSec: number, ...ช่องร่วมเดิม }` · `SignageMediaRow` มี `doc: SlideDoc | null; docUrls: Record<string, string>`

- [ ] **Step 1: เทสต์ที่ล้ม:** `validateMediaInput({kind:"text", doc: templateDoc("notice"), durationSec: 15, ...})` = `{}` · ไม่มี doc → มี `doc` · `durationSec: null` → มี `durationSec` · `oldPathsToDelete({...,docPaths:["a.png","b.png"]},{...,docPaths:["b.png"]})` = `["a.png"]` · `mediaForScreen` ส่งสื่อ text ให้จอ `port_right` ได้
- [ ] **Step 2:** รันเทสต์ → FAIL
- [ ] **Step 3:** เขียน migration (`ALTER TABLE "signage_media" ADD COLUMN "doc" JSONB;`) + schema + โค้ดตามรายการ Files · `npx prisma generate` (ปิด dev server ก่อน)
- [ ] **Step 4:** เทสต์ → PASS · `tsc` ผ่าน
- [ ] **Step 5:** ถามผู้ใช้ก่อน แล้วรัน `npx prisma migrate deploy`
- [ ] **Step 6: Commit** `feat(signage): สื่อชนิดข้อความ (doc JSON) — ตรวจฝั่ง server + ลบรูปตามสื่อ`

### Task 4: manifest + หน้าเล่นวาดสไลด์

**Files:**
- Modify: `src/lib/signage/signage-server.pure.ts` (`ManifestItemBase.kind` เพิ่ม `"text"` + `doc: SlideDoc | null`; `toManifestItemBase` text → `path: null, doc`)
- Modify: `src/lib/signage/signage-server.ts` (เซ็น `docPaths` ของทุกชิ้น text รวมใน batch เดียว; `ManifestItem` เพิ่ม `doc` + `assets: Record<string, string>`)
- Modify: `src/lib/signage/tv-player.pure.ts` (`cachePaths` รวม path ใน `assets` ของ text; `playlistSignature` รวม `JSON.stringify(doc)`)
- Modify: `src/app/tv/tv-player.tsx`, `src/app/tv/page.tsx`, `src/app/tv/tv-player.css`
- Test: `src/lib/signage/signage-server.test.ts`, `src/lib/signage/tv-player.pure.test.ts`

**Interfaces:**
- Consumes: `SlideCanvas`, `slideFontClass`, `docPaths`
- Produces: `signDocAssets(doc: SlideDoc, signed: Record<string,string>): { doc: SlideDoc; assets: Record<string,string> }` (pure) — ชั้นรูปที่ path ไม่มีใน `signed` ถูกตัดออก; พื้นหลังรูปที่เซ็นไม่ได้ → `{kind:"solid", c1:"#000000"}` · ชิ้น text ไม่นับใน `missingSignedPaths`

- [ ] **Step 1: เทสต์ที่ล้ม:** `signDocAssets` ตัดชั้นรูปที่หาย คงชั้นข้อความ · `toManifestItemBase` ของ text บนจอตั้งได้ `kind:"text", path:null` · `cachePaths` คืน path ใน assets ของชิ้น text · `playlistSignature` เปลี่ยนเมื่อข้อความใน doc เปลี่ยน
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด · หน้าเล่น: `View` เพิ่ม `"text"` วาด `<SlideCanvas>` ใน `div.tvp-slide` ด้วย state `slide` (`{doc, ori}`) สเกลจากขนาด stage · `resolve` ใช้ object URL จากแคช (`ensure(path, url)` ก่อนแสดง ไม่ได้ = URL เซ็น) และ `builtin` → `/semed-logo.png` · ตั้งเวลาไปชิ้นถัดไปตาม `durationSec` แบบรูป · ห่อ root ด้วย `slideFontClass`
- [ ] **Step 4:** เทสต์ PASS · `tsc` ผ่าน
- [ ] **Step 5: Commit** `feat(signage): หน้าเล่นทีวีวาดสไลด์ข้อความ + แคชรูปในสไลด์`

### Task 5: ตัวแก้ไขสไลด์เต็มจอ + ลงสื่อชนิดข้อความ

**Files:**
- Create: `src/components/signage/slide-editor.tsx`, `src/components/signage/slide-editor-props.tsx` (แผงคุณสมบัติ + ถาดสี), `src/components/signage/slide-editor.css`, `src/lib/signage/slide-edit.pure.ts`
- Modify: `src/components/signage/signage-upload-dialog.tsx` (ชนิดสื่อเพิ่ม "ข้อความ" · เลือก template → เปิดตัวแก้ไข · ตัวอย่างทั้งสองแนวด้วย `SlideCanvas` · ระยะเวลาเริ่ม 15 วิ · ชื่อเติมจาก `docSummary` ถ้ายังไม่แตะ · ส่ง `kind:"text", doc`)
- Modify: ทุกจุดที่วาดภาพย่อสื่อ (`thumbVar`/`kindLabel` ใน `signage-shared.ts` และผู้เรียก) — สื่อ text วาด `SlideCanvas` ย่อแทนรูป, ป้ายชนิด "ข้อความ · N วิ"
- Test: `src/lib/signage/slide-edit.pure.test.ts`

**Interfaces:**
- Consumes: Task 1–2
- Produces: `<SlideEditor open doc onSave(doc) onCancel />` (portal เต็มจอผ่าน `<FullscreenPortal>`) · pure ใน `slide-edit.pure.ts`: `snapMove(pos, others, ori, threshold): { pos; guides: {x?: number; y?: number}[] }` · `copyLayout(doc, from: Ori): SlideDoc` · `moveLayer(doc, id, dir: "up"|"down"|"top"|"bottom"): SlideDoc` · `alignToCanvas(pos, h, ori, how): Pos` · `pushHistory`/`undo`/`redo` บน `{past: string[]; present: SlideDoc; future: string[]}` เพดาน 80

ฟังก์ชันของตัวแก้ไขยกมาจาก mockup ครบ (ข้อที่ผู้ใช้ตัดสินใน handoff): เพิ่มชั้นข้อความ/รูปไม่จำกัด (ถึง 40) · ลาก ย่อขยาย (มุม/ข้าง) หมุน · เส้นนำแนว (Alt ปิด) · รายการชั้น ซ่อน ล็อก เลื่อนลำดับ · แผงคุณสมบัติตาม `renderProps` ของ mockup · พื้นหลัง 4 แบบ (อัปโหลดรูปพื้นหลังด้วย `createMediaUploadTicket`) · ถาดสี (เฉด-ความสว่าง แถบสี ความโปร่ง HEX หลอดดูดสีเมื่อมี `EyeDropper` สีองค์กร `BRAND` สีล่าสุด) · เลิกทำ/ทำซ้ำ + ปุ่มลัด (Ctrl+Z/Y, Delete, ลูกศร, Ctrl+D) · ดับเบิลคลิกพิมพ์บนภาพ · ซูม · สลับจอนอน/ตั้ง + "ใช้ตำแหน่งจากอีกแนว" · มือถือ: ผืนงานค้างบน แผงเลื่อนล่าง · คลิกชิ้นบนภาพ = แผงสลับไปแต่งชิ้นนั้น · ถามก่อนปิดเมื่อยังไม่บันทึก

- [ ] **Step 1: เทสต์ที่ล้ม:** `snapMove` ดูดขอบซ้ายชั้นเข้ากึ่งกลางจอเมื่อห่าง ≤8px และคืน guide · `copyLayout(doc,"land")` ทำให้ `port` ของทุกชั้นเท่ากับค่าแปลงสัดส่วนจาก `land` แล้วยังผ่าน `validateSlideDoc` · `moveLayer(..., "top")` ย้ายไปท้าย array · `undo` หลัง push 2 ครั้งได้สถานะแรก · ประวัติไม่เกิน 80
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียน pure แล้วตัวแก้ไข (ยกตรรกะการลากจาก mockup บรรทัด 364 เป็นต้นไป · ใช้ ref อ่านสถานะใน pointer handler — กับดักใน handoff)
- [ ] **Step 4:** เทสต์ PASS · `tsc` ผ่าน · `npm test` ผ่าน (`ui-conventions.test.ts` จับปุ่ม/ฟอร์ม)
- [ ] **Step 5: Commit** `feat(signage): ตัวแก้ไขสไลด์แบบชั้นเต็มจอ + ลงสื่อชนิดข้อความ`

### Task 6: ประกาศด่วน — ข้อมูลและตรรกะ

**Files:**
- Create: `prisma/migrations/20261028150000_signage_broadcast/migration.sql`, `src/lib/signage/broadcast.pure.ts`
- Modify: `prisma/schema.prisma`, `src/lib/backup-tables.ts` (ต่อจาก `signageMediaTargets`), `src/lib/actions/signage.ts`
- Test: `src/lib/signage/broadcast.pure.test.ts`

**Schema:**
```prisma
/// ประกาศด่วน — ทับทุกอย่างบนจอปลายทางช่วง startsAt..endsAt (null = จนกดปิด) · ปิดแล้ว = endedAt
model SignageBroadcast {
  id             Int       @id @default(autoincrement())
  title          String    @db.VarChar(120)
  doc            Json?
  mediaId        Int?      @map("media_id")
  /// all | sites | screens
  targetMode     String    @map("target_mode") @db.VarChar(8)
  siteIds        Int[]     @default([]) @map("site_ids")
  screenIds      Int[]     @default([]) @map("screen_ids")
  startsAt       DateTime  @map("starts_at")
  endsAt         DateTime? @map("ends_at")
  endedAt        DateTime? @map("ended_at")
  createdByEmail String?   @map("created_by_email")
  createdAt      DateTime  @default(now()) @map("created_at")
  updatedAt      DateTime  @updatedAt @map("updated_at")
  media SignageMedia? @relation(fields: [mediaId], references: [id], onDelete: SetNull)
  @@index([endedAt, startsAt])
  @@map("signage_broadcasts")
}
```

**Interfaces:**
- Produces (pure):
  - `type BroadcastLite = { id: number; targetMode: "all"|"sites"|"screens"; siteIds: number[]; screenIds: number[]; startsAt: string; endsAt: string | null }` (ISO)
  - `broadcastTargetsScreen(b, screen: {id; siteId}): boolean`
  - `activeBroadcast<T extends {startsAt: string; endsAt: string | null}>(list: T[], nowMs: number): T | null` — มีผล = `startsAt <= now < endsAt` (หรือ endsAt null) · หลายอันใช้อันที่เริ่มล่าสุด
  - `broadcastWindow(choice: "now30"|"now120"|"eod"|"manual"|"custom", now: Date, hours: Hours, custom?: {startsAt: string; endsAt: string}): {startsAt: Date; endsAt: Date | null}` — `eod` ใช้ `overrideEndsAt` เดิม · ถ้าเลยเวลาปิดแล้ว `eod` = เที่ยงคืนเวลาไทย
  - `validateBroadcastInput(i): Record<string,string>` — ต้องมี `doc` (ผ่าน `validateSlideDoc`) **หรือ** `mediaId` อย่างเดียว · ปลายทางเหมือน `validateMediaInput` · custom: สิ้นสุดหลังเริ่ม, สิ้นสุดไม่ก่อนตอนนี้, ช่วงไม่เกิน 30 วัน
- Produces (actions): `createBroadcast(input): Result` · `updateBroadcast(id, input): Result` · `endBroadcast(id): Result` (ตั้ง `endedAt = now`) — ทุกตัว `requireCap("signage:update")` (สร้าง = `signage:create`) + `logAudit` entity `signage_broadcast` + `publish()` · ลบรูปใน doc เมื่อแก้ (`docPaths` เก่าที่ไม่ใช้) · งานรายวันนับ `docPaths` ของประกาศเป็นไฟล์ที่ใช้อยู่ และลบรูปของประกาศที่จบเกิน 30 วัน

- [ ] **Step 1: เทสต์ที่ล้ม:** `activeBroadcast` — ยังไม่ถึงเวลา → null · ระหว่างช่วง → อันนั้น · `endsAt` ผ่านแล้ว → null · `endsAt` null + เริ่มเมื่อวาน → อันนั้น · สองอันซ้อน → อันที่เริ่มทีหลัง · `broadcastWindow("eod")` ตอน 10:00 ไทย ปิด 16:00 → 16:00 ไทยวันเดียวกัน · `validateBroadcastInput` มีทั้ง doc และ mediaId → error · custom สิ้นสุดก่อนเริ่ม → error
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียน schema + migration + backup-tables + pure + actions (`SignageMedia` เพิ่ม `broadcasts SignageBroadcast[]`)
- [ ] **Step 4:** เทสต์ PASS (รวม `backup-tables` test) · `tsc` ผ่าน
- [ ] **Step 5:** ถามผู้ใช้ก่อน แล้ว `npx prisma migrate deploy`
- [ ] **Step 6: Commit** `feat(signage): ประกาศด่วน — ตาราง ตรรกะช่วงเวลา และ action`

### Task 7: ประกาศด่วนบนทีวี

**Files:**
- Modify: `src/lib/signage/signage-server.ts` (`Manifest.broadcasts: ManifestBroadcast[]` = ประกาศของจอนี้ที่ `endedAt null` และ (`endsAt` null หรือ > now) และ `startsAt` < now + 26 ชม. · เนื้อหาเป็น doc ที่ผ่าน `signDocAssets` หรือ `ManifestItem` ของสื่อที่เลือก (แนวตามจอ) · cache key เดิม + ส่วน broadcast ไม่ผ่านแคชวัน (query สด เพราะต้องขึ้นทันที))
- Modify: `src/app/tv/tv-player.tsx` (`next()` เช็ก `activeBroadcast(m.broadcasts, now+clockOffset)` ก่อน override · `scheduleTick` เปลี่ยนเมื่อประกาศเริ่ม/จบ — ประกาศขัดคลิปทันที ไม่รอจบชิ้น · ประกาศที่เป็นคลิป/รูปเล่นวนตลอดช่วง)
- Modify: `src/lib/signage/tv-player.pure.ts` (`cachePaths` รวมไฟล์ของประกาศ)
- Test: `src/lib/signage/signage-server.test.ts`, `src/lib/signage/tv-player.pure.test.ts`

**Interfaces:**
- Produces: `type ManifestBroadcast = { id: number; startsAt: string; endsAt: string | null; content: { kind: "text"; doc: SlideDoc; assets: Record<string,string> } | ManifestItem }`

- [ ] **Step 1: เทสต์ที่ล้ม:** ฟังก์ชัน pure ที่คัดประกาศของจอ (`broadcastsForManifest(rows, screen, nowMs)`) ทิ้งอันที่จบแล้ว/ไม่ใช่ปลายทาง/เริ่มเกิน 26 ชม. และคง `endsAt=null` · `cachePaths` รวม path ไฟล์ของประกาศ
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** PASS · `tsc` ผ่าน
- [ ] **Step 5: Commit** `feat(signage): ทีวีแสดงประกาศด่วนทับทุกอย่างตามช่วงเวลา`

### Task 8: ประกาศด่วนในหลังบ้าน

**Files:**
- Create: `src/components/signage/signage-broadcast-dialog.tsx`
- Modify: `src/components/signage/nx-signage.tsx`, `nx-signage.css`, `src/lib/signage/signage-load.ts`, `src/lib/signage/signage.pure.ts` (`ScreenStatus` เพิ่ม `"alert"` ลำดับก่อน `off` — จอที่มีประกาศมีผลและ heartbeat ใหม่) · `signage-view.pure.ts` (ป้ายสถานะ "ประกาศด่วน")
- Test: `src/lib/signage/signage.pure.test.ts`, `signage-view.pure.test.ts`

หน้าต่างตาม `signage-broadcast.src.html`: เนื้อหา "พิมพ์ข้อความ" (ตัวแก้ไขเดียวกัน ค่าเริ่มต้น `templateDoc("urgent")`) / "ใช้สื่อที่มี" · ปลายทาง ทุกจอ/เลือกสาขา/เลือกจอ · เวลา "เริ่มทันที" (30 นาที / 2 ชม. / ถึงสิ้นเวลาทำการ / จนกว่าจะกดปิด) / "ตั้งวันเวลา" · ปุ่มยืนยัน "ประกาศบน N จอทันที" (นับด้วย `broadcastTargetsScreen`) · แถบแดง "กำลังประกาศด่วน" บน `/signage` (ชื่อ ปลายทาง เหลือเวลา ปุ่มแก้ไข/ปิดประกาศ) + แถบ "ตั้งเวลาไว้" สำหรับประกาศล่วงหน้า

- [ ] **Step 1: เทสต์ที่ล้ม:** `screenStatus({..., inBroadcast: true})` = `"alert"` แม้นอกเวลาเปิด (เมื่อ fresh) · ป้ายสถานะ `"alert"` = "ประกาศด่วน"
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** เขียนโค้ด
- [ ] **Step 4:** PASS · `tsc` + `npm test` + `TZ=UTC npm test` ผ่าน
- [ ] **Step 5: Commit** `feat(signage): หน้าต่างประกาศด่วน + แถบแดงบนหน้าจอประชาสัมพันธ์`

### Task 9: deploy + ทดสอบบน production + handoff

- [ ] **Step 1:** `git log origin/main..HEAD` (ขั้นแยก) ดูว่ามีแต่คอมมิตของตัวเอง → `git push origin <sha>:main` → รอ Vercel (`gh api repos/Ratchanon-ransomware/Inventory-SEMed-IT/commits/<sha>/status`)
- [ ] **Step 2:** เปิด `/tv` บน production ใน Chrome ผูกเป็นจอทดสอบ `[TEST-CLAUDE-ลบได้]` (วิธีใน handoff "วิธีทดสอบ") · console ต้องไม่มี CSP error (ฟอนต์ รูป blob)
- [ ] **Step 3:** ลงสื่อข้อความจาก template "ต้อนรับลูกค้า" ใส่โลโก้ลูกค้า (อัปโหลดรูป) → จอทดสอบวาดถูกทั้งแนวนอนและแนวตั้ง ฟอนต์ตรง · แก้ข้อความ → ทีวีเปลี่ยนเอง · เอารูปออก → ไฟล์หายจาก Storage
- [ ] **Step 4:** ประกาศด่วน "เริ่มทันที 30 นาที" กับจอทดสอบ → ขึ้นทับใน ~5 วิ · ปิดประกาศ → กลับรายการเดิม · ตั้งล่วงหน้า 2 นาที → เริ่มเอง · ตรวจแถบแดงบน `/signage` 6 ขนาดจอ
- [ ] **Step 5:** ลบข้อมูลทดสอบด้วยสคริปต์ที่ระบุ id ของตัวเอง (สื่อ ประกาศ จอ audit ไฟล์ Storage) นับแถวเท่าตั้งต้น
- [ ] **Step 6:** เขียนทับหัวข้อชุด B ใน `docs/handoff-signage.md` (ทำแล้ว · ทดสอบแล้ว/ยังไม่ได้ทดสอบ · กับดัก) และแก้บรรทัด signage ใน `CLAUDE.md` → commit + push
