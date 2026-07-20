import type { Metadata } from "next";
import { Geist, Geist_Mono, Manrope, Orbitron, Chakra_Petch, IBM_Plex_Sans_Thai, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} ${manrope.variable} ${plexThai.variable} ${plexMono.variable} ${orbitron.variable} ${chakra.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
