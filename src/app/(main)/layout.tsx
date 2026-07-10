import { Sidebar } from "@/components/layout/sidebar";
import { Toaster } from "sonner";
import { getOperator, getOperatorCard } from "@/lib/actions/_session";
import { getSignedUrl } from "@/lib/media";
import { IdleLogout } from "@/components/layout/idle-logout";
import { WelcomeToast } from "@/components/layout/welcome-toast";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const { role, email, name, jobTitle, photoPath } = await getOperator();
  const [photoUrl, welcomeCard] = await Promise.all([getSignedUrl(photoPath), getOperatorCard()]);
  return (
    <div className="app-root relative flex h-screen overflow-hidden bg-background">
      {/* Layered ambient background */}
      <div className="no-print pointer-events-none fixed inset-0 z-0 grid-bg" />
      <div className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute left-1/3 -top-40 h-[520px] w-[680px] -translate-x-1/2 rounded-full bg-primary/10 blur-[140px] animate-float-orb" />
        <div className="absolute bottom-[-10%] right-[-5%] h-[460px] w-[520px] rounded-full bg-primary/[0.06] blur-[150px] animate-float-orb"
          style={{ animationDelay: "-6s" }} />
      </div>
      {/* subtle top vignette */}
      <div className="no-print pointer-events-none fixed inset-x-0 top-0 z-0 h-40 bg-gradient-to-b from-primary/[0.04] to-transparent" />

      <Sidebar role={role} email={email} name={name} jobTitle={jobTitle} photoUrl={photoUrl} />
      <div className="print-content relative z-10 flex flex-1 flex-col overflow-hidden md:ml-64">
        <main className="flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>
      <IdleLogout />
      <WelcomeToast card={welcomeCard} />
      <Toaster theme="system" position="top-right" richColors closeButton />
    </div>
  );
}
