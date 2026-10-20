import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai, Anuphan, IBM_Plex_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { nxFontVars } from "@/styles/nx-fonts";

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
  // ระบบภายใน — หน้าสาธารณะหลายหน้ามี token ใน URL (ติดตามคำร้อง, ลิงก์อนุมัติ, KB/PM จาก QR) ถ้าลิงก์หลุดไปอยู่ที่ไหน
  // เครื่องมือค้นหาไม่ควรเก็บไปแสดงต่อ (คู่กับ app/robots.ts)
  robots: { index: false, follow: false },
};

/**
 * ไม่ล็อก maximumScale / userScalable — ผู้ใช้ต้องซูมได้เสมอ
 * themeColor ทำให้แถบ URL ของเบราว์เซอร์มือถือกลืนกับพื้นหลังของธีมที่ใช้อยู่
 * ค่าคู่นี้ต้องซิงก์มือกับ --nx-bg ใน styles/nx-theme.css เสมอ (คนละกลไก คนละไฟล์ — ไม่มีทางอ่านค่าจริง
 * จาก CSS ตอน build) ธีม nx: light = #f3f5f8, dark = #060709 (เดิมเป็นสีเขียวอ่อนของธีม Verdant Console)
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // ให้ env(safe-area-inset-*) มีค่าจริงบนเครื่องที่มีรอยบาก
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f5f8" }, // = --nx-bg (โหมดสว่าง)
    { media: "(prefers-color-scheme: dark)", color: "#060709" }, // = --nx-bg (โหมดมืด)
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      {/* nxFontVars (Geist) ที่ body: หน้าต่าง/เมนู/toast ที่ portal ไป body ได้ฟอนต์ของธีม nx ทุกตัว
          ไม่ต้องส่ง NX_DLG ทีละหน้าต่างอีก (กฎอยู่ท้าย nx-theme.css "หน้าต่าง (ui/dialog)") */}
      <body className={`${notoThai.variable} ${anuphan.variable} ${plexMono.variable} ${nxFontVars} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
          {children}
          {/* ย้ายมาจาก (main)/layout.tsx (2569-09-14) — เดิมมีแค่ที่นั่น แปลว่าทุกหน้าสาธารณะ
              (report-issue/design-request/procurement-request/access-request/loan-request/
              improvement-ideas ฯลฯ ที่อยู่นอก (main)) เรียก toast.error()/toast.success() แล้ว
              "เงียบสนิท" ไม่มีอะไรขึ้นบนจอเลย เพราะไม่มี <Toaster> mount อยู่ในต้นไม้ของหน้าเหล่านั้น
              เลยสักตัว (ยืนยันจริงบน production — กดสนับสนุนไอเดียซ้ำแล้ว fetch 409 ถูกต้อง เรียก
              toast.error() ถูกต้อง แต่ไม่มี [data-sonner-toaster] อยู่ใน DOM เลย) ย้ายขึ้นมาไว้ที่ root
              ตัวเดียวให้ทุกหน้าใช้ร่วมกัน — ต้องมีอยู่ที่นี่ที่เดียวเท่านั้น ห้ามใส่ซ้ำใน layout ย่อยอีก
              (mount 2 ตัวพร้อมกัน = toast เด้งซ้อนกัน 2 ใบทุกครั้งสำหรับหน้าที่อยู่ใต้ทั้งสอง layout) */}
          <Toaster
            theme="system"
            position="top-right"
            closeButton
            toastOptions={{
              classNames: {
                toast:
                  "!rounded-xl !border !border-primary/20 !bg-card/85 !backdrop-blur-xl !text-foreground !shadow-[var(--shadow-pop)] dark:!shadow-[0_18px_46px_-12px_rgba(0,0,0,0.6),0_0_34px_-10px_hsl(var(--primary)/0.5)]",
                title: "!text-foreground !font-semibold",
                description: "!text-muted-foreground",
                closeButton: "!bg-card/70 !border-border !text-muted-foreground hover:!text-foreground",
                success: "!text-primary",
                error: "!text-destructive",
                warning: "!text-warm",
                info: "!text-primary",
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
