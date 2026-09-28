/**
 * แถบ "กรอกแล้ว x/y ช่องที่จำเป็น" ของฟอร์มสาธารณะ
 * ผู้เรียกต้องคำนวณ `missing` จาก validate() ตัวเดียวกับตอนกดส่งเสมอ — ห้ามเขียนเงื่อนไขซ้ำ
 * ไม่งั้นแถบบอกว่าครบแต่กดส่งแล้วยังโดนเตือน
 */
export function RequiredProgress({ total, missing }: { total: number; missing: number }) {
  if (total === 0) return null;
  const done = Math.max(0, total - missing);
  const pct = Math.round((done / total) * 100);
  return (
    <div className="space-y-1.5" aria-live="polite">
      <p className="text-sm text-muted-foreground">
        {missing === 0 ? "กรอกช่องที่จำเป็นครบแล้ว — กดส่งด้านล่างได้เลย" : `กรอกแล้ว ${done}/${total} ช่องที่จำเป็น`}
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="h-full rounded-full bg-[hsl(var(--svc))] transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
