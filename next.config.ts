import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

// Dev-only allowance so impeccable live mode can load.
const __impeccableLiveDev =
  process.env.NODE_ENV === "development" ? " http://localhost:8400" : "";

// Content-Security-Policy — 'unsafe-inline' ยังจำเป็นกับ Next (bootstrap script) และ inline style ของธีม nebula;
// 'unsafe-eval' เปิดเฉพาะ dev (React Fast Refresh) เท่านั้น. frame-ancestors 'none' กัน clickjacking.
// 'wasm-unsafe-eval' จำเป็นสำหรับ @react-pdf/renderer (คอมไพล์ WebAssembly ตอนสร้าง PDF ฝั่ง client)
// — แคบกว่า 'unsafe-eval' มาก อนุญาตเฉพาะ WebAssembly instantiate ไม่เปิด eval/new Function
// หน้า /sites/map ใช้ Google Maps JS API (@react-google-maps/api) ซึ่งโหลดสคริปต์+ภาพ+ฟอนต์
// จากโดเมนของ Google — เดิม CSP ไม่ได้อนุญาตไว้เลย สคริปต์จึงถูกบล็อกและ loader วน retry
// ไม่รู้จบ = หน้าแผนที่ใช้งานไม่ได้บน production มาตลอด (เจอจากสวีป prod ส.ค. 2569)
// dev ไม่เจอเพราะ header ชุดนี้เพิ่มเฉพาะตอน build/serve ผ่าน next.config ที่ prod ใช้จริง
const GOOGLE_MAPS = {
  script: "https://maps.googleapis.com",
  img: "https://maps.gstatic.com https://*.googleapis.com https://*.ggpht.com",
  connect: "https://maps.googleapis.com",
  style: "https://fonts.googleapis.com",
  font: "https://fonts.gstatic.com",
};

// โฮสต์ Supabase ของโปรเจกต์นี้เท่านั้น — เดิมอนุญาต *.supabase.co (ทุกโปรเจกต์ของทุกคน) ทำให้สคริปต์ที่ฉีดเข้ามาได้
// ส่งข้อมูลออกไปเก็บที่โปรเจกต์ Supabase ของผู้โจมตีได้ และ image optimizer กลายเป็น proxy ของทุกโปรเจกต์ (เปลืองโควตา)
// ไม่มี env ตอน build (เช่นเครื่อง dev ที่ยังไม่ตั้ง) → ถอยไปใช้ wildcard เดิม ไม่ให้หน้าเว็บพัง
const SUPABASE_HOST = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host || "*.supabase.co"; } catch { return "*.supabase.co"; }
})();

const buildCsp = (o: { frameSrc: string; frameAncestors: string }) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${GOOGLE_MAPS.script}${isDev ? " 'unsafe-eval'" : ""}${__impeccableLiveDev}`,
  `style-src 'self' 'unsafe-inline' ${GOOGLE_MAPS.style}`,
  `img-src 'self' data: blob: https://${SUPABASE_HOST} ${GOOGLE_MAPS.img}`,
  // คลิปโปรไฟล์ (.mp4) โหลดจาก Supabase Storage ตรง — ไม่มี media-src จะ fallback ไป default-src 'self' แล้ว <video> ถูกบล็อกทั้งหมด (การ์ดขึ้นดำ/ว่างเปล่า)
  `media-src 'self' blob: https://${SUPABASE_HOST}`,
  `font-src 'self' data: ${GOOGLE_MAPS.font}`,
  // data: จำเป็นสำหรับ @react-pdf/renderer — มันฝัง WebAssembly มาเป็น data: URI แล้ว fetch ตัวเอง
  // (fetch ถูกคุมด้วย connect-src ไม่ใช่ font-src/script-src) ถ้าบล็อก โปรมิสตอนสร้าง PDF จะไม่ settle
  // เลย = ปุ่มพิมพ์/ดาวน์โหลดหมุนค้างตลอดไปโดยไม่มี error ให้เห็น
  // blob: จำเป็นสำหรับโมเดล 3 มิติแบบคมชัดของผังอาคาร (public/models/floorplan/hq) — GLTFLoader แยกลายผิวที่ฝังใน .glb
  // เป็น blob: URL แล้วโหลดด้วย ImageBitmapLoader ซึ่งใช้ fetch (คุมด้วย connect-src ไม่ใช่ img-src) ถ้าบล็อก รถจะไม่มีลายผิว
  `connect-src 'self' data: blob: https://${SUPABASE_HOST} wss://${SUPABASE_HOST} ${GOOGLE_MAPS.connect}${__impeccableLiveDev}`,
  // react-pdf สร้าง Web Worker จาก blob: URL — ถ้าไม่ตั้ง worker-src เบราว์เซอร์จะ fallback ไปใช้
  // script-src ซึ่งไม่มี blob: → worker ถูกบล็อก และการเรนเดอร์ PDF ค้างเงียบๆ เหมือนกัน
  "worker-src 'self' blob:",
  // ปุ่ม "พิมพ์" โหลด PDF ที่สร้างเสร็จเข้า iframe แบบ blob: (printPdfBlob) — ไม่มี frame-src
  // จะ fallback ไป default-src 'self' ที่ไม่ครอบ blob: ทำให้กดพิมพ์แล้วไม่มีอะไรขึ้นมา
  `frame-src ${o.frameSrc}`,
  `frame-ancestors ${o.frameAncestors}`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const csp = buildCsp({ frameSrc: "'self' blob:", frameAncestors: "'none'" });
// หน้าเล่นจอประชาสัมพันธ์ /tv: สื่อประเภท "เว็บ" และ override ฝังเว็บภายนอกเต็มจอใน <iframe> (ไม่รู้โดเมนล่วงหน้า) จึงต้องเปิด
// frame-src https: — ไม่เปิดให้ทั้งแอป (กฎรวมด้านล่างยกเว้น /tv) · media-src/img-src/connect-src ของ Supabase (วิดีโอ รูป XHR ดาวน์โหลดเข้าแคช
// และ wss ของ Realtime) อยู่ในชุดเดิมครบแล้ว · ไม่ส่ง X-Frame-Options (ชุดคู่กับ frame-ancestors 'self' ไว้ฝังพรีวิวจากหน้าเดียวกันได้)
const tvCsp = buildCsp({ frameSrc: "'self' blob: https:", frameAncestors: "'self'" });

const commonHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // "camera=()" (วงเล็บว่าง) แปลว่า "ปฏิเสธทุก origin รวมทั้งตัวเอง" ไม่ใช่ "ไม่ได้กำหนด" — ค่าเดิมนี้
  // บล็อกกล้องของหน้า /scan (html5-qrcode ใช้ getUserMedia) และตำแหน่งของหน้า /sites/map บน production
  // จริง ทั้งที่สองหน้านี้ตั้งใจให้ใช้งานได้ ต้องเปิดให้ตัวเอง (self) ใช้ได้ ไม่ใช่ origin อื่น
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  // HSTS — บังคับ https (มีผลบน prod/https เท่านั้น เบราว์เซอร์เมิน header นี้บน http)
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  ...commonHeaders,
];
const tvHeaders = [{ key: "Content-Security-Policy", value: tvCsp }, ...commonHeaders];

const nextConfig: NextConfig = {
  // ไม่บอกคนนอกว่าใช้ Next.js (X-Powered-By)
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    // รูปโปรไฟล์ใช้ 90 (ค่าที่ไม่อยู่ในรายการถูกปัดเป็นค่าใกล้สุด)
    qualities: [75, 90],
    remotePatterns: [
      {
        protocol: "https",
        hostname: SUPABASE_HOST,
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
    // staleTimes เคยปิดไว้ (2569-08-25) เพราะเจอ production ยิง GET/POST ซ้ำไม่หยุดทุก ~350-500ms
    // แทบทุกหน้า (network log จริง: /assets/printers 80 request/5วิ, /dashboard 49 request/5วิ
    // ทั้งที่ไม่ได้กดอะไรเลย) — เจอใน Next.js 16.3.0 พอดี ซึ่ง changelog ของ 16.3.1 มีบรรทัด
    // "Fix: Optimistic routing bugs leading to repeated prefetch loops" ตรงกับอาการเป๊ะ อัปเดตเป็น
    // 16.3.3 แล้ว (2569-08-27) กำลังทดสอบเปิดกลับแบบระวัง (ค่าน้อยก่อน) — ถ้าเจอ loop ซ้ำอีกให้ปิด
    // กลับทันที (ดู [[nextjs-staletimes-router-loop]] ใน memory ถ้ามี บันทึกผลการทดสอบไว้ด้วย)
    staleTimes: {
      dynamic: 15,
      static: 180,
    },
  },
  async headers() {
    return [
      // `(?!tv$)` ยกเว้นเฉพาะ /tv ตัวเดียว (/tv.apk, /tv/x, / และทุกเส้นทางอื่นยังเข้ากฎนี้) — ถ้าใช้ทั้งสองกฎกับ /tv
      // header CSP จะซ้อนกัน 2 ชุดแล้วเบราว์เซอร์ใช้ชุดที่เข้มกว่า (frame-src https: ก็ไม่มีผล)
      { source: "/((?!tv$).*)", headers: securityHeaders },
      { source: "/tv", headers: tvHeaders },
      // โมเดล/ลายผิวของผังอาคาร 3 มิติ (public/models ~150 MB) — ค่าเริ่มต้นของ Vercel คือ max-age=0 ทุกครั้งที่เปิดผัง
      // เบราว์เซอร์จึงถามเซิร์ฟเวอร์ใหม่ทุกไฟล์ · ชื่อไฟล์ไม่มีเลขเวอร์ชัน จึงใช้ 1 วัน + ใช้ของเก่าต่อได้ระหว่างโหลดใหม่ 7 วัน (ไม่ใช่ immutable)
      { source: "/models/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
  // 2569-09-23: /contracts กลับมาเป็นทะเบียนสัญญาของตัวเองแล้ว (ไม่ใช่ /vendors อีกต่อไป) —
  // ลบ redirect เดิม 2 บรรทัดที่เคยส่ง /contracts -> /vendors ทิ้ง (เคย "เปลี่ยนชื่อ" มาก่อนหน้านี้
  // ตอนนี้ /contracts เป็น route ใหม่จริงที่ /contracts/[contractNo] ไม่ใช่ /vendors/[vendorId])
  // เบราว์เซอร์ที่เคยแคช 308 เก่าไว้ (ถาวรตามสเปก HTTP) อาจต้องล้าง site data เอง — รับความเสี่ยงนี้แล้ว
  // ส่วน ?tab=vendor เดิมอยู่ในหน้าตั้งค่า ตอนนี้ย้ายมาที่ /vendors ทั้งหมดแล้ว
  async redirects() {
    return [
      // 2569-10-01: ปฏิทินงานแยกเป็นเมนูของตัวเอง — permanent:false กันเบราว์เซอร์แคช 308 ค้างเหมือนเคส /contracts
      { source: "/today/calendar", destination: "/calendar", permanent: false },
      {
        source: "/settings",
        has: [{ type: "query", key: "tab", value: "vendor" }],
        destination: "/vendors",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
