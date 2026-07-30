"use client";

import { useEffect, useState } from "react";
import { Maximize, Minimize } from "lucide-react";

/** ปุ่มสลับแสดงผลเต็มหน้าจอ (Fullscreen API) — ใช้ตอนเปิดโชว์บอร์ดบนทีวี/จอใหญ่ */
export function FullscreenButton() {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  if (typeof document !== "undefined" && !document.fullscreenEnabled) return null;

  const toggle = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={isFullscreen}
      aria-label={isFullscreen ? "ออกจากโหมดเต็มหน้าจอ" : "แสดงผลเต็มหน้าจอ"}
      title={isFullscreen ? "ออกจากโหมดเต็มหน้าจอ" : "แสดงผลเต็มหน้าจอ"}
      style={{
        display: "grid",
        placeItems: "center",
        width: 34,
        height: 34,
        border: "1px solid var(--pb-line)",
        borderRadius: 999,
        color: "var(--pb-dim)",
        transition: "color .15s, border-color .15s",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.color = "var(--pb-acc)"; e.currentTarget.style.borderColor = "var(--pb-acc)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.color = "var(--pb-dim)"; e.currentTarget.style.borderColor = "var(--pb-line)"; }}
    >
      {isFullscreen ? <Minimize size={15} aria-hidden /> : <Maximize size={15} aria-hidden />}
    </button>
  );
}
