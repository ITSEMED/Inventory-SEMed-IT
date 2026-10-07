"use client";

import { useEffect, useMemo, useRef } from "react";
import { useUrlTab } from "@/hooks/use-url-tab";
import { nxFontVars } from "@/styles/nx-fonts";

export type AssetItemTab = { key: string; label: string; count?: number; content: React.ReactNode };

/**
 * แท็บของหน้ารายละเอียดอุปกรณ์ในธีม nx — แบบที่อนุมัติ: docs/mockups/asset-item-nx-minimal-d.html
 *
 * พฤติกรรมเดียวกับ <UrlTabs> กลาง: แท็บอยู่ใน URL (?tab=) · ทุกแท็บเรนเดอร์พร้อมกันแล้วสลับ hidden
 * (พิมพ์ด้วย Ctrl+P ได้เฉพาะแท็บที่เปิด · กราฟในแท็บที่ซ่อนต้องครอบ <VisibleOnce>)
 * แถบแท็บอยู่ใน .nasx ของตัวเอง ส่วนเนื้อหาของแต่ละแท็บ หน้าเป็นคนเลือกว่าอยู่ในธีมไหน (ย้ายทีละแท็บ)
 */
export function AssetItemTabs({ tabs, label }: { tabs: AssetItemTab[]; label: string }) {
  const keys = useMemo(() => tabs.map((t) => t.key), [tabs]);
  const [active, setActive] = useUrlTab(keys, keys[0] ?? "");
  const activeRef = useRef<HTMLButtonElement>(null);
  // จอแคบแถบแท็บเลื่อนแนวนอน — เปิดหน้าด้วย ?tab= ของแท็บท้าย ๆ ต้องเห็นแท็บที่เปิดอยู่
  useEffect(() => { activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [active]);
  return (
    <div>
      <div className={nxFontVars}>
        <div className="nasx nxai-bar">
          <div className="nxr nxai">
            <div className="nxr-wrap">
              <div className="nxai-tabs" role="tablist" aria-label={label}>
                {tabs.map((t) => (
                  <button
                    key={t.key} type="button" role="tab" className="nxai-tab"
                    ref={active === t.key ? activeRef : undefined}
                    aria-selected={active === t.key}
                    onClick={() => setActive(t.key)}
                  >
                    {t.label}{t.count != null && <i>{t.count}</i>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {tabs.map((t) => (
        <div key={t.key} className={active === t.key ? "block" : "hidden"}>
          {t.content}
        </div>
      ))}
    </div>
  );
}
