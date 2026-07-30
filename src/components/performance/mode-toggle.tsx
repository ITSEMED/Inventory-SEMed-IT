"use client";

export type Mode = "desk" | "tv";

const MODES: { key: Mode; name: string }[] = [
  { key: "desk", name: "Desktop" },
  { key: "tv", name: "TV" },
];

/** APG radiogroup: ลูกศรซ้าย/ขวา(หรือขึ้น/ลง) เลื่อนโฟกัส+เลือกในกลุ่ม, Home/End ไปหัว/ท้าย */
function radioGroupKeyDown(e: React.KeyboardEvent<HTMLDivElement>, index: number, count: number, select: (i: number) => void) {
  let next = -1;
  if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (index + 1) % count;
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (index - 1 + count) % count;
  else if (e.key === "Home") next = 0;
  else if (e.key === "End") next = count - 1;
  else return;
  e.preventDefault();
  select(next);
  e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus();
}

/** ปุ่มสลับ Desktop/TV — ใช้ร่วมกันทั้งหน้าเลือกตัวละครและบอร์ดคะแนน (ค่าคงอยู่ผ่าน localStorage เดียวกัน) */
export function ModeToggle({ mode, setMode, activeClassName }: { mode: Mode; setMode: (m: Mode) => void; activeClassName?: string }) {
  return (
    <div
      role="radiogroup"
      aria-label="โหมดแสดงผล"
      onKeyDown={(e) => radioGroupKeyDown(e, MODES.findIndex((m) => m.key === mode), MODES.length, (i) => setMode(MODES[i].key))}
      style={{ display: "flex", gap: 6, padding: 4, border: "1px solid var(--pb-line)", borderRadius: 999 }}
    >
      {MODES.map((m) => (
        <button
          key={m.key}
          role="radio"
          aria-checked={mode === m.key}
          tabIndex={mode === m.key ? 0 : -1}
          onClick={() => setMode(m.key)}
          className={mode === m.key ? activeClassName ?? "pb-variant-on" : undefined}
          style={{ padding: "6px 14px", borderRadius: 999, fontSize: 12, letterSpacing: ".08em", color: "var(--pb-dim)" }}
        >
          {m.name}
        </button>
      ))}
    </div>
  );
}
