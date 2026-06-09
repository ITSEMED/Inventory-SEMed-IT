# UXUI Design Guidelines
> อ้างอิงจาก Kodash Landing Page — ใช้เป็นแนวทางการออกแบบ UI/UX

---

## Color Palette

### Background
| Token | Value | ใช้ที่ไหน |
|-------|-------|----------|
| `bg-zinc-950` | `#09090b` | Background หลักของหน้า |
| `bg-zinc-900` | `#18181b` | Card, Navbar, Dropdown |
| `bg-zinc-800` | `#27272a` | Button, Input, Hover state |

### Primary (Green Accent)
| Token | Value | ใช้ที่ไหน |
|-------|-------|----------|
| `green-400` | `#4ade80` | Icon, Border accent, Label |
| `green-500` | `#22c55e` | Dot indicator, Progress bar, CTA shadow |
| `green-600` | `#16a34a` | Button shadow bottom |
| `green-300` | `#86efac` | Glow text, Highlight |

### Text
| Token | Value | ใช้ที่ไหน |
|-------|-------|----------|
| `text-white` | `#ffffff` | Heading หลัก |
| `text-zinc-100` | `#f4f4f5` | Card title |
| `text-zinc-400` | `#a1a1aa` | Body text, Description |
| `text-zinc-500` | `#71717a` | Caption, Label เล็ก |
| `text-zinc-300` | `#d4d4d8` | Nav link, Secondary text |

### Status Colors (สำหรับ Card ต่างๆ)
| สี | Tailwind | ใช้กับอะไร |
|----|----------|-----------|
| สีแดง | `red-400/500` | Error, Problem state |
| สีม่วง | `purple-400/500` | Designers category |
| สีเหลือง-ส้ม | `amber-400/500` | Writers category |
| สีน้ำเงิน | `blue-400/500` | Business/Startup category |
| สีชมพู | `pink-400/500` | Marketing category |
| สีส้ม | `orange-400/500` | Video/Audio category |
| สีเขียวน้ำ | `teal-400/500` | Consultant category |

---

## Typography

### Font Families
| Font | ใช้ที่ไหน |
|------|----------|
| **Manrope** | Heading (`h1`, `h2`, `h3`), Display text ขนาดใหญ่ |
| **Inter** | Body text ทั่วไป, Label, Caption |

### Type Scale
| Element | Class | หมายเหตุ |
|---------|-------|---------|
| Hero H1 | `text-5xl sm:text-6xl md:text-7xl font-bold` | Gradient text |
| Section H2 | `text-4xl md:text-5xl lg:text-6xl font-medium` | Gradient text |
| Card H3 | `text-xl md:text-2xl font-medium` | |
| Body | `text-sm md:text-base leading-relaxed` | |
| Label/Badge | `text-xs font-medium tracking-widest uppercase` | |
| Tiny caption | `text-[10px] font-medium tracking-widest uppercase` | |

### Gradient Text (สูตรสำเร็จ)
```html
<h2 class="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400 tracking-tight font-manrope">
```

### Letter Spacing
- Heading: `tracking-tight` หรือ `tracking-tighter`
- Badge/Label: `tracking-widest`
- Button: `tracking-tighter`

---

## Spacing & Layout

### Container
```html
<div class="max-w-[1200px] mx-auto px-6">
```

### Section Padding
- Section ทั่วไป: `pt-32 pb-24`
- Hero: `pt-24 pb-32`

### Grid Patterns
```html
<!-- 2 คอลัมน์ -->
<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">

<!-- 3 คอลัมน์ (feature cards) -->
<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">

<!-- Sidebar + Content -->
<div class="grid grid-cols-1 lg:grid-cols-12 gap-12">
  <div class="lg:col-span-4"><!-- Sidebar --></div>
  <div class="lg:col-span-8"><!-- Content --></div>
</div>
```

---

## Components

### Navbar
```html
<header class="border-b backdrop-blur-md border-white/5 bg-zinc-950/50 sticky top-0 z-50">
  <div class="flex h-16 max-w-7xl mx-auto px-6 items-center justify-between">
```
- Height: `h-16`
- Backdrop blur + semi-transparent background
- Border bottom: `border-white/5`

---

### Badge / Pill Label
```html
<!-- สีเขียว (primary) -->
<div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-green-500/30 bg-green-500/10 text-xs text-green-300">
  <span class="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
  Label Text
</div>

<!-- สีขาว (neutral) -->
<div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 bg-white/5 text-xs text-zinc-300">
```

---

### Button — Primary (3D effect)
```html
<a href="#" class="inline-flex items-center justify-center uppercase
  transition-all duration-150
  active:translate-y-[4px]
  active:shadow-[inset_0_1px_1px_rgba(255,255,255,0.15),inset_0_-2px_4px_rgba(34,197,94,0.25),0_0px_0_rgb(21,128,61),0_2px_4px_rgba(0,0,0,0.6)]
  hover:brightness-110
  text-sm font-medium text-green-400 tracking-tighter
  bg-zinc-800 h-14 border border-zinc-700/50 rounded-full px-10
  shadow-[inset_0_1px_1px_rgba(255,255,255,0.15),inset_0_-4px_8px_rgba(34,197,94,0.25),0_4px_0_rgb(21,128,61),0_8px_16px_rgba(0,0,0,0.6)]">
  Get Started
</a>
```
**เอฟเฟกต์สำคัญ:**
- `shadow` ด้านล่างสีเขียวเข้ม = ความลึก 3D
- `active:translate-y-[4px]` = กดแล้วยุบลง
- `active:shadow` ลดความลึก = ให้รู้สึกกดจริง

### Button — Secondary (Ghost)
```html
<a href="#" class="inline-flex items-center justify-center uppercase
  transition-all duration-150 active:scale-95
  hover:border-zinc-500 hover:text-white hover:bg-zinc-800
  text-sm font-medium text-zinc-300 tracking-tighter
  bg-transparent h-14 border border-zinc-700 rounded-full px-10">
  Secondary
</a>
```

---

### Card — Standard
```html
<div class="relative flex flex-col p-8 rounded-[28px]
  border border-white/[0.05]
  bg-zinc-900/40 backdrop-blur-md
  shadow-[inset_0_1px_1px_rgba(255,255,255,0.02),0_8px_32px_rgba(0,0,0,0.3)]
  overflow-hidden
  transition-all duration-500
  hover:bg-zinc-800/50 hover:border-white/10">
```

**Border radius:** `rounded-[28px]` หรือ `rounded-[24px]`

### Card — Featured (Green tint)
```html
<div class="... border border-green-500/10
  shadow-[...,0_0_40px_rgba(34,197,94,0.05)]
  hover:border-green-500/20">
```

### Card — Hover Glow Effect
```html
<!-- เพิ่ม div นี้ใน card -->
<div class="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
  style="background: radial-gradient(ellipse at 0% 0%, rgba(34,197,94,0.08) 0%, transparent 70%);">
</div>
<!-- และ top border glow -->
<div class="absolute top-0 left-0 right-0 h-px opacity-0 group-hover:opacity-100 transition-opacity duration-500"
  style="background: linear-gradient(90deg, transparent 0%, rgba(34,197,94,0.4) 50%, transparent 100%);">
</div>
```

---

### Status Indicator Dot
```html
<!-- Online / Active -->
<span class="flex h-2 w-2 rounded-full bg-green-500"></span>

<!-- Pulse (live) -->
<span class="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
```

---

### Section Header Pattern
```html
<div class="flex flex-col items-center text-center mb-20 max-w-3xl mx-auto">
  <!-- Badge -->
  <div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 bg-white/5 mb-6">
    <span class="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
    <span class="text-xs font-medium text-zinc-300 tracking-tight">Section Label</span>
  </div>
  <!-- Title -->
  <h2 class="text-4xl md:text-5xl lg:text-6xl font-manrope font-medium text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400 tracking-tight mb-6">
    Section Title
  </h2>
  <!-- Description -->
  <p class="text-base md:text-lg text-zinc-400 tracking-tight leading-relaxed max-w-2xl">
    Description text here.
  </p>
</div>
```

---

### Checklist Item
```html
<!-- Green (positive) -->
<div class="flex items-start gap-3">
  <div class="w-5 h-5 rounded-full border border-green-500/30 bg-green-500/10 flex items-center justify-center shrink-0 mt-0.5">
    <svg class="w-3 h-3 text-green-400"><!-- checkmark --></svg>
  </div>
  <span class="text-sm text-zinc-400 tracking-tight leading-snug">Item text</span>
</div>

<!-- Red (negative) -->
<div class="flex items-start gap-3">
  <div class="w-5 h-5 rounded-full border border-red-500/30 bg-red-500/10 flex items-center justify-center shrink-0 mt-0.5">
    <svg class="w-3 h-3 text-red-400"><!-- x mark --></svg>
  </div>
  <span class="text-sm text-zinc-400 tracking-tight leading-snug">Item text</span>
</div>
```

---

### Tab Switcher
```html
<div class="relative flex p-1.5 backdrop-blur-xl border border-white/10 rounded-2xl bg-zinc-900/60
  shadow-[0_8px_32px_rgba(0,0,0,0.4),inset_0_1px_1px_rgba(255,255,255,0.05)]">
  <div class="flex w-full relative">
    <!-- Highlight slider -->
    <div id="tab-highlight"
      class="absolute left-0 top-0 bottom-0 w-1/2 border border-white/10 rounded-xl bg-zinc-800
      shadow-[inset_0_1px_1px_rgba(255,255,255,0.1),0_2px_8px_rgba(0,0,0,0.5)]
      transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]">
    </div>
    <button class="relative z-10 flex-1 py-3 text-sm font-medium rounded-xl text-white">Tab 1</button>
    <button class="relative z-10 flex-1 py-3 text-sm font-medium rounded-xl text-zinc-400">Tab 2</button>
  </div>
</div>
```

---

## Visual Effects

### Background Glow Orb
```html
<div class="absolute top-0 w-[800px] h-[500px] blur-[150px] rounded-full bg-green-600/10 pointer-events-none"></div>
```

### Beam Animation (ขอบการ์ดวิ่ง)
```css
@keyframes beam-top {
  0%   { transform: translateX(-100%); opacity: 0; }
  5%   { opacity: 1; }
  20%  { opacity: 1; }
  25%  { transform: translateX(100%); opacity: 0; }
  100% { transform: translateX(100%); opacity: 0; }
}
```
```html
<div class="absolute top-0 left-0 w-full h-[1px] bg-gradient-to-r from-transparent via-green-400 to-transparent z-50 pointer-events-none opacity-80"
  style="animation: beam-top 4s linear infinite;">
</div>
```

### Grid Background
```css
.grid-card-bg {
  background-image:
    linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
  background-size: 32px 32px;
}
```

### Noise Texture Overlay
```html
<div class="absolute inset-0 opacity-[0.04] mix-blend-overlay pointer-events-none"
  style="background-image: url('data:image/svg+xml,...noise...');">
</div>
```

### Scroll Animation (CSS animation-timeline)
```css
/* การ์ดโผล่ขึ้นมาเมื่อ scroll ถึง */
@keyframes lottieCardEnter {
  0%   { opacity: 0; transform: translateY(120px) scale(0.8) rotateX(15deg); filter: blur(12px); }
  40%  { opacity: 1; transform: translateY(-15px) scale(1.02) rotateX(-5deg); filter: blur(0); }
  70%  { transform: translateY(6px) scale(0.98) rotateX(2deg); }
  100% { opacity: 1; transform: translateY(0) scale(1) rotateX(0); }
}
/* ใช้กับ */
animation-timeline: view();
animation-range: entry 0% cover 35%;
```

---

## Glassmorphism Recipe

สูตรสำเร็จของ card แบบ glass:
```html
border border-white/[0.05]
bg-zinc-900/40
backdrop-blur-md
shadow-[inset_0_1px_1px_rgba(255,255,255,0.02), 0_8px_32px_rgba(0,0,0,0.3)]
```

Navbar / overlay panel:
```html
bg-zinc-950/80
backdrop-blur-xl
border border-white/10
shadow-[inset_0_1px_1px_rgba(255,255,255,0.05)]
```

---

## Icon Usage
- ขนาด card icon container: `w-10 h-10 rounded-xl` หรือ `w-12 h-12 rounded-2xl`
- Icon ขนาด: `w-5 h-5` (ใน card) / `w-8 h-8` (ใน timeline step)
- Stroke width: `1.5` (บาง/เบา) หรือ `2` (ปกติ)
- Icon color: ตามสี category เช่น `text-green-400`, `text-purple-400`

---

## Interaction Patterns

### Hover Card Lift
```html
group-hover:-translate-y-1 transition-transform duration-300
```

### Hover Icon Glow
```html
group-hover/item:text-green-300
group-hover/item:drop-shadow-[0_0_8px_rgba(74,222,128,0.5)]
transition-all duration-300
```

### Focus Ring
```html
focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 focus:ring-offset-zinc-950
```

---

## Layout Principles

1. **Dark-first** — Background เป็น `zinc-950` เสมอ
2. **Layering** — ใช้ `z-index` ชัดเจน: background(-10) → decorations(0) → content(10) → overlay(50)
3. **Glow positioning** — วาง glow orb ด้านหลัง content เพื่อ depth
4. **Glassmorphism** — ทุก card มี `backdrop-blur` + `bg/opacity` + `border/opacity`
5. **Responsive** — Mobile-first, breakpoint หลัก: `sm:` `md:` `lg:`
6. **Section rhythm** — ทุก section มี `border-t border-white/5` คั่น + `pt-32 pb-24`
7. **Max width** — Content ใช้ `max-w-[1200px]` / Text block ใช้ `max-w-2xl` หรือ `max-w-3xl`

---

## Accessibility
- ปุ่ม CTA ต้องมี `focus:ring` ทุกตัว
- Icon decorative ใช้ `aria-hidden="true"`
- Mobile menu ใช้ `aria-expanded` toggle
- Color contrast: text บน dark bg ใช้ `text-zinc-300` ขึ้นไป

---

## Quick Reference — สูตรที่ใช้บ่อย

```html
<!-- Section wrapper -->
<section class="flex flex-col bg-zinc-950 w-full z-10 border-white/5 border-t pt-32 pb-24 relative items-center">

<!-- Inner container -->
<div class="z-10 w-full max-w-[1200px] mx-auto px-6 relative">

<!-- Standard card -->
<div class="group relative flex flex-col p-8 rounded-[28px] border border-white/[0.05] bg-zinc-900/40 backdrop-blur-md shadow-[inset_0_1px_1px_rgba(255,255,255,0.02),0_8px_32px_rgba(0,0,0,0.3)] overflow-hidden transition-all duration-500 hover:bg-zinc-800/50 hover:border-white/10">

<!-- Gradient heading -->
<h2 class="text-transparent bg-clip-text bg-gradient-to-b from-white to-zinc-400 tracking-tight font-manrope font-medium">

<!-- Small badge -->
<div class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/10 bg-white/5 backdrop-blur-sm">
  <span class="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse"></span>
  <span class="text-xs font-medium text-zinc-300 tracking-tight">Label</span>
</div>
```
