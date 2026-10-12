"use client";

import { useEffect, useState } from "react";
import { Maximize, Minimize } from "lucide-react";

/** ปุ่มสลับแสดงผลเต็มหน้าจอ (Fullscreen API ของเบราว์เซอร์ทั้งเอกสาร ไม่ใช่ fixed inset-0) — ใช้ตอนเปิดโชว์บอร์ดบนทีวี/จอใหญ่ */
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
      className="nxr-btn nxpb-icon"
    >
      {isFullscreen ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
    </button>
  );
}
