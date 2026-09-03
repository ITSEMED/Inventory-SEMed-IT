import { Sidebar } from "@/components/layout/sidebar";
import { Toaster } from "sonner";
import { getOperator } from "@/lib/actions/_session";
import { getCachedSignedUrl } from "@/lib/media";
import { IdleLogout } from "@/components/layout/idle-logout";
import { WelcomeToast } from "@/components/layout/welcome-toast";
import { AlertPulseProvider } from "@/components/layout/alert-pulse-provider";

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
    // ครอบทั้ง app-root — <Sidebar> กับ <AlertBell> (อยู่ใน topbar ที่ render ผ่าน PageShell ใน
    // children) เป็นคนละสาขาของ tree จึงต้องหุ้มทั้งก้อนถึงจะแชร์ชีพจร poll ตัวเดียวกันได้
    <AlertPulseProvider>
    <div className="app-root relative flex h-screen h-dvh overflow-hidden bg-background">
      <Sidebar role={role} email={email} name={name} jobTitle={jobTitle} photoUrl={photoUrl} />
      <div className="print-content relative z-10 flex flex-1 flex-col overflow-hidden transition-[margin-left] duration-200 md:ml-[var(--sidebar-w)]">
        {/* Lumen Console — สปอตไลต์สามชั้น (DESIGN.md §0.2) ตรึงกับกรอบ <main> นี้ ไม่ใช่ viewport
            (sidebar กินพื้นที่ซ้ายอยู่) และไม่เลื่อนตามเนื้อหา — เนื้อหาจริงอยู่ใน div ลูกที่
            overflow-y:auto แยกต่างหาก ส่วน .lumen-* เป็นพี่น้องอยู่นอก scroll container จึงค้างตำแหน่ง
            เดิมเสมอเหมือนโคมไฟติดเพดาน (สำคัญมากกับหน้าตารางยาวหลายร้อยแถว) หน้าพิมพ์ (ห่อด้วย
            .print-root) ถูกกฎ :has() ใน globals.css ปิดชั้นแสงทั้งหมดให้อัตโนมัติ */}
        <main className="lumen-shell relative flex-1 overflow-hidden">
          <div className="lumen-blob" aria-hidden="true" />
          <div className="lumen-shaft" aria-hidden="true" />
          <div className="lumen-edge" aria-hidden="true" />
          {/* pb-16 กันเนื้อหาโดน bottom nav ของมือถือบัง (h-16 + safe-area-inset — ดู Sidebar) md+ ไม่มี bottom nav จึงไม่ต้องเว้น */}
          <div className="relative z-10 h-full overflow-y-auto overflow-x-hidden pb-16 md:pb-0">
            {children}
          </div>
        </main>
      </div>
      <IdleLogout />
      <WelcomeToast />
      <Toaster
        theme="system"
        position="top-right"
        closeButton
        toastOptions={{
          classNames: {
            // 2569-09-03 — minimal modern pass (ฝั่งสว่างเท่านั้น): เดิมเงาลอยดำสนิท+เรืองเขียวเข้ากับ
            // พื้นดำสนิทของโหมดมืด บนพื้นสว่างขึ้นทุกครั้งที่มี toast ดูจัดเกินไป โหมดสว่างใช้เงายกลอย
            // ที่ปรับ minimal ไปแล้ว (var(--shadow-pop)) แทน — dark: คงของเดิมทุกจุด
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
    </div>
    </AlertPulseProvider>
  );
}
