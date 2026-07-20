import Link from "next/link";

export const metadata = {
  title: "SEMed IT — เลือกระบบ",
  description: "เลือกเข้าใช้งาน: ระบบตรวจอุปกรณ์ IT ประจำวัน หรือ ระบบคลังทรัพย์สิน IT",
};

const INSPECTION_URL = process.env.NEXT_PUBLIC_INSPECTION_URL ?? "https://semed-it-daily-check.vercel.app/";

const MONO = "var(--font-plex-mono), ui-monospace, Menlo, monospace";
const SANS = "var(--font-plex-thai), system-ui, sans-serif";

const STYLE = `
@keyframes portalGlow{0%,100%{opacity:.55}50%{opacity:.9}}
@keyframes portalFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes portalSpin{to{transform:rotate(360deg)}}
@keyframes portalTwinkle{0%,100%{opacity:.15;transform:scale(.7)}50%{opacity:.9;transform:scale(1)}}
@keyframes portalPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(2.4);opacity:0}}
@keyframes portalSheen{0%{transform:translateX(-120%) skewX(-18deg)}100%{transform:translateX(320%) skewX(-18deg)}}
.portal-card{transition:transform .5s cubic-bezier(.22,.61,.36,1),box-shadow .5s cubic-bezier(.22,.61,.36,1),border-color .5s cubic-bezier(.22,.61,.36,1)}
.portal-card:hover{transform:translateY(-6px)}
.portal-card:focus-visible{outline:2px solid rgba(124,140,255,.7);outline-offset:3px}
.portal-card .cta-arrow{transition:transform .4s cubic-bezier(.22,.61,.36,1)}
.portal-card:hover .cta-arrow{transform:translateX(6px)}
.portal-card .glow-ring{transition:opacity .5s ease}
.portal-card:hover .glow-ring{opacity:1 !important}
.portal-card .sheen{opacity:0;transition:opacity .3s ease}
.portal-card:hover .sheen{opacity:1;animation:portalSheen 1.1s cubic-bezier(.22,.61,.36,1)}
.portal-card .corner{opacity:.35;transition:opacity .5s ease}
.portal-card:hover .corner{opacity:1}
.portal-card .card-icon{transition:transform .5s cubic-bezier(.22,.61,.36,1)}
.portal-card:hover .card-icon{transform:translateY(-2px) scale(1.05)}
@media (max-width:860px){.portal-grid{grid-template-columns:1fr !important}}
`;

type Card = {
  href: string;
  external: boolean;
  accent: string;
  tint: (a: number) => string;
  glow: (a: number) => string;
  icon: React.ReactNode;
  tag: string;
  title: string;
  desc: string;
  features: string[];
  status: string;
  cta: string;
};

const STAR_POS: [number, number, number, number][] = [
  [8, 20, 2.4, 0], [18, 68, 1.8, 1.3], [30, 14, 2, 2.1], [42, 80, 1.6, 0.6],
  [62, 22, 2.2, 1.8], [74, 72, 1.8, 0.9], [86, 30, 2.4, 2.6], [92, 60, 1.6, 1.1],
  [54, 10, 1.8, 3.2], [68, 88, 2, 0.4], [12, 46, 1.6, 2.4], [88, 84, 2.2, 1.5],
];

const emTint = (a: number) => `rgba(52,211,153,${a})`;
const emGlow = (a: number) => `rgba(16,185,129,${a})`;
const inTint = (a: number) => `rgba(124,140,255,${a})`;
const inGlow = (a: number) => `rgba(79,110,255,${a})`;

const CLIPBOARD = (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none"><rect x="5" y="4" width="14" height="17" rx="2.4" stroke="currentColor" strokeWidth="1.7" /><path d="M9 4.5h6a1 1 0 0 1 1 1V7a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="m8.6 13.4 1.8 1.8 3.6-3.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const BOX = (
  <svg viewBox="0 0 24 24" width="26" height="26" fill="none"><path d="M12 3.2 19.5 7v10L12 20.8 4.5 17V7L12 3.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M12 12 19.5 8M12 12v8.8M12 12 4.5 8" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /><path d="M8.2 5.1 15.8 9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
);

const CARDS: Card[] = [
  {
    href: INSPECTION_URL, external: true, accent: "#34d399", tint: emTint, glow: emGlow, icon: CLIPBOARD,
    tag: "Daily", title: "ตรวจระบบ IT ประจำวัน",
    desc: "ตรวจเช็คอุปกรณ์ / ระบบสารสนเทศ ประจำวัน (Daily Inspection)",
    features: ["เช็คลิสต์อุปกรณ์รายวัน", "บันทึกสถานะระบบสารสนเทศ", "แจ้งเตือนรายการผิดปกติ", "สรุปรายงานประจำวัน"],
    status: "ONLINE · พร้อมใช้งาน", cta: "เข้าสู่ระบบตรวจ",
  },
  {
    href: "/dashboard", external: false, accent: "#7c8cff", tint: inTint, glow: inGlow, icon: BOX,
    tag: "Inventory", title: "ระบบคลังทรัพย์สิน IT",
    desc: "จัดการทรัพย์สิน · สต๊อก · ซ่อม · งบประมาณ · Ticket (Inventory)",
    features: ["จัดการทรัพย์สิน & สต๊อก", "ระบบแจ้งซ่อม / Ticket", "ติดตามงบประมาณ", "รายงานคงคลังแบบเรียลไทม์"],
    status: "ONLINE · พร้อมใช้งาน", cta: "เข้าสู่ระบบคลัง",
  },
];

function PortalCard({ c }: { c: Card }) {
  const inner = (
    <>
      <div className="glow-ring" style={{ position: "absolute", inset: 0, borderRadius: 24, pointerEvents: "none", opacity: 0, border: `1px solid ${c.tint(0.5)}`, boxShadow: `0 0 0 1px ${c.tint(0.25)},0 24px 60px ${c.glow(0.28)},inset 0 0 60px ${c.glow(0.08)}` }} />
      <div className="sheen" style={{ position: "absolute", top: 0, left: 0, width: "34%", height: "100%", background: "linear-gradient(90deg,transparent,rgba(255,255,255,0.09),transparent)", pointerEvents: "none", zIndex: 2 }} />
      <div className="corner" style={{ position: "absolute", top: 16, left: 16, width: 26, height: 26, borderTop: `2px solid ${c.tint(0.55)}`, borderLeft: `2px solid ${c.tint(0.55)}`, borderTopLeftRadius: 10, pointerEvents: "none", zIndex: 2 }} />
      <div className="corner" style={{ position: "absolute", bottom: 16, right: 16, width: 26, height: 26, borderBottom: `2px solid ${c.tint(0.55)}`, borderRight: `2px solid ${c.tint(0.55)}`, borderBottomRightRadius: 10, pointerEvents: "none", zIndex: 2 }} />
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", height: "100%" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
          <div className="card-icon" style={{ width: 56, height: 56, borderRadius: 16, display: "grid", placeItems: "center", background: c.tint(0.12), border: `1px solid ${c.tint(0.22)}`, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08),0 0 22px ${c.glow(0.18)}`, color: c.accent }}>
            {c.icon}
          </div>
          <span style={{ font: `600 11px ${MONO}`, letterSpacing: "0.14em", textTransform: "uppercase", color: c.accent, padding: "7px 12px", borderRadius: 20, background: c.tint(0.1), border: `1px solid ${c.tint(0.22)}` }}>{c.tag}</span>
        </div>

        <h2 style={{ margin: "22px 0 0", font: `700 24px ${SANS}`, color: "#f3f6fc", letterSpacing: "-0.01em" }}>{c.title}</h2>
        <p style={{ margin: "9px 0 0", font: `400 14px ${SANS}`, color: "rgba(226,234,250,0.55)", lineHeight: 1.5 }}>{c.desc}</p>

        <div style={{ height: 1, margin: "22px 0", background: `linear-gradient(90deg,${c.tint(0.28)},transparent)` }} />

        <div style={{ display: "flex", flexDirection: "column", gap: 13, flex: 1 }}>
          {c.features.map((f) => (
            <div key={f} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ flex: "none", width: 24, height: 24, borderRadius: 8, display: "grid", placeItems: "center", background: c.tint(0.1), border: `1px solid ${c.tint(0.2)}` }}>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M2 7.5 5.5 11 12 3.5" stroke={c.accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <span style={{ font: `500 14.5px ${SANS}`, color: "rgba(232,239,252,0.82)" }}>{f}</span>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 28, paddingTop: 20, borderTop: "1px solid rgba(150,170,220,0.1)" }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 9 }}>
            <span style={{ position: "relative", width: 8, height: 8, flex: "none" }}>
              <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: c.accent, boxShadow: `0 0 10px ${c.accent}` }} />
              <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: c.accent, animation: "portalPulse 2.2s ease-out infinite" }} />
            </span>
            <span style={{ font: `500 12.5px ${MONO}`, letterSpacing: "0.02em", color: "rgba(210,220,245,0.5)" }}>{c.status}</span>
          </div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 9, font: `600 14.5px ${SANS}`, color: c.accent }}>
            {c.cta}
            <span className="cta-arrow" style={{ display: "inline-flex" }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </span>
          </span>
        </div>
      </div>
    </>
  );

  const cardStyle: React.CSSProperties = {
    position: "relative", overflow: "hidden", display: "block", padding: 32, borderRadius: 24, minHeight: 440,
    border: `1px solid ${c.tint(0.16)}`,
    background: `linear-gradient(160deg,${c.tint(0.07)} 0%,rgba(10,13,22,0.6) 55%,rgba(8,10,17,0.75) 100%)`,
    boxShadow: "0 20px 50px rgba(0,0,0,0.42),inset 0 1px 0 rgba(255,255,255,0.05)",
  };

  return c.external
    ? <a href={c.href} className="portal-card" style={cardStyle} aria-label={c.title}>{inner}</a>
    : <Link href={c.href} className="portal-card" style={cardStyle} aria-label={c.title}>{inner}</Link>;
}

export default function Portal() {
  return (
    <div style={{ position: "relative", minHeight: "100vh", width: "100%", overflow: "hidden", fontFamily: SANS, background: "radial-gradient(1100px 760px at 15% 0%, rgba(12,40,34,0.55), transparent 58%),radial-gradient(1100px 820px at 100% 100%, rgba(22,30,80,0.6), transparent 56%),#05070d" }}>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />

      {/* ambient glows */}
      <div style={{ position: "absolute", top: -180, left: -140, width: 560, height: 560, borderRadius: "50%", background: "radial-gradient(circle,rgba(16,185,129,0.16),transparent 66%)", filter: "blur(50px)", pointerEvents: "none", animation: "portalGlow 12s ease-in-out infinite" }} />
      <div style={{ position: "absolute", bottom: -200, right: -160, width: 620, height: 620, borderRadius: "50%", background: "radial-gradient(circle,rgba(79,110,255,0.18),transparent 66%)", filter: "blur(56px)", pointerEvents: "none", animation: "portalGlow 15s ease-in-out infinite" }} />
      {/* masked grid */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.5, backgroundImage: "linear-gradient(rgba(120,150,220,0.05) 1px,transparent 1px),linear-gradient(90deg,rgba(120,150,220,0.05) 1px,transparent 1px)", backgroundSize: "52px 52px", maskImage: "radial-gradient(circle at 50% 42%,#000 0%,transparent 72%)", WebkitMaskImage: "radial-gradient(circle at 50% 42%,#000 0%,transparent 72%)" }} />
      {/* twinkling stars */}
      {STAR_POS.map(([t, l, r, d], i) => (
        <div key={i} style={{ position: "absolute", top: `${t}%`, left: `${l}%`, width: r, height: r, borderRadius: "50%", background: "rgba(210,225,255,0.9)", boxShadow: "0 0 6px rgba(180,205,255,0.8)", pointerEvents: "none", animation: `portalTwinkle ${3 + d}s ease-in-out infinite ${d}s` }} />
      ))}

      <div style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: 1040, margin: "0 auto", padding: "64px 32px 40px", display: "flex", flexDirection: "column", alignItems: "center", minHeight: "100vh" }}>
        {/* header */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginBottom: 52 }}>
          <div style={{ position: "relative", animation: "portalFloat 6s ease-in-out infinite" }}>
            <div style={{ position: "absolute", inset: -14, borderRadius: 24, background: "radial-gradient(circle,rgba(99,110,241,0.5),transparent 70%)", filter: "blur(16px)" }} />
            <div style={{ position: "absolute", inset: -24, borderRadius: "50%", background: "conic-gradient(from 0deg,transparent 0deg,rgba(124,140,255,0.55) 60deg,transparent 130deg,transparent 200deg,rgba(52,211,153,0.5) 260deg,transparent 330deg)", filter: "blur(9px)", animation: "portalSpin 8s linear infinite", pointerEvents: "none" }} />
            <div style={{ position: "relative", width: 74, height: 74, borderRadius: 22, display: "grid", placeItems: "center", background: "linear-gradient(155deg,#4f6bff,#7c8cff)", boxShadow: "0 12px 30px rgba(79,110,255,0.45),inset 0 1px 0 rgba(255,255,255,0.35)" }}>
              <svg width="34" height="34" viewBox="0 0 24 24" fill="none"><rect x="6" y="6" width="12" height="12" rx="2.4" stroke="#fff" strokeWidth="1.7" /><rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1.2" fill="#fff" opacity="0.9" /><path d="M9 3v2.4M15 3v2.4M9 18.6V21M15 18.6V21M3 9h2.4M3 15h2.4M18.6 9H21M18.6 15H21" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" /></svg>
            </div>
          </div>
          <div style={{ marginTop: 22, font: `600 12px ${MONO}`, letterSpacing: "0.42em", textTransform: "uppercase", color: "#7c8cff" }}>System Portal</div>
          <h1 style={{ margin: "10px 0 0", font: `700 46px ${SANS}`, letterSpacing: "-0.01em", color: "#f3f6fc", lineHeight: 1.05 }}>SEMed Inteligent System</h1>
          <p style={{ margin: "14px 0 0", font: `400 16px ${SANS}`, color: "rgba(226,234,250,0.58)", maxWidth: 440, lineHeight: 1.5 }}>เลือกระบบที่ต้องการเข้าใช้งาน · โรงพยาบาลซีเมดลีฟวิ่งแคร์</p>
        </div>

        {/* cards */}
        <div className="portal-grid" style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 26 }}>
          {CARDS.map((c) => <PortalCard key={c.tag} c={c} />)}
        </div>

        <div style={{ flex: 1 }} />
        <div style={{ marginTop: 44, font: `400 12.5px ${SANS}`, color: "#FFFFFFD1", letterSpacing: "0.01em" }}>© โรงพยาบาลซีเมดลีฟวิ่งแคร์ · IT Department</div>
      </div>
    </div>
  );
}
