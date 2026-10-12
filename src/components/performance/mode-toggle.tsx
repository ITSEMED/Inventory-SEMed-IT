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

/** ปุ่มสลับ Desktop/TV (หน้าตา .nxpb-seg ใน nx-performance.css — ตัวที่เลือกอยู่ดูจาก aria-checked) — ใช้ร่วมกันทั้งหน้าเลือกตัวละครและบอร์ดคะแนน (ค่าคงอยู่ผ่าน localStorage เดียวกัน) */
export function ModeToggle({ mode, setMode, activeClassName }: { mode: Mode; setMode: (m: Mode) => void; activeClassName?: string }) {
  return (
    <div
      role="radiogroup"
      aria-label="โหมดแสดงผล"
      onKeyDown={(e) => radioGroupKeyDown(e, MODES.findIndex((m) => m.key === mode), MODES.length, (i) => setMode(MODES[i].key))}
      className="nxpb-seg"
    >
      {MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          role="radio"
          aria-checked={mode === m.key}
          tabIndex={mode === m.key ? 0 : -1}
          onClick={() => setMode(m.key)}
          className={mode === m.key ? activeClassName : undefined}
        >
          {m.name}
        </button>
      ))}
    </div>
  );
}
