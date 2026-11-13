import { redirect } from "next/navigation";
import { connection } from "next/server";
import { headers } from "next/headers";
import { Sidebar } from "@/components/layout/sidebar";
import { REMEMBERED_HEADER } from "@/lib/idle-cookie";
import { getOperator, operatorCaps } from "@/lib/actions/_session";
import { deniedPrefixes } from "@/lib/nav-view-caps";
import { getCachedSignedUrl } from "@/lib/media";
import { IdleLogout } from "@/components/layout/idle-logout";
import { WelcomeToast } from "@/components/layout/welcome-toast";
import { AlertPulseProvider } from "@/components/layout/alert-pulse-provider";
import { CenterAlertPopupHost } from "@/components/layout/center-alert-popup";
import { PushSwRegister } from "@/components/layout/push-sw-register";
import { nxFontVars } from "@/styles/nx-fonts";
import { PolicyProvider } from "@/components/policy-provider";
import { getPolicy } from "@/lib/policy/policy-server";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // layout นี้รันใหม่ทุกครั้งที่เปลี่ยนหน้า (ทุก route ใต้ (main)) ทุก await ตรงนี้จึงคูณด้วย
  // จำนวนครั้งที่ผู้ใช้กดเปลี่ยนหน้า — เดิมมี 2 Prisma query + 2 Supabase Storage call
  // ตอนนี้เหลือ 1 query (getOperator, cache ต่อ request อยู่แล้ว) + Storage ที่ cache ข้าม request
  // (การ์ดต้อนรับย้ายไปให้ client ดึงเองตอนจะโชว์จริง — ดู WelcomeToast)
  // หน้าใต้ (main) ต้อง render ต่อคำขอจริงเสมอ — เดิมบางหน้า (เช่น /assistant) ถูก prerender ตอน build ด้วย getOperator() ว่าง
  // (headers() โยน error ตอน prerender แล้ว getOperator กลืนไว้) ซึ่งชนกับด่านด้านล่าง
  await connection();
  const op = await getOperator();
  // ด่านกลางของทุกหน้าใต้ (main): proxy ตรวจแค่ "มี session Supabase" — บัญชีที่ถูกปิดใช้งาน/ไม่มี AppUser
  // (เช่น ลาออกแล้ว หรือเข้าด้วย SSO โดยไม่มีบัญชีในระบบ) เดิมยังเปิดหน้าที่ไม่มี <RequireView> ได้ (dashboard, รายงาน, /settings)
  // email มีค่า = อ่าน AppUser สำเร็จแล้วจริง → ไม่ active = ออกจากระบบ · email ว่าง = ยังไม่ล็อกอิน (path ที่ proxy ข้าม) หรือ DB ล่ม
  // → โยน error แทน redirect (redirect ไป /login ตอน DB ล่มจะวนกับ proxy ที่ส่งคนล็อกอินแล้วกลับ /dashboard)
  if (op.email && !op.isActive) redirect("/auth/inactive");
  if (!op.email) throw new Error("ไม่พบผู้ใช้ที่ล็อกอิน");
  const { email, name, jobTitle, photoPath } = op;
  const caps = await operatorCaps(op);
  const photoUrl = await getCachedSignedUrl(photoPath);
  const remembered = (await headers()).get(REMEMBERED_HEADER) === "1";
  // เกณฑ์และนโยบาย — แคชข้ามคำขอ (policy-server.ts) ไม่เพิ่ม query ต่อการเปลี่ยนหน้า
  const policy = await getPolicy();
  return (
    // h-screen (100vh) รวมพื้นที่หลัง URL bar ของมือถือที่ยุบ/ขยายได้ด้วย ทำให้เนื้อหาโดนบังหรือ
    // เกินจอสลับไปมาเวลาเลื่อน — h-dvh (100dvh) นับตามพื้นที่มองเห็นจริง คงไว้ทั้งคู่: เบราว์เซอร์เก่าที่
    // ไม่รู้จัก dvh จะเมิน h-dvh ทิ้งไปทั้งเส้น เหลือ h-screen เดิมทำงานต่อ ไม่มีจอเปล่า
    // ครอบทั้ง app-root — <Sidebar> กับ <AlertBell> (อยู่ใน topbar ที่ render ผ่าน PageShell ใน
    // children) เป็นคนละสาขาของ tree จึงต้องหุ้มทั้งก้อนถึงจะแชร์ชีพจร poll ตัวเดียวกันได้
    <PolicyProvider value={policy}>
    <AlertPulseProvider>
    {/* .nxs = token ของธีม nx อย่างเดียว (ไม่มี reset/ฟอนต์ — หน้าที่ยังเป็นธีมเดิมไม่กระทบ) · nxFontVars = ฟอนต์ Geist ที่ shell ใช้ · ADR 0025: shell (sidebar/topbar/แถบล่าง) เป็นธีม nx ทุกหน้า · ส่วนเนื้อหาของแต่ละหน้าย้ายเข้าธีมทีละหน้า */}
    <div className={`app-root nxs relative flex h-screen h-dvh overflow-hidden ${nxFontVars}`} style={{ background: "var(--nx-bg)" }}>
      <Sidebar deniedPrefixes={deniedPrefixes((c) => caps.has(c))} isAdmin={op.isSystemAdmin} isActive={op.isActive} roleNames={op.roleNames} email={email} name={name} jobTitle={jobTitle} photoUrl={photoUrl} />
      <div className="print-content nxs-main relative z-10 flex flex-1 flex-col overflow-hidden transition-[margin-left] duration-200 md:ml-[var(--sidebar-w)]">
        {/* .nxs-main = พื้นเดียวกันทั้งหน้า + แสงเรืองด้านบนที่เปลี่ยนสีตามสถานะของวันได้ (ดู nx-shell.css) ตรึงกับกรอบนี้
            ไม่เลื่อนตามเนื้อหา — เนื้อหาจริงอยู่ใน div ลูกที่ overflow-y:auto แยกต่างหาก หน้าพิมพ์ (.print-root)
            ถูกกฎใน globals.css ปรับให้โปร่งใสเอง · pb-16 กันเนื้อหาโดนแถบล่างของมือถือบัง (md+ ไม่มีแถบล่าง) */}
        <main className="relative flex-1 overflow-hidden">
          <div className="relative z-10 h-full overflow-y-auto overflow-x-hidden pb-16 md:pb-0">
            {children}
          </div>
        </main>
      </div>
      <IdleLogout remembered={remembered} />
      <WelcomeToast />
      <CenterAlertPopupHost />
      <PushSwRegister />
      {/* Toaster ย้ายขึ้นไปที่ root layout.tsx แล้ว (2569-09-14) ใช้ร่วมกันกับหน้าสาธารณะทั้งหมด
          ที่อยู่นอก (main) — ห้ามใส่ที่นี่ซ้ำอีก จะได้ toast เด้งซ้อนกัน 2 ใบ */}
    </div>
    </AlertPulseProvider>
    </PolicyProvider>
  );
}
