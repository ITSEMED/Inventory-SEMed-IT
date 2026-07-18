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
      {/* ── Nebula ambient background (ทุกหน้า) ── */}
      {/* deep-space color wash */}
      <div className="no-print fixed inset-0 z-0" style={{ pointerEvents: "none", background: "radial-gradient(1000px 720px at 102% -6%, rgba(60,120,255,0.28), transparent 54%), radial-gradient(720px 1000px at 112% 58%, rgba(255,120,45,0.20), transparent 50%)" }} />
      {/* faint grid */}
      <div className="no-print pointer-events-none fixed inset-0 z-0 grid-bg opacity-60" />
      {/* floating orbs */}
      <div className="no-print neb-orb" style={{ top: "-220px", right: "-160px", width: 620, height: 620, background: "radial-gradient(circle, rgba(60,120,255,0.45), transparent 66%)", filter: "blur(60px)", animation: "neb-pulseGlow 11s ease-in-out infinite, neb-floatA 46s ease-in-out infinite" }} />
      <div className="no-print neb-orb" style={{ top: "42%", right: "-140px", width: 520, height: 620, background: "radial-gradient(circle, rgba(255,120,45,0.38), transparent 62%)", filter: "blur(80px)", animation: "neb-pulseGlow 14s ease-in-out infinite, neb-floatB 58s ease-in-out infinite" }} />
      <div className="no-print neb-orb" style={{ bottom: "-180px", left: "-140px", width: 560, height: 560, background: "radial-gradient(circle, rgba(120,80,220,0.30), rgba(70,90,210,0.10) 45%, transparent 70%)", filter: "blur(75px)", animation: "neb-pulseGlow 18s ease-in-out infinite, neb-floatC 72s ease-in-out infinite" }} />
      <div className="no-print neb-orb" style={{ top: "10%", left: "38%", width: 540, height: 460, background: "radial-gradient(circle, rgba(60,200,220,0.16), transparent 66%)", filter: "blur(90px)", animation: "neb-pulseGlow 17s ease-in-out infinite, neb-floatB 68s ease-in-out infinite" }} />
      {/* starfields (ซ่อนในโหมดสว่าง) */}
      <div className="no-print neb-stars" />
      <div className="no-print neb-stars-2" />
      {/* vignette (dark only) */}
      <div className="no-print neb-vignette pointer-events-none fixed inset-0 z-0" />

      <Sidebar role={role} email={email} name={name} jobTitle={jobTitle} photoUrl={photoUrl} />
      <div className="print-content relative z-10 flex flex-1 flex-col overflow-hidden md:ml-64">
        <main className="flex-1 overflow-y-auto overflow-x-hidden">{children}</main>
      </div>
      <IdleLogout />
      <WelcomeToast card={welcomeCard} />
      <Toaster
        theme="dark"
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
