import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Anuphan, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

// ฟอนต์หลักของทั้งระบบ (Thai + Latin) — เนื้อหา/ฟอร์ม/ตาราง
const notoThai = Noto_Sans_Thai({ variable: "--font-noto-thai", subsets: ["thai", "latin"], weight: ["300", "400", "500", "600", "700"] });
// ฟอนต์หัวข้อ + ตัวเลขสำคัญ (ธีม Verdant Console) — ล็อกจาก Phase 0 mockup ที่ผู้ใช้เลือก
// ใช้เฉพาะ h1/สถิติ/แดชบอร์ด ไม่ใช้กับเนื้อหาทั่วไป ดู tailwind.config.ts key "display"
const anuphan = Anuphan({ variable: "--font-anuphan", subsets: ["thai", "latin"], weight: ["400", "500", "600", "700"] });
// mono คู่ตระกูลกับ Noto Sans Thai — หลายหน้าอ้าง "IBM Plex Mono" อยู่แล้วแต่ไม่เคยโหลด
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });
// ฟอนต์ฉาก 3D HUD (Orbitron / Chakra Petch) ย้ายไป src/lib/fonts-display.ts แล้ว
// ประกาศไว้ตรงนี้ = ทุกหน้าต้อง preload รวมถึงหน้า System Portal สาธารณะที่ไม่ได้ใช้มันเลย
// (วัดได้ 2569-08-30: หน้านั้น preload 18 ไฟล์ ใช้จริง 3 ตระกูล) — ดูเหตุผลเต็มในไฟล์นั้น

export const metadata: Metadata = {
  title: "SEMed Nexus",
  description: "แพลตฟอร์มศูนย์รวมโครงสร้างพื้นฐานและการจัดการสินทรัพย์อัจฉริยะ — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
};

/**
 * ไม่ล็อก maximumScale / userScalable — ผู้ใช้ต้องซูมได้เสมอ
 * themeColor ทำให้แถบ URL ของเบราว์เซอร์มือถือกลืนกับพื้นหลังของธีมที่ใช้อยู่
 * ค่าคู่นี้ต้องซิงก์มือกับ --background ใน globals.css เสมอ (คนละกลไก คนละไฟล์ — ไม่มีทางอ่านค่าจริง
 * จาก CSS ตอน build) ธีม Verdant Console: light = hsl(128 16% 95.4%), dark = hsl(128 11% 2.9%)
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // ให้ env(safe-area-inset-*) มีค่าจริงบนเครื่องที่มีรอยบาก
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f1f5f2" }, // = hsl(128 16% 95.4%)
    { media: "(prefers-color-scheme: dark)", color: "#070807" }, // = hsl(128 11% 2.9%)
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className={`${notoThai.variable} ${anuphan.variable} ${plexMono.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
