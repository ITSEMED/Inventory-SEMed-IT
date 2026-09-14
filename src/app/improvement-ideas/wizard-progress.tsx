import { cn } from "@/lib/utils";

/**
 * แถบความคืบหน้า 3 ช่อง ของขั้น 1-3 (ขั้น 0 ค้นหาไม่นับ ไม่มีแถบนี้) — ทำเป็นไฟล์แยกเล็กๆ
 * ในโฟลเดอร์นี้เอง ไม่ยกไปเป็น component กลาง (`@/components/ui`) เพราะยังไม่มีที่อื่นในระบบต้องใช้
 * stepper แบบ input-wizard นี้เลย (StepTracker เป็นคนละแบบ — ใช้โชว์ "ทำไปถึงไหนแล้ว" แบบอ่านอย่างเดียว
 * ไม่ใช่ตัวควบคุมฟอร์มที่กด next/back ได้)
 */
export function WizardProgress({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div className="mb-4 grid grid-cols-3 gap-1.5" aria-hidden="true">
      {([1, 2, 3] as const).map((step) => (
        <div
          key={step}
          className={cn(
            "h-1 min-w-0 rounded-full transition-colors",
            step < current && "bg-[hsl(var(--svc))]",
            step === current && "bg-[hsl(var(--svc)/0.5)]",
            step > current && "bg-border-strong/30",
          )}
        />
      ))}
    </div>
  );
}
