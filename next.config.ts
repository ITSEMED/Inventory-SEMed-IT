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
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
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
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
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
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
