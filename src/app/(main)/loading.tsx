/**
 * Route-level loading UI — Next.js แสดงทันทีที่คลิกไปหน้าอื่น ระหว่างที่
 * Server Component กำลังดึงข้อมูล ทำให้ "คลิกแล้วตอบสนองทันที" ไม่ค้างหน้าจอ
 */
export default function Loading() {
  return (
    <div className="flex flex-col">
      {/* topbar skeleton */}
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <div className="space-y-2">
          <div className="h-5 w-48 animate-pulse rounded-md bg-foreground/10" />
          <div className="h-3 w-64 animate-pulse rounded bg-foreground/[0.06]" />
        </div>
        <div className="h-9 w-32 animate-pulse rounded-xl bg-foreground/[0.06]" />
      </div>

      <div className="flex-1 space-y-6 p-6">
        {/* stat cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="surface space-y-3 p-5">
              <div className="h-3 w-20 animate-pulse rounded bg-foreground/[0.06]" />
              <div className="h-7 w-16 animate-pulse rounded-md bg-foreground/10" />
              <div className="h-3 w-24 animate-pulse rounded bg-foreground/[0.05]" />
            </div>
          ))}
        </div>

        {/* table / content block */}
        <div className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div className="h-4 w-40 animate-pulse rounded bg-foreground/10" />
            <div className="h-8 w-24 animate-pulse rounded-lg bg-foreground/[0.06]" />
          </div>
          <div className="divide-y divide-border">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5 py-3">
                <div className="h-4 w-16 animate-pulse rounded bg-foreground/[0.08]" />
                <div className="h-4 flex-1 animate-pulse rounded bg-foreground/[0.05]" />
                <div className="h-4 w-24 animate-pulse rounded bg-foreground/[0.05]" />
                <div className="h-4 w-20 animate-pulse rounded bg-foreground/[0.05]" />
                <div className="h-6 w-16 animate-pulse rounded-full bg-foreground/[0.06]" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
