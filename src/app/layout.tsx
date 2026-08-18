import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Orbitron, Chakra_Petch, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

// ฟอนต์หลักของทั้งระบบ (Thai + Latin) — ใช้ทั้ง body และหัวข้อ ต่างกันแค่ weight/ขนาด
const notoThai = Noto_Sans_Thai({ variable: "--font-noto-thai", subsets: ["thai", "latin"], weight: ["300", "400", "500", "600", "700"] });
// mono คู่ตระกูลกับ Noto Sans Thai — หลายหน้าอ้าง "IBM Plex Mono" อยู่แล้วแต่ไม่เคยโหลด
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "500", "600"] });
// ฟอนต์สำหรับฉาก 3D HUD (Campus 3D)
const orbitron = Orbitron({ variable: "--font-orbitron", subsets: ["latin"], weight: ["500", "700", "900"] });
const chakra = Chakra_Petch({ variable: "--font-chakra", subsets: ["latin", "thai"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "SEMed IT Inventory",
  description: "ระบบจัดการทรัพย์สิน IT — โรงพยาบาลซีเมดลีฟวิ่งแคร์",
};

/**
 * ไม่ล็อก maximumScale / userScalable — ผู้ใช้ต้องซูมได้เสมอ
 * themeColor ทำให้แถบ URL ของเบราว์เซอร์มือถือกลืนกับพื้นหลังของธีมที่ใช้อยู่
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // ให้ env(safe-area-inset-*) มีค่าจริงบนเครื่องที่มีรอยบาก
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f2fa" }, // = hsl(226 50% 96%)
    { media: "(prefers-color-scheme: dark)", color: "#06080f" }, // = hsl(228 44% 4%)
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className={`${notoThai.variable} ${plexMono.variable} ${orbitron.variable} ${chakra.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
