import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Content-Security-Policy — 'unsafe-inline' ยังจำเป็นกับ Next (bootstrap script) และ inline style ของธีม nebula;
// 'unsafe-eval' เปิดเฉพาะ dev (React Fast Refresh) เท่านั้น. frame-ancestors 'none' กัน clickjacking.
// 'wasm-unsafe-eval' จำเป็นสำหรับ @react-pdf/renderer (คอมไพล์ WebAssembly ตอนสร้าง PDF ฝั่ง client)
// — แคบกว่า 'unsafe-eval' มาก อนุญาตเฉพาะ WebAssembly instantiate ไม่เปิด eval/new Function
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  // คลิปโปรไฟล์ (.mp4) โหลดจาก Supabase Storage ตรง — ไม่มี media-src จะ fallback ไป default-src 'self' แล้ว <video> ถูกบล็อกทั้งหมด (การ์ดขึ้นดำ/ว่างเปล่า)
  "media-src 'self' blob: https://*.supabase.co",
  "font-src 'self' data:",
  // data: จำเป็นสำหรับ @react-pdf/renderer — มันฝัง WebAssembly มาเป็น data: URI แล้ว fetch ตัวเอง
  // (fetch ถูกคุมด้วย connect-src ไม่ใช่ font-src/script-src) ถ้าบล็อก โปรมิสตอนสร้าง PDF จะไม่ settle
  // เลย = ปุ่มพิมพ์/ดาวน์โหลดหมุนค้างตลอดไปโดยไม่มี error ให้เห็น
  "connect-src 'self' data: https://*.supabase.co wss://*.supabase.co",
  // react-pdf สร้าง Web Worker จาก blob: URL — ถ้าไม่ตั้ง worker-src เบราว์เซอร์จะ fallback ไปใช้
  // script-src ซึ่งไม่มี blob: → worker ถูกบล็อก และการเรนเดอร์ PDF ค้างเงียบๆ เหมือนกัน
  "worker-src 'self' blob:",
  // ปุ่ม "พิมพ์" โหลด PDF ที่สร้างเสร็จเข้า iframe แบบ blob: (printPdfBlob) — ไม่มี frame-src
  // จะ fallback ไป default-src 'self' ที่ไม่ครอบ blob: ทำให้กดพิมพ์แล้วไม่มีอะไรขึ้นมา
  "frame-src 'self' blob:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // "camera=()" (วงเล็บว่าง) แปลว่า "ปฏิเสธทุก origin รวมทั้งตัวเอง" ไม่ใช่ "ไม่ได้กำหนด" — ค่าเดิมนี้
  // บล็อกกล้องของหน้า /scan (html5-qrcode ใช้ getUserMedia) และตำแหน่งของหน้า /sites/map บน production
  // จริง ทั้งที่สองหน้านี้ตั้งใจให้ใช้งานได้ ต้องเปิดให้ตัวเอง (self) ใช้ได้ ไม่ใช่ origin อื่น
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  // HSTS — บังคับ https (มีผลบน prod/https เท่านั้น เบราว์เซอร์เมิน header นี้บน http)
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
    ],
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "date-fns"],
    // ค่า default ของ Server Actions คือ 1MB — คลิปโปรไฟล์ (.mp4) รองรับถึง 20MB (ดู MAX_CLIP_MB)
    // จึงต้องขยายเพดานให้ครอบคลุม + เผื่อ overhead ของ multipart encoding
    serverActions: {
      bodySizeLimit: "25mb",
    },
    // Client-side Router Cache — Next.js 15 ตั้ง dynamic = 0 เป็นค่าเริ่มต้น แปลว่า "ไม่ cache เลย"
    // เกือบทุกหน้าในระบบนี้เป็น force-dynamic → ทุกคลิก (รวมถึง "กดย้อนกลับ") ยิงเซิร์ฟเวอร์ใหม่หมด
    // เสียเวลา TTFB ~150-250ms ทุกครั้งแม้เพิ่งดูหน้านั้นไปเมื่อกี้
    // 30 วิ = กลับไปหน้าเดิมภายในครึ่งนาทีได้ทันที แต่ยังสดพอสำหรับข้อมูลคลัง/งานซ่อม
    // (ข้อมูลหลังบันทึกยังอัปเดตทันทีเสมอ เพราะ server action เรียก revalidatePath อยู่แล้ว)
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
