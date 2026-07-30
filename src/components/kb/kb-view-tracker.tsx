"use client";

import { useEffect, useRef } from "react";
import { recordKbArticleView } from "@/lib/actions/kb";

// นับ view ตอน mount ครั้งแรกจริงๆ เท่านั้น — router.refresh() (จากแก้ไข/แนบไฟล์บนหน้าเดียวกัน)
// re-render server component แต่ไม่ remount client component นี้ใหม่ จึงไม่นับซ้ำ
export function KbViewTracker({ articleId }: { articleId: number }) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    void recordKbArticleView(articleId);
  }, [articleId]);
  return null;
}
