import type { Metadata, Viewport } from "next";
import { Manrope, Orbitron, Chakra_Petch, IBM_Plex_Sans_Thai, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });
// ฟอนต์ไทยหลักของทั้งระบบ (Thai + Latin) — อ่านง่าย คงที่ทุกเครื่อง
const plexThai = IBM_Plex_Sans_Thai({ variable: "--font-plex-thai", subsets: ["thai", "latin"], weight: ["300", "400", "500", "600", "700"] });
// mono คู่ตระกูลกับ Plex Sans Thai — หลายหน้าอ้าง "IBM Plex Mono" อยู่แล้วแต่ไม่เคยโหลด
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
      <body className={`${manrope.variable} ${plexThai.variable} ${plexMono.variable} ${orbitron.variable} ${chakra.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      {/* impeccable-live-start */}
<script src="http://localhost:8400/live.js?token=f808d6fd-6caa-4464-a4b4-5d2f795025fb"></script>
{/* impeccable-live-end */}
</body>
    </html>
  );
}
