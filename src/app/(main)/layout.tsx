import { Sidebar } from "@/components/layout/sidebar";
import { Toaster } from "sonner";
import { getOperator } from "@/lib/actions/_session";
import { getCachedSignedUrl } from "@/lib/media";
import { IdleLogout } from "@/components/layout/idle-logout";
import { WelcomeToast } from "@/components/layout/welcome-toast";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // layout นี้รันใหม่ทุกครั้งที่เปลี่ยนหน้า (ทุก route ใต้ (main)) ทุก await ตรงนี้จึงคูณด้วย
  // จำนวนครั้งที่ผู้ใช้กดเปลี่ยนหน้า — เดิมมี 2 Prisma query + 2 Supabase Storage call
  // ตอนนี้เหลือ 1 query (getOperator, cache ต่อ request อยู่แล้ว) + Storage ที่ cache ข้าม request
  // (การ์ดต้อนรับย้ายไปให้ client ดึงเองตอนจะโชว์จริง — ดู WelcomeToast)
  const { role, email, name, jobTitle, photoPath } = await getOperator();
  const photoUrl = await getCachedSignedUrl(photoPath);
  return (
    // h-screen (100vh) รวมพื้นที่หลัง URL bar ของมือถือที่ยุบ/ขยายได้ด้วย ทำให้เนื้อหาโดนบังหรือ
    // เกินจอสลับไปมาเวลาเลื่อน — h-dvh (100dvh) นับตามพื้นที่มองเห็นจริง คงไว้ทั้งคู่: เบราว์เซอร์เก่าที่
    // ไม่รู้จัก dvh จะเมิน h-dvh ทิ้งไปทั้งเส้น เหลือ h-screen เดิมทำงานต่อ ไม่มีจอเปล่า
    <div className="app-root relative flex h-screen h-dvh overflow-hidden bg-background">
      {/* Verdant Console เป็นธีมพื้นเรียบ — ไม่มีฉากหลังตกแต่งแบบ Nebula เดิม (สนามดาว 4 ชั้น +
          ก้อนเนบิวลาเบลอ 3-5 ก้อน) ที่เคยกิน GPU จนหน่วงทั้งเว็บบนมือถือ ความลึกตอนนี้มาจาก
          --glow-corner บนการ์ดแต่ละใบ (ดู .kpi::after ใน globals.css) แทน */}

      <Sidebar role={role} email={email} name={name} jobTitle={jobTitle} photoUrl={photoUrl} />
      <div className="print-content relative z-10 flex flex-1 flex-col overflow-hidden transition-[margin-left] duration-200 md:ml-[var(--sidebar-w)]">
        {/* pb-16 กันเนื้อหาโดน bottom nav ของมือถือบัง (h-16 + safe-area-inset — ดู Sidebar) md+ ไม่มี bottom nav จึงไม่ต้องเว้น */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden pb-16 md:pb-0">{children}</main>
      </div>
      <IdleLogout />
      <WelcomeToast />
      <Toaster
        theme="system"
        position="top-right"
        closeButton
        toastOptions={{
          classNames: {
            toast:
              "!rounded-xl !border !border-primary/20 !bg-card/85 !backdrop-blur-xl !text-foreground !shadow-[0_18px_46px_-12px_rgba(0,0,0,0.6),0_0_34px_-10px_hsl(var(--primary)/0.5)]",
            title: "!text-foreground !font-semibold",
            description: "!text-muted-foreground",
            closeButton: "!bg-card/70 !border-border !text-muted-foreground hover:!text-foreground",
            success: "!text-emerald-400",
            error: "!text-red-400",
            warning: "!text-amber-400",
            info: "!text-primary",
          },
        }}
      />
    </div>
  );
}
