/**
 * ฉากพื้นหลัง Nebula galaxy (orbs + starfields + band + vignette) สำหรับหน้าสาธารณะ
 * (report-issue / track) ที่อยู่นอก (main) layout จึงไม่ได้ ambient ส่วนกลาง
 * ใช้คลาส .neb-* ที่นิยามใน globals.css แล้ว — เป็น server component (ไม่มี hook)
 */
export function NebulaAmbient() {
  return (
    <>
      {/* deep-space color wash — ให้โทน galaxy แม้พื้นหลังจะเป็น bg-background */}
      <div className="pointer-events-none fixed inset-0 z-0" style={{ background: "radial-gradient(1100px 780px at 12% -6%, rgba(60,120,255,0.20), transparent 56%), radial-gradient(900px 1000px at 100% 108%, rgba(120,80,220,0.20), transparent 54%), radial-gradient(760px 900px at 96% 40%, rgba(255,120,45,0.12), transparent 50%)" }} />
      <div className="neb-band" />
      <div className="neb-orb" style={{ top: "-220px", right: "-160px", width: 620, height: 620, background: "radial-gradient(circle, rgba(60,120,255,0.30), transparent 66%)", filter: "blur(60px)", animation: "neb-pulseGlow 11s ease-in-out infinite, neb-floatA 46s ease-in-out infinite" }} />
      <div className="neb-orb" style={{ top: "44%", right: "-140px", width: 520, height: 620, background: "radial-gradient(circle, rgba(255,120,45,0.22), transparent 62%)", filter: "blur(80px)", animation: "neb-pulseGlow 14s ease-in-out infinite, neb-floatB 58s ease-in-out infinite" }} />
      <div className="neb-orb" style={{ bottom: "-180px", left: "-140px", width: 560, height: 560, background: "radial-gradient(circle, rgba(120,80,220,0.30), rgba(70,90,210,0.10) 45%, transparent 70%)", filter: "blur(75px)", animation: "neb-pulseGlow 18s ease-in-out infinite, neb-floatC 72s ease-in-out infinite" }} />
      <div className="neb-orb" style={{ top: "12%", left: "34%", width: 560, height: 460, background: "radial-gradient(circle, rgba(60,200,220,0.14), transparent 66%)", filter: "blur(90px)", animation: "neb-pulseGlow 17s ease-in-out infinite, neb-floatC 68s ease-in-out infinite" }} />
      <div className="neb-stars" />
      <div className="neb-stars-2" />
      <div className="neb-stars-bright" />
      <div className="neb-vignette pointer-events-none fixed inset-0 z-0" />
    </>
  );
}
